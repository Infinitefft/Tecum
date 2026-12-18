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

func TestImageETag(t *testing.T) {
	for header, want := range map[string]bool{
		"": false, `"old"`: false, `"id"`: true, `"old", W/"id"`: true, "*": true,
	} {
		if matchesImageETag(header, `"id"`) != want {
			t.Errorf("unexpected match for %q", header)
		}
	}
}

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
			Width: new(1280), Height: new(720), CreatedAt: now.Add(time.Duration(index) * time.Second)}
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
	type work struct {
		ID            uuid.UUID `json:"id"`
		URL           string    `json:"url"`
		Width, Height int
	}
	list := func() []work {
		t.Helper()
		result := httptest.NewRecorder()
		engine.ServeHTTP(result, httptest.NewRequest(http.MethodGet, "/api/creation/images", nil))
		if result.Code != http.StatusOK || strings.Contains(result.Body.String(), "private/key") {
			t.Fatalf("unexpected list response: %s", result.Body.String())
		}
		var body struct {
			Data []work `json:"data"`
		}
		if err := json.Unmarshal(result.Body.Bytes(), &body); err != nil || body.Data == nil {
			t.Fatalf("expected an array: %s", result.Body.String())
		}
		return body.Data
	}
	images := list()
	for _, image := range images {
		if image.Width != 1280 || image.Height != 720 {
			t.Fatal("gallery lost original image dimensions")
		}
	}
	if len(images) != 2 || images[0].ID != expected[1] || images[1].ID != expected[0] || !strings.HasPrefix(images[0].URL, "/api/chat/") {
		t.Fatal("list lost images, order or authenticated image URLs")
	}
	identityID = uuid.New()
	if err := db.Exec("INSERT INTO users (id, phone, nickname, created_at, updated_at) VALUES (?, '13900000000', 'Other', NOW(), NOW())", identityID).Error; err != nil {
		t.Fatal(err)
	}
	if len(list()) != 0 {
		t.Fatal("another user can list these images")
	}
}

func TestPostgresDeleteCreationImage(t *testing.T) {
	db, userID := newIntegrationDatabase(t)
	repository := NewRepository(db)
	ctx := context.Background()
	now := time.Now().UTC()
	messageID := uuid.New()
	creationType := "creation"
	record, err := repository.StartChat(ctx, userID, uuid.New(), messageID, messageID.String(),
		"test-model", "creation", "draw", TextFormatPlainText, now, &creationType, nil)
	if err != nil {
		t.Fatal(err)
	}
	image := CreationImage{ID: uuid.New(), ChatID: record.Chat.ID, RunID: record.Run.ID, ImageIndex: 1,
		Prompt: "draw", ReferenceIndexes: json.RawMessage("[]"), ObjectKey: "creation/test.png", MimeType: "image/png", CreatedAt: now}
	if err := db.Create(&image).Error; err != nil {
		t.Fatal(err)
	}
	store := &deletionImageStore{objects: map[string]bool{image.ObjectKey: true}}
	handler := NewHandler(NewService(repository, store), nil, nil, nil, nil, config.Config{}, nil)
	engine := gin.New()
	identityID := userID
	handler.RegisterCreationImageRoutes(engine, engine.Group("/api"), func(c *gin.Context) {
		c.Set("eterion.auth.identity", &auth.Identity{UserID: identityID})
	}, nil, repository, nil)
	path := "/api/chat/" + image.ChatID.String() + "/images/" + image.ID.String()
	imageTag := `"` + image.ID.String() + `"`
	var listTag string
	request := func(method, url string, expectedStatus int) *httptest.ResponseRecorder {
		t.Helper()
		result := httptest.NewRecorder()
		req := httptest.NewRequest(method, url, nil)
		if method == http.MethodGet {
			if url == path {
				req.Header.Set("If-None-Match", imageTag)
			} else if listTag != "" {
				req.Header.Set("If-None-Match", listTag)
			}
		}
		engine.ServeHTTP(result, req)
		if result.Code == http.StatusNotModified && result.Body.Len() != 0 {
			t.Fatal("304 must have an empty body")
		}
		if result.Code != expectedStatus {
			t.Fatalf("%s %s: status=%d body=%s", method, url, result.Code, result.Body.String())
		}
		return result
	}
	const gallery = "/api/creation/images"
	listTag = request(http.MethodGet, gallery, http.StatusOK).Header().Get("ETag")
	if listTag == "" || request(http.MethodGet, gallery, http.StatusNotModified).Header().Get("Cache-Control") != "private, no-cache" {
		t.Fatal("missing gallery cache headers")
	}
	cached := request(http.MethodGet, path, http.StatusNotModified)
	if cached.Header().Get("ETag") != imageTag || cached.Header().Get("Cache-Control") != "private, max-age=604800, immutable" || cached.Header().Get("Vary") != "Authorization" {
		t.Fatal("missing image cache headers")
	}
	identityID = uuid.New()
	request(http.MethodGet, path, http.StatusNotFound)
	request(http.MethodDelete, path, http.StatusNotFound)
	identityID = userID
	request(http.MethodDelete, path, http.StatusConflict)
	if len(store.calls) != 0 {
		t.Fatal("unauthorized or active deletion touched storage")
	}
	if _, err := repository.EndRun(ctx, record.Run.ID, record.Run.OutputMessageID, RunStatusCancelled, "TEST_DONE", "", false, now); err != nil {
		t.Fatal(err)
	}
	store.failKey = image.ObjectKey
	request(http.MethodDelete, path, http.StatusBadGateway)
	if err := db.First(&image, "id = ?", image.ID).Error; err != nil || image.DeletedAt != nil {
		t.Fatal("storage failure marked the image deleted")
	}
	store.failKey = ""
	request(http.MethodDelete, path, http.StatusNoContent)
	request(http.MethodDelete, path, http.StatusNoContent)
	if len(store.calls) != 2 || len(store.objects) != 0 {
		t.Fatal("retry did not remove storage idempotently")
	}
	if err := db.First(&image, "id = ?", image.ID).Error; err != nil || image.DeletedAt == nil || image.ImageIndex != 1 {
		t.Fatal("deleted image did not retain its index reservation")
	}
	request(http.MethodGet, path, http.StatusNotFound)
	result := request(http.MethodGet, "/api/creation/images", http.StatusOK)
	if result.Header().Get("ETag") != `W/"`+userID.String()+`-1"` {
		t.Fatal("expected exactly one version increment")
	}
	var body struct {
		Data []json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal(result.Body.Bytes(), &body); err != nil || len(body.Data) != 0 {
		t.Fatal("deleted image remained in the gallery")
	}
	var messages int64
	if err := db.Model(&Message{}).Where("chat_id = ?", image.ChatID).Count(&messages).Error; err != nil || messages != 2 {
		t.Fatal("image deletion removed chat history")
	}
	if err := NewService(repository).DeleteChat(ctx, userID, image.ChatID); err != nil {
		t.Fatalf("chat deletion retried already-cleaned objects: %v", err)
	}
}
