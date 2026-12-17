import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { listTemplateCategories, listTemplates, type CreationTemplate } from '@/api/creation';
import { routePaths } from '@/app/routePaths';
import creationEntryIcon from '@/assets/icons/creation-entry.svg';
import { Masonry } from '@/components/Masonry/Masonry';
import { ImageSkeleton } from '@/components/Skelecton/ImageSkeleton';
import { MasonrySkeleton } from '@/components/Skelecton/MasonrySkeleton';
import { SlidingIndicator } from '@/components/SlidingIndicator/SlidingIndicator';
import { CreationComposer } from '@/features/creation/components/CreationComposer';
import { CreationWorks } from '@/features/creation/components/CreationWorks';
import { useAuthStore } from '@/store/auth-store';

import './Creation.less';

function TemplateImage({ image }: { image: CreationTemplate }) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  return (
    <div className='creation-work' style={{ aspectRatio: `${image.width} / ${image.height}` }}>
      {status === 'loading' && <ImageSkeleton width='100%' height='100%' borderRadius={16} />}
      {status === 'failed' ? <div className='creation-template-error'>图片加载失败</div> : (
        <img className='creation-work-thumbnail' src={image.url} alt={image.title}
          width={image.width} height={image.height} loading='lazy' data-ready={status === 'ready'}
          onLoad={() => setStatus('ready')} onError={() => setStatus('failed')} />
      )}
    </div>
  );
}

function Recommendations() {
  const [selected, setSelected] = useState('发现');
  const categories = useQuery({
    queryKey: ['creation-template-categories'],
    queryFn: ({ signal }) => listTemplateCategories(signal),
  });
  const activeCategory = selected === '发现' ? undefined : selected;
  const templates = useQuery({
    queryKey: ['creation-templates', activeCategory],
    queryFn: ({ signal }) => listTemplates(activeCategory, signal),
  });

  return (
    <section className='creation-recommendations' aria-label='发现模板'>
      <div className='creation-categories' role='group' aria-label='模板分类'>
        <span className='creation-categories-icon' aria-hidden='true'>
          <svg width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='1.9'>
            <rect x='2' y='2' width='8' height='8' rx='2.7' />
            <rect x='14' y='2' width='8' height='8' rx='2.7' />
            <rect x='2' y='14' width='8' height='8' rx='2.7' />
            <rect x='14' y='14' width='8' height='8' rx='2.7' />
          </svg>
        </span>
        <div className='creation-categories-list'>
          {['发现', ...(categories.data ?? [])].map((category) => (
            <button key={category} type='button' aria-pressed={selected === category}
              onClick={() => setSelected(category)}>
              {category}
            </button>
          ))}
        </div>
      </div>
      {categories.isError && <button type='button' onClick={() => void categories.refetch()}>重新加载分类</button>}
      {templates.isError && <button type='button' onClick={() => void templates.refetch()}>重新加载模板</button>}
      <div className='creation-template-scroll' key={selected}>
        {templates.isPending && <MasonrySkeleton gap={12} />}
        {templates.data && (
          <Masonry gap={12} items={templates.data.map((image) => ({
            id: image.id,
            content: <TemplateImage image={image} />,
          }))} />
        )}
      </div>
    </section>
  );
}

export function Creation() {
  const [searchParams] = useSearchParams();
  const isWorks = searchParams.get('view') === 'works';
  const [activeLink, setActiveLink] = useState<HTMLAnchorElement | null>(null);
  const sessionVersion = useAuthStore((state) => state.sessionVersion);

  return (
    <section className='creation-page' aria-label='创作工作区'>
      <header className='creation-header'>
        <nav className='creation-navigation' aria-label='创作导航'>
          <SlidingIndicator target={activeLink} className='creation-navigation-indicator' />
          <Link
            ref={!isWorks ? setActiveLink : undefined}
            to={routePaths.creation}
            aria-current={!isWorks ? 'page' : undefined}
          >
            创作
          </Link>
          <Link
            ref={isWorks ? setActiveLink : undefined}
            to={`${routePaths.creation}?view=works`}
            aria-current={isWorks ? 'page' : undefined}
          >
            我的
          </Link>
        </nav>
      </header>

      {isWorks ? (
        <CreationWorks key={sessionVersion} />
      ) : (
        <>
          <div className='creation-home'>
            <div className='creation-intro'>
              <img className='creation-brand' src={creationEntryIcon} width={44} height={44} alt='' />
              <h1>今天，想把什么变成画面？</h1>
            </div>

            <CreationComposer key={sessionVersion} />
          </div>
          <Recommendations />
        </>
      )}
    </section>
  );
}
