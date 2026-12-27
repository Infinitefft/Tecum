import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { useRef, type ComponentProps } from 'react';

/** 指针关闭时不抢回焦点，键盘关闭时沿用 Radix 的焦点恢复。 */
export function AppDropdownMenuContent({
  onPointerDownCapture, onKeyDownCapture, onPointerDownOutside, onCloseAutoFocus, ...props
}: ComponentProps<typeof DropdownMenu.Content>) {
  const pointer = useRef(false);

  return (
    <DropdownMenu.Content
      {...props}
      onPointerDownCapture={(event) => {
        pointer.current = true;
        onPointerDownCapture?.(event);
      }}
      onKeyDownCapture={(event) => {
        pointer.current = false;
        onKeyDownCapture?.(event);
      }}
      onPointerDownOutside={(event) => {
        pointer.current = true;
        onPointerDownOutside?.(event);
      }}
      onCloseAutoFocus={(event) => {
        onCloseAutoFocus?.(event);
        if (pointer.current) event.preventDefault();
        pointer.current = false;
      }}
    />
  );
}
