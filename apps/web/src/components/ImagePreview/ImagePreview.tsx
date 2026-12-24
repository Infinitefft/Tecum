import { Download, LoaderCircle, Trash2, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useEffect, useRef, useState } from 'react';
import { TransformComponent, TransformWrapper } from 'react-zoom-pan-pinch';

import { AppTooltip } from '@/components/AppTooltip/AppTooltip';

import { downloadImage } from './downloadImage';
import styles from './ImagePreview.module.css';

import type { ReactElement } from 'react';

interface ImagePreviewProps {
  src: string;
  originalSize?: { width: number; height: number };
  loadOriginal?: (signal: AbortSignal) => Promise<Blob>;
  alt: string;
  label?: string;
  onDelete?: () => void;
  children: ReactElement;
}

/** children 提供触发按钮，预览只接收图片信息，不依赖业务节点。 */
export function ImagePreview({ src, children, ...preview }: ImagePreviewProps) {
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>{children}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <PreviewContent key={src} src={src} {...preview} />
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function useOriginal(src: string, loadOriginal: ImagePreviewProps['loadOriginal']) {
  const [original, setOriginal] = useState<string>();
  const [originalFailed, setOriginalFailed] = useState(false);
  useEffect(() => {
    if (!loadOriginal) return;
    const controller = new AbortController();
    const { signal } = controller;
    let url: string | undefined;
    void loadOriginal(signal).then(async (blob) => {
      signal.throwIfAborted();
      const next = URL.createObjectURL(blob);
      url = next;
      const image = new Image();
      image.src = next;
      await image.decode();
      signal.throwIfAborted();
      setOriginal(next);
    }).catch(() => {
      if (!signal.aborted) setOriginalFailed(true);
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [loadOriginal]);

  return { displaySrc: original ?? src, waiting: !!loadOriginal && !original, originalFailed };
}

function PreviewContent({ src, originalSize, loadOriginal, alt, label, onDelete }: Omit<ImagePreviewProps, 'children'>) {
  const { displaySrc, waiting, originalFailed } = useOriginal(src, loadOriginal);
  const closeButton = useRef<HTMLButtonElement>(null);
  const request = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState(false);
  const title = label || alt || '图片预览';
  const downloadLabel = downloading ? '正在下载图片' : '下载图片';
  const canOpenOriginal = /^(https?:\/\/|\/(?!\/))/i.test(src);

  useEffect(() => () => request.current?.abort(), []);

  async function handleDownload() {
    if (request.current) {
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setDownloading(true);
    setDownloadError(false);
    try {
      await downloadImage(displaySrc, title, controller.signal);
    } catch {
      if (!controller.signal.aborted) {
        setDownloadError(true);
      }
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setDownloading(false);
      }
    }
  }

  return (
    <Dialog.Content
      className={styles.content}
      aria-describedby={undefined}
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        closeButton.current?.focus({ preventScroll: true });
      }}
      // Portal 中的方向键不应冒泡给背景中的图片轮播。
      onKeyDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onWheel={(event) => event.stopPropagation()}
    >
      <Dialog.Title className='sr-only'>{title}</Dialog.Title>
      <div className={styles.toolbar}>
        {onDelete && (
          <AppTooltip label='删除作品' side='bottom'>
            <Dialog.Close asChild>
              <button type='button' className={styles.tool} aria-label='删除作品' onClick={onDelete}>
                <Trash2 size={20} strokeWidth={1.75} aria-hidden='true' />
              </button>
            </Dialog.Close>
          </AppTooltip>
        )}
        <AppTooltip label={downloadLabel} side='bottom'>
          <button
            type='button'
            className={styles.tool}
            aria-label={downloadLabel}
            disabled={waiting || downloading || status !== 'ready'}
            onClick={() => {
              void handleDownload();
            }}
          >
            {downloading ? (
              <LoaderCircle size={20} className={styles.spinner} aria-hidden='true' />
            ) : (
              <Download size={20} strokeWidth={1.75} aria-hidden='true' />
            )}
          </button>
        </AppTooltip>
        <AppTooltip label='关闭' side='bottom'>
          <Dialog.Close asChild>
            <button
              ref={closeButton}
              type='button'
              className={styles.tool}
              aria-label='关闭图片预览'
            >
              <X size={20} strokeWidth={1.75} aria-hidden='true' />
            </button>
          </Dialog.Close>
        </AppTooltip>
        {originalFailed && <p className={styles.downloadError} role='alert'>原图加载失败，当前显示缩略图，请重新打开重试。</p>}
        {downloadError && (
          <p className={styles.downloadError} role='alert'>
            下载失败，请重试。
            {canOpenOriginal && (
              <a href={src} target='_blank' rel='noopener noreferrer'>
                打开原图保存
              </a>
            )}
          </p>
        )}
      </div>
      <TransformWrapper
        initialScale={1}
        minScale={1}
        maxScale={4}
        centerOnInit
        centerZoomedOut
        limitToBounds
        disablePadding
        disabled={status !== 'ready'}
        wheel={{ step: 0.12 }}
        panning={{ velocityDisabled: true }}
        doubleClick={{ disabled: true }}
        velocityAnimation={{ disabled: true }}
        zoomAnimation={{ disabled: true }}
        autoAlignment={{ animationTime: 0 }}
        keyboard={{ disabled: false, animationTime: 0 }}
      >
        <TransformComponent
          wrapperClass={styles.viewport}
          wrapperStyle={{ width: '100%', height: '100%' }}
          wrapperProps={{ tabIndex: 0, 'aria-label': '图片预览，支持滚轮、双指或加减键缩放' }}
          contentClass={styles.canvas}
        >
          {status === 'error' ? (
            <div className={styles.failure} role='img' aria-label={alt}>
              图片暂时无法加载，请关闭后重试
            </div>
          ) : (
            <img
              className={styles.image}
              style={originalSize && {
                width: `min(${originalSize.width}px, var(--preview-max-height) * ${originalSize.width / originalSize.height})`,
                aspectRatio: `${originalSize.width} / ${originalSize.height}`,
              }}
              src={displaySrc}
              alt={alt}
              draggable={false}
              data-ready={status === 'ready'}
              onLoad={() => setStatus('ready')}
              onError={() => setStatus('error')}
            />
          )}
        </TransformComponent>
      </TransformWrapper>
      {status === 'loading' && (
        <div className={styles.loading} role='status'>
          <LoaderCircle size={24} className={styles.spinner} aria-hidden='true' />
          <span className='sr-only'>图片加载中</span>
        </div>
      )}
    </Dialog.Content>
  );
}
