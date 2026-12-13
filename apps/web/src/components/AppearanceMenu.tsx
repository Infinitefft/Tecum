import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { useRef } from 'react';

import { AppTooltip } from '@/components/AppTooltip/AppTooltip';
import { useThemeStore } from '@/store/theme-store';

const options = [
  { value: 'light', label: '浅色', Icon: Sun },
  { value: 'dark', label: '深色', Icon: Moon },
  { value: 'system', label: '跟随系统', Icon: Monitor },
] as const;

export function AppearanceMenu() {
  const dismissedByPointerRef = useRef(false);
  const preference = useThemeStore((state) => state.preference);
  const setPreference = useThemeStore((state) => state.setPreference);
  const current = options.find(({ value }) => value === preference) ?? options[0];

  return (
    <DropdownMenu.Root>
      <AppTooltip side='bottom' label='切换主题'>
        <DropdownMenu.Trigger asChild>
          <button
            type='button'
            className='workspace-icon-button sidebar-toggle-button appearance-trigger'
            aria-label={`切换主题，当前为${current.label}`}
          >
            <current.Icon size={21} aria-hidden='true' />
          </button>
        </DropdownMenu.Trigger>
      </AppTooltip>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className='account-menu appearance-menu'
          aria-label='主题'
          side='bottom'
          align='center'
          collisionPadding={12}
          sideOffset={8}
          onPointerDownCapture={() => {
            dismissedByPointerRef.current = true;
          }}
          onPointerDownOutside={() => {
            dismissedByPointerRef.current = true;
          }}
          onKeyDownCapture={() => {
            dismissedByPointerRef.current = false;
          }}
          onCloseAutoFocus={(event) => {
            // 仅键盘关闭时归还焦点，避免鼠标选择后按钮残留焦点框。
            if (dismissedByPointerRef.current) event.preventDefault();
            dismissedByPointerRef.current = false;
          }}
        >
          <DropdownMenu.RadioGroup value={preference}>
            {options.map(({ value, label, Icon }) => (
              <DropdownMenu.RadioItem
                className='account-menu-item'
                key={value}
                value={value}
                onSelect={() => setPreference(value)}
              >
                <Icon size={19} strokeWidth={1.8} aria-hidden='true' />
                <span>{label}</span>
                <DropdownMenu.ItemIndicator className='appearance-check'>
                  <Check size={17} aria-hidden='true' />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
