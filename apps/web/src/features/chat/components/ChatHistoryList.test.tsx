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

describe('sidebar history filter', () => {
  it('shows a skeleton while the first request is pending and keeps existing threads during refresh', () => {
    const render = () => renderToStaticMarkup(<MemoryRouter><ChatHistoryList onNavigate={() => {}} /></MemoryRouter>);
    const initial = render();
    expect(initial).toContain('aria-label="正在加载会话"');
    expect(initial).not.toContain('暂无会话');
    useIMStore.getState().setThreadListLoadState({ status: 'loading' });
    expect(render()).toContain('（全部）');
    expect(render()).toContain('aria-label="筛选会话类型"');
    expect(render()).toContain('aria-label="正在加载会话"');
    expect(render()).not.toContain('暂无会话');

    useIMStore.getState().setThreads([{ id: 'existing', title: '已有会话', createdAt: 1, updatedAt: 1 }]);
    useIMStore.getState().setThreadListLoadState({ status: 'loading' });
    expect(render()).toContain('已有会话');
    expect(render()).not.toContain('aria-label="正在加载会话"');

    useIMStore.getState().setThreads([]);
    expect(render()).toContain('暂无会话');
    expect(render()).not.toContain('aria-label="正在加载会话"');
    useIMStore.getState().setThreadListLoadState({ status: 'error', message: '网络请求失败' });
    expect(render()).toContain('网络请求失败');
    expect(render()).not.toContain('aria-label="正在加载会话"');
  });

  it('defaults to all threads without duplicate groups and links to the correct page', () => {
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
    // 空类型和未标记的旧会话均使用普通聊天路径；每条会话只出现一次。
    expect(html.match(/href="\/chat\//g)).toHaveLength(7);
    expect(html.match(/href="\/creation\//g)).toHaveLength(8);
    expect(html.match(/href="\/chat\/chat-0"/g)).toHaveLength(1);
    expect(html.match(/href="\/chat\/chat-6"/g)).toHaveLength(1);
    expect(html.match(/href="\/creation\/creation-7"/g)).toHaveLength(1);
    expect(html).not.toContain('展开显示');
    expect(html).toContain('（全部）');
    expect(html).toContain('aria-label="筛选会话类型"');
    expect(html.match(/aria-expanded="true"/g)).toHaveLength(1);
  });
});
