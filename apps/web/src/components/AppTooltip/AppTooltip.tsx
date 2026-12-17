import { Tooltip } from 'radix-ui';
import { useRef, useState, type ReactElement } from 'react';

import styles from './AppTooltip.module.css';

interface AppTooltipProps {
  label: string;
  children: ReactElement;
  side?: 'top' | 'right' | 'bottom' | 'left';
  sideOffset?: number;
  container?: HTMLElement | null;
}

export function AppTooltip({ label, children, side = 'top', sideOffset = 8, container }: AppTooltipProps) {
  const [open, setOpen] = useState(false);
  const dismissed = useRef(false);

  // 在捕获阶段收起，同时挡住尚未触发的延时提示。
  function dismiss() {
    dismissed.current = true;
    setOpen(false);
  }

  return (
    <Tooltip.Provider delayDuration={350}>
      <Tooltip.Root open={open} onOpenChange={(next) => setOpen(next && !dismissed.current)}>
        <Tooltip.Trigger
          asChild
          onPointerDownCapture={dismiss}
          onPointerEnter={() => {
            dismissed.current = false;
          }}
          onKeyDownCapture={(event) => {
            if (event.key === 'Enter' || event.key === ' ') dismiss();
          }}
          onFocus={(event) => {
            // 菜单卸载后归还的焦点也可能匹配 :focus-visible。
            const restoringFocus = dismissed.current && !event.relatedTarget;
            if (restoringFocus || !event.currentTarget.matches(':focus-visible')) {
              event.preventDefault();
              return;
            }
            dismissed.current = false;
          }}
        >
          {children}
        </Tooltip.Trigger>
        <Tooltip.Portal container={container}>
          <Tooltip.Content className={styles.content} side={side} sideOffset={sideOffset} collisionPadding={12}>
            {label}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
