import { ArrowUp, ChevronDown, Image, Images, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { routePaths } from '@/app/routePaths';
import creationEntryIcon from '@/assets/icons/creation-entry.svg';

import './Creation.less';

export function Creation() {
  const [searchParams] = useSearchParams();
  const isWorks = searchParams.get('view') === 'works';
  const [prompt, setPrompt] = useState('');
  const [ratio, setRatio] = useState('auto');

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

          <div className='creation-composer'>
            <label className='sr-only' htmlFor='creation-prompt'>描述你想创作的图片</label>
            <textarea
              id='creation-prompt'
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder='描述你想创作的画面，试着说说主体、场景和风格…'
              rows={4}
            />
            <div className='creation-composer-toolbar'>
              <div className='creation-parameters'>
                <span className='creation-mode'><Image size={17} aria-hidden='true' />图片生成</span>
                <button className='creation-parameter' type='button' disabled>
                  Seedream <ChevronDown size={13} aria-hidden='true' />
                </button>
                <label className='creation-ratio'>
                  <SlidersHorizontal size={15} aria-hidden='true' />
                  <span className='sr-only'>图片比例</span>
                  <select value={ratio} onChange={(event) => setRatio(event.target.value)}>
                    <option value='auto'>智能比例</option>
                    <option value='1:1'>1:1 方形</option>
                    <option value='16:9'>16:9 横图</option>
                    <option value='9:16'>9:16 竖图</option>
                  </select>
                </label>
                {/* 模型版本确定后再接入实际支持的分辨率，当前不展示虚构档位。 */}
                <button className='creation-parameter' type='button' disabled>
                  默认分辨率 <ChevronDown size={13} aria-hidden='true' />
                </button>
              </div>
              <button className='creation-send' type='button' disabled aria-label='生成图片（即将开放）' title='图片生成即将开放'>
                <ArrowUp size={21} aria-hidden='true' />
              </button>
            </div>
          </div>
          <p className='creation-availability'>图片生成即将开放</p>
        </div>
      )}
    </section>
  );
}
