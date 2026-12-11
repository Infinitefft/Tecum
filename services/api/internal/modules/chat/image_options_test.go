package chat

import (
	"encoding/json"
	"reflect"
	"testing"

	"github.com/google/uuid"
)

func TestPostgresCreationImageOptions(t *testing.T) {
	h := newIntegrationChat(t)
	threadID, messageID := uuid.NewString(), uuid.NewString()
	withWatermark, withoutWatermark := true, false
	firstOptions := ImageGenerationOptions{AspectRatio: "16:9", Resolution: "1K", Watermark: &withoutWatermark}
	payload, _ := json.Marshal(MessageCommandPayload{Content: "draw a dog", Type: stringPointer("creation"), ImageOptions: &firstOptions})
	command := ClientCommand{Type: CommandThreadStart, RequestID: uuid.NewString(), ThreadID: threadID, MessageID: messageID, Payload: payload}
	first := h.command(command)
	h.waitTerminal(first, RunStatusCompleted)
	snapshot := h.snapshot(threadID)
	if len(snapshot.Runs) != 1 || !reflect.DeepEqual(snapshot.Runs[0].ImageOptions, &firstOptions) {
		t.Fatal("first run options did not survive persistence and snapshot")
	}
	request := <-h.requests
	if !reflect.DeepEqual(request.ImageOptions, &firstOptions) {
		t.Fatal("options were lost before Agent request")
	}
	command.RequestID = uuid.NewString()
	if duplicate := h.command(command); duplicate.RunID != first.RunID {
		t.Fatal("same watermark value was not idempotent after JSON decoding")
	}
	// 只修改水印也必须产生幂等冲突，不能被当成原请求。
	conflicting := firstOptions
	conflicting.Watermark = &withWatermark
	command.Payload, _ = json.Marshal(MessageCommandPayload{Content: "draw a dog", Type: stringPointer("creation"), ImageOptions: &conflicting})
	command.RequestID = uuid.NewString()
	if err := h.socket.WriteJSON(command); err != nil {
		t.Fatal(err)
	}
	rejected := h.readUntil(func(frame integrationFrame) bool { return frame.Type == "ack" && frame.RequestID == command.RequestID })
	if rejected.OK || rejected.Error == nil {
		t.Fatal("changed options were accepted as the same request")
	}
	changed := ImageGenerationOptions{AspectRatio: "9:16", Resolution: "2K", Watermark: &withWatermark}
	secondPayload, _ := json.Marshal(MessageCommandPayload{Content: "make it red", ImageOptions: &changed})
	second := h.command(ClientCommand{Type: CommandMessageSend, RequestID: uuid.NewString(), ThreadID: threadID, MessageID: uuid.NewString(), Payload: secondPayload})
	h.waitTerminal(second, RunStatusCompleted)
	snapshot = h.snapshot(threadID)
	if len(snapshot.Runs) != 2 || !reflect.DeepEqual(snapshot.Runs[0].ImageOptions, &firstOptions) || !reflect.DeepEqual(snapshot.Runs[1].ImageOptions, &changed) {
		t.Fatal("follow-up changed history or lost its own options")
	}
	request = <-h.requests
	if !reflect.DeepEqual(request.ImageOptions, &changed) {
		t.Fatal("follow-up options were not forwarded")
	}
}

func TestSameImageOptionsWatermark(t *testing.T) {
	withWatermark, withoutWatermark, anotherFalse := true, false, false
	legacy := ImageGenerationOptions{AspectRatio: "auto", Resolution: "2K"}
	enabled, disabled, disabledCopy := legacy, legacy, legacy
	enabled.Watermark, disabled.Watermark, disabledCopy.Watermark = &withWatermark, &withoutWatermark, &anotherFalse
	if !sameImageOptions(&legacy, &enabled) || sameImageOptions(&legacy, &disabled) || !sameImageOptions(&disabled, &disabledCopy) {
		t.Fatal("watermark comparison confused default, false or pointer identity")
	}
}
