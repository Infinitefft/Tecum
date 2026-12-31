import { Scan, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useEffect, useId, useRef, useState } from 'react';


import { AppTooltip } from '@/components/AppTooltip/AppTooltip';
import { Glass } from '@/components/LiquidGlass/LiquidGlass';
import { MapCanvas } from '@/components/MapCanvas/MapCanvas';
import type { MapCanvasProps } from '@/components/MapCanvas/MapCanvas';
import { Radio } from '@/features/generative-ui/components/Radio/Radio';

import styles from './MapPreview.module.css';

import type { ReactElement } from 'react';

interface MapPreviewProps extends MapCanvasProps {
  onShowAll: () => void;
  routeDescription?: string;
  children: ReactElement;
}

export function MapPreview({ children, ...props }: MapPreviewProps) {
  const restoringFocusRef = useRef(false);

  return (
    <Dialog.Root>
      <AppTooltip label='展开地图'>
        <Dialog.Trigger
          asChild
          onFocus={(event) => {
            if (restoringFocusRef.current) {
              // 保留 Dialog 的焦点恢复，仅阻止这一次焦点触发 Tooltip。
              restoringFocusRef.current = false;
              event.preventDefault();
            }
          }}
        >
          {children}
        </Dialog.Trigger>
      </AppTooltip>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <PreviewContent {...props} onCloseAutoFocus={() => { restoringFocusRef.current = true; }} />
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function PreviewContent({ title, locations, selectedId, onSelect, onShowAll, fitRequest, route, routeDescription, onCloseAutoFocus }: Omit<MapPreviewProps, 'children'> & { onCloseAutoFocus: () => void }) {
  const groupName = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [viewPadding, setViewPadding] = useState<[number, number, number, number]>([48, 48, 360, 48]);

  useEffect(() => {
    const card = cardRef.current;
    const content = contentRef.current;
    if (!card || !content) return;
    // 浮层不占地图布局空间，自动适配全部标记时需额外避开它。
    const updatePadding = () => {
      const bounds = content.getBoundingClientRect();
      const cardBounds = card.getBoundingClientRect();
      const padding: [number, number, number, number] = bounds.width <= 640
        ? [72, bounds.bottom - cardBounds.top + 24, 32, 32]
        : [72, 48, cardBounds.right - bounds.left + 24, 48];
      setViewPadding((previous) => previous.every((value, index) => value === padding[index]) ? previous : padding);
    };
    const observer = new ResizeObserver(updatePadding);
    observer.observe(card);
    observer.observe(content);
    updatePadding();
    return () => observer.disconnect();
  }, []);

  return (
    <Dialog.Content
      ref={contentRef}
      tabIndex={-1}
      className={styles.content}
      aria-describedby={undefined}
      onCloseAutoFocus={onCloseAutoFocus}
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        // 初始焦点留在弹层内，避免聚焦关闭按钮时自动触发 Tooltip。
        contentRef.current?.focus({ preventScroll: true });
      }}
    >
      <div className={styles.viewport}>
        <MapCanvas title={title} locations={locations} selectedId={selectedId} onSelect={onSelect}
          fitRequest={fitRequest} viewPadding={viewPadding} route={route} />
      </div>
      <div className={styles.toolbar}>
        <AppTooltip label='显示全部目标地点' side='bottom'>
          <button type='button' className={styles.tool} onClick={onShowAll} aria-label='显示全部目标地点'>
            <Scan size={20} aria-hidden='true' />
          </button>
        </AppTooltip>
        <AppTooltip label='关闭地图' side='bottom'>
          <Dialog.Close asChild>
            <button type='button' className={styles.tool} aria-label='关闭地图预览'>
              <X size={20} aria-hidden='true' />
            </button>
          </Dialog.Close>
        </AppTooltip>
      </div>
      <Glass variant='frosted' role='complementary' ref={cardRef} className={styles.sidebar}>
        <header className={styles.cardHeader}>
          <Dialog.Title className={styles.title}>{title}</Dialog.Title>
          <span className={styles.count}>{locations.length} 个地点</span>
        </header>
        {routeDescription && <p className={styles.route} role='status'>{routeDescription}</p>}
        <fieldset className={styles.list}>
          <legend className='sr-only'>选择要查看的地点</legend>
          {locations.map((place, index) => (
            <div key={place.id} className={styles.place} data-selected={place.id === selectedId}>
              <Radio label={`${index + 1}. ${place.title}`} name={groupName} value={place.id}
                checked={place.id === selectedId} onSelect={() => onSelect(place.id)} />
              {place.address && <p className={styles.detail}>{place.address}</p>}
              {place.error && <p className={styles.detail} role='status'>{place.error}</p>}
              {!place.position && !place.error && <p className={styles.detail}>正在查询地点…</p>}
            </div>
          ))}
        </fieldset>
      </Glass>
    </Dialog.Content>
  );
}
