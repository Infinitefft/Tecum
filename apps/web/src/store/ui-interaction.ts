import type { UIState } from '@/features/generative-ui/types/ui-block';
import type { MessageState } from '@/service/im/types';

export interface UIInteractionState {
  values: UIState;
  touched: Record<string, boolean>;
  submitError: string | null;
}

export type UIInteractions = Record<string, Record<string, UIInteractionState>>;

// 结构快照可替换，用户状态按消息和块身份保留；消失的块随权威结构清理。
export function reconcileUIInteractions(
  messages: MessageState[],
  previous: UIInteractions = {},
): UIInteractions {
  return Object.fromEntries(messages.flatMap((message) => {
    const previousBlocks = Object.hasOwn(previous, message.id) ? previous[message.id] : {};
    const blocks = (message.parts ?? []).flatMap((part) => {
      if (part.type !== 'ui') {
        return [];
      }
      const existing = Object.hasOwn(previousBlocks, part.id) ? previousBlocks[part.id] : undefined;
      // 页面已有交互时保留原对象，避免迟到的快照覆盖用户刚做的修改。
      if (existing) return [[part.id, existing]];
      const values = { ...part.block.initialState };
      const saved = message.uiStates?.[part.id];
      if (saved) {
        for (const [key, initial] of Object.entries(part.block.initialState)) {
          if (!Object.hasOwn(saved, key)) continue;
          const value = saved[key];
          if (typeof value === typeof initial && (typeof value !== 'number' || Number.isFinite(value))) {
            values[key] = value;
          }
        }
      }
      return [[part.id, { values, touched: {}, submitError: null }]];
    });
    return blocks.length ? [[message.id, Object.fromEntries(blocks)]] : [];
  }));
}
