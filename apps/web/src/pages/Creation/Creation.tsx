import { useQuery } from '@tanstack/react-query';
import { Download, X } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { listTemplates, type CreationTemplate } from '@/api/creation';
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
import { useThumbnail } from '@/features/creation/components/useThumbnail';
import { useAuthStore } from '@/store/auth-store';

import './Creation.less';

function TemplateImage({ image, onOpen }: { image: CreationTemplate; onOpen: (preview: string) => void }) {
  const { card, src } = useThumbnail(image);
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

const templateCategories = ['发现', '人物', '建筑', '海报', '美食', '风景'];

function Recommendations({ expanded, onToggle, onUse }: {
  expanded: boolean;
  onToggle: () => void;
  onUse: (prompt: string) => void;
}) {
  const toggleLabel = expanded ? '收起图库，显示输入框' : '展开图库';
  const visitId = useId();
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
  const activeCategory = selected === '发现' ? undefined : selected;
  const templates = useQuery({
    queryKey: ['creation-templates', visitId, activeCategory],
    staleTime: Infinity,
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
          {templateCategories.map((category) => (
            <button key={category} type='button' aria-pressed={selected === category}
              onClick={() => setSelected(category)}>
              {category}
            </button>
          ))}
        </div>
        <AppTooltip label={toggleLabel} side='bottom'>
          <button type='button' className='creation-gallery-toggle' aria-label={toggleLabel}
            aria-expanded={expanded} aria-controls='creation-gallery' onClick={onToggle}>
            <svg width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='currentColor'
              strokeWidth='1.7' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>
              <path d='M4 11v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M8 16h8' />
              <path d='m7 9 5-5 5 5' />
            </svg>
          </button>
        </AppTooltip>
      </div>
      {templates.isError && <button type='button' onClick={() => void templates.refetch()}>重新加载模板</button>}
      <div id='creation-gallery' className='creation-template-scroll' key={selected}>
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
  const initialMode = searchParams.get('mode') === 'video' ? 'video' : 'image';
  const [expanded, setExpanded] = useState(false);
  const page = useRef<HTMLElement>(null);
  const previousTop = useRef<number | undefined>(undefined);

  function toggleGallery() {
    previousTop.current = page.current?.querySelector('.creation-recommendations')?.getBoundingClientRect().top;
    setExpanded(value => !value);
  }

  // 一次完成布局，再从切换前的可见位置平移，避免逐帧改变滚动容器高度。
  useLayoutEffect(() => {
    const gallery = page.current?.querySelector('.creation-recommendations');
    const top = previousTop.current;
    previousTop.current = undefined;
    if (!gallery || top === undefined || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const offset = top - gallery.getBoundingClientRect().top;
    // 收起时保留过渡期间的列表高度，避免底部提前露白。
    const marginBottom = `${Math.min(offset, 0)}px`;
    const motion = gallery.animate(
      [{ transform: `translateY(${offset}px)`, marginBottom }, { transform: 'translateY(0)', marginBottom }],
      { duration: 280, easing: 'cubic-bezier(.22,.75,.25,1)' },
    );
    return () => motion.cancel();
  }, [expanded]);
  const [activeLink, setActiveLink] = useState<HTMLAnchorElement | null>(null);
  const sessionVersion = useAuthStore((state) => state.sessionVersion);
  const userId = useAuthStore((state) => state.user?.id);
  const [draft, setDraft] = useState({ userId, key: sessionVersion });
  // 游客登录时沿用草稿，退出或切换账号时重建输入框。
  if (draft.userId !== userId) {
    setDraft({ userId, key: draft.userId ? sessionVersion : draft.key });
  }

  return (
    <section ref={page} className='creation-page' data-view={isWorks ? 'works' : 'create'} aria-label='创作工作区'>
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
          <div className='creation-home' inert={expanded}>
            <div className='creation-intro'>
              <img className='creation-brand' src={creationEntryIcon} width={44} height={44} alt='' />
              <h1>今天，想把什么变成画面？</h1>
            </div>

            <CreationComposer key={`${draft.key}-${initialMode}`} ref={composer} initialMode={initialMode} />
          </div>
          <Recommendations expanded={expanded} onToggle={toggleGallery} onUse={(text) => {
            if (expanded) toggleGallery();
            requestAnimationFrame(() => composer.current?.fillPrompt(text));
          }} />
        </>
      )}
    </section>
  );
}
