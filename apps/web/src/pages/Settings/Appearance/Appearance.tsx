import { Check, Monitor, Moon, Sun } from 'lucide-react';

import { Glass } from '@/components/LiquidGlass/LiquidGlass';
import { useThemeStore } from '@/store/theme-store';

import './Appearance.less';

const options = [
  { value: 'light', label: '浅色', Icon: Sun },
  { value: 'dark', label: '深色', Icon: Moon },
  { value: 'system', label: '跟随系统', Icon: Monitor },
] as const;

export function Appearance() {
  const preference = useThemeStore((state) => state.preference);
  const setPreference = useThemeStore((state) => state.setPreference);

  return (
    <>
      <h2 id='settings-appearance-title'>外观</h2>
      <Glass className='settings-card'>
        <p>选择此设备上的主题，设置会自动保存。</p>
        <div className='settings-options' role='radiogroup' aria-labelledby='settings-appearance-title'>
          {options.map(({ value, label, Icon }) => (
            <label className='settings-option' key={value}>
              <input className='sr-only' type='radio' name='theme' value={value}
                checked={preference === value} onChange={() => setPreference(value)} />
              <span className='settings-preview' data-theme-preview={value} aria-hidden='true'>
                <span className='settings-preview-window'>
                  <span className='settings-preview-sidebar' />
                  <span className='settings-preview-chat' />
                </span>
              </span>
              <span className='settings-label'>
                <Icon size={17} aria-hidden='true' />
                {label}
                {preference === value && <Check size={16} aria-hidden='true' />}
              </span>
            </label>
          ))}
        </div>
      </Glass>
    </>
  );
}
