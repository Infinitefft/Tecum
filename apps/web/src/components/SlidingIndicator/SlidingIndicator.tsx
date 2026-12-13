import { useLayoutEffect, useRef, type ReactNode } from 'react';

import { advanceSpring } from '@/utils/spring';

import styles from './SlidingIndicator.module.css';

interface SlidingIndicatorProps {
  /** 与指示器共用定位父元素的选中项，放在指示器之后以保持文字在上层。 */
  target: HTMLElement | null;
  className?: string;
  children?: ReactNode;
}

function bounds(item: HTMLElement) {
  return {
    x: item.offsetLeft + item.offsetWidth / 2,
    y: item.offsetTop + item.offsetHeight / 2,
    width: item.offsetWidth,
    height: item.offsetHeight,
  };
}

function atRest(position: number) {
  return { position, velocity: 0 };
}

function initialMotion(box: ReturnType<typeof bounds>) {
  return {
    x: atRest(box.x), y: atRest(box.y),
    width: atRest(box.width), height: atRest(box.height),
    stretch: atRest(0),
  };
}

const axes = ['x', 'y', 'width', 'height'] as const;

/** 只移动背景，选项和键盘焦点由外部控件管理。 */
export function SlidingIndicator({ target, className, children }: SlidingIndicatorProps) {
  const ref = useRef<HTMLDivElement>(null);
  const motion = useRef<ReturnType<typeof initialMotion> | null>(null);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !target) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const goal = bounds(target);
    const state = motion.current ?? initialMotion(goal);
    const dx = goal.x - state.x.position;
    const dy = goal.y - state.y.position;
    let frame = 0;
    let last = performance.now();

    // 只在目标尺寸改变时调整布局，逐帧缩放不会重建玻璃折射贴图。
    const style = node.style;
    function sizeToTarget() {
      style.width = `${goal.width}px`;
      style.height = `${goal.height}px`;
    }

    function paint() {
      if (!goal.width || !goal.height) return;
      const stretch = Math.max(-0.22, Math.min(0.22, state.stretch.position));
      const sx = (state.width.position / goal.width) * (1 + stretch);
      const sy = (state.height.position / goal.height) * (1 - stretch);
      style.transform = `translate3d(${state.x.position}px, ${state.y.position}px, 0) translate(-50%, -50%) scale(${sx}, ${sy})`;
      const speed = Math.hypot(state.x.velocity, state.y.velocity);
      style.setProperty('--slide-energy', String(Math.min(1, speed / 1100 + Math.abs(stretch) * 2)));
    }

    function snap() {
      cancelAnimationFrame(frame);
      Object.assign(state, initialMotion(goal));
      paint();
    }

    function tick(now: number) {
      const dt = Math.min(0.05, Math.max(0, now - last) / 1000) * 1.4;
      last = now;
      for (const axis of axes) {
        state[axis] = advanceSpring(state[axis], goal[axis], dt, 33);
      }
      // 位置少过冲，让形变承担回弹，避免胶囊冲出轨道。
      state.stretch = advanceSpring(state.stretch, 0, dt, 14);
      const moving = axes.some((axis) =>
        Math.abs(state[axis].position - goal[axis]) > 0.1 || Math.abs(state[axis].velocity) > 2);
      if (!moving && Math.abs(state.stretch.position) < 0.005 && Math.abs(state.stretch.velocity) < 0.12) {
        snap();
        return;
      }
      paint();
      frame = requestAnimationFrame(tick);
    }

    sizeToTarget();
    if (!motion.current || reduce.matches || (!dx && !dy)) {
      snap();
    } else {
      // 快速切换时沿用当前位置与速度，横向拉伸和纵向拉伸方向相反。
      state.stretch.velocity = Math.abs(dx) >= Math.abs(dy) ? 6 : -6;
      paint();
      frame = requestAnimationFrame(tick);
    }
    motion.current = state;

    const observer = new ResizeObserver(() => {
      const next = bounds(target);
      if (axes.every((axis) => next[axis] === goal[axis])) return;
      Object.assign(goal, next);
      sizeToTarget();
      snap();
    });
    observer.observe(target);
    if (node.parentElement) observer.observe(node.parentElement);
    reduce.addEventListener('change', snap);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      reduce.removeEventListener('change', snap);
    };
  }, [target]);

  return (
    <div ref={ref} hidden={!target} className={`${styles.indicator} ${className ?? ''}`} aria-hidden='true'>
      {children}
    </div>
  );
}
