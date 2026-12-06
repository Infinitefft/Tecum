import { X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';

import { AppTooltip } from '@/components/AppTooltip/AppTooltip';
import { loadAMap } from '@/sdk/amap';

import styles from './MapPreview.module.css';

interface MapPreviewProps {
  title: string;
  position: [number, number];
  children: ReactElement;
}

export function MapPreview({ title, position, children }: MapPreviewProps) {
  return (
    <Dialog.Root>
      <AppTooltip label='展开地图'>
        <Dialog.Trigger asChild>{children}</Dialog.Trigger>
      </AppTooltip>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <PreviewContent title={title} position={position} />
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function PreviewContent({ title, position }: Omit<MapPreviewProps, 'children'>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [status, setStatus] = useState('正在加载地图…');
  const [longitude, latitude] = position;

  useEffect(() => {
    let disposed = false;
    let map: AMap.Map | undefined;

    async function showMap() {
      try {
        const amap = await loadAMap();
        if (disposed || !containerRef.current) return;

        // 复用卡片的查询结果，展开时不再次调用地点查询接口。
        const center: [number, number] = [longitude, latitude];
        map = new amap.Map(containerRef.current, { center, zoom: 15, viewMode: '2D' });
        map.add(new amap.Marker({ position: center, title }));
        setStatus('');
      } catch (error) {
        if (!disposed) {
          setStatus(error instanceof Error ? error.message : '地图加载失败，请关闭后重试');
        }
      }
    }

    void showMap();
    return () => {
      disposed = true;
      map?.destroy();
    };
  }, [longitude, latitude, title]);

  return (
    <Dialog.Content
      className={styles.content}
      aria-describedby={undefined}
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        closeButtonRef.current?.focus({ preventScroll: true });
      }}
    >
      <header className={styles.toolbar}>
        <Dialog.Title className={styles.title}>{title}</Dialog.Title>
        <Dialog.Close asChild>
          <button
            ref={closeButtonRef}
            type='button'
            className={styles.close}
            aria-label='关闭地图预览'
            title='关闭'
          >
            <X size={20} aria-hidden='true' />
          </button>
        </Dialog.Close>
      </header>
      <div className={styles.viewport}>
        <div ref={containerRef} className={styles.canvas} aria-label={`${title}地图`} />
        {status && <div className={styles.status} role='status'>{status}</div>}
      </div>
    </Dialog.Content>
  );
}
