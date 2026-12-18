import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import styles from './Masonry.module.css';
import { getColumns, layoutSkyline } from './skyline';

import type { ReactNode } from 'react';

type MasonryProps = {
  items: readonly { id: string; content: ReactNode; placeholder?: ReactNode; aspectRatio?: number }[];
  lazyRoot?: string;
  gap?: number;
  maxColumns?: number;
};

/** 已知比例的卡片可直接定位，其余卡片按实际内容高度排布。 */
export function Masonry({ items, gap = 16, maxColumns = 5, lazyRoot }: MasonryProps) {
  const container = useRef<HTMLDivElement>(null);
  const elements = useRef(new Map<string, HTMLDivElement>());
  const [layout, setLayout] = useState<ReturnType<typeof layoutSkyline>>({ positions: [], height: 0 });
  const intersectionRef = useRef<IntersectionObserver | null>(null);
  const [loaded, setLoaded] = useState(() => new Set<string>());
  const lazy = Boolean(lazyRoot) && typeof IntersectionObserver !== 'undefined';

  useEffect(() => {
    if (!lazy || !lazyRoot) return;
    const intersection = new IntersectionObserver((entries) => {
      const ids: string[] = [];
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        intersection.unobserve(entry.target);
        const id = entry.target.getAttribute('data-masonry-id');
        if (id !== null) ids.push(id);
      }
      if (ids.length) setLoaded((previous) => new Set([...previous, ...ids]));
    }, { root: container.current?.closest(lazyRoot), rootMargin: '300px 0px' });
    intersectionRef.current = intersection;
    return () => {
      intersection.disconnect();
      intersectionRef.current = null;
    };
  }, [lazy, lazyRoot]);

  // 未定位的卡片暂时重叠在原点，过早观察会触发整批加载。
  useEffect(() => {
    const intersection = intersectionRef.current;
    if (!intersection) return;
    for (const { id } of layout.positions) {
      const element = elements.current.get(id);
      if (element && !loaded.has(id)) intersection.observe(element);
    }
  }, [layout.positions, loaded, lazyRoot]);

  useLayoutEffect(() => {
    const root = container.current;
    if (!root) {
      return;
    }
    let frame = 0;
    function scheduleLayout() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!root) return;
        const width = root.getBoundingClientRect().width;
        if (!width) return;
        const columns = getColumns(width, gap, maxColumns);
        root.style.setProperty('--masonry-width', columns.columnWidth + 'px');
        const rectangles = items.flatMap(({ id, aspectRatio }) => {
          if (aspectRatio) return [{ id, height: columns.columnWidth / aspectRatio }];
          const element = elements.current.get(id);
          if (!element) {
            return [];
          }
          const { height } = element.getBoundingClientRect();
          return height > 0 ? [{ id, height }] : [];
        });
        const result = layoutSkyline(rectangles, columns, gap);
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
    for (const { id, aspectRatio } of items) {
      const element = elements.current.get(id);
      if (!aspectRatio && element) observer.observe(element);
    }
    scheduleLayout();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [items, gap, maxColumns]);

  const positions = new Map(layout.positions.map((position) => [position.id, position]));
  return (
    <div className={styles.container} ref={container} role='list' style={{ height: layout.height }}>
      {items.map((item) => {
        const position = positions.get(item.id);
        return (
          <div className={styles.item} key={item.id} role='listitem'
            data-masonry-id={lazy ? item.id : undefined}
            ref={(element) => {
              if (element) {
                elements.current.set(item.id, element);
              } else {
                elements.current.delete(item.id);
              }
            }}
            style={{ aspectRatio: item.aspectRatio, left: position?.x ?? 0, top: position?.y ?? 0, visibility: position ? 'visible' : 'hidden' }}>
            {lazy && !loaded.has(item.id) ? (item.placeholder ?? item.content) : item.content}
          </div>
        );
      })}
    </div>
  );
}
