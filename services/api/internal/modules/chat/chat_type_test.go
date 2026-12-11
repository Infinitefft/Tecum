package chat

import (
	"context"
	"encoding/json"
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
	}
}

func TestPostgresCreationWebSocketTwoRounds(t *testing.T) {
	h := newIntegrationChat(t)
	h.generatedTitle = "小狗图片创作"
	threadID, messageID := uuid.NewString(), uuid.NewString()
	payload := json.RawMessage(`{"content":"draw a dog","type":"creation"}`)
	command := ClientCommand{Type: CommandThreadStart, RequestID: uuid.NewString(), ThreadID: threadID, MessageID: messageID, Payload: payload}
	first := h.command(command)
	h.waitTerminal(first, RunStatusCompleted)
	// 标题任务与正文并行，更新事件可能在正文结束前或结束后到达。
	generated := func(frame integrationFrame) bool {
		var payload ThreadUpdatedPayload
		return frame.Type == "thread.updated" && json.Unmarshal(frame.Payload, &payload) == nil &&
			payload.Title == h.generatedTitle && payload.Type != nil && *payload.Type == "creation"
	}
	found := false
	for _, frame := range h.frames {
		if generated(frame) {
			found = true
			break
		}
	}
	if !found {
		h.readUntil(generated)
	}
	snapshot := h.snapshot(threadID)
	if snapshot.Thread.Title != h.generatedTitle {
		t.Fatal("generated creation title was not persisted")
	}
	if snapshot.Thread.Type == nil || *snapshot.Thread.Type != "creation" || len(snapshot.Messages) != 2 {
		t.Fatalf("creation was not saved: %+v", snapshot)
	}
	if snapshot.Runs[0].Error != nil {
		t.Fatal("fixture agent did not complete")
	}
	// 相同业务身份重试只返回原记录；改变会话类型则拒绝。
	command.RequestID = uuid.NewString()
	retry := h.command(command)
	if retry.RunID != first.RunID {
		t.Fatal("retry created a second run")
	}
	command.RequestID = uuid.NewString()
	command.Payload = json.RawMessage(`{"content":"draw a dog"}`)
	if err := h.socket.WriteJSON(command); err != nil {
		t.Fatal(err)
	}
	rejected := h.readUntil(func(frame integrationFrame) bool { return frame.Type == "ack" && frame.RequestID == command.RequestID })
	if rejected.OK {
		t.Fatal("type change was accepted for the same creation")
	}
	second := h.submit(CommandMessageSend, threadID, "make it red")
	h.waitTerminal(second, RunStatusCompleted)
	snapshot = h.snapshot(threadID)
	if len(snapshot.Messages) != 4 || len(snapshot.Runs) != 2 || snapshot.Thread.Type == nil || *snapshot.Thread.Type != "creation" {
		t.Fatal("follow-up lost the creation thread")
	}
	for i := 0; i < 2; i++ {
		select {
		case request := <-h.requests:
			if request.Type == nil || *request.Type != "creation" {
				t.Fatal("creation type was lost before the agent boundary")
			}
		default:
			t.Fatal("creation did not reach the agent boundary")
		}
	}
}

func TestWebSocketTypeValidation(t *testing.T) {
	router := &CommandRouter{}
	for _, sample := range []struct {
		command CommandType
		payload string
		valid   bool
	}{
		{CommandThreadStart, `{"content":"hello"}`, true},
		{CommandThreadStart, `{"content":"hello","type":"creation"}`, true},
		{CommandThreadStart, `{"content":"hello","type":"video"}`, false},
		{CommandMessageSend, `{"content":"hello","type":"creation"}`, false},
	} {
		_, _, _, err := router.validateMessageCommand(ClientCommand{Type: sample.command, MessageID: uuid.NewString(), Payload: json.RawMessage(sample.payload)})
		if (err == nil) != sample.valid {
			t.Fatalf("unexpected validation for %s: %v", sample.payload, err)
		}
	}
}
