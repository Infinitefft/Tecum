import { Masonry } from '@/components/Masonry/Masonry';

import { ImageSkeleton } from './ImageSkeleton';

const ratios = ['4 / 5', '1', '4 / 3', '1', '4 / 5', '4 / 5', '1', '4 / 3', '1', '4 / 5', '1', '4 / 5', '1', '4 / 3', '1'];

export function MasonryPlaceholder({ index }: { index: number }) {
  return (
    <div style={{ aspectRatio: ratios[index % ratios.length] }}>
      <ImageSkeleton width='100%' height='100%' borderRadius={16} />
    </div>
  );
}

const placeholders = ratios.map((_, index) => ({
  id: `placeholder-${index}`,
  content: <MasonryPlaceholder index={index} />,
}));

export function MasonrySkeleton({ gap }: { gap?: number }) {
  return <Masonry items={placeholders} gap={gap} />;
}
