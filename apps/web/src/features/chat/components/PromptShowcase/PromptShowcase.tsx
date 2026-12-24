import dog from '@/assets/images/chat/dog.webp';
import image from '@/assets/images/chat/image.webp';
import lighthouse from '@/assets/images/chat/lighthouse.webp';
import mountains from '@/assets/images/chat/mountains.webp';
import video from '@/assets/images/chat/video.webp';
import web from '@/assets/images/chat/web.webp';

import styles from './PromptShowcase.module.css';
import { ShowcaseBackdrop } from './ShowcaseBackdrop';
import { TravelMap } from './TravelMap/TravelMap';
import { WritingPaper } from './WritingPaper/WritingPaper';

const items = [
  { id: 'image', label: '图片创作', art: image, prompt: '请帮我创作一张图片，画面是' },
  { id: 'travel', label: '旅行规划', art: <TravelMap />, prompt: '请帮我规划一趟旅行，目的地是' },
  { id: 'writing', label: '撰写文章', art: <WritingPaper />, prompt: '请帮我写一篇文章，主题是' },
  { id: 'video', label: '视频生成', art: video, prompt: '请帮我生成一段视频，内容是' },
  { id: 'web', label: '网页开发', art: web, prompt: '请帮我开发一个网页，需求是' },
] as const;

interface PromptShowcaseProps {
  onSelect: (item: (typeof items)[number]) => void;
}

export function PromptShowcase({ onSelect }: PromptShowcaseProps) {
  return (
    <div className={styles.showcase} role='group' aria-label='快捷提示词'>
      <ShowcaseBackdrop />
      {items.map((item) => (
        <button key={item.id} type='button' className={styles.card} onClick={() => onSelect(item)}>
          <span className={styles.frame} data-art={item.id}>
            {item.id === 'image' && (
              <>
                <img src={mountains} alt='' draggable={false} />
                <img src={dog} alt='' draggable={false} />
                <img src={lighthouse} alt='' draggable={false} />
              </>
            )}
            {item.id === 'video' && <span className={styles.film} aria-hidden='true' />}
            {item.id === 'web' && (
              <span className={styles.window} aria-hidden='true'>
                <svg viewBox='0 0 100 60' fill='none' strokeWidth='3' strokeLinecap='round'>
                  <path stroke='#ffba81' d='M8 18h16m-8 16h13m-21 16h17' />
                  <path stroke='#90dace' d='M30 18h20M16 26h12m7 8h15M24 42h18' />
                  <path stroke='#9cbfff' d='M34 26h22M48 42h9M31 50h10' />
                  <path stroke='#ffe8c6' d='M82 15l-5 4 5 4m7-8 5 4-5 4m-2-11-3 14' />
                </svg>
              </span>
            )}
            {typeof item.art === 'string' ? (
              <img src={item.art} alt='' draggable={false} />
            ) : (
              item.art
            )}
          </span>
          {item.label}
        </button>
      ))}
    </div>
  );
}
