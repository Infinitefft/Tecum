import { ArrowUp, Image } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';

import { createCreationDetailPath } from '@/app/routePaths';
import { selectIsChatBusy } from '@/features/chat/model/chatSelectors';
import { getIMService } from '@/service/im';
import type { ImageGenerationOptions } from '@/service/im/protocol';
import { useAuthStore } from '@/store/auth-store';
import { useIMStore } from '@/store/im-store';

export function CreationComposer({ threadId, initialOptions }: { threadId?: string; initialOptions?: ImageGenerationOptions }) {
  const navigate = useNavigate();
  const sessionVersion = useAuthStore((state) => state.sessionVersion);
  const user = useAuthStore((state) => state.user);
  const connected = useIMStore((state) => state.connection.status === 'connected');
  const ready = useIMStore((state) => !threadId || state.detailLoadStateByThread[threadId]?.status === 'ready');
  const busy = useIMStore((state) => threadId ? selectIsChatBusy(state, threadId) : false);
  const [prompt, setPrompt] = useState('');
  const [imageOptions, setImageOptions] = useState<ImageGenerationOptions>(initialOptions ?? { aspectRatio: 'auto', resolution: '2K' });
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const locked = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  function isCurrent() {
    return mounted.current && useAuthStore.getState().sessionVersion === sessionVersion;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = prompt.trim();
    if (!content || locked.current || !isCurrent()) return;
    if (!user) {
      setError('请先登录，再开始创作');
      return;
    }
    if (!connected || !ready || busy) return;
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

  const canSubmit = Boolean(prompt.trim()) && !sending && (!user || (connected && ready && !busy));
  return (
    <form className='creation-composer' onSubmit={(event) => { void submit(event); }}>
      <label className='sr-only' htmlFor='creation-prompt'>描述你想创作的图片</label>
      <textarea id='creation-prompt' value={prompt} rows={4} disabled={sending}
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
          <span className='creation-mode'><Image size={17} aria-hidden='true' />图片生成</span>
          <button className='creation-parameter' type='button' disabled>Seedream</button>
          <label className='creation-ratio'>
            <span className='sr-only'>图片比例</span>
            <select value={imageOptions.aspectRatio} disabled={sending || busy}
              onChange={(event) => setImageOptions({ ...imageOptions, aspectRatio: event.target.value as ImageGenerationOptions['aspectRatio'] })}>
              <option value='auto'>智能比例</option>
              {['1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3', '21:9'].map((ratio) => <option key={ratio} value={ratio}>{ratio}</option>)}
            </select>
          </label>
          <label className='creation-ratio'>
            <span className='sr-only'>图片分辨率</span>
            <select value={imageOptions.resolution} disabled={sending || busy}
              onChange={(event) => setImageOptions({ ...imageOptions, resolution: event.target.value as ImageGenerationOptions['resolution'] })}>
              {['1K', '1.5K', '2K'].map((resolution) => <option key={resolution} value={resolution}>{resolution}</option>)}
            </select>
          </label>
        </div>
        <button className='creation-send' type='submit' disabled={!canSubmit} aria-label='发送创作描述'>
          <ArrowUp size={21} aria-hidden='true' />
        </button>
      </div>
      {error && <p id='creation-submit-error' className='creation-notice' role='alert'>{error}</p>}
      {user && !connected && <p className='creation-notice' role='status'>正在连接，请稍候…</p>}
    </form>
  );
}
