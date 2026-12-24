package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"github.com/Infinitefft/Eterion/services/api/internal/config"
	"github.com/Infinitefft/Eterion/services/api/internal/imageproc"
	"github.com/Infinitefft/Eterion/services/api/internal/modules/templates"
	"github.com/Infinitefft/Eterion/services/api/internal/shared/database"
	"github.com/Infinitefft/Eterion/services/api/internal/storage"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func main() {
	target := flag.String("env", "development", "expected APP_ENV")
	dry := flag.Bool("dry-run", true, "only inspect metadata")
	templateMode := flag.Bool("templates", false, "process discovery templates")
	flag.Parse()
	cfg, err := config.Load()
	if err != nil || flag.NArg() != 0 || (*target != "production" && *target != "development") || cfg.AppEnv != *target {
		log.Fatal("invalid backfill configuration or environment")
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	db, err := database.Open(ctx, cfg)
	if err != nil {
		log.Fatal("database connection failed")
	}
	var store storage.FileStore
	if !*dry || *templateMode {
		store, err = storage.New(cfg)
		if err != nil || store == nil {
			log.Fatal("file storage unavailable")
		}
	}
	start := time.Now()
	var s stats
	if *templateMode {
		local, ok := store.(*storage.Local)
		if !ok {
			log.Fatal("templates require local storage")
		}
		var rows []templates.CreationTemplate
		if err = db.WithContext(ctx).Select("id", "width").Order("id").Find(&rows).Error; err != nil {
			log.Fatal("cannot list templates")
		}
		for _, row := range rows {
			if ctx.Err() != nil {
				log.Fatal(ctx.Err())
			}
			s.scanned++
			if e := fillTemplate(ctx, local, row, *dry, &s); e != nil {
				s.failed++
				log.Printf("template=%s failed: %v", row.ID, e)
				if s.failed >= 3 && s.updated == 0 {
					log.Fatal("check template storage")
				}
			}
		}
	} else {
		s, err = run(ctx, db, store, *dry)
	}
	fmt.Printf("dry_run=%t scanned=%d pending=%d skipped=%d updated=%d failed=%d originals_read_bytes=%d thumbnails_written=%d thumbnail_bytes=%d elapsed=%s\n", *dry, s.scanned, s.pending, s.skipped, s.updated, s.failed, s.read, s.written, s.bytes, time.Since(start))
	if err != nil {
		log.Fatal(err)
	}
	if s.failed > 0 {
		log.Fatal("retry to fill remaining thumbnails")
	}
}

func fillTemplate(ctx context.Context, store *storage.Local, row templates.CreationTemplate, dry bool, s *stats) error {
	existing := map[string]string{}
	for _, w := range []int{imageproc.Small, imageproc.Medium, imageproc.Large} {
		if w >= row.Width {
			continue
		}
		key := row.ThumbnailKey(w)
		f, err := store.OpenLocal(key)
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		if err != nil {
			return err
		}
		f.Close()
		existing[strconv.Itoa(w)] = key
	}
	if !needsWork(&row.Width, existing) {
		s.skipped++
		return nil
	}
	s.pending++
	if dry {
		return nil
	}
	body, err := store.Get(ctx, row.ObjectKey())
	if err != nil {
		return errors.New("original unavailable")
	}
	const limit = 32 << 20
	data, err := io.ReadAll(io.LimitReader(body, limit+1))
	body.Close()
	if err != nil || len(data) > limit {
		return errors.New("cannot read original within 32 MiB")
	}
	s.read += int64(len(data))
	result, err := imageproc.MissingThumbnails(ctx, data, existing)
	if err != nil {
		return err
	}
	if result.Width != row.Width {
		return errors.New("template width mismatch")
	}
	for width, jpeg := range result.JPEGs {
		if err := store.Put(ctx, row.ThumbnailKey(width), "image/jpeg", jpeg); err != nil {
			return err
		}
		s.written++
		s.bytes += int64(len(jpeg))
	}
	s.updated++
	return nil
}

type stats struct {
	scanned, pending, skipped, updated, failed, written int
	read, bytes                                         int64
}

type work struct {
	ID, ChatID, UserID uuid.UUID
	ObjectKey          string
	Width, Height      *int
	Thumbnails         json.RawMessage
}

func needsWork(width *int, existing map[string]string) bool {
	for _, w := range []int{imageproc.Small, imageproc.Medium, imageproc.Large} {
		if (width == nil || *width > w) && existing[strconv.Itoa(w)] == "" {
			return true
		}
	}
	return false
}

func run(ctx context.Context, db *gorm.DB, store storage.FileStore, dry bool) (stats, error) {
	var s stats
	var cursor uuid.UUID
	for {
		var batch []work
		err := db.WithContext(ctx).Raw(`SELECT i.id, i.chat_id, c.user_id, i.object_key, i.width, i.height, i.thumbnails
			FROM creation_images i JOIN chats c ON c.id = i.chat_id
			WHERE i.deleted_at IS NULL AND i.id > ? ORDER BY i.id LIMIT 100`, cursor).Scan(&batch).Error
		if err != nil {
			return s, errors.New("cannot scan creation_images; check database and migration 23")
		}
		if len(batch) == 0 {
			return s, nil
		}
		for _, row := range batch {
			if ctx.Err() != nil {
				return s, ctx.Err()
			}
			cursor = row.ID
			s.scanned++
			var existing map[string]string
			if json.Unmarshal(row.Thumbnails, &existing) != nil || existing == nil {
				s.failed++
				log.Printf("image=%s invalid thumbnail metadata", row.ID)
				continue
			}
			if !needsWork(row.Width, existing) {
				s.skipped++
				continue
			}
			s.pending++
			if dry {
				continue
			}
			err := fill(ctx, db, store, row, existing, &s)
			if err != nil {
				s.failed++
				log.Printf("image=%s failed: %v", row.ID, err)
			}
		}
	}
}

func fill(parent context.Context, db *gorm.DB, store storage.FileStore, row work, existing map[string]string, s *stats) error {
	ctx, cancel := context.WithTimeout(parent, 2*time.Minute)
	defer cancel()
	body, err := store.Get(ctx, row.ObjectKey)
	if err != nil {
		return errors.New("original unavailable")
	}
	const limit = 32 << 20
	data, err := io.ReadAll(io.LimitReader(body, limit+1))
	body.Close()
	s.read += int64(len(data))
	if err != nil || len(data) > limit {
		return errors.New("read failed or original exceeds 32 MiB")
	}
	result, err := imageproc.MissingThumbnails(ctx, data, existing)
	if err != nil {
		return errors.New("decode or thumbnail generation failed")
	}

	// 每次尝试使用独立路径，避免覆盖共享模板、其他作品或并发写入者的对象。
	prefix := fmt.Sprintf("creation/%s/%s/%s/backfill-%s", row.UserID, row.ChatID, row.ID, uuid.New())
	added := map[string]string{}
	var written int64
	var failed []int
	for w, b := range result.JPEGs {
		key := fmt.Sprintf("%s_%d.jpg", prefix, w)
		if err := store.Put(ctx, key, "image/jpeg", b); err != nil {
			failed = append(failed, w)
			continue
		}
		added[strconv.Itoa(w)] = key
		written += int64(len(b))
	}
	if len(added) > 0 || row.Width == nil {
		patch, err := json.Marshal(added)
		if err != nil {
			return err
		}
		// 只合并到读取时的版本，删除或并发修改之后不再写入。上传期间不占用数据库锁。
		save, stop := context.WithTimeout(context.WithoutCancel(parent), 10*time.Second)
		defer stop()
		var changed bool
		err = db.WithContext(save).Transaction(func(tx *gorm.DB) error {
			update := tx.Exec(`UPDATE creation_images SET thumbnails = thumbnails || ?::jsonb,
				width = COALESCE(width, ?), height = COALESCE(height, ?)
				WHERE id = ? AND deleted_at IS NULL AND object_key = ? AND thumbnails = ?::jsonb`,
				string(patch), result.Width, result.Height, row.ID, row.ObjectKey, string(row.Thumbnails))
			if update.Error != nil {
				return update.Error
			}
			changed = update.RowsAffected == 1
			// 列表没有暴露缩略图路径，只有补齐尺寸才会改变列表响应。
			if changed && (row.Width == nil || row.Height == nil) {
				return tx.Exec("UPDATE users SET image_version = image_version + 1 WHERE id = ?", row.UserID).Error
			}
			return nil
		})
		if err != nil {
			// 提交结果未知时不能直接删除，保留本次前缀便于核对。
			return fmt.Errorf("database update unconfirmed, inspect %s", prefix)
		}
		if !changed {
			for _, key := range added {
				if store.Delete(save, key) != nil {
					log.Printf("cleanup failed: %s", key)
				}
			}
			return errors.New("work deleted or changed concurrently")
		}
		s.updated++
		s.written += len(added)
		s.bytes += written
	}
	if len(failed) > 0 {
		return fmt.Errorf("upload failed for widths %v", failed)
	}
	return nil
}
