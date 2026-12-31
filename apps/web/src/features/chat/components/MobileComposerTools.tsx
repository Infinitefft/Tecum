import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Gauge, LoaderCircle, Minimize2, MoreHorizontal } from 'lucide-react';

import { AppDropdownMenuContent } from '@/components/AppDropdownMenuContent/AppDropdownMenuContent';

import './MobileComposerTools.less';

export function MobileComposerTools({ context, compression }: {
  context: { disabled: boolean; onClick: () => void };
  compression: { disabled: boolean; busy: boolean; onClick: () => void };
}) {
  return (
    <div className='chat-mobile-composer-tools'>
      <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger asChild>
          <button className='chat-mobile-composer-tool' type='button' aria-label='更多工具'>
            {compression.busy ? <LoaderCircle className='chat-run-spinner' size={20} /> : <MoreHorizontal size={22} />}
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <AppDropdownMenuContent className='chat-mobile-composer-menu' side='top' align='start' sideOffset={10} collisionPadding={12}>
            <DropdownMenu.Item disabled={context.disabled} onSelect={context.onClick}>
              <Gauge size={20} />查看上下文
            </DropdownMenu.Item>
            <DropdownMenu.Item disabled={compression.disabled} onSelect={compression.onClick}><Minimize2 size={20} />{compression.busy ? '正在压缩' : '压缩上下文'}</DropdownMenu.Item>
          </AppDropdownMenuContent>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}
