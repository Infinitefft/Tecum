import { Download, Maximize2 } from 'lucide-react';
import { Fragment, useCallback, useEffect, useState, type ReactNode } from 'react';

import { apiClient } from '@/api/client';
import { AppTooltip } from '@/components/AppTooltip/AppTooltip';
import { ImagePreview } from '@/components/ImagePreview/ImagePreview';
import { ImageSkeleton } from '@/components/Skelecton/ImageSkeleton';

type CreationImageProps = {
  history?: boolean;
  src: string;
  original?: string;
  originalSize?: { width: number; height: number };
  placeholder?: ReactNode;
  onDelete?: () => void;
};

export function CreationImage({ src, original, originalSize, placeholder, onDelete, history }: CreationImageProps) {
  const loadOriginal = useCallback(async (signal: AbortSignal) => {
    const { data } = await apiClient.get<Blob>((original ?? src).slice(4), { responseType: 'blob', signal, timeout: 60_000 });
    return data;
  }, [original, src]);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let loadedUrl: string | undefined;
    void apiClient.get<Blob>(src.slice(4), { responseType: 'blob', signal: controller.signal, timeout: 60_000 }).then(async ({ data }) => {
      if (controller.signal.aborted) return;
      const nextUrl = URL.createObjectURL(data);
      loadedUrl = nextUrl;
      // 接口返回 Blob 后还需要解码图片，准备就绪再替换骨架屏，避免短暂空白。
      const image = new Image();
      image.src = nextUrl;
      await image.decode();
      controller.signal.throwIfAborted();
      setObjectUrl(nextUrl);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => { controller.abort(); if (loadedUrl) URL.revokeObjectURL(loadedUrl); };
  }, [src]);

  if (failed) return <div className='creation-image-placeholder' role='status'>图片暂时无法加载，请重新打开页面。</div>;
  if (!objectUrl) {
    return placeholder ?? <ImageSkeleton className='creation-image-loading' />;
  }
  const preview = (
    <ImagePreview src={objectUrl} originalSize={originalSize} loadOriginal={original && original !== src ? loadOriginal : undefined} alt='AI 创作图片' label='创作图片' onDelete={onDelete}>
      <button className='creation-image' type='button' aria-label={history ? '放大图片' : '查看创作图片'}>
        <img src={objectUrl} alt='AI 创作图片' onError={() => setFailed(true)} />
        {history && <span className="creation-history-action"><Maximize2 size={18} /></span>}
      </button>
    </ImagePreview>
  );
  if (!history) return preview;
  return <div className="creation-history-image">
    {preview}
    <AppTooltip label="下载图片" side="top">
      <a className="creation-history-action" href={objectUrl} download="创作图片" aria-label="下载图片">
        <Download size={18} />
      </a>
    </AppTooltip>
  </div>;
}

/** 只解析完整标记，不把模型内容当作 HTML；媒体请求严格限制在本会话。 */
export function CreationMessageContent({ content, threadId, isGenerating = false }: { content: string; threadId: string; isGenerating?: boolean }) {
  const parts: ReactNode[] = [];
  const images: ReactNode[] = [];
  let cursor = 0;
  for (const match of content.matchAll(/<img>\s*([^<>]+?)\s*<\/img>/g)) {
    const offset = match.index;
    if (offset > cursor) parts.push(<p key={`text-${cursor}`}>{content.slice(cursor, offset)}</p>);
    const src = match[1].trim();
    const prefix = `/api/chat/${threadId}/images/`;
    // 不允许模型指定外部地址，避免带认证信息的请求流向第三方。
    if (src.startsWith(prefix) && /^[0-9a-f-]{36}$/i.test(src.slice(prefix.length))) {
      images.push(<CreationImage key={src} src={src} history />);
    } else {
      parts.push(<p key={`invalid-${offset}`}>图片引用无效</p>);
    }
    cursor = offset + match[0].length;
  }
  if (images.length) return <Fragment>{images}</Fragment>;
  const tail = content.slice(cursor);
  // 流式输出尚未闭合的图片标记，等后续内容到达再展示。
  const visibleTail = tail.includes('<img>') ? tail.slice(0, tail.indexOf('<img>')) : tail;
  if (visibleTail) parts.push(<p key={`text-${cursor}`}>{visibleTail}</p>);
  // 图片标记尚未返回时占位；标记完整后，由 CreationImage 接管加载骨架屏。
  if (isGenerating) parts.push(<ImageSkeleton key='generating' className='creation-image-loading' />);
  return <Fragment>{parts}</Fragment>;
}
