package templates

import (
	"io"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/Infinitefft/Eterion/services/api/internal/imageproc"
	apperrors "github.com/Infinitefft/Eterion/services/api/internal/shared/errors"
	"github.com/Infinitefft/Eterion/services/api/internal/shared/response"
	"github.com/Infinitefft/Eterion/services/api/internal/storage"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// ID 为 PNG 内容的 SHA-256，图片变化时 URL 随之改变。
type CreationTemplate struct {
	ID       string `json:"id"`
	Category string `json:"category"`
	Title    string `json:"title"`
	Prompt   string `json:"prompt"`
	Width    int    `json:"width"`
	Height   int    `json:"height"`
	URL      string `gorm:"-" json:"url"`
}

const ObjectPrefix = "templates/"

func (t CreationTemplate) ObjectKey() string { return ObjectPrefix + t.ID + ".png" }

func (t CreationTemplate) ThumbnailKey(width int) string {
	return ObjectPrefix + t.ID + "_" + strconv.Itoa(width) + ".jpg"
}

func RegisterRoutes(api *gin.RouterGroup, db *gorm.DB, store storage.FileStore) {
	api.GET("/creation/template-categories", func(c *gin.Context) {
		categories := []string{}
		if err := db.WithContext(c.Request.Context()).Model(&CreationTemplate{}).Distinct("category").Order("category").Pluck("category", &categories).Error; err != nil {
			response.Error(c, apperrors.Internal())
			return
		}
		response.JSON(c, http.StatusOK, categories)
	})
	api.GET("/creation/templates", func(c *gin.Context) {
		query := db.WithContext(c.Request.Context())
		if category := c.Query("category"); category != "" {
			query = query.Where("category = ?", category)
		} else {
			// 推荐按分类轮流取图，每轮按内容哈希混排，避免刷新时跳位。
			query = query.Order("ROW_NUMBER() OVER (PARTITION BY category ORDER BY id)")
		}
		items := []CreationTemplate{}
		if err := query.Order("id").Find(&items).Error; err != nil {
			response.Error(c, apperrors.Internal())
			return
		}
		for i := range items {
			items[i].URL = "/api/creation/templates/" + items[i].ID + "/image"
		}
		response.JSON(c, http.StatusOK, items)
	})
	api.GET("/creation/templates/:id/image", func(c *gin.Context) {
		width := 0
		if raw, ok := c.GetQuery("width"); ok {
			width, _ = strconv.Atoi(raw)
			if strconv.Itoa(width) != raw || (width != imageproc.Small && width != imageproc.Medium && width != imageproc.Large) {
				c.Status(http.StatusBadRequest)
				return
			}
		}
		var item CreationTemplate
		result := db.WithContext(c.Request.Context()).Select("id").Where("id = ?", c.Param("id")).Limit(1).Find(&item)
		if result.Error != nil {
			response.Error(c, apperrors.Internal())
			return
		}
		if result.RowsAffected == 0 {
			c.Status(http.StatusNotFound)
			return
		}
		if store == nil {
			c.Status(http.StatusServiceUnavailable)
			return
		}
		var body io.ReadCloser
		mime, cache := "image/png", "public, max-age=31536000, immutable"
		if width != 0 {
			cache = "no-store"
			if local, ok := store.(*storage.Local); ok {
				if file, err := local.OpenLocal(item.ThumbnailKey(width)); err == nil {
					body, mime, cache = file, "image/jpeg", "public, max-age=31536000, immutable"
				}
			}
		}
		if body == nil {
			original, err := store.Get(c.Request.Context(), item.ObjectKey())
			if err != nil {
				c.Status(http.StatusBadGateway)
				return
			}
			body = original
		}
		defer body.Close()
		c.Header("Cache-Control", cache)
		c.Header("Content-Type", mime)
		c.Header("X-Content-Type-Options", "nosniff")
		if _, err := io.Copy(c.Writer, body); err != nil {
			slog.Warn("read template image failed", "id", item.ID, "error", err)
		}
	})
}
