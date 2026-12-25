import { Check, ChevronDown } from 'lucide-react';
import { Popover } from 'radix-ui';
import { useState } from 'react';

import { Glass } from '@/components/LiquidGlass/LiquidGlass';

type Choice = { id: string; name: string; icon_url: string; available?: boolean };

export function CreationSelector<T extends Choice>({ label, choices, selected, onSelect, disabled }: {
  label: string;
  choices: T[];
  selected: T;
  onSelect: (choice: T) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className='creation-selector'>
      <Popover.Root open={open && !disabled} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <button type='button' className='creation-parameter-trigger' disabled={disabled}
            aria-label={label + '，' + selected.name}>
            <img src={selected.icon_url} width={17} height={17} alt='' />
            {selected.name}
            <ChevronDown className='creation-parameter-chevron' aria-hidden='true' />
          </button>
        </Popover.Trigger>
        <Glass variant='clear' className='creation-trigger-glass' aria-hidden='true' />
        <Popover.Portal>
          <Popover.Content asChild align='start' sideOffset={12} collisionPadding={16} aria-label={label}>
            <Glass data-mode-picker={selected.available === undefined ? '' : undefined} variant='frosted' className='creation-parameter-popover creation-selector-menu'>
              {choices.map(choice => (
                <button type='button' key={choice.id} aria-pressed={selected.id === choice.id}
                  onClick={() => { onSelect(choice); setOpen(false); }}>
                  <img src={choice.icon_url} width={18} height={18} alt='' />
                  {choice.name}
                  {choice.available === false && <small>仅预览</small>}
                  {choice.id === selected.id && <Check size={16} aria-hidden='true' />}
                </button>
              ))}
            </Glass>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
