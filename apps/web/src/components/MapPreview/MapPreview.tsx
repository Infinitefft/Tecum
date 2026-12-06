import { X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useId, useRef } from 'react';
import type { ReactElement } from 'react';

import { AppTooltip } from '@/components/AppTooltip/AppTooltip';
import { MapCanvas } from '@/components/MapCanvas/MapCanvas';
import type { MapCanvasProps } from '@/components/MapCanvas/MapCanvas';
import { Radio } from '@/features/generative-ui/components/Radio/Radio';

import styles from './MapPreview.module.css';

interface MapPreviewProps extends MapCanvasProps {
  onShowAll: () => void;
  children: ReactElement;
}

export function MapPreview({ children, ...props }: MapPreviewProps) {
  return (
    <Dialog.Root>
      <AppTooltip label='展开地图'>
        <Dialog.Trigger asChild>{children}</Dialog.Trigger>
      </AppTooltip>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <PreviewContent {...props} />
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function PreviewContent({ title, locations, selectedId, onSelect, onShowAll, fitRequest }: Omit<MapPreviewProps, 'children'>) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const groupName = useId();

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
        <button type='button' className={styles.showAll} onClick={onShowAll}>显示全部</button>
        <AppTooltip label='关闭地图'>
          <Dialog.Close asChild>
            <button ref={closeButtonRef} type='button' className={styles.close} aria-label='关闭地图预览'>
              <X size={20} aria-hidden='true' />
            </button>
          </Dialog.Close>
        </AppTooltip>
      </header>
      <div className={styles.body}>
        <aside className={styles.sidebar}>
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
        </aside>
        <div className={styles.viewport}>
          <MapCanvas title={title} locations={locations} selectedId={selectedId} onSelect={onSelect} fitRequest={fitRequest} />
        </div>
      </div>
    </Dialog.Content>
  );
}
