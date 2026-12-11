import { useLayoutEffect, useRef, useState } from 'react';

import styles from './Masonry.module.css';
import { layoutSkyline } from './skyline';

import type { ReactNode } from 'react';

type MasonryProps = {
  items: readonly { id: string; content: ReactNode }[];
  gap?: number;
};

/** 内容自行决定展示尺寸；容器和内容尺寸变化时（包括图片加载）重新排布。 */
export function Masonry({ items, gap = 16 }: MasonryProps) {
  const container = useRef<HTMLDivElement>(null);
  const elements = useRef(new Map<string, HTMLDivElement>());
  const [layout, setLayout] = useState<ReturnType<typeof layoutSkyline>>({ positions: [], height: 0 });

  useLayoutEffect(() => {
    const root = container.current;
    if (!root) {
      return;
    }
    let frame = 0;
    function scheduleLayout() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rectangles = items.flatMap(({ id }) => {
          const element = elements.current.get(id);
          if (!element) {
            return [];
          }
          const { width, height } = element.getBoundingClientRect();
          return width > 0 && height > 0 ? [{ id, width, height }] : [];
        });
        const result = layoutSkyline(rectangles, container.current?.getBoundingClientRect().width ?? 0, gap);
        setLayout((previous) => {
          const unchanged = previous.height === result.height && previous.positions.length === result.positions.length &&
            previous.positions.every((position, index) => {
              const next = result.positions[index];
              return position.id === next.id && position.x === next.x && position.y === next.y;
            });
          return unchanged ? previous : result;
        });
      });
    }
    const observer = new ResizeObserver(scheduleLayout);
    observer.observe(root);
    for (const element of elements.current.values()) {
      observer.observe(element);
    }
    scheduleLayout();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [items, gap]);

  const positions = new Map(layout.positions.map((position) => [position.id, position]));
  return (
    <div className={styles.container} ref={container} role='list' style={{ height: layout.height }}>
      {items.map((item) => {
        const position = positions.get(item.id);
        return (
          <div className={styles.item} key={item.id} role='listitem'
            ref={(element) => {
              if (element) {
                elements.current.set(item.id, element);
              } else {
                elements.current.delete(item.id);
              }
            }}
            style={{ left: position?.x ?? 0, top: position?.y ?? 0, visibility: position ? 'visible' : 'hidden' }}>
            {item.content}
          </div>
        );
      })}
    </div>
  );
}
