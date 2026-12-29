import Skeleton from 'react-loading-skeleton';
import 'react-loading-skeleton/dist/skeleton.css';

import styles from './ChatHistorySkeleton.module.css';

const rowWidths = ['84%', '68%', '91%', '74%', '82%', '62%', '88%', '76%', '65%', '86%', '72%', '80%'];

export function ChatHistorySkeleton() {
  return (
    <div className={styles.root} role='status' aria-label='正在加载会话' aria-busy='true'>
      <div aria-hidden='true'>
        {rowWidths.map((width) => (
          <div className={styles.row} key={width}>
            <Skeleton width={width} height={14} borderRadius={5} inline containerClassName={styles.line}
              baseColor='var(--skeleton-base)' highlightColor='var(--skeleton-highlight)' duration={1.4} />
          </div>
        ))}
      </div>
    </div>
  );
}
