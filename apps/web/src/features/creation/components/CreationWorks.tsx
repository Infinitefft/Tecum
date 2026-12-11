import { useQuery } from '@tanstack/react-query';
import { Images } from 'lucide-react';
import { Link } from 'react-router-dom';

import { listCreationImages } from '@/api/creation';
import { routePaths } from '@/app/routePaths';
import { Masonry } from '@/components/Masonry/Masonry';
import { useAuthStore } from '@/store/auth-store';

import { CreationImage } from './CreationMessageContent';

export function CreationWorks() {
  const user = useAuthStore((state) => state.user);
  const sessionVersion = useAuthStore((state) => state.sessionVersion);
  const bootstrapStatus = useAuthStore((state) => state.bootstrapStatus);
  const query = useQuery({
    queryKey: ['creation-images', sessionVersion],
    queryFn: ({ signal }) => listCreationImages(signal),
    enabled: Boolean(user),
    gcTime: 0,
    retry: false,
  });

  if (bootstrapStatus === 'pending' || (user && query.isPending)) {
    return <div className='creation-empty' role='status'>正在加载作品…</div>;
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
      <Masonry items={query.data.map((image) => ({
        id: image.id,
        content: <div className='creation-work'><CreationImage src={image.url} /></div>,
      }))} />
    </div>
  );
}
