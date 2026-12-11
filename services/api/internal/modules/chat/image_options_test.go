package chat

import (
	"encoding/json"
	"testing"

	"github.com/google/uuid"
)

func TestPostgresCreationImageOptions(t *testing.T) {
	h := newIntegrationChat(t)
	threadID, messageID := uuid.NewString(), uuid.NewString()
	firstOptions := ImageGenerationOptions{AspectRatio: "16:9", Resolution: "1K"}
	payload, _ := json.Marshal(MessageCommandPayload{Content: "draw a dog", Type: stringPointer("creation"), ImageOptions: &firstOptions})
	command := ClientCommand{Type: CommandThreadStart, RequestID: uuid.NewString(), ThreadID: threadID, MessageID: messageID, Payload: payload}
	first := h.command(command)
	h.waitTerminal(first, RunStatusCompleted)
	snapshot := h.snapshot(threadID)
	if len(snapshot.Runs) != 1 || snapshot.Runs[0].ImageOptions == nil || *snapshot.Runs[0].ImageOptions != firstOptions {
		t.Fatal("first run options did not survive persistence and snapshot")
	}
	request := <-h.requests
	if request.ImageOptions == nil || *request.ImageOptions != firstOptions {
		t.Fatal("options were lost before Agent request")
	}
	// 同一条消息更改参数必须产生幂等冲突，不能静默沿用旧尺寸。
	changed := ImageGenerationOptions{AspectRatio: "9:16", Resolution: "2K"}
	command.Payload, _ = json.Marshal(MessageCommandPayload{Content: "draw a dog", Type: stringPointer("creation"), ImageOptions: &changed})
	command.RequestID = uuid.NewString()
	if err := h.socket.WriteJSON(command); err != nil {
		t.Fatal(err)
	}
	rejected := h.readUntil(func(frame integrationFrame) bool { return frame.Type == "ack" && frame.RequestID == command.RequestID })
	if rejected.OK || rejected.Error == nil {
		t.Fatal("changed options were accepted as the same request")
	}
	secondPayload, _ := json.Marshal(MessageCommandPayload{Content: "make it red", ImageOptions: &changed})
	second := h.command(ClientCommand{Type: CommandMessageSend, RequestID: uuid.NewString(), ThreadID: threadID, MessageID: uuid.NewString(), Payload: secondPayload})
	h.waitTerminal(second, RunStatusCompleted)
	snapshot = h.snapshot(threadID)
	if len(snapshot.Runs) != 2 || *snapshot.Runs[0].ImageOptions != firstOptions || snapshot.Runs[1].ImageOptions == nil || *snapshot.Runs[1].ImageOptions != changed {
		t.Fatal("follow-up changed history or lost its own options")
	}
	request = <-h.requests
	if request.ImageOptions == nil || *request.ImageOptions != changed {
		t.Fatal("follow-up options were not forwarded")
	}
}
