package chat

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/Infinitefft/Eterion/services/api/internal/imageproc"
	"github.com/Infinitefft/Eterion/services/api/internal/storage"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"golang.org/x/sync/errgroup"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type CreationStore interface {
	storage.FileStore
	SignedURL(context.Context, string) (string, error)
}

func (img CreationImage) keys() []string {
	keys := make([]string, 0, len(img.Thumbnails)+1)
	for _, key := range img.Thumbnails {
		keys = append(keys, key)
	}
	return append(keys, img.ObjectKey)
}

func (img CreationImage) variant(width string) (key, mime, etag string, ok bool) {
	original := fmt.Sprintf(`"%s"`, img.ID)
	if width == "" {
		return img.ObjectKey, img.MimeType, original, true
	}
	switch width {
	case "320", "640", "960":
	default:
		return "", "", "", false
	}
	// 优先选不小于目标的缩略图，其次选最大的可用缩略图。
	selected := ""
	for _, w := range []string{"320", "640", "960"} {
		if img.Thumbnails[w] == "" {
			continue
		}
		selected = w
		if w >= width {
			break
		}
	}
	if selected == "" {
		return img.ObjectKey, img.MimeType, original, true
	}
	return img.Thumbnails[selected], "image/jpeg", fmt.Sprintf(`"%s-%s"`, img.ID, selected), true
}

func putImage(ctx context.Context, store CreationStore, key, mime string, data []byte) error {
	for attempt := 0; ; attempt++ {
		err := store.Put(ctx, key, mime, data)
		if err == nil || attempt >= 2 || !storage.Retryable(err) {
			return err
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(200 * time.Millisecond << attempt):
		}
	}
}

func cleanupUploads(ctx context.Context, store CreationStore, keys []string, logger *slog.Logger) {
	cleanup, cancel := context.WithTimeout(context.WithoutCancel(ctx), 8*time.Second)
	defer cancel()
	for _, key := range keys {
		if err := store.Delete(cleanup, key); err != nil {
			logger.Warn("orphan creation object", "key", key)
		}
	}
}

func (h *Handler) uploadImages(ctx context.Context, store CreationStore, userID uuid.UUID, img *CreationImage, raw string) (int, error) {
	select {
	case h.imageSlots <- struct{}{}:
		defer func() { <-h.imageSlots }()
	case <-ctx.Done():
		return 503, ctx.Err()
	}
	data, err := downloadImage(ctx, h.imageClient, raw)
	if err != nil {
		return http.StatusBadGateway, err
	}
	res, err := imageproc.Thumbnails(ctx, data)
	if err != nil {
		if res.Width == 0 || ctx.Err() != nil {
			return 422, err
		}
		h.logger.Warn("thumbnail encoding incomplete", "image_id", img.ID)
	}
	prefix := fmt.Sprintf("creation/%s/%s/%s", userID, img.ChatID, img.ID)
	img.Width, img.Height = new(res.Width), new(res.Height)
	img.MimeType, img.ObjectKey = res.MIME, prefix+res.Extension
	img.Thumbnails = map[string]string{}
	type upload struct {
		width, key, mime string
		data             []byte
		err              error
	}
	files := []upload{{key: img.ObjectKey, mime: img.MimeType, data: data}}
	for width, body := range res.JPEGs {
		w := strconv.Itoa(width)
		files = append(files, upload{width: w, key: prefix + "_" + w + ".jpg", mime: "image/jpeg", data: body})
	}
	group, uploadCtx := errgroup.WithContext(ctx)
	group.SetLimit(2)
	for i := range files {
		group.Go(func() error {
			f := &files[i]
			f.err = putImage(uploadCtx, store, f.key, f.mime, f.data)
			if i == 0 {
				return f.err
			}
			return nil
		})
	}
	err = group.Wait()
	var discard []string
	for _, f := range files {
		if err != nil || f.err != nil {
			discard = append(discard, f.key)
			if err == nil {
				h.logger.Warn("thumbnail upload failed", "image_id", img.ID, "width", f.width)
			}
		} else if f.width != "" {
			img.Thumbnails[f.width] = f.key
		}
	}
	// 本次尝试使用独立 UUID，清理不会影响同一 Run 的其他提交。
	if len(discard) > 0 {
		cleanupUploads(ctx, store, discard, h.logger)
	}
	if err != nil {
		return http.StatusBadGateway, err
	}
	return http.StatusCreated, nil
}

// 在会话锁内再次检查 Run，避免并发提交重复分配编号。
func persistImage(ctx context.Context, db *gorm.DB, img *CreationImage) (CreationImage, error) {
	for attempt := 0; ; attempt++ {
		var saved CreationImage
		err := db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
			var chat Chat
			if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&chat, "id = ?", img.ChatID).Error; err != nil {
				return err
			}
			err := tx.Where("run_id = ?", img.RunID).First(&saved).Error
			if !errors.Is(err, gorm.ErrRecordNotFound) {
				return err
			}
			if err := tx.Model(&CreationImage{}).Where("chat_id = ?", img.ChatID).Select("COALESCE(MAX(image_index),0) + 1").Scan(&img.ImageIndex).Error; err != nil {
				return err
			}
			if err := tx.Create(img).Error; err != nil {
				return err
			}
			saved = *img
			return bumpImageVersion(tx, chat.UserID)
		})
		if err == nil {
			return saved, nil
		}
		var pg *pgconn.PgError
		if attempt >= 2 || !errors.As(err, &pg) || (pg.Code != "40001" && pg.Code != "40P01") {
			return CreationImage{}, err
		}
	}
}
