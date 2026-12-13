import Skeleton from 'react-loading-skeleton';
import 'react-loading-skeleton/dist/skeleton.css';

import styles from './ImageSkeleton.module.css';

type ImageSkeletonProps = {
  width?: number | string;
  height?: number | string;
  borderRadius?: number;
  className?: string;
};

/** 单张图片的加载占位；加载状态和图片请求由使用方管理。 */
export function ImageSkeleton({ width = 240, height = 180, borderRadius = 20, className = '' }: ImageSkeletonProps) {
  return (
    <div className={`${styles.root} ${className}`} style={{ width, height, borderRadius }}
      role='status' aria-label='正在加载图片' aria-busy='true'>
      <Skeleton width='100%' height='100%' borderRadius={0} inline
        baseColor='var(--skeleton-base)' highlightColor='var(--skeleton-highlight)' duration={1.4} containerClassName={styles.fill} />
    </div>
  );
}
