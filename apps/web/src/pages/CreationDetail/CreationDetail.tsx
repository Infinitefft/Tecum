import { useEffect, useLayoutEffect, useRef } from 'react';
import { Navigate, useParams } from 'react-router-dom';

import { createChatDetailPath } from '@/app/routePaths';
import { CreationDetailSkeleton } from '@/components/Skelecton/ConversationSkeleton';
import { CopyTextButton } from '@/components/CopyTextButton/CopyTextButton';
import { CreationComposer } from '@/features/creation/components/CreationComposer';
import { CreationMessageContent } from '@/features/creation/components/CreationMessageContent';
import { synchronizeThread } from '@/service/im';
import type { MessageState, RunState } from '@/service/im/types';
import { useAuthStore } from '@/store/auth-store';
import { useIMStore } from '@/store/im-store';

import '../Creation/Creation.less';

const EMPTY_MESSAGES: MessageState[] = [];
const EMPTY_RUNS: RunState[] = [];

export function CreationDetail() {
  const { threadId = '' } = useParams();
  const sessionVersion = useAuthStore((state) => state.sessionVersion);
  const user = useAuthStore((state) => state.user);
  const initialized = useIMStore((state) => ['ready', 'error'].includes(state.threadListLoadState.status));
  const thread = useIMStore((state) => state.threads.find((item) => item.id === threadId));
  const messages = useIMStore((state) => state.detailsByThread[threadId]?.messages ?? EMPTY_MESSAGES);
  const runs = useIMStore((state) => state.detailsByThread[threadId]?.runs ?? EMPTY_RUNS);
  const loadState = useIMStore((state) => state.detailLoadStateByThread[threadId]);
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const followsBottomRef = useRef(true);

  useEffect(() => {
    if (!user || !initialized) return;
    const store = useIMStore.getState();
    store.setActiveThread(threadId);
    if (store.detailLoadStateByThread[threadId]?.status !== 'ready') void synchronizeThread(threadId);
    return () => {
      if (useAuthStore.getState().sessionVersion === sessionVersion && useIMStore.getState().activeThreadId === threadId) {
        useIMStore.getState().setActiveThread(null);
      }
    };
  }, [threadId, user, initialized, sessionVersion]);

  useEffect(() => {
    if (user && loadState?.status === 'ready') useIMStore.getState().markThreadRead(threadId);
  }, [threadId, user, loadState?.status, messages]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    if (!viewport || !content || !user || loadState?.status !== 'ready') return;

    // 缓存切换和异步快照都在首次绘制前到底部；只操作记录视口，避免带动整个页面。
    followsBottomRef.current = true;
    viewport.scrollTop = viewport.scrollHeight;
    let frame: number | null = null;
    const observer = new ResizeObserver(() => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        // 图片从骨架屏切换后会改变内容高度，用户仍在底部时继续跟随。
        if (followsBottomRef.current) viewport.scrollTop = viewport.scrollHeight;
      });
    });
    observer.observe(viewport);
    observer.observe(content);
    return () => {
      observer.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [threadId, sessionVersion, user, loadState?.status]);

  if (loadState?.status === 'ready' && thread && thread.type !== 'creation') {
    return <Navigate to={createChatDetailPath(threadId)} replace />;
  }

  return (
    <section className='creation-page creation-detail' aria-label='创作会话'>
      <header className='creation-header'><h1>{thread?.title || '创作会话'}</h1></header>
      <div className='creation-records' ref={viewportRef} role='log' aria-label='创作记录'
        onScroll={(event) => {
          const viewport = event.currentTarget;
          followsBottomRef.current = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight <= 96;
        }}>
        <div ref={contentRef}>
        {!user ? <p>请先登录以查看创作会话。</p> : loadState?.status === 'error' ? (
          <div role='alert'><p>{loadState.message}</p>
            <button type='button' onClick={() => { void synchronizeThread(threadId); }}>重试加载</button>
          </div>
        ) : loadState?.status !== 'ready' && !messages.length ? <CreationDetailSkeleton /> : messages.filter((message) => message.role === 'user').map((message) => {
          // 按 Run 的消息身份配对，不依赖两条消息在数组中恰好相邻。
          const run = runs.find((item) => item.inputMessageId === message.id);
          const result = run && messages.find((item) => item.id === run.outputMessageId);
          const options = run?.imageOptions;
          const generating = message.status === 'sending' || ['pending', 'running', 'waiting_user'].includes(run?.status ?? '');
          const statuses = [message.status, run?.status, result?.status];
          const failed = statuses.includes('failed');
          const cancelled = statuses.includes('cancelled');
          const error = message.error ?? run?.error ?? result?.error;
          return (
            <article className='creation-round' key={message.id}>
              <div className='creation-prompt'>
                <p>{message.content}</p>
                <div className='creation-prompt-actions'>
                  <CopyTextButton text={message.content} label='复制提示词' />
                </div>
              </div>
              {options && <div className='creation-round-options'>{options.aspectRatio === 'auto' ? '智能比例' : options.aspectRatio} · {options.resolution} · {options.watermark === false ? '无水印' : '有水印'}</div>}
              <CreationMessageContent content={result?.content ?? ''} threadId={threadId} isGenerating={generating && !failed && !cancelled} />
              {failed && <p role='alert'>{error?.message || '本次生成失败'}</p>}
              {cancelled && <p>已停止生成</p>}
            </article>
          );
        })}
        </div>
      </div>
      <div className='creation-detail-dock'>
        {loadState?.status === 'ready' && <CreationComposer key={`${sessionVersion}-${threadId}`} threadId={threadId} initialOptions={runs.at(-1)?.imageOptions} />}
      </div>
    </section>
  );
}
