import { useEffect, useRef } from 'react';
import { Navigate, useParams } from 'react-router-dom';

import { createChatDetailPath } from '@/app/routePaths';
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
  const bottom = useRef<HTMLDivElement>(null);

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

  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [messages]);

  if (loadState?.status === 'ready' && thread && thread.type !== 'creation') {
    return <Navigate to={createChatDetailPath(threadId)} replace />;
  }

  return (
    <section className='creation-page creation-detail' aria-label='创作会话'>
      <header className='creation-header'><h1>{thread?.title || '创作会话'}</h1></header>
      <div className='creation-records' role='log' aria-label='创作记录'>
        {!user ? <p>请先登录以查看创作会话。</p> : loadState?.status === 'error' ? (
          <div role='alert'><p>{loadState.message}</p>
            <button type='button' onClick={() => { void synchronizeThread(threadId); }}>重试加载</button>
          </div>
        ) : loadState?.status !== 'ready' ? <p role='status'>正在加载创作记录…</p> : messages.map((message) => {
          const options = runs.find((run) => run.inputMessageId === message.id)?.imageOptions;
          return (
            <article className='creation-record' key={message.id}>
              <span className='creation-record-role'>{message.role === 'user' ? '你的描述' : '生成结果'}</span>
              {options && <span className='creation-record-role'> · {options.aspectRatio === 'auto' ? '智能比例' : options.aspectRatio} · {options.resolution}</span>}
              {message.content && (message.role === 'assistant'
                ? <CreationMessageContent content={message.content} threadId={threadId} />
                : <p>{message.content}</p>)}
              {message.status === 'sending' && <p role='status'>正在发送…</p>}
              {message.status === 'streaming' && <p role='status'>正在生成…</p>}
              {message.status === 'failed' && <p role='alert'>{message.error?.message || '本次生成失败'}</p>}
              {message.status === 'cancelled' && <p>已停止生成</p>}
            </article>
          );
        })}
        <div ref={bottom} />
      </div>
      <div className='creation-detail-dock'>
        {loadState?.status === 'ready' && <CreationComposer key={`${sessionVersion}-${threadId}`} threadId={threadId} initialOptions={runs.at(-1)?.imageOptions} />}
      </div>
    </section>
  );
}
