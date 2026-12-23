package chat

import (
	"context"
	"crypto/subtle"
	"database/sql"

	"encoding/json"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/Infinitefft/Eterion/services/api/internal/shared/response"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	_ "golang.org/x/image/webp"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type CreationImage struct {
	ID               uuid.UUID `gorm:"type:uuid;primaryKey"`
	ChatID           uuid.UUID
	RunID            uuid.UUID
	ImageIndex       int
	Prompt           string
	ReferenceIndexes json.RawMessage `gorm:"type:jsonb"`
	ObjectKey        string
	Thumbnails       map[string]string `gorm:"serializer:json;type:jsonb;default:'{}'"`
	MimeType         string
	Width            *int
	Height           *int
	CreatedAt        time.Time
	DeletedAt        *time.Time
}

func ReadCreationImageSize(r io.Reader) (int, int, error) {
	size, _, err := image.DecodeConfig(r)
	if err != nil {
		return 0, 0, err
	}
	if size.Width <= 0 || size.Height <= 0 {
		return 0, 0, fmt.Errorf("invalid image dimensions")
	}
	return size.Width, size.Height, nil
}

func creationImageResult(image CreationImage) gin.H {
	return gin.H{"imageIndex": image.ImageIndex, "prompt": image.Prompt,
		"url": fmt.Sprintf("/api/chat/%s/images/%s", image.ChatID, image.ID)}
}

func bumpImageVersion(tx *gorm.DB, userID uuid.UUID) error {
	return tx.Exec("UPDATE users SET image_version = image_version + 1 WHERE id = ?", userID).Error
}

func matchesImageETag(header, etag string) bool {
	for _, value := range strings.Split(header, ",") {
		tag := strings.TrimSpace(value)
		if tag == "*" || strings.TrimPrefix(tag, "W/") == strings.TrimPrefix(etag, "W/") {
			return true
		}
	}
	return false
}

