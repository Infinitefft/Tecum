import { useId, useLayoutEffect, useRef, useState } from 'react';

import './Glass.css';
import styles from './LiquidGlass.module.css';
import { createRefractionMap } from './refraction';
import { useLiquidGlassMotion } from './useLiquidGlassMotion';

import type { ComponentProps, CSSProperties, RefObject } from 'react';

interface LiquidGlassProps {
  active: boolean;
  className?: string;
  style?: CSSProperties;
}

interface RefractionTexture {
  width: number;
  height: number;
  scale: number;
  url: string;
}

// Measure the filter's host so the popover and slider can keep their own refs.
function useRefraction(enabled: boolean, displacementRef?: RefObject<SVGFEDisplacementMapElement | null>) {
  const filterId = `liquid-glass-${useId()}`;
  const svgRef = useRef<SVGSVGElement>(null);
  const [texture, setTexture] = useState<RefractionTexture | null>(null);

  useLayoutEffect(() => {
    const element = svgRef.current?.parentElement;
    if (!element) return;
    if (!CSS.supports('backdrop-filter', `url("#${filterId}")`)) return;
    let previousSize = '';

    function updateTexture() {
      if (!element) return;
      // 使用布局尺寸，按压缩放与弹性形变不会反复生成贴图。
      const width = element.offsetWidth;
      const height = element.offsetHeight;
      if (!width || !height) return;
      const radius = Number.parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0;
      const size = `${width}:${height}:${radius}`;
      if (size === previousSize) return;
      previousSize = size;

      const map = createRefractionMap(width, height, radius);
      const canvas = document.createElement('canvas');
      canvas.width = map.width;
      canvas.height = map.height;
      const context = canvas.getContext('2d');
      if (!context) return;
      context.putImageData(new ImageData(map.data, map.width, map.height), 0, 0);
      setTexture({ width, height, scale: map.scale, url: canvas.toDataURL() });
    }

    updateTexture();
    const observer = new ResizeObserver(updateTexture);
    observer.observe(element);
    return () => observer.disconnect();
  }, [enabled, filterId]);

  const definitions = enabled ? (
    <svg ref={svgRef} className={styles.definitions} width='0' height='0' focusable='false' aria-hidden='true'>
      {texture && (
        <defs>
          <filter
            id={filterId}
            x='0'
            y='0'
            width={texture.width}
            height={texture.height}
            filterUnits='userSpaceOnUse'
            colorInterpolationFilters='sRGB'
          >
            <feImage
              href={texture.url}
              width={texture.width}
              height={texture.height}
              preserveAspectRatio='none'
              result='normals'
            />
            <feDisplacementMap
              ref={displacementRef}
              in='SourceGraphic'
              in2='normals'
              data-scale={texture.scale}
              scale={texture.scale}
              xChannelSelector='R'
              yChannelSelector='G'
            />
          </filter>
        </defs>
      )}
    </svg>
  ) : null;
  const filter = enabled && texture ? `url("#${filterId}")` : undefined;
  return { definitions, filter };
}

type GlassProps = ComponentProps<'div'> & { variant?: 'clear' | 'frosted' };

export function Glass({ variant = 'frosted', className, style, children, ...props }: GlassProps) {
  const clear = variant === 'clear';
  const { definitions, filter } = useRefraction(clear);
  return (
    <div
      {...props}
      className={`liquid-glass-surface${clear ? ' liquid-glass-clear' : ''}${className ? ` ${className}` : ''}`}
      style={{ ...style, ...(filter ? { '--glass-filter': filter } : {}) }}
    >
      {children}
      {definitions}
    </div>
  );
}

/** 装饰性材质表面；点击、拖动和无障碍语义由外部的原生控件承担。 */
export function LiquidGlass({ active, className, style }: LiquidGlassProps) {
  const { ref, displacementRef } = useLiquidGlassMotion(active);
  const { definitions, filter } = useRefraction(true, displacementRef);
  return (
    <span
      ref={ref}
      className={`liquid-glass-surface ${styles.glass}${className ? ` ${className}` : ''}`}
      data-active={active}
      aria-hidden='true'
      style={{ ...style, ...(filter ? { '--glass-refraction': filter } : {}) }}
    >
      {definitions}
    </span>
  );
}
