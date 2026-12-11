import { Images } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';

import { routePaths } from '@/app/routePaths';
import creationEntryIcon from '@/assets/icons/creation-entry.svg';
import { CreationComposer } from '@/features/creation/components/CreationComposer';
import { useAuthStore } from '@/store/auth-store';

import './Creation.less';

export function Creation() {
  const [searchParams] = useSearchParams();
  const isWorks = searchParams.get('view') === 'works';
  const sessionVersion = useAuthStore((state) => state.sessionVersion);

  return (
    <section className='creation-page' aria-label='创作工作区'>
      <header className='creation-header'>
        <nav className='creation-navigation' aria-label='创作导航'>
          <Link to={routePaths.creation} aria-current={!isWorks ? 'page' : undefined}>创作</Link>
          <Link to={`${routePaths.creation}?view=works`} aria-current={isWorks ? 'page' : undefined}>我的作品</Link>
        </nav>
      </header>

      {isWorks ? (
        <div className='creation-empty'>
          <span className='creation-empty-icon'><Images size={30} strokeWidth={1.4} aria-hidden='true' /></span>
          <h1>你的灵感，会在这里留下来</h1>
          <p>生成的作品将在这里展示。</p>
          <Link className='creation-start-link' to={routePaths.creation}>开始创作</Link>
        </div>
      ) : (
        <div className='creation-home'>
          <div className='creation-intro'>
            <img className='creation-brand' src={creationEntryIcon} width={48} height={48} alt='' />
            <h1>今天，想把什么变成画面？</h1>
            <p>从一个想法开始，让灵感有自己的模样。</p>
          </div>

          <CreationComposer key={sessionVersion} />
          <p className='creation-availability'>描述画面开始创作，也可以在会话中继续修改图片。</p>
        </div>
      )}
    </section>
  );
}