// 内部读写沿用活动 Run 的短期凭证；浏览器读取沿用账户鉴权。
func (h *Handler) RegisterCreationImageRoutes(engine *gin.Engine, api *gin.RouterGroup, requireAuth gin.HandlerFunc,
	runs *RunManager, repository *GormRepository, store CreationStore) {
	api.GET("/creation/images", requireAuth, func(c *gin.Context) {
		identity, ok := h.identity(c)
		if !ok {
			return
		}
		var images []CreationImage
		var etag string
		var unchanged bool
		// Read the version and rows from the same snapshot during concurrent writes.
		err := repository.db.WithContext(c.Request.Context()).Transaction(func(tx *gorm.DB) error {
			var version int64
			if err := tx.Raw("SELECT image_version FROM users WHERE id = ?", identity.UserID).Row().Scan(&version); err != nil {
				return err
			}
			// request_id varies even when the gallery is unchanged.
			etag = fmt.Sprintf(`W/"%s-%d"`, identity.UserID, version)
			unchanged = matchesImageETag(c.GetHeader("If-None-Match"), etag)
			if unchanged {
				return nil
			}
			return tx.
				Select("creation_images.*").
				Joins("JOIN chats ON chats.id = creation_images.chat_id").
				Where("chats.user_id = ? AND chats.type = ? AND creation_images.deleted_at IS NULL", identity.UserID, "creation").
				Order("creation_images.created_at DESC, creation_images.id DESC").Find(&images).Error
		}, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
		if err != nil {
			h.writeError(c, err)
			return
		}
		c.Header("Cache-Control", "private, no-cache")
		c.Header("ETag", etag)
		if unchanged {
			c.Status(http.StatusNotModified)
			return
		}
		result := make([]gin.H, 0, len(images))
		for _, image := range images {
			result = append(result, gin.H{
				"id": image.ID, "thread_id": image.ChatID, "image_index": image.ImageIndex,
				"prompt": image.Prompt, "created_at": image.CreatedAt,
				"width": image.Width, "height": image.Height,
				"url": fmt.Sprintf("/api/chat/%s/images/%s", image.ChatID, image.ID),
			})
		}
		response.JSON(c, http.StatusOK, result)
	})
	api.DELETE("/chat/:id/images/:imageID", requireAuth, func(c *gin.Context) {
		identity, chatID, ok := h.identityAndChatID(c)
		if !ok {
			return
		}
		imageID, err := uuid.Parse(c.Param("imageID"))
		if err != nil {
			h.writeError(c, invalidEnvelope("图片 ID 不合法"))
			return
		}
		err = repository.db.WithContext(c.Request.Context()).Transaction(func(tx *gorm.DB) error {
			// 与提交消息、保存图片和删除会话共用会话锁，避免清理期间启动引用旧图的 Run。
			var chat Chat
			if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND user_id = ?", chatID, identity.UserID).First(&chat).Error; err != nil {
				if err == gorm.ErrRecordNotFound {
					return newBusinessError(ErrorChatNotFound, "会话不存在或无权访问", false, http.StatusNotFound)
				}
				return err
			}
			var image CreationImage
			if err := tx.Where("id = ? AND chat_id = ?", imageID, chatID).First(&image).Error; err != nil {
				if err == gorm.ErrRecordNotFound {
					return newBusinessError("IMAGE_NOT_FOUND", "图片不存在或无权访问", false, http.StatusNotFound)
				}
				return err
			}
			if image.DeletedAt != nil {
				return nil
			}
			var active int64
			if err := tx.Model(&Run{}).Where("chat_id = ? AND status IN ?", chatID,
				[]RunStatus{RunStatusPending, RunStatusRunning, RunStatusWaitingUser}).Count(&active).Error; err != nil {
				return err
			}
			if active > 0 {
				return newBusinessError(ErrorRunActive, "请等待生成完成或停止生成后再删除作品", true, http.StatusConflict)
			}
			if h.service.imageStore == nil {
				return newBusinessError("IMAGE_STORAGE_UNAVAILABLE", "图片存储尚未配置，暂时无法删除作品", true, http.StatusServiceUnavailable)
			}
			cleanupContext, cancel := context.WithTimeout(c.Request.Context(), 8*time.Second)
			defer cancel()
			for _, key := range image.keys() {
				if err := h.service.deleteImageObject(cleanupContext, key); err != nil {
					return newBusinessError("IMAGE_CLEANUP_FAILED", "图片清理未完成，请重试删除", true, http.StatusBadGateway)
				}
			}
			// 保留编号占位和 Run 幂等身份，后续新图不能复用已删除图片的 index。
			if err := tx.Model(&image).Update("deleted_at", time.Now().UTC()).Error; err != nil {
				return err
			}
			return bumpImageVersion(tx, identity.UserID)
		})
		if err != nil {
			h.writeError(c, err)
			return
		}
		c.Status(http.StatusNoContent)
	})
	authorizeRun := func(c *gin.Context) (Run, bool) {
		id, err := uuid.Parse(c.Param("id"))
		if err != nil {
			c.Status(400)
			return Run{}, false
		}
		token, bearer := strings.CutPrefix(c.GetHeader("Authorization"), "Bearer ")
		runs.mu.Lock()
		active, exists := runs.active[id]
		runs.mu.Unlock()
		if !bearer || !exists || subtle.ConstantTimeCompare([]byte(token), []byte(active.historyToken)) != 1 {
			c.Status(401)
			return Run{}, false
		}
		chat, err := repository.FindChatOwned(c.Request.Context(), active.run.UserID, active.run.ChatID)
		if err != nil || chat.Type == nil || *chat.Type != "creation" {
			c.Status(403)
			return Run{}, false
		}
		if store == nil {
			c.Status(503)
			return Run{}, false
		}
		return active.run, true
	}
	engine.GET("/internal/agent/runs/:id/images", func(c *gin.Context) {
		run, ok := authorizeRun(c)
		if !ok {
			return
		}
		var images []CreationImage
		if err := repository.db.WithContext(c.Request.Context()).Where("chat_id = ? AND deleted_at IS NULL", run.ChatID).Order("image_index ASC").Find(&images).Error; err != nil {
			c.Status(500)
			return
		}
		result := make([]gin.H, 0, len(images))
		for _, image := range images {
			url, err := store.SignedURL(c.Request.Context(), image.ObjectKey)
			if err != nil {
				c.Status(502)
				return
			}
			item := creationImageResult(image)
			item["referenceUrl"] = url
			result = append(result, item)
		}
		c.JSON(200, result)
	})
	engine.POST("/internal/agent/runs/:id/images", func(c *gin.Context) {
		run, ok := authorizeRun(c)
		if !ok {
			return
		}
		var existing CreationImage
		if err := repository.db.WithContext(c.Request.Context()).Where("run_id = ?", run.ID).First(&existing).Error; err == nil {
			if existing.DeletedAt != nil {
				c.Status(http.StatusGone)
				return
			}
			c.JSON(200, creationImageResult(existing))
			return
		} else if err != gorm.ErrRecordNotFound {
			c.Status(500)
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 256<<10)
		var input struct {
			ReferenceIndexes []int  `json:"referenceImageIndexes"`
			Prompt           string `json:"prompt"`
			URL              string `json:"url"`
		}
		if err := c.ShouldBindJSON(&input); err != nil || len(input.Prompt) == 0 || len(input.Prompt) > 32000 {
			c.Status(400)
			return
		}
		if input.URL == "" || len(input.ReferenceIndexes) > 10 {
			c.Status(400)
			return
		}
		if input.ReferenceIndexes == nil {
			input.ReferenceIndexes = []int{}
		}
		for _, index := range input.ReferenceIndexes {
			var count int64
			if index <= 0 {
				c.Status(400)
				return
			}
			if err := repository.db.WithContext(c.Request.Context()).Model(&CreationImage{}).Where("chat_id = ? AND image_index = ? AND deleted_at IS NULL", run.ChatID, index).Count(&count).Error; err != nil {
				c.Status(500)
				return
			}
			if count != 1 {
				c.Status(400)
				return
			}
		}
		references, err := json.Marshal(input.ReferenceIndexes)
		if err != nil {
			c.Status(400)
			return
		}
		image := CreationImage{
			ID: uuid.New(), ChatID: run.ChatID, RunID: run.ID, Prompt: input.Prompt, ReferenceIndexes: references,
			CreatedAt: time.Now().UTC(),
		}
		ctx, cancel := context.WithTimeout(c.Request.Context(), 120*time.Second)
		defer cancel()
		if status, err := h.uploadImages(ctx, store, run.UserID, &image, input.URL); err != nil {
			c.Status(status)
			return
		}
		saved, err := persistImage(ctx, repository.db, &image)
		if err != nil {
			// 提交响应丢失时先核对数据库。无法确认则保留文件，避免删除已提交的原图。
			check, stop := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
			defer stop()
			saved = CreationImage{}
			lookup := repository.db.WithContext(check).Transaction(func(tx *gorm.DB) error {
				// 先等原事务释放会话锁，避免在提交尚未完成时误判为记录不存在。
				var chat Chat
				if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&chat, "id = ?", run.ChatID).Error; err != nil {
					return err
				}
				return tx.Where("run_id = ?", run.ID).First(&saved).Error
			})
			if lookup != nil {
				if lookup == gorm.ErrRecordNotFound {
					cleanupUploads(ctx, store, image.keys(), h.logger)
				} else {
					h.logger.Error("unknown image commit", "image_id", image.ID, "run_id", run.ID)
				}
				c.Status(500)
				return
			}
		}
		if saved.ID != image.ID {
			cleanupUploads(ctx, store, image.keys(), h.logger)
			if saved.DeletedAt != nil {
				c.Status(410)
				return
			}
			c.JSON(200, creationImageResult(saved))
			return
		}
		c.JSON(201, creationImageResult(saved))
	})
	api.GET("/chat/:id/images/:imageID", requireAuth, func(c *gin.Context) {
		identity, chatID, ok := h.identityAndChatID(c)
		if !ok {
			return
		}
		if _, err := h.service.RequireChat(c.Request.Context(), identity.UserID, chatID); err != nil {
			h.writeError(c, err)
			return
		}
		imageID, err := uuid.Parse(c.Param("imageID"))
		if err != nil {
			c.Status(400)
			return
		}
		var image CreationImage
		if err := repository.db.WithContext(c.Request.Context()).Where("id = ? AND chat_id = ? AND deleted_at IS NULL", imageID, chatID).First(&image).Error; err != nil {
			c.Status(404)
			return
		}
		width, hasWidth := c.GetQuery("width")
		key, mime, etag, valid := image.variant(width)
		if !valid || (hasWidth && width == "") {
			c.Status(400)
			return
		}
		setCacheHeaders := func() {
			if hasWidth && key != image.Thumbnails[width] {
				c.Header("Cache-Control", "private, no-cache")
			} else {
				c.Header("Cache-Control", "private, max-age=604800, immutable")
			}
			c.Header("ETag", etag)
			c.Writer.Header().Add("Vary", "Authorization")
		}
		if matchesImageETag(c.GetHeader("If-None-Match"), etag) {
			setCacheHeaders()
			c.Status(http.StatusNotModified)
			return
		}
		if store == nil {
			c.Status(503)
			return
		}
		body, err := store.Get(c.Request.Context(), key)
		if err != nil {
			c.Status(502)
			return
		}
		defer body.Close()
		c.Header("Content-Type", mime)
		c.Header("X-Content-Type-Options", "nosniff")
		setCacheHeaders()
		if _, err := io.Copy(c.Writer, body); err != nil {
			h.logger.Warn("read creation image failed", "image_id", image.ID, "error", err)
		}
	})
}
