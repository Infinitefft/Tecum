package chat

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/Infinitefft/Eterion/services/api/internal/agent"
	"github.com/Infinitefft/Eterion/services/api/internal/generativeui"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

// 不受增量历史游标限制：旧卡片也可能在最近一次 Agent 快照之后被用户修改。
// 调用前已校验会话归属，消息边界防止本轮之后的卡片进入上下文。
func readUIBlockContext(ctx context.Context, db *gorm.DB, chatID uuid.UUID, anchor Message) ([]agent.UIBlockContext, error) {
	var rows []struct {
		MessageID   uuid.UUID
		BlockID     string
		StateValues json.RawMessage
		Parts       json.RawMessage
	}
	err := db.WithContext(ctx).Table("ui_block_states AS states").
		Select("states.message_id, states.block_id, states.state_values, messages.parts").
		Joins("JOIN messages ON messages.id = states.message_id").
		Where("messages.chat_id = ? AND messages.role = ? AND messages.status = ? AND (messages.created_at, messages.id) <= (?, ?)",
			chatID, MessageRoleAssistant, MessageStatusCompleted, anchor.CreatedAt, anchor.ID).
		Order("messages.created_at ASC, messages.id ASC, states.block_id ASC").Find(&rows).Error
	if err != nil {
		return nil, fmt.Errorf("load Agent UI block states: %w", err)
	}
	result := make([]agent.UIBlockContext, 0, len(rows))
	for _, row := range rows {
		var parts []generativeui.Part
		if err := json.Unmarshal(row.Parts, &parts); err != nil {
			return nil, fmt.Errorf("decode Agent UI parts: %w", err)
		}
		for _, part := range parts {
			if part.Type != generativeui.PartTypeUI || part.ID != row.BlockID || part.Block == nil {
				continue
			}
			tree, err := json.Marshal(part.Block.Tree)
			if err != nil {
				return nil, fmt.Errorf("encode Agent UI tree: %w", err)
			}
			result = append(result, agent.UIBlockContext{MessageID: row.MessageID, BlockID: row.BlockID, Values: row.StateValues, Tree: tree})
			break
		}
	}
	return result, nil
}

// 同时限定会话和消息，避免通过其他会话的 messageId 读取卡片。
func (r *GormRepository) FindMessageInChat(ctx context.Context, chatID, messageID uuid.UUID) (*Message, error) {
	var message Message
	err := r.db.WithContext(ctx).
		Select("id", "chat_id", "role", "parts").
		Where("id = ? AND chat_id = ?", messageID, chatID).
		First(&message).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, ErrRepositoryMessageNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("find message in chat: %w", err)
	}
	return &message, nil
}

// 调用方负责校验用户权限、UIBlock 及状态字段；这里仅负责原子保存。
func (r *GormRepository) SaveUIBlockState(
	ctx context.Context,
	messageID uuid.UUID,
	blockID string,
	initialState map[string]any,
	key string,
	value any,
	now time.Time,
) error {
	initialJSON, err := json.Marshal(initialState)
	if err != nil {
		return fmt.Errorf("encode UI initial state: %w", err)
	}
	patchJSON, err := json.Marshal(map[string]any{key: value})
	if err != nil {
		return fmt.Errorf("encode UI state update: %w", err)
	}

	// 首次插入使用初始状态加本次修改；冲突时只合并本次字段，避免覆盖其他交互。
	err = r.db.WithContext(ctx).Exec(`
        INSERT INTO ui_block_states (message_id, block_id, state_values, created_at, updated_at)
        VALUES (?, ?, ?::jsonb || ?::jsonb, ?, ?)
        ON CONFLICT (message_id, block_id) DO UPDATE
        SET state_values = ui_block_states.state_values || ?::jsonb,
            updated_at = EXCLUDED.updated_at
    `, messageID, blockID, string(initialJSON), string(patchJSON), now, now, string(patchJSON)).Error
	if err != nil {
		return fmt.Errorf("save UI block state: %w", err)
	}
	return nil
}
