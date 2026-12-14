import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { routePaths } from '@/app/routePaths';
import creationEntryIcon from '@/assets/icons/creation-entry.svg';
import { SlidingIndicator } from '@/components/SlidingIndicator/SlidingIndicator';
import { CreationComposer } from '@/features/creation/components/CreationComposer';
import { CreationWorks } from '@/features/creation/components/CreationWorks';
import { useAuthStore } from '@/store/auth-store';

import './Creation.less';

const categories = ['推荐', '人物', '场景', '插画', '3D', '海报', '摄影'];

function RecommendationCategories() {
  const [selected, setSelected] = useState(categories[0]);

  return (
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
        {categories.map((category) => (
          <button key={category} type='button' aria-pressed={selected === category}
            onClick={() => setSelected(category)}>
            {category}
          </button>
        ))}
      </div>
    </div>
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
          <section className='creation-recommendations' aria-label='推荐模板'>
            <RecommendationCategories />
            <CreationWorks key={sessionVersion} recommendations />
          </section>
        </>
      )}
    </section>
  );
}
