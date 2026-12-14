import { Fragment, useEffect, useState, type ReactNode } from 'react';

import { apiClient } from '@/api/client';
import { ImagePreview } from '@/components/ImagePreview/ImagePreview';
import { ImageSkeleton } from '@/components/Skelecton/ImageSkeleton';

type CreationImageProps = {
  src: string;
  variant?: 'message' | 'work' | 'thumbnail';
  children?: ReactNode;
};

export function CreationImage({ src, variant = 'message', children }: CreationImageProps) {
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
    return variant === 'message'
      ? <ImageSkeleton className='creation-image-loading' />
      : <ImageSkeleton className='creation-image-loading' width='100%' height='auto' borderRadius={16} />;
  }
  if (variant === 'thumbnail') {
    return <img className='creation-work-thumbnail' src={objectUrl} alt='AI 创作图片' onError={() => setFailed(true)} />;
  }
  return (
    <>
      <ImagePreview src={objectUrl} alt='AI 创作图片' label='创作图片'>
        <button className='creation-image' type='button' aria-label='查看创作图片'>
          <img src={objectUrl} alt='AI 创作图片' onError={() => setFailed(true)} />
        </button>
      </ImagePreview>
      {children}
    </>
  );
}

/** 只解析完整标记，不把模型内容当作 HTML；媒体请求严格限制在本会话。 */
export function CreationMessageContent({ content, threadId, isGenerating = false }: { content: string; threadId: string; isGenerating?: boolean }) {
  const parts: ReactNode[] = [];
  let cursor = 0;
  let hasImage = false;
  for (const match of content.matchAll(/<img>\s*([^<>]+?)\s*<\/img>/g)) {
    const offset = match.index;
    if (offset > cursor) parts.push(<p key={`text-${cursor}`}>{content.slice(cursor, offset)}</p>);
    const src = match[1].trim();
    const prefix = `/api/chat/${threadId}/images/`;
    // 不允许模型指定外部地址，避免带认证信息的请求流向第三方。
    if (src.startsWith(prefix) && /^[0-9a-f-]{36}$/i.test(src.slice(prefix.length))) {
      hasImage = true;
      parts.push(<CreationImage key={src} src={src} />);
    } else {
      parts.push(<p key={`invalid-${offset}`}>图片引用无效</p>);
    }
    cursor = offset + match[0].length;
  }
  const tail = content.slice(cursor);
  // 流式输出尚未闭合的图片标记，等后续内容到达再展示。
  const visibleTail = tail.includes('<img>') ? tail.slice(0, tail.indexOf('<img>')) : tail;
  if (visibleTail) parts.push(<p key={`text-${cursor}`}>{visibleTail}</p>);
  // 图片标记尚未返回时占位；标记完整后，由 CreationImage 接管加载骨架屏。
  if (isGenerating && !hasImage) parts.push(<ImageSkeleton key='generating' className='creation-image-loading' />);
  return <Fragment>{parts}</Fragment>;
}
