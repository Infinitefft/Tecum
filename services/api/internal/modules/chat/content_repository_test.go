package chat

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

func TestPostgresContentAndSequenceCommitTogether(t *testing.T) {
	db, userID := newIntegrationDatabase(t)
	repository := NewRepository(db)
	ctx := context.Background()
	now := time.Now().UTC()
	messageID := uuid.New()
	record, err := repository.StartChat(ctx, userID, uuid.New(), messageID, messageID.String(), "test-model", "Content", "question", TextFormatPlainText, now, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := repository.TransitionRun(ctx, record.Run.ID, []RunStatus{RunStatusPending}, RunStatusRunning, now); err != nil {
		t.Fatal(err)
	}
	startedSeq, err := repository.StartMessage(ctx, record.Run.ID, record.Run.OutputMessageID, TextFormatMarkdown, now)
	if err != nil {
		t.Fatal(err)
	}
	first, err := repository.AppendContent(ctx, record.Run.ID, record.Run.OutputMessageID, ":::u", json.RawMessage(`[]`), 0, now)
	if err != nil || first != 0 {
		t.Fatalf("zero-event append: seq=%d err=%v", first, err)
	}
	execution, err := repository.LoadRunExecution(ctx, record.Run.ID)
	if err != nil {
		t.Fatal(err)
	}
	assertPartsJSON(t, execution.OutputMessage.Parts, json.RawMessage(`[]`))
	chat, err := repository.FindChatOwned(ctx, userID, record.Chat.ID)
	if err != nil {
		t.Fatal(err)
	}
	if chat.LastSeq != startedSeq || execution.OutputMessage.Content != ":::u" {
		t.Fatal("buffered raw text consumed a sequence or was lost")
	}
	parts := json.RawMessage(`[{"type":"ui","id":"card","block":{"id":"card","initialState":{},"tree":null}}]`)
	first, err = repository.AppendContent(ctx, record.Run.ID, record.Run.OutputMessageID, "i\n", parts, 3, now)
	if err != nil || first != startedSeq+1 {
		t.Fatalf("multi-event append: seq=%d err=%v", first, err)
	}
	chat, err = repository.FindChatOwned(ctx, userID, record.Chat.ID)
	if err != nil {
		t.Fatal(err)
	}
	if chat.LastSeq != startedSeq+3 {
		t.Fatal("event range was not reserved together")
	}

	type failSequenceKey struct{}
	const callback = "test:reject_content_sequence"
	if err := db.Callback().Update().After("gorm:update").Register(callback, func(tx *gorm.DB) {
		if tx.Statement.Table == "chats" && tx.Statement.Context.Value(failSequenceKey{}) == true {
			tx.AddError(errors.New("fixture sequence failure"))
		}
	}); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Callback().Update().Remove(callback) })
	if _, err := repository.AppendContent(context.WithValue(ctx, failSequenceKey{}, true), record.Run.ID, record.Run.OutputMessageID, "uncommitted", json.RawMessage(`[]`), 2, now); err == nil {
		t.Fatal("sequence failure did not reject transaction")
	}
	execution, err = repository.LoadRunExecution(ctx, record.Run.ID)
	if err != nil {
		t.Fatal(err)
	}
	chat, err = repository.FindChatOwned(ctx, userID, record.Chat.ID)
	if err != nil {
		t.Fatal(err)
	}
	if execution.OutputMessage.Content != ":::ui\n" || chat.LastSeq != startedSeq+3 {
		t.Fatal("failed transaction leaked content or sequence")
	}
	assertPartsJSON(t, execution.OutputMessage.Parts, parts)

	finalParts := json.RawMessage(`[{"type":"text","text":"final"}]`)
	if _, _, err := repository.CompleteRun(ctx, record.Run.ID, record.Run.OutputMessageID, "final", finalParts, TextFormatMarkdown, json.RawMessage(`invalid-json`), now); err == nil {
		t.Fatal("invalid context must roll back final message and Run")
	}
	execution, err = repository.LoadRunExecution(ctx, record.Run.ID)
	if err != nil {
		t.Fatal(err)
	}
	if execution.Run.Status != RunStatusRunning || execution.OutputMessage.Content != ":::ui\n" {
		t.Fatal("failed completion leaked state")
	}
	assertPartsJSON(t, execution.OutputMessage.Parts, parts)
	messageSeq, statusSeq, err := repository.CompleteRun(ctx, record.Run.ID, record.Run.OutputMessageID, "final", finalParts, TextFormatMarkdown, json.RawMessage(`[]`), now)
	if err != nil {
		t.Fatal(err)
	}
	if messageSeq != startedSeq+4 || statusSeq != messageSeq+1 {
		t.Fatal("terminal sequences were not atomic")
	}
	execution, err = repository.LoadRunExecution(ctx, record.Run.ID)
	if err != nil {
		t.Fatal(err)
	}
	if execution.Run.Status != RunStatusCompleted || execution.OutputMessage.Content != "final" {
		t.Fatal("final content or Run not committed")
	}
	assertPartsJSON(t, execution.OutputMessage.Parts, finalParts)
	assertPartsJSON(t, execution.OutputMessage.AgentContext, json.RawMessage(`[]`))
}

