import { useQuery } from '@tanstack/react-query';
import { Download, X } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { listTemplateCategories, listTemplates, type CreationTemplate } from '@/api/creation';
import { routePaths } from '@/app/routePaths';
import creationEntryIcon from '@/assets/icons/creation-entry.svg';
import { AppTooltip } from '@/components/AppTooltip/AppTooltip';
import { Glass } from '@/components/LiquidGlass/LiquidGlass';
import { Masonry } from '@/components/Masonry/Masonry';
import { ImageSkeleton } from '@/components/Skelecton/ImageSkeleton';
import { MasonrySkeleton } from '@/components/Skelecton/MasonrySkeleton';
import { SlidingIndicator } from '@/components/SlidingIndicator/SlidingIndicator';
import { CreationComposer, type CreationComposerHandle } from '@/features/creation/components/CreationComposer';
import { CreationWorks } from '@/features/creation/components/CreationWorks';
import { useAuthStore } from '@/store/auth-store';

import './Creation.less';

function TemplateImage({ image, onOpen }: { image: CreationTemplate; onOpen: (preview: string) => void }) {
  const card = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState('');
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (!entry.contentRect.width) return;
      const target = entry.contentRect.width * window.devicePixelRatio;
      const width = target <= 320 ? 320 : target <= 640 ? 640 : 960;
      setSrc(width < image.width ? `${image.url}?width=${width}` : image.url);
    });
    if (card.current) observer.observe(card.current);
    return () => observer.disconnect();
  }, [image]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  return (
    <div ref={card} className='creation-work' style={{ aspectRatio: `${image.width} / ${image.height}` }}>
      {status === 'loading' && <ImageSkeleton width='100%' height='100%' borderRadius={16} />}
      {status === 'failed' ? <div className='creation-template-error'>图片加载失败</div> : (
        src && <img className='creation-work-thumbnail' src={src} alt={image.title}
          width={image.width} height={image.height} data-ready={status === 'ready'}
          onLoad={() => setStatus('ready')} onError={() => setStatus('failed')} />
      )}
      {status === 'ready' && (
        <button className='creation-template-open' type='button' aria-label={`查看模板：${image.title}`} onClick={() => onOpen(src)} />
      )}
    </div>
  );
}

function Recommendations({ onUse }: { onUse: (prompt: string) => void }) {
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null);
  const [detail, setDetail] = useState<(CreationTemplate & { preview: string }) | null>(null);
  useEffect(() => {
    if (!detail || detail.preview === detail.url) return;
    const original = new Image();
    original.src = detail.url;
    void original.decode().then(() => {
      setDetail(current => current === detail ? { ...detail, preview: detail.url } : current);
    }).catch(() => {
      // 原图不可用时保留已经显示的缩略图。
    });
    return () => original.removeAttribute('src');
  }, [detail]);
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
          <Masonry lazyRoot='.creation-template-scroll' gap={12} items={templates.data.map((image) => ({
            id: image.id,
            aspectRatio: image.width / image.height,
            placeholder: <ImageSkeleton width='100%' height='100%' borderRadius={16} />,
            content: <TemplateImage image={image} onOpen={(preview) => {
              setDetail({ ...image, preview });
              dialog?.showModal();
            }} />,
          }))} />
        )}
      </div>
      <dialog className='creation-template-dialog' ref={setDialog} aria-labelledby='creation-template-title'
        onClose={() => setDetail(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog?.close();
        }}>
        {detail && (
          <Glass className='creation-template-detail'
            style={{ '--creation-template-ratio': detail.width / detail.height } as CSSProperties}>
            <img src={detail.preview} alt={detail.title} width={detail.width} height={detail.height} />
            <div className='creation-template-info'>
              <AppTooltip label='下载图片' side='bottom' container={dialog}>
                <a className='creation-template-download' href={detail.url} download={`${detail.title}.png`} aria-label='下载图片'>
                  <Download size={20} />
                </a>
              </AppTooltip>
              <AppTooltip label='关闭' side='bottom' container={dialog}>
                <button className='creation-template-close' type='button' aria-label='关闭' onClick={() => dialog?.close()}>
                  <X size={20} />
                </button>
              </AppTooltip>
              <h2 id='creation-template-title'>{detail.title}</h2>
              <p>{detail.prompt}</p>
              <button className='creation-template-use' type='button' onClick={() => {
                dialog?.close();
                onUse(detail.prompt);
              }}>使用提示词</button>
            </div>
          </Glass>
        )}
      </dialog>
    </section>
  );
}

export function Creation() {
  const composer = useRef<CreationComposerHandle>(null);
  const [searchParams] = useSearchParams();
  const isWorks = searchParams.get('view') === 'works';
  const [activeLink, setActiveLink] = useState<HTMLAnchorElement | null>(null);
  const sessionVersion = useAuthStore((state) => state.sessionVersion);

  return (
    <section className='creation-page' data-view={isWorks ? 'works' : 'create'} aria-label='创作工作区'>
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

            <CreationComposer key={sessionVersion} ref={composer} />
          </div>
          <Recommendations onUse={(text) => composer.current?.fillPrompt(text)} />
        </>
      )}
    </section>
  );
}
