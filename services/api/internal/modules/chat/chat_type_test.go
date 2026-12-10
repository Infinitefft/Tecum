package chat

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
)

func TestCreateChatRejectsUnsupportedType(t *testing.T) {
	for _, value := range []string{"", "chat", "creaton", "video"} {
		t.Run(value, func(t *testing.T) {
			// 参数应在写数据库之前被拒绝。
			_, err := NewService(nil).CreateChat(context.Background(), uuid.New(), CreateChatRequest{Type: &value})
			var businessError *BusinessError
			if !errors.As(err, &businessError) || businessError.Code != ErrorInvalidEnvelope {
				t.Fatalf("unsupported type was not rejected: %v", err)
			}
		})
	}
}

func TestChatTypePersistsAcrossListSnapshotAndRename(t *testing.T) {
	db, userID := newIntegrationDatabase(t)
	service := NewService(NewRepository(db))
	ctx := context.Background()
	creation := "creation"
	for _, chatType := range []*string{nil, &creation} {
		created, err := service.CreateChat(ctx, userID, CreateChatRequest{Title: "Original", Type: chatType})
		if err != nil {
			t.Fatal(err)
		}
		id := uuid.MustParse(created.ID)
		updated, _, err := service.UpdateChat(ctx, userID, id, UpdateChatRequest{Title: "Renamed"})
		if err != nil {
			t.Fatal(err)
		}
		snapshot, err := service.Snapshot(ctx, userID, id)
		if err != nil {
			t.Fatal(err)
		}
		list, err := service.ListChats(ctx, userID)
		if err != nil {
			t.Fatal(err)
		}
		var listed *ChatResponse
		for i := range list {
			if list[i].ID == created.ID {
				listed = &list[i]
			}
		}
		if listed == nil {
			t.Fatal("created chat missing from list")
		}
		for _, actual := range []*string{created.Type, updated.Type, snapshot.Thread.Type, listed.Type} {
			if chatType == nil {
				if actual != nil {
					t.Fatal("ordinary chat acquired a type")
				}
			} else if actual == nil || *actual != creation {
				t.Fatal("creation type was lost")
			}
		}
		if chatType != nil {
			messageID := uuid.New()
			_, err = service.Submit(ctx, userID, id, messageID, messageID.String(), "test-model", "hello", TextFormatPlainText)
			var businessError *BusinessError
			if !errors.As(err, &businessError) || businessError.Code != "CREATION_NOT_AVAILABLE" {
				t.Fatalf("creation was allowed into the ordinary chat path: %v", err)
			}
		}
	}
}
