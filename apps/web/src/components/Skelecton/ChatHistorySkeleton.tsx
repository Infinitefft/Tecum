import Skeleton from 'react-loading-skeleton';
import 'react-loading-skeleton/dist/skeleton.css';

import styles from './ChatHistorySkeleton.module.css';

const rowWidths = ['84%', '68%', '91%', '74%', '82%', '62%', '88%', '76%'];

export function ChatHistorySkeleton() {
  return (
    <div className={styles.root} role='status' aria-label='正在加载会话' aria-busy='true'>
      <div aria-hidden='true'>
        <div className={styles.heading}>
          <Skeleton width={92} height={16} borderRadius={5} inline
            baseColor='#eef0ed' highlightColor='#f8faf7' />
        </div>
        {rowWidths.map((width) => (
          <div className={styles.row} key={width}>
            <Skeleton width={width} height={14} borderRadius={5} inline containerClassName={styles.line}
              baseColor='#eef0ed' highlightColor='#f8faf7' />
          </div>
        ))}
      </div>
    </div>
  );
}