// 覆盖命令入口、权限拒绝、并发字段合并和快照恢复，数据只写入隔离 schema。
func TestPostgresUIStateSaveAndSnapshot(t *testing.T) {
	db, userID := newIntegrationDatabase(t)
	repository := NewRepository(db)
	service := NewService(repository)
	ctx := context.Background()
	now := time.Now().UTC()
	inputID := uuid.New()
	record, err := repository.StartChat(ctx, userID, uuid.New(), inputID, inputID.String(), "test-model", "UI state", "question", TextFormatPlainText, now, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	parts := json.RawMessage(`[{"type":"ui","id":"trip","block":{"id":"trip","initialState":{"selected":"","budget":1000,"done":false,"note":""},"tree":{"id":"root","type":"card","label":"Trip","children":[{"id":"a","type":"radio","label":"A","bind":"selected","value":"a"},{"id":"b","type":"radio","label":"B","bind":"selected","value":"b"},{"id":"budget","type":"slider","label":"Budget","bind":"budget","min":0,"max":5000,"step":100},{"id":"done","type":"checkbox","label":"Done","bind":"done"},{"id":"note","type":"input","label":"Note","bind":"note","required":true}]}}}]`)
	outputID := record.Run.OutputMessageID
	if err := db.Model(&Message{}).Where("id = ?", outputID).Updates(map[string]any{"parts": parts, "status": MessageStatusStreaming}).Error; err != nil {
		t.Fatal(err)
	}
	connection := &Connection{userID: userID.String(), send: make(chan any, 8), done: make(chan struct{})}
	router := NewCommandRouter(service, nil, NewPublisher(nil), nil)
	send := func(command ClientCommand) AckFrame {
		t.Helper()
		data, err := json.Marshal(command)
		if err != nil {
			t.Fatal(err)
		}
		router.HandleFrame(ctx, connection, data)
		select {
		case frame := <-connection.send:
			ack, ok := frame.(AckFrame)
			if !ok {
				t.Fatalf("expected ACK, got %T", frame)
			}
			return ack
		default:
			t.Fatal("missing ACK")
			return AckFrame{}
		}
	}
	command := ClientCommand{Type: CommandUIStateUpdate, RequestID: uuid.NewString(), ThreadID: record.Chat.ID.String(), MessageID: outputID.String(), BlockID: "trip", Payload: json.RawMessage(`{"key":"selected","value":"a"}`)}
	ack := send(command)
	if !ack.OK || ack.MessageID != outputID.String() || ack.BlockID != "trip" || ack.RunID != "" {
		t.Fatalf("unexpected save ACK: %+v", ack)
	}
	for _, payload := range []string{
		`{"key":"missing","value":true}`, `{"key":"done","value":"true"}`,
		`{"key":"selected","value":"missing"}`, `{"key":"budget","value":9000}`,
		`{"key":"done","value":null}`, `{"key":"done","value":{}}`,
	} {
		command.RequestID = uuid.NewString()
		command.Payload = json.RawMessage(payload)
		if ack := send(command); ack.OK {
			t.Fatalf("accepted invalid update: %s", payload)
		}
	}
	if err := service.UpdateUIState(ctx, uuid.New(), record.Chat.ID, outputID, "trip", "done", true); err == nil {
		t.Fatal("accepted another user's update")
	}
	if err := service.UpdateUIState(ctx, userID, uuid.New(), outputID, "trip", "done", true); err == nil {
		t.Fatal("accepted another thread's message")
	}
	if err := service.UpdateUIState(ctx, userID, record.Chat.ID, inputID, "trip", "done", true); err == nil {
		t.Fatal("accepted a user message")
	}
	if err := service.UpdateUIState(ctx, userID, record.Chat.ID, outputID, "missing", "done", true); err == nil {
		t.Fatal("accepted a missing block")
	}

	// 清除首次写入后，让两个不同字段争用同一条记录的首次插入。
	if err := db.Where("message_id = ?", outputID).Delete(&UIBlockState{}).Error; err != nil {
		t.Fatal(err)
	}
	results := make(chan error, 2)
	go func() { results <- service.UpdateUIState(ctx, userID, record.Chat.ID, outputID, "trip", "done", true) }()
	go func() {
		results <- service.UpdateUIState(ctx, userID, record.Chat.ID, outputID, "trip", "budget", float64(2000))
	}()
	for i := 0; i < 2; i++ {
		if err := <-results; err != nil {
			t.Fatal(err)
		}
	}
	if err := service.UpdateUIState(ctx, userID, record.Chat.ID, outputID, "trip", "note", ""); err != nil {
		t.Fatal(err)
	}
	snapshot, err := service.Snapshot(ctx, userID, record.Chat.ID)
	if err != nil {
		t.Fatal(err)
	}
	var found bool
	for _, message := range snapshot.Messages {
		if message.ID != outputID.String() {
			continue
		}
		found = true
		var values map[string]any
		if err := json.Unmarshal(message.UIStates["trip"], &values); err != nil {
			t.Fatal(err)
		}
		if values["done"] != true || values["budget"] != float64(2000) || values["selected"] != "" || values["note"] != "" {
			t.Fatalf("lost state: %v", values)
		}
		assertPartsJSON(t, message.Parts, parts)
	}
	if !found {
		t.Fatal("output missing from snapshot")
	}
	var count int64
	if err := db.Model(&UIBlockState{}).Where("message_id = ?", outputID).Count(&count).Error; err != nil || count != 1 {
		t.Fatalf("state uniqueness: count=%d err=%v", count, err)
	}
	// 删除消息前先解除 Run 的 RESTRICT 外键，验证新表按消息级联删除。
	if err := db.Delete(&Run{}, "id = ?", record.Run.ID).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Delete(&Message{}, "id = ?", outputID).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&UIBlockState{}).Where("message_id = ?", outputID).Count(&count).Error; err != nil || count != 0 {
		t.Fatalf("state cascade: count=%d err=%v", count, err)
	}
}
