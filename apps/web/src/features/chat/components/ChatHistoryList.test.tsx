import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useIMStore } from '@/store/im-store';

import { ChatHistoryList } from './ChatHistoryList';

vi.mock('@/store/im-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/store/im-store')>();
  return { useIMStore: Object.assign(
    (selector: (state: ReturnType<typeof actual.useIMStore.getState>) => unknown) => selector(actual.useIMStore.getState()),
    actual.useIMStore,
  ) };
});

beforeEach(() => useIMStore.getState().reset());

describe('sidebar history groups', () => {
  it('shows five of each type, while recent includes all and links use the correct page', () => {
    useIMStore.getState().setThreads([
      ...Array.from({ length: 7 }, (_, index) => ({
        id: `chat-${index}`, title: `Chat ${index}`, createdAt: 1, updatedAt: 100 - index,
        ...(index === 0 ? { type: null } : {}),
      })),
      ...Array.from({ length: 8 }, (_, index) => ({
        id: `creation-${index}`, title: `Creation ${index}`, type: 'creation' as const,
        createdAt: 1, updatedAt: 200 - index,
      })),
    ]);
    const html = renderToStaticMarkup(<MemoryRouter><ChatHistoryList onNavigate={() => {}} /></MemoryRouter>);
    // 分类五条 + 最近全部；空类型和未标记的旧会话均使用普通聊天路径。
    expect(html.match(/href="\/chat\//g)).toHaveLength(12);
    expect(html.match(/href="\/creation\//g)).toHaveLength(13);
    expect(html.match(/href="\/chat\/chat-0"/g)).toHaveLength(2);
    expect(html.match(/href="\/chat\/chat-6"/g)).toHaveLength(1);
    expect(html.match(/href="\/creation\/creation-7"/g)).toHaveLength(1);
    expect(html.match(/展开显示/g)).toHaveLength(2);
    expect(html.match(/aria-expanded="true"/g)).toHaveLength(3);
  });
});
