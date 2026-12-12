import { useEffect, useRef, type RefObject } from 'react';

import styles from './ComposerDecoration.module.css';

import type { createComposerScene } from './scene';

interface ComposerDecorationProps {
  hasText: boolean;
  playIntro: boolean;
  containerRef: RefObject<HTMLFormElement | null>;
}

export function ComposerDecoration({ hasText, playIntro, containerRef }: ComposerDecorationProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ReturnType<typeof createComposerScene> | null>(null);
  const hasTextRef = useRef(hasText);
  useEffect(() => {
    hasTextRef.current = hasText;
    sceneRef.current?.setHasText(hasText);
  }, [hasText]);
  useEffect(() => {
    const host = hostRef.current;
    const container = containerRef.current;
    if (!host || !container) return;
    let disposed = false;
    let scene: { dispose(): void } | undefined;
    // Load WebGL only when a creation composer is mounted.
    void import('./scene')
      .then(({ createComposerScene }) => {
        if (disposed) return;
        try {
          const instance = createComposerScene(host, container, hasTextRef.current, playIntro);
          scene = instance;
          sceneRef.current = instance;
        } catch {
          // The existing white input is the fallback when WebGL is unavailable.
          host.replaceChildren();
          host.dataset.motion = 'unavailable';
        }
      })
      .catch(() => {
        // A failed optional chunk must not prevent typing or submitting the form.
        if (!disposed) host.dataset.motion = 'unavailable';
      });
    return () => {
      disposed = true;
      scene?.dispose();
      sceneRef.current = null;
    };
  }, [containerRef, playIntro]);
  return (
    <div ref={hostRef} className={styles.decoration} aria-hidden='true' data-has-text={hasText} />
  );
}
