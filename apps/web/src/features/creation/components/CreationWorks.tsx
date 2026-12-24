import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Images } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { deleteCreationImage, listCreationImages } from '@/api/creation';
import type { CreationWork } from '@/api/creation';
import { getApiError } from '@/api/errors';
import { routePaths } from '@/app/routePaths';
import { DeleteConfirmDialog } from '@/components/DeleteConfirmDialog/DeleteConfirmDialog';
import { Masonry } from '@/components/Masonry/Masonry';
import { ImageSkeleton } from '@/components/Skelecton/ImageSkeleton';
import { MasonryPlaceholder, MasonrySkeleton } from '@/components/Skelecton/MasonrySkeleton';
import { useAuthStore } from '@/store/auth-store';

import { CreationImage } from './CreationMessageContent';
import { useThumbnail } from './useThumbnail';

function WorkCard({ image, placeholder, onDelete }: { image: CreationWork; placeholder: ReactNode; onDelete: () => void }) {
  const { card, src } = useThumbnail(image);
  return (
    <div ref={card} className='creation-work' data-sized={!!(image.width && image.height)}>
      {src ? (
        <CreationImage src={src} original={image.url} placeholder={placeholder} onDelete={onDelete}
          originalSize={image.width && image.height ? { width: image.width, height: image.height } : undefined} />
      ) : placeholder}
    </div>
  );
}

export function CreationWorks() {
  const user = useAuthStore((state) => state.user);
  const sessionVersion = useAuthStore((state) => state.sessionVersion);
  const bootstrapStatus = useAuthStore((state) => state.bootstrapStatus);
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<CreationWork | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ['creation-images', sessionVersion],
    queryFn: ({ signal }) => listCreationImages(signal),
    enabled: Boolean(user),
    gcTime: 0,
    retry: false,
  });

  function requestDelete(image: CreationWork) {
    setDeleteError(null);
    setSelected(image);
  }

  async function confirmDelete() {
    if (!selected || isDeleting) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await deleteCreationImage(selected.thread_id, selected.id);
      queryClient.setQueryData<CreationWork[]>(['creation-images', sessionVersion], (images) =>
        images?.filter((image) => image.id !== selected.id));
      setSelected(null);
    } catch (error) {
      setDeleteError(getApiError(error)?.message ?? '删除作品失败，请稍后重试。');
    } finally {
      setIsDeleting(false);
    }
  }

  if (bootstrapStatus === 'pending' || (user && query.isPending)) {
    return <div className='creation-works'><MasonrySkeleton /></div>;
  }
  if (!user) {
    return <div className='creation-empty'>请先通过左侧账户入口登录，以查看你的作品。</div>;
  }
  if (query.isError) {
    return (
      <div className='creation-empty' role='alert'>
        <p>作品加载失败，请重试。</p>
        <button className='creation-start-link' type='button' onClick={() => { void query.refetch(); }}>重新加载</button>
      </div>
    );
  }
  if (!query.data?.length) {
    return (
      <div className='creation-empty'>
        <span className='creation-empty-icon'><Images size={30} strokeWidth={1.4} aria-hidden='true' /></span>
        <h1>你的灵感，会在这里留下来</h1>
        <p>生成的作品将在这里展示。</p>
        <Link className='creation-start-link' to={routePaths.creation}>开始创作</Link>
      </div>
    );
  }
  return (
    <div className='creation-works' aria-label='我的作品'>
      <Masonry lazyRoot='.creation-page' items={query.data.map((image, index) => {
        const aspectRatio = image.width && image.height ? image.width / image.height : undefined;
        const placeholder = aspectRatio
          ? <ImageSkeleton width='100%' height='100%' borderRadius={16} />
          : <MasonryPlaceholder index={index} />;
        return {
          id: image.id,
          aspectRatio,
          placeholder,
          content: <WorkCard image={image} placeholder={placeholder} onDelete={() => requestDelete(image)} />,
        };
      })} />
      {selected && <DeleteConfirmDialog title='删除这张作品？'
        description='图片及其存储文件将被永久删除，原会话也将无法查看或引用这张图片，此操作无法恢复。'
        error={deleteError} isDeleting={isDeleting} onCancel={() => { if (!isDeleting) setSelected(null); }}
        onConfirm={() => { void confirmDelete(); }} />}
    </div>
  );
}
