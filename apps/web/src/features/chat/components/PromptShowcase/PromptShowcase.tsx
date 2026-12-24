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
  { id: 'image', label: '图片创作', art: image },
  {
    id: 'travel',
    label: '旅行规划',
    art: <TravelMap />,
    prompt:
      '请为我制定一份前往【目的地】的旅行计划，使用交互式卡片展示每日行程、景点推荐、美食、住宿及交通建议，并在合适时使用地图组件展示景点分布与游览路线。',
  },
  {
    id: 'writing',
    label: '撰写文章',
    art: <WritingPaper />,
    prompt: '请用交互式组件和我确认写作需求，再帮我撰写文章。文章的主题是',
  },
  {
    id: 'video',
    label: '视频生成',
    art: (
      <svg className={styles.player} viewBox='0 0 160 101' aria-hidden='true'>
        <image href={video} width='160' height='101' />
        <g fill='white' stroke='white' strokeLinecap='round' strokeLinejoin='round'>
          <circle cx='80' cy='49' r='15' fill='#172339' fillOpacity='.28' strokeWidth='2' />
          <path d='M76 42L87 49L76 56Z' strokeWidth='2' />
          <path d='M13 88H147' strokeOpacity='.48' strokeWidth='3' />
          <path d='M13 88H62' strokeWidth='3' />
          <circle cx='62' cy='88' r='3' />
        </g>
      </svg>
    ),
  },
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
