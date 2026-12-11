package chat

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Infinitefft/Eterion/services/api/internal/config"
	"github.com/Infinitefft/Eterion/services/api/internal/modules/auth"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

func TestPostgresListCreationImages(t *testing.T) {
	db, userID := newIntegrationDatabase(t)
	repository := NewRepository(db)
	now := time.Now().UTC()
	creationType := "creation"
	var expected []uuid.UUID
	// 两个会话的编号都从 1 开始；作品列表按时间跨会话排序。
	for index := 0; index < 2; index++ {
		messageID := uuid.New()
		record, err := repository.StartChat(context.Background(), userID, uuid.New(), messageID, messageID.String(),
			"test-model", "creation", "draw", TextFormatPlainText, now, &creationType, nil)
		if err != nil {
			t.Fatal(err)
		}
		image := CreationImage{ID: uuid.New(), ChatID: record.Chat.ID, RunID: record.Run.ID, ImageIndex: 1,
			Prompt: "draw", ReferenceIndexes: json.RawMessage("[]"), ObjectKey: "private/key.png", MimeType: "image/png",
			CreatedAt: now.Add(time.Duration(index) * time.Second)}
		if err := db.Create(&image).Error; err != nil {
			t.Fatal(err)
		}
		expected = append(expected, image.ID)
	}
	handler := NewHandler(nil, nil, nil, nil, nil, config.Config{}, nil)
	engine := gin.New()
	identityID := userID
	handler.RegisterCreationImageRoutes(engine, engine.Group("/api"), func(c *gin.Context) {
		c.Set("eterion.auth.identity", &auth.Identity{UserID: identityID})
	}, nil, repository, nil)
	list := func() []struct {
		ID  uuid.UUID `json:"id"`
		URL string    `json:"url"`
	} {
		t.Helper()
		result := httptest.NewRecorder()
		engine.ServeHTTP(result, httptest.NewRequest(http.MethodGet, "/api/creation/images", nil))
		if result.Code != http.StatusOK || strings.Contains(result.Body.String(), "private/key") {
			t.Fatalf("unexpected list response: %s", result.Body.String())
		}
		var body struct {
			Data []struct {
				ID  uuid.UUID `json:"id"`
				URL string    `json:"url"`
			} `json:"data"`
		}
		if err := json.Unmarshal(result.Body.Bytes(), &body); err != nil || body.Data == nil {
			t.Fatalf("expected an array: %s", result.Body.String())
		}
		return body.Data
	}
	images := list()
	if len(images) != 2 || images[0].ID != expected[1] || images[1].ID != expected[0] || !strings.HasPrefix(images[0].URL, "/api/chat/") {
		t.Fatal("list lost images, order or authenticated image URLs")
	}
	identityID = uuid.New()
	if len(list()) != 0 {
		t.Fatal("another user can list these images")
	}
}
