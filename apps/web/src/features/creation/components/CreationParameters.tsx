import { ChevronDown } from 'lucide-react';
import { Popover } from 'radix-ui';
import { useId, useRef, useState, type KeyboardEvent } from 'react';

import aspectIcon from '@/assets/icons/creation-aspect.svg';
import resolutionIcon from '@/assets/icons/creation-resolution.svg';
import watermarkOnIcon from '@/assets/icons/creation-watermark-on.svg';
import watermarkOffIcon from '@/assets/icons/creation-watermark.svg';
import smartRatioIcon from '@/assets/icons/smart-ratio.svg';
import { Glass } from '@/components/LiquidGlass/LiquidGlass';
import { SlidingIndicator } from '@/components/SlidingIndicator/SlidingIndicator';
import type { ImageGenerationOptions } from '@/service/im/protocol';

type AspectRatio = ImageGenerationOptions['aspectRatio'];
type Resolution = ImageGenerationOptions['resolution'];

const RATIOS: AspectRatio[] = ['auto', '1:1', '3:4', '16:9', '4:3', '9:16', '2:3', '3:2', '21:9'];
const RESOLUTIONS: Resolution[] = ['1K', '1.5K', '2K'];

function RatioFrame({ ratio, size = 22 }: { ratio: Exclude<AspectRatio, 'auto'>; size?: number }) {
  const [width = 1, height = 1] = ratio.split(':').map(Number);
  const scale = size / Math.max(width, height);
  return <span className='creation-ratio-frame' style={{
    width: width * scale, height: height * scale,
  }} aria-hidden='true' />;
}

/** 原生 radio 保留方向键选择；Popover 负责焦点返回、外部点击及 Escape。 */
export function CreationParameters({ value, onChange, disabled }: {
  value: ImageGenerationOptions;
  onChange: (value: ImageGenerationOptions) => void;
  disabled: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [selectedResolution, setSelectedResolution] = useState<HTMLLabelElement | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const watermarkEnabled = value.watermark ?? true;

  if (disabled && open) setOpen(false);

  function finishSelection(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      setOpen(false);
    }
  }

  return (
    <Popover.Root open={!disabled && open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <button className='creation-parameter-trigger' type='button' disabled={disabled}
            aria-label={`画面比例：${value.aspectRatio === 'auto' ? '智能比例' : value.aspectRatio}，分辨率：${value.resolution}，水印：${watermarkEnabled ? '开启' : '关闭'}`}>
            <span className='creation-parameter-symbol'>
              {value.aspectRatio === 'auto'
                ? <img src={smartRatioIcon} width={16} height={16} alt='' />
                : <RatioFrame ratio={value.aspectRatio} size={16} />}
            </span>
            <span>{value.aspectRatio === 'auto' ? '智能比例' : value.aspectRatio}</span>
            <span className='creation-parameter-separator' aria-hidden='true'>·</span>
            <span>{value.resolution}</span>
            <span className='creation-parameter-separator' aria-hidden='true'>·</span>
            <span>{watermarkEnabled ? '有水印' : '无水印'}</span>
            <ChevronDown className='creation-parameter-chevron' aria-hidden='true' />
          </button>
        </Popover.Trigger>
      <Glass variant='clear' className='creation-trigger-glass' aria-hidden='true' />
      <Popover.Portal>
        <Popover.Content asChild ref={contentRef}
          side='bottom' align='start' sideOffset={12} collisionPadding={16}
          aria-label='生图参数' onKeyDown={finishSelection}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            contentRef.current?.querySelector<HTMLInputElement>('input:checked')?.focus();
          }}>
          <Glass variant='frosted' className='creation-parameter-popover'>
            <section className='creation-parameter-section' aria-labelledby={`${id}-ratio-title`}>
              <h2 id={`${id}-ratio-title`}><img src={aspectIcon} alt='' />画面比例</h2>
              <div className='creation-ratio-grid' role='radiogroup' aria-labelledby={`${id}-ratio-title`}>
                {RATIOS.map((ratio) => (
                  <label className='creation-ratio-choice creation-choice' key={ratio}>
                    <input type='radio' name={`${id}-ratio`} value={ratio} checked={value.aspectRatio === ratio}
                      aria-label={ratio === 'auto' ? '智能比例，根据你的描述自动选择图片比例' : ratio}
                      onClick={() => setOpen(false)}
                      onChange={() => { onChange({ ...value, aspectRatio: ratio }); setOpen(false); }} />
                    <span className='creation-ratio-preview'>
                      {ratio === 'auto'
                        ? <img src={smartRatioIcon} width={28} height={28} alt='' />
                        : <RatioFrame ratio={ratio} />}
                    </span>
                    <span className='creation-ratio-label'>{ratio === 'auto' ? '智能' : ratio}</span>
                  </label>
                ))}
              </div>
            </section>
            <section className='creation-parameter-section' aria-labelledby={`${id}-resolution-title`}>
              <h2 id={`${id}-resolution-title`}><img src={resolutionIcon} alt='' />分辨率</h2>
              <div className='creation-resolution-list' role='radiogroup' aria-labelledby={`${id}-resolution-title`}>
                <SlidingIndicator target={selectedResolution}>
                  <Glass variant='clear' className='creation-resolution-glass' />
                </SlidingIndicator>
                {RESOLUTIONS.map((resolution) => (
                  <label className='creation-resolution-choice creation-choice' key={resolution}
                    ref={value.resolution === resolution ? setSelectedResolution : undefined}>
                    <input type='radio' name={`${id}-resolution`} value={resolution} checked={value.resolution === resolution}
                      onChange={() => onChange({ ...value, resolution })} />
                    <span>{resolution}</span>
                  </label>
                ))}
              </div>
            </section>
            <section className='creation-parameter-section' aria-labelledby={`${id}-watermark-title`}>
              <h2 id={`${id}-watermark-title`}><img src={watermarkEnabled ? watermarkOnIcon : watermarkOffIcon} alt='' />水印</h2>
              <label className='creation-watermark-option'>
                <input type='checkbox' checked={watermarkEnabled} disabled={disabled}
                  onChange={(event) => onChange({ ...value, watermark: event.target.checked })} />
                添加 AI 生成水印
              </label>
            </section>
          </Glass>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
