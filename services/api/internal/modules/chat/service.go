// 负责处理 Chat 创建、查询、消息提交和资源归属等业务规则。
package chat

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Infinitefft/Eterion/services/api/internal/generativeui"
	"github.com/Infinitefft/Eterion/services/api/internal/modules/templates"
	"github.com/google/uuid"
)

const (
	defaultChatTitle  = "新对话"
	maxChatTitleRunes = 120
)

type Service struct {
	repository Repository
	now        func() time.Time
	imageStore ImageDeleter
}

type ImageDeleter interface {
	Delete(context.Context, string) error
}

func (s *Service) StartChat(
	ctx context.Context,
	userID uuid.UUID,
	chatID uuid.UUID,
	messageID uuid.UUID,
	idempotencyKey string,
	modelID string,
	title *string,
	content string,
	format TextFormat,
	chatType *string,
	imageOptions *ImageGenerationOptions,
) (*SubmitRecord, error) {
	if err := validateImageOptions(imageOptions); err != nil {
		return nil, err
	}
	if imageOptions != nil && chatType == nil {
		return nil, invalidEnvelope("普通聊天不能携带生图参数")
	}
	if chatType != nil && *chatType != "creation" {
		return nil, invalidEnvelope("不支持的会话类型")
	}
	normalizedTitle := ""
	if title != nil {
		normalizedTitle = strings.TrimSpace(*title)
	}
	if normalizedTitle == "" {
		normalizedTitle = firstRunes(content, 30)
	}
	if utf8.RuneCountInString(normalizedTitle) > maxChatTitleRunes {
		return nil, newBusinessError(
			ErrorInvalidEnvelope,
			"Chat 标题不能超过 120 个字符",
			false,
			http.StatusBadRequest,
		)
	}

	record, err := s.repository.StartChat(
		ctx,
		userID,
		chatID,
		messageID,
		idempotencyKey,
		modelID,
		normalizedTitle,
		content,
		format,
		s.now(),
		chatType,
		imageOptions,
	)
	return record, s.mapSubmitError(err)
}

func NewService(repository Repository, imageStore ...ImageDeleter) *Service {
	service := &Service{
		repository: repository,
		now: func() time.Time {
			return time.Now().UTC()
		},
	}
	if len(imageStore) > 0 {
		service.imageStore = imageStore[0]
	}
	return service
}

func (s *Service) CreateChat(
	ctx context.Context,
	userID uuid.UUID,
	request CreateChatRequest,
) (*ChatResponse, error) {
	if request.Type != nil && *request.Type != "creation" {
		return nil, invalidEnvelope("不支持的会话类型")
	}
	title := strings.TrimSpace(request.Title)
	if title == "" {
		title = defaultChatTitle
	}
	if utf8.RuneCountInString(title) > maxChatTitleRunes {
		return nil, newBusinessError(
			ErrorInvalidEnvelope,
			"Chat 标题不能超过 120 个字符",
			false,
			http.StatusBadRequest,
		)
	}

	now := s.now()
	chat := &Chat{
		Type:      request.Type,
		ID:        uuid.New(),
		UserID:    userID,
		Title:     title,
		CreatedAt: now,
		UpdatedAt: now,
	}
	if err := s.repository.CreateChat(ctx, chat); err != nil {
		return nil, err
	}

	result := chatResponse(*chat)
	return &result, nil
}

func (s *Service) ListChats(
	ctx context.Context,
	userID uuid.UUID,
) ([]ChatResponse, error) {
	chats, err := s.repository.ListChats(ctx, userID)
	if err != nil {
		return nil, err
	}

	result := make([]ChatResponse, 0, len(chats))
	for _, chat := range chats {
		result = append(result, chatResponse(chat))
	}
	return result, nil
}

func (s *Service) UpdateChat(
	ctx context.Context,
	userID uuid.UUID,
	chatID uuid.UUID,
	request UpdateChatRequest,
) (*ChatResponse, int64, error) {
	title := strings.TrimSpace(request.Title)
	if title == "" {
		return nil, 0, newBusinessError(
			ErrorInvalidEnvelope,
			"Chat 标题不能为空",
			false,
			http.StatusBadRequest,
		)
	}
	if utf8.RuneCountInString(title) > maxChatTitleRunes {
		return nil, 0, newBusinessError(
			ErrorInvalidEnvelope,
			"Chat 标题不能超过 120 个字符",
			false,
			http.StatusBadRequest,
		)
	}

	chat, err := s.repository.UpdateChatTitle(
		ctx,
		userID,
		chatID,
		title,
		s.now(),
	)
	if errors.Is(err, ErrRepositoryChatNotFound) {
		return nil, 0, newBusinessError(
			ErrorChatNotFound,
			"Chat 不存在或无权访问",
			false,
			http.StatusNotFound,
		)
	}
	if err != nil {
		return nil, 0, err
	}

	result := chatResponse(*chat)
	return &result, chat.LastSeq, nil
}

