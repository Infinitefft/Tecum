package chat

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
)

type deletionImageStore struct {
	objects map[string]bool
	calls   []string
	failKey string
}

func (s *deletionImageStore) Delete(_ context.Context, key string) error {
	s.calls = append(s.calls, key)
	if key == s.failKey {
		return errors.New("storage unavailable")
	}
	delete(s.objects, key)
	return nil
}

func TestDeleteImageObjectPreservesTemplates(t *testing.T) {
	store := &deletionImageStore{objects: map[string]bool{"templates/shared.png": true, "creation/private.png": true}}
	service := &Service{imageStore: store}
	for _, key := range []string{"templates/shared.png", "creation/private.png"} {
		if err := service.deleteImageObject(context.Background(), key); err != nil {
			t.Fatal(err)
		}
	}
	if len(store.calls) != 1 || store.calls[0] != "creation/private.png" {
		t.Fatalf("unexpected OSS deletions: %v", store.calls)
	}
}

func TestPostgresDeleteChatImages(t *testing.T) {
	db, userID := newIntegrationDatabase(t)
	ctx := context.Background()
	repository := NewRepository(db)
	chatID, messageID := uuid.New(), uuid.New()
	now := time.Now().UTC()
	creationType := "creation"
	record, err := repository.StartChat(ctx, userID, chatID, messageID, messageID.String(), "test-model", "creation", "draw", TextFormatPlainText, now, &creationType, nil)
	if err != nil {
		t.Fatal(err)
	}
	store := &deletionImageStore{objects: map[string]bool{"creation/first.png": true, "creation/second.png": true}}
	service := NewService(repository, store)
	assertErrorCode := func(err error, code string) {
		t.Helper()
		var businessError *BusinessError
		if !errors.As(err, &businessError) || businessError.Code != code {
			t.Fatalf("expected %s, got %v", code, err)
		}
	}
	assertErrorCode(service.DeleteChat(ctx, uuid.New(), chatID), ErrorChatNotFound)
	assertErrorCode(service.DeleteChat(ctx, userID, chatID), ErrorRunActive)
	if len(store.calls) != 0 {
		t.Fatal("unauthorized or active chat deletion touched storage")
	}
	for index, key := range []string{"creation/first.png", "creation/second.png"} {
		if index > 0 {
			messageID = uuid.New()
			record, err = repository.Submit(ctx, userID, chatID, messageID, messageID.String(), "test-model", "draw again", TextFormatPlainText, now, nil)
			if err != nil {
				t.Fatal(err)
			}
		}
		if _, err := repository.EndRun(ctx, record.Run.ID, record.Run.OutputMessageID, RunStatusCancelled, "TEST_DONE", "", false, now); err != nil {
			t.Fatal(err)
		}
		image := CreationImage{ID: uuid.New(), ChatID: chatID, RunID: record.Run.ID, ImageIndex: index + 1,
			Prompt: "draw", ReferenceIndexes: json.RawMessage("[]"), ObjectKey: key, MimeType: "image/png", CreatedAt: now}
		if err := db.Create(&image).Error; err != nil {
			t.Fatal(err)
		}
	}
	assertErrorCode(NewService(repository).DeleteChat(ctx, userID, chatID), "IMAGE_STORAGE_UNAVAILABLE")
	store.failKey = "creation/second.png"
	assertErrorCode(service.DeleteChat(ctx, userID, chatID), "IMAGE_CLEANUP_FAILED")
	for _, model := range []any{&Chat{}, &CreationImage{}} {
		var count int64
		query := db.Model(model)
		if _, ok := model.(*Chat); ok {
			query = query.Where("id = ?", chatID)
		} else {
			query = query.Where("chat_id = ?", chatID)
		}
		if err := query.Count(&count).Error; err != nil || count == 0 {
			t.Fatalf("cleanup failure lost retry records: count=%d err=%v", count, err)
		}
	}
	if store.objects["creation/first.png"] || !store.objects["creation/second.png"] {
		t.Fatal("fixture did not exercise partial storage deletion")
	}
	store.failKey = ""
	if err := service.DeleteChat(ctx, userID, chatID); err != nil {
		t.Fatal(err)
	}
	if len(store.objects) != 0 || len(store.calls) != 4 {
		t.Fatal("retry did not safely delete both objects")
	}
	for _, model := range []any{&Chat{}, &Run{}, &Message{}, &CreationImage{}} {
		var count int64
		if err := db.Model(model).Count(&count).Error; err != nil || count != 0 {
			t.Fatalf("chat deletion left related records: count=%d err=%v", count, err)
		}
	}
	// 无图片的普通聊天不依赖 OSS 配置。
	ordinary, err := NewService(repository).CreateChat(ctx, userID, CreateChatRequest{Title: "ordinary"})
	if err != nil {
		t.Fatal(err)
	}
	if err := NewService(repository).DeleteChat(ctx, userID, uuid.MustParse(ordinary.ID)); err != nil {
		t.Fatal(err)
	}
	var version int64
	if err := db.Raw("SELECT image_version FROM users WHERE id = ?", userID).Row().Scan(&version); err != nil || version != 1 {
		t.Fatalf("only the successful deletion with images should bump the version: version=%d err=%v", version, err)
	}
}
