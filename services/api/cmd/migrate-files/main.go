package main

import (
	"context"
	"flag"
	"fmt"
	"github.com/Infinitefft/Eterion/services/api/internal/config"
	"github.com/Infinitefft/Eterion/services/api/internal/shared/database"
	"github.com/Infinitefft/Eterion/services/api/internal/storage"
	"log"
	"time"
)

func main() {
	target := flag.String("env", "development", "expected APP_ENV")
	dry := flag.Bool("dry-run", true, "count missing files only")
	flag.Parse()
	cfg, err := config.Load()
	if err != nil || cfg.AppEnv != *target || flag.NArg() != 0 {
		log.Fatal("invalid migration configuration")
	}
	store, err := storage.New(cfg)
	local, ok := store.(*storage.Local)
	if err != nil || !ok || (!*dry && !cfg.OSS.Enabled()) {
		log.Fatal("check local storage and OSS configuration")
	}
	ctx := context.Background()
	db, err := database.Open(ctx, cfg)
	if err != nil {
		log.Fatal("database connection failed")
	}
	var keys []string
	err = db.Raw(`SELECT object_key FROM creation_images WHERE deleted_at IS NULL
 UNION SELECT t.value FROM creation_images i CROSS JOIN LATERAL jsonb_each_text(i.thumbnails) t WHERE i.deleted_at IS NULL
 UNION SELECT 'templates/' || id || '.png' FROM creation_templates
 UNION SELECT object_key FROM knowledge_files ORDER BY 1`).Scan(&keys).Error
	if err != nil {
		log.Fatal("cannot list file keys")
	}
	copied, failed, existing := 0, 0, 0
	for i, key := range keys {
		one, cancel := context.WithTimeout(ctx, 2*time.Minute)
		missing, err := local.Migrate(one, key, *dry)
		cancel()
		switch {
		case err != nil:
			log.Printf("file %d failed (%T)", i+1, err)
			failed++
		case !missing:
			existing++
		case !*dry:
			copied++
		}
	}
	fmt.Printf("dry_run=%t total=%d existing=%d copied=%d remaining=%d failed=%d\n", *dry, len(keys), existing, copied, len(keys)-existing-copied, failed)
	if failed > 0 {
		log.Fatal("migration incomplete")
	}
}