func (s *Service) deleteImageObject(ctx context.Context, key string) error {
	// 导入的个人作品仅引用公共模板，删除作品或会话时保留原图。
	if strings.HasPrefix(key, templates.ObjectPrefix) {
		return nil
	}
	return s.imageStore.Delete(ctx, key)
}

func (s *Service) DeleteChat(
	ctx context.Context,
	userID uuid.UUID,
	chatID uuid.UUID,
) error {
	err := s.repository.DeleteChat(ctx, userID, chatID, func(ctx context.Context, keys []string) error {
		if len(keys) == 0 {
			return nil
		}
		if s.imageStore == nil {
			return newBusinessError("IMAGE_STORAGE_UNAVAILABLE", "图片存储尚未配置，暂时无法删除此会话", true, http.StatusServiceUnavailable)
		}
		cleanupContext, cancel := context.WithTimeout(ctx, 8*time.Second)
		defer cancel()
		// OSS 不参与数据库事务。失败保留记录；重试时重复删除已清理的对象是安全的。
		for _, key := range keys {
			if err := s.deleteImageObject(cleanupContext, key); err != nil {
				return newBusinessError("IMAGE_CLEANUP_FAILED", "图片清理未完成，会话记录已保留，请重试删除", true, http.StatusBadGateway)
			}
		}
		return nil
	})
	switch {
	case errors.Is(err, ErrRepositoryChatNotFound):
		return newBusinessError(
			ErrorChatNotFound,
			"Chat 不存在或无权访问",
			false,
			http.StatusNotFound,
		)
	case errors.Is(err, ErrRepositoryRunActive):
		return newBusinessError(
			ErrorRunActive,
			"Agent 正在回答，请等待完成或停止生成后再删除会话",
			true,
			http.StatusConflict,
		)
	case err != nil:
		return err
	default:
		return nil
	}
}

func (s *Service) RequireChat(
	ctx context.Context,
	userID uuid.UUID,
	chatID uuid.UUID,
) (*Chat, error) {
	chat, err := s.repository.FindChatOwned(ctx, userID, chatID)
	if errors.Is(err, ErrRepositoryChatNotFound) {
		return nil, newBusinessError(
			ErrorChatNotFound,
			"Chat 不存在或无权访问",
			false,
			http.StatusNotFound,
		)
	}
	return chat, err
}

// 先检查会话归属，再读取消息中服务端保存的卡片，不采信客户端提供的卡片结构。
func (s *Service) RequireUIBlock(ctx context.Context, userID, chatID, messageID uuid.UUID, blockID string) (*generativeui.UIBlock, error) {
	if _, err := s.RequireChat(ctx, userID, chatID); err != nil {
		return nil, err
	}
	message, err := s.repository.FindMessageInChat(ctx, chatID, messageID)
	if errors.Is(err, ErrRepositoryMessageNotFound) {
		return nil, invalidEnvelope("消息不存在或不属于当前会话")
	}
	if err != nil {
		return nil, err
	}
	if message.Role != MessageRoleAssistant {
		return nil, invalidEnvelope("只能更新 Assistant 消息中的 UI 状态")
	}
	if len(message.Parts) == 0 {
		return nil, invalidEnvelope("消息中不存在对应的 UIBlock")
	}
	var parts []generativeui.Part
	if err := json.Unmarshal(message.Parts, &parts); err != nil {
		return nil, fmt.Errorf("decode message UI parts: %w", err)
	}
	for _, part := range parts {
		if part.Type == generativeui.PartTypeUI && part.Block != nil && part.ID == blockID {
			return part.Block, nil
		}
	}
	return nil, invalidEnvelope("消息中不存在对应的 UIBlock")
}

// 归属检查和状态合法性确认后，再调用数据库层原子保存。
func (s *Service) UpdateUIState(ctx context.Context, userID, chatID, messageID uuid.UUID, blockID, key string, value any) error {
	block, err := s.RequireUIBlock(ctx, userID, chatID, messageID, blockID)
	if err != nil {
		return err
	}
	if err := generativeui.ValidateStateUpdate(block, key, value); err != nil {
		return invalidEnvelope(err.Error())
	}
	return s.repository.SaveUIBlockState(ctx, messageID, blockID, block.InitialState, key, value, s.now())
}

