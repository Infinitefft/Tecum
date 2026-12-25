import { ArrowUp } from 'lucide-react';
import { useEffect, useImperativeHandle, useRef, useState, type FormEvent, type Ref } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';

import type { CreationMode } from '@/api/creation';
import { createCreationDetailPath } from '@/app/routePaths';
import imageGenerationIcon from '@/assets/icons/image-generation.svg';
import videoGenerationIcon from '@/assets/icons/video-generation.svg';
import { selectIsChatBusy } from '@/features/chat/model/chatSelectors';
import { getIMService } from '@/service/im';
import type { ImageGenerationOptions } from '@/service/im/protocol';
import { useAuthStore } from '@/store/auth-store';
import { useIMStore } from '@/store/im-store';

import { ComposerDecoration } from './ComposerDecoration/ComposerDecoration';
import './CreationComposer.less';
import { CreationParameters } from './CreationParameters';
import { CreationSelector } from './CreationSelector';
import { useCreationModels } from './useCreationModels';

const modes = [
  { id: 'image', name: '图片生成', icon_url: imageGenerationIcon },
  { id: 'video', name: '视频生成', icon_url: videoGenerationIcon },
] as const;

export type CreationComposerHandle = { fillPrompt: (text: string) => void };

export function CreationComposer({ threadId, initialOptions, initialMode = 'image', ref }: {
  initialMode?: CreationMode;
  threadId?: string;
  initialOptions?: ImageGenerationOptions;
  ref?: Ref<CreationComposerHandle>;
}) {
  const containerRef = useRef<HTMLFormElement>(null);
  const navigate = useNavigate();
  const requestAuth = useOutletContext<() => void>();
  const sessionVersion = useAuthStore((state) => state.sessionVersion);
  const user = useAuthStore((state) => state.user);
  const connected = useIMStore((state) => state.connection.status === 'connected');
  const ready = useIMStore((state) => !threadId || state.detailLoadStateByThread[threadId]?.status === 'ready');
  const busy = useIMStore((state) => threadId ? selectIsChatBusy(state, threadId) : false);
  const [prompt, setPrompt] = useState('');
  const content = prompt.trim();
  const hasText = content.length > 0;
  const { query, mode, setMode, model, models, value, update, imageOptions } =
    useCreationModels(Boolean(user), sessionVersion, initialMode, initialOptions);
  const preview = mode === 'video' || model?.available === false;
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const locked = useRef(false);
  const mounted = useRef(true);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => ({
    fillPrompt(text) {
      setPrompt(text);
      setError(null);
      inputRef.current?.focus();
    },
  }), []);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  function isCurrent() {
    return mounted.current && useAuthStore.getState().sessionVersion === sessionVersion;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasText || locked.current || !isCurrent()) return;
    if (!user) {
      requestAuth();
      return;
    }
    if (!imageOptions || !connected || !ready || busy) return;
    locked.current = true;
    setSending(true);
    setError(null);
    let sent: { threadId: string; messageId: string } | null = null;

    function accepted(id: string) {
      if (!isCurrent()) return;
      setPrompt('');
      if (!threadId) void navigate(createCreationDetailPath(id));
    }

    try {
      const service = getIMService();
      const dispatch = threadId
        ? service.sendMessage({ threadId, content, imageOptions })
        : service.startThread({ content, type: 'creation', imageOptions });
      sent = dispatch.command;
      useIMStore.getState().addSendingMessage(sent.threadId, sent.messageId, content);
      const ack = await dispatch.ack;
      if (!ack.ok) throw new Error(ack.error.message);
      accepted(sent.threadId);
    } catch (failure) {
      if (useAuthStore.getState().sessionVersion !== sessionVersion) return;
      const store = useIMStore.getState();
      const message = sent && store.detailsByThread[sent.threadId]?.messages.find((item) => item.id === sent?.messageId);
      // 服务端事实事件可能先于 ACK 到达，ACK 超时不能否定已接受的消息。
      if (sent && message?.status === 'completed') {
        accepted(sent.threadId);
        return;
      }
      const messageText = failure instanceof Error ? failure.message : '发送失败，请稍后重试';
      if (sent && message?.status === 'sending') {
        store.failSendingMessage(sent.threadId, sent.messageId, { code: 'CLIENT_SEND_FAILED', message: messageText });
      }
      if (isCurrent()) setError(messageText);
    } finally {
      locked.current = false;
      if (isCurrent()) setSending(false);
    }
  }

  const canSubmit = hasText && !sending && !preview && (!user || (imageOptions && connected && ready && !busy));
  return (
    <form ref={containerRef} className='creation-composer' onSubmit={(event) => { void submit(event); }}>
      <ComposerDecoration hasText={hasText} playIntro={!threadId} containerRef={containerRef} />
      <label className='sr-only' htmlFor='creation-prompt'>描述你想创作的画面</label>
      <textarea ref={inputRef} id='creation-prompt' value={prompt} rows={3} disabled={sending}
        placeholder='描述你想创作的画面，试着说说主体、场景和风格…'
        aria-describedby={error ? 'creation-submit-error' : undefined}
        onChange={(event) => { setPrompt(event.target.value); setError(null); }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            if (canSubmit) event.currentTarget.form?.requestSubmit();
          }
        }} />
      <div className='creation-composer-toolbar'>
        <div className='creation-parameters'>
          <CreationSelector label='创作类型' choices={[...modes]} selected={mode === 'image' ? modes[0] : modes[1]}
            disabled={sending || busy} onSelect={choice => { setMode(choice.id); setError(null); }} />
          {model ? <>
            <CreationSelector label='创作模型' choices={models} selected={model} disabled={sending || busy}
              onSelect={choice => { update({ ...value, modelId: choice.id }); setError(null); }} />
            {value.resolution && <div className='creation-parameter-controls'>
              <CreationParameters key={model.id} capabilities={model.capabilities}
                value={value} onChange={update} disabled={sending || busy} />
            </div>}
            {preview && <small className='creation-preview'>仅预览 · 暂未开放生成</small>}
          </> : <button type='button' className='creation-parameter-trigger'
            disabled={!!user && query.isPending}
            onClick={() => user ? void query.refetch() : requestAuth()}>
            {!user ? '登录后选择模型' : query.isError ? '加载失败，点击重试' : query.isPending ? '加载中…' : '暂无模型，点击刷新'}
          </button>}
        </div>
        <button title={preview ? '该模型仅供预览，暂未开放生成' : undefined} className='creation-send' type='submit' disabled={!canSubmit} aria-label='发送创作描述'>
          <ArrowUp size={21} strokeWidth={1.8} aria-hidden='true' />
        </button>
      </div>
      {error && <p id='creation-submit-error' className='creation-notice' role='alert'>{error}</p>}
    </form>
  );
}
