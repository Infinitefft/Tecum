import { ChevronDown } from 'lucide-react';
import { Popover } from 'radix-ui';
import { useId, useRef, useState, type KeyboardEvent } from 'react';

import smartRatioIcon from '@/assets/icons/smart-ratio.svg';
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
  const contentRef = useRef<HTMLDivElement>(null);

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
            aria-label={`画面比例：${value.aspectRatio === 'auto' ? '智能比例' : value.aspectRatio}，分辨率：${value.resolution}，水印：${value.watermark === false ? '关闭' : '开启'}`}>
            <span className='creation-parameter-symbol'>
              {value.aspectRatio === 'auto'
                ? <img src={smartRatioIcon} width={16} height={16} alt='' />
                : <RatioFrame ratio={value.aspectRatio} size={16} />}
            </span>
            <span>{value.aspectRatio === 'auto' ? '智能比例' : value.aspectRatio}</span>
            <span className='creation-parameter-separator' aria-hidden='true'>·</span>
            <span>{value.resolution}</span>
            <span className='creation-parameter-separator' aria-hidden='true'>·</span>
            <span>{value.watermark === false ? '无水印' : '有水印'}</span>
            <ChevronDown className='creation-parameter-chevron' aria-hidden='true' />
          </button>
        </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content ref={contentRef} className='creation-parameter-popover'
          side='bottom' align='start' sideOffset={12} collisionPadding={16}
          aria-label='生图参数' onKeyDown={finishSelection}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            contentRef.current?.querySelector<HTMLInputElement>('input:checked')?.focus();
          }}>
          <section className='creation-parameter-section' aria-labelledby={`${id}-ratio-title`}>
            <h2 id={`${id}-ratio-title`}>画面比例</h2>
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
            <h2 id={`${id}-resolution-title`}>分辨率</h2>
            <div className='creation-resolution-list' role='radiogroup' aria-labelledby={`${id}-resolution-title`}>
              {RESOLUTIONS.map((resolution) => (
                <label className='creation-resolution-choice creation-choice' key={resolution}>
                  <input type='radio' name={`${id}-resolution`} value={resolution} checked={value.resolution === resolution}
                    onClick={() => setOpen(false)}
                    onChange={() => { onChange({ ...value, resolution }); setOpen(false); }} />
                  <span>{resolution}</span>
                </label>
              ))}
            </div>
          </section>
          <section className='creation-parameter-section' aria-labelledby={`${id}-watermark-title`}>
            <h2 id={`${id}-watermark-title`}>水印</h2>
            <label className='creation-watermark-option'>
              <input type='checkbox' checked={value.watermark ?? true} disabled={disabled}
                onChange={(event) => onChange({ ...value, watermark: event.target.checked })} />
              添加“AI 生成”水印
            </label>
          </section>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