func (s *Service) Snapshot(
	ctx context.Context,
	userID uuid.UUID,
	chatID uuid.UUID,
) (*SnapshotResponse, error) {
	chat, messages, runs, blocks, err := s.repository.Snapshot(
		ctx,
		userID,
		chatID,
	)
	if errors.Is(err, ErrRepositoryChatNotFound) {
		return nil, newBusinessError(
			ErrorChatNotFound,
			"Chat 不存在或无权访问",
			false,
			http.StatusNotFound,
		)
	}
	if err != nil {
		return nil, err
	}

	runsByID := make(map[uuid.UUID]Run, len(runs))
	for _, run := range runs {
		runsByID[run.ID] = run
	}

	messageResponses := make([]SnapshotMessage, 0, len(messages))
	for _, message := range messages {
		// The pending output row is an internal reservation. It becomes a
		// frontend MessageState only after message.started.
		if message.Status == MessageStatusPending {
			continue
		}
		var messageError *ProtocolError
		if message.Status == MessageStatusFailed && message.RunID != nil {
			messageError = protocolRunError(runsByID[*message.RunID])
		}
		messageResponses = append(messageResponses, snapshotMessage(message, messageError))
	}

	runResponses := make([]SnapshotRun, 0, len(runs))
	for _, run := range runs {
		runResponses = append(runResponses, snapshotRun(run))
	}

	blockResponses := make([]any, 0, len(blocks))
	for _, block := range blocks {
		mapped, err := snapshotBlock(block)
		if err != nil {
			return nil, err
		}
		blockResponses = append(blockResponses, mapped)
	}

	return &SnapshotResponse{
		Thread: SnapshotThread{
			Type:      chat.Type,
			ID:        chat.ID.String(),
			Title:     chat.Title,
			CreatedAt: chat.CreatedAt.UnixMilli(),
			UpdatedAt: chat.UpdatedAt.UnixMilli(),
		},
		Messages:  messageResponses,
		Runs:      runResponses,
		Blocks:    blockResponses,
		LastSeqID: chat.LastSeq,
	}, nil
}

func (s *Service) Submit(
	ctx context.Context,
	userID uuid.UUID,
	chatID uuid.UUID,
	messageID uuid.UUID,
	idempotencyKey string,
	modelID string,
	content string,
	format TextFormat,
	imageOptions *ImageGenerationOptions,
) (*SubmitRecord, error) {
	if err := validateImageOptions(imageOptions); err != nil {
		return nil, err
	}
	record, err := s.repository.Submit(
		ctx,
		userID,
		chatID,
		messageID,
		idempotencyKey,
		modelID,
		content,
		format,
		s.now(),
		imageOptions,
	)
	return record, s.mapSubmitError(err)
}

func (s *Service) mapSubmitError(err error) error {
	switch {
	case errors.Is(err, ErrRepositoryImageOptionsNotAllowed):
		return invalidEnvelope("普通聊天不能携带生图参数")
	case errors.Is(err, ErrRepositoryChatNotFound):
		return newBusinessError(
			ErrorChatNotFound,
			"Chat 不存在或无权访问",
			false,
			http.StatusNotFound,
		)
	case errors.Is(err, ErrRepositoryRunActive):
		return newBusinessError(
			ErrorRunActive,
			"当前 Chat 已有正在执行的任务",
			false,
			http.StatusConflict,
		)
	case errors.Is(err, ErrRepositoryIdempotencyConflict):
		return newBusinessError(
			ErrorInvalidEnvelope,
			"幂等键与原始请求不匹配",
			false,
			http.StatusConflict,
		)
	case errors.Is(err, ErrRepositoryChatAlreadyExists):
		return newBusinessError(
			ErrorInvalidEnvelope,
			"Chat ID 已被使用",
			false,
			http.StatusConflict,
		)
	case errors.Is(err, ErrRepositoryMessageIDConflict):
		return newBusinessError(
			ErrorInvalidEnvelope,
			"Message ID 已被使用",
			false,
			http.StatusConflict,
		)
	case err != nil:
		return err
	default:
		return nil
	}
}

func (s *Service) FindRun(
	ctx context.Context,
	userID uuid.UUID,
	chatID uuid.UUID,
	runID uuid.UUID,
) (*Run, error) {
	run, err := s.repository.FindRunOwned(
		ctx,
		userID,
		chatID,
		runID,
	)
	if errors.Is(err, ErrRepositoryRunNotFound) {
		return nil, newBusinessError(
			ErrorRunNotFound,
			"Run 不存在或无权访问",
			false,
			http.StatusNotFound,
		)
	}
	return run, err
}

func chatResponse(chat Chat) ChatResponse {
	return ChatResponse{
		Type:      chat.Type,
		ID:        chat.ID.String(),
		Title:     chat.Title,
		CreatedAt: chat.CreatedAt,
		UpdatedAt: chat.UpdatedAt,
	}
}

func firstRunes(value string, limit int) string {
	runes := []rune(value)
	if len(runes) <= limit {
		return value
	}
	return string(runes[:limit])
}

func validateImageOptions(options *ImageGenerationOptions) error {
	if options == nil {
		return nil
	}
	switch options.AspectRatio {
	case "auto", "1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3", "21:9":
	default:
		return invalidEnvelope("不支持的图片比例")
	}
	switch options.Resolution {
	case "1K", "1.5K", "2K":
	default:
		return invalidEnvelope("不支持的图片分辨率")
	}
	return nil
}
