package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"time"

	"github.com/Infinitefft/Eterion/services/api/internal/config"
	"github.com/Infinitefft/Eterion/services/api/internal/modules/chat"
	"github.com/Infinitefft/Eterion/services/api/internal/modules/templates"
	"github.com/Infinitefft/Eterion/services/api/internal/shared/database"
	"github.com/Infinitefft/Eterion/services/api/internal/storage"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func main() {
	target := flag.String("env", "development", "expected APP_ENV (development or production)")
	flag.Parse()
	ctx := context.Background()
	cfg, err := config.Load()
	if err != nil {
		log.Fatal("invalid backfill configuration")
	}
	if (*target != "development" && *target != "production") || cfg.AppEnv != *target {
		log.Fatal("backfill target does not match APP_ENV")
	}
	db, err := database.Open(ctx, cfg)
	if err != nil {
		log.Fatal("database connection failed")
	}
	var rows []struct {
		ID, UserID    uuid.UUID
		ObjectKey     string
		Width, Height int
	}
	err = db.Raw(`SELECT i.id, c.user_id, i.object_key, t.width, t.height
		FROM creation_images i JOIN chats c ON c.id = i.chat_id
		LEFT JOIN creation_templates t ON i.object_key = (? || t.id || '.png')
		WHERE i.deleted_at IS NULL AND (i.width IS NULL OR i.height IS NULL)`, templates.ObjectPrefix).Scan(&rows).Error
	if err != nil {
		log.Fatal(err)
	}
	store, err := storage.New(cfg)
	if err != nil || (store == nil && len(rows) > 0) {
		log.Fatal("file storage unavailable")
	}
	updated, failed := 0, 0
	for _, row := range rows {
		if row.Width == 0 || row.Height == 0 {
			row.Width, row.Height, err = readSize(ctx, store, row.ObjectKey)
			if err != nil {
				log.Printf("cannot read size for image %s", row.ID)
				failed++
				continue
			}
		}
		err = db.Transaction(func(tx *gorm.DB) error {
			result := tx.Exec(`UPDATE creation_images SET width = ?, height = ?
				WHERE id = ? AND deleted_at IS NULL AND (width IS NULL OR height IS NULL)`, row.Width, row.Height, row.ID)
			if result.Error != nil || result.RowsAffected == 0 {
				return result.Error
			}
			updated++
			return tx.Exec("UPDATE users SET image_version = image_version + 1 WHERE id = ?", row.UserID).Error
		})
		if err != nil {
			log.Fatal(err)
		}
	}
	fmt.Printf("backfill-image-sizes: pending=%d updated=%d failed=%d\n", len(rows), updated, failed)
	if failed > 0 {
		log.Fatal("retry to fill remaining dimensions")
	}
}

func readSize(ctx context.Context, store storage.FileStore, key string) (int, int, error) {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	body, err := store.Get(ctx, key)
	if err != nil {
		return 0, 0, err
	}
	defer body.Close()
	return chat.ReadCreationImageSize(body)
}
