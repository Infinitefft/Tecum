import Skeleton from 'react-loading-skeleton';
import 'react-loading-skeleton/dist/skeleton.css';

import styles from './ConversationSkeleton.module.css';

function TextLines() {
  return (
    <div className={styles.lines}>
      <Skeleton width='95%' />
      <Skeleton width='85%' />
      <Skeleton width='51%' />
    </div>
  );
}

export function ChatDetailSkeleton() {
  return (
    <div className={styles.chat} role='status' aria-label='正在加载聊天记录' aria-busy='true'>
      <div className={styles.question}><Skeleton /></div>
      <TextLines />
      <div className={styles.card}>
        <Skeleton width='32%' height={21} />
        <div className={styles.label}><Skeleton width='15%' /><Skeleton width={40} /></div>
        <div className={styles.track}><Skeleton height={11} /></div>
        <div className={styles.options}>
          {[1, 2, 3].map(id => <div key={id}><Skeleton width='62%' /></div>)}
        </div>
      </div>
      <div className={styles.card}>
        <Skeleton width='30%' height={21} />
        <div>
          {['32%', '46%', '28%'].map(width => (
            <div className={styles.task} key={width}>
              <Skeleton width={22} height={22} circle />
              <Skeleton width={width} />
            </div>
          ))}
        </div>
        <div className={styles.map} aria-hidden='true'>
          <svg viewBox='0 0 610 200' preserveAspectRatio='none'>
            <path fill='currentColor' opacity='.35' d='M0 0H230L188 140Q180 170 148 158L0 134ZM450 0H610V76L450 60Q424 57 433 36Z' />
            <path fill='none' stroke='var(--surface)' strokeWidth='10'
              d='M-5 54Q130 65 363 157Q397 170 402 205M80 205L142 -5M210 94L238 -5M256 206L360 -5M320 86C441 121 414 119 497 85Q555 62 620 56M471 94L499 205M-5 151Q56 133 103 144' />
          </svg>
          <svg viewBox='0 0 44 60' className={styles.pin}>
            <path fill='currentColor' fillRule='evenodd' d='M22 60C17 54 0 32 0 22a22 22 0 1 1 44 0C44 32 27 54 22 60ZM22 13a9 9 0 1 0 0 18a9 9 0 1 0 0-18Z' />
          </svg>
        </div>
      </div>
      <TextLines />
    </div>
  );
}

export function CreationDetailSkeleton() {
  return (
    <div className={styles.root} role='status' aria-label='正在加载创作记录' aria-busy='true'>
      {[0, 1].map(index => (
        <div className={styles.round} key={index}>
          <div className={styles.prompt}><Skeleton height={index ? 72 : 98} borderRadius={18} /></div>
          <Skeleton width='min(185px, 70%)' height={14} />
          <div className={styles.image}><Skeleton height='100%' borderRadius={18} /></div>
        </div>
      ))}
    </div>
  );
}
