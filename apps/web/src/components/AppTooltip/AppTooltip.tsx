import { Tooltip } from 'radix-ui';
import type { ReactElement } from 'react';

import styles from './AppTooltip.module.css';

interface AppTooltipProps {
  label: string;
  children: ReactElement;
  side?: 'top' | 'right' | 'bottom' | 'left';
  sideOffset?: number;
}

export function AppTooltip({ label, children, side = 'top', sideOffset = 8 }: AppTooltipProps) {
  return (
    <Tooltip.Provider delayDuration={350}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content className={styles.content} side={side} sideOffset={sideOffset} collisionPadding={12}>
            {label}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
