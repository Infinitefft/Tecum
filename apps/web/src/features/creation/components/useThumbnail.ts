import { useEffect, useRef, useState } from 'react';

export function useThumbnail(image: { url: string; width: number | null }) {
  const card = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState('');
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (!entry.contentRect.width) return;
      const target = entry.contentRect.width * window.devicePixelRatio;
      const width = target <= 320 ? 320 : target <= 640 ? 640 : 960;
      setSrc((!image.width || width < image.width) ? `${image.url}?width=${width}` : image.url);
    });
    if (card.current) observer.observe(card.current);
    return () => observer.disconnect();
  }, [image.url, image.width]);
  return { card, src };
}
