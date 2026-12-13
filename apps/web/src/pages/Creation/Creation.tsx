import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { routePaths } from '@/app/routePaths';
import creationEntryIcon from '@/assets/icons/creation-entry.svg';
import { SlidingIndicator } from '@/components/SlidingIndicator/SlidingIndicator';
import { CreationComposer } from '@/features/creation/components/CreationComposer';
import { CreationWorks } from '@/features/creation/components/CreationWorks';
import { useAuthStore } from '@/store/auth-store';

import './Creation.less';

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
        <div className='creation-home'>
          <div className='creation-intro'>
            <img className='creation-brand' src={creationEntryIcon} width={48} height={48} alt='' />
            <h1>今天，想把什么变成画面？</h1>
          </div>

          <CreationComposer key={sessionVersion} />
        </div>
      )}
    </section>
  );
}
