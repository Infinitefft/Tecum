import { useId } from 'react';

import landscape from '@/assets/images/chat/travel.webp';

import styles from './TravelMap.module.css';

const route = 'M18 84 Q33 55 62 80 T108 77 C103 60 137 72 141 55 S171 48 184 37';

export function TravelMap() {
  const id = useId();
  return (
    <svg className={styles.map} viewBox='0 0 204 124' aria-hidden='true'>
      <defs>
        <clipPath id={id}>
          <path d='M4 20L42 4 83 17 124 3 164 15 200 5V103L163 116 125 106 83 120 43 106 4 119Z' />
        </clipPath>
        <mask id={id + '-route'}>
          <path
            className={styles.line}
            d={route}
            fill='none'
            stroke='white'
            strokeWidth='10'
            pathLength='1'
          />
        </mask>
        <g id={id + '-sheet'} clipPath={'url(#' + id + ')'}>
          <image href={landscape} width='204' height='124' preserveAspectRatio='xMidYMid slice' />
          <path className={styles.fold} fill='#392b27' d='M42 0H83V124H42ZM124 0H164V124H124Z' />
          <path stroke='#fff9df' opacity='.5' d='M42 0v124M83 0v124M124 0v124M164 0v124' />
          <path
            fill='none'
            stroke='#ffefd1'
            strokeWidth='7'
            strokeLinejoin='round'
            d='M4 20L42 4 83 17 124 3 164 15 200 5V103L163 116 125 106 83 120 43 106 4 119Z'
          />
        </g>
      </defs>
      {[
        [0, 83],
        [83, 41],
        [124, 80],
      ].map(([x, width]) => (
        <svg key={x} x={x} width={width} height='124' viewBox={`${x} 0 ${width} 124`}>
          <use href={'#' + id + '-sheet'} />
        </svg>
      ))}
      <g mask={'url(#' + id + '-route)'} fill='none'>
        <path d={route} stroke='#fff1cd' strokeWidth='6' />
        <path
          d={route}
          stroke='#ff5536'
          strokeWidth='3.5'
          strokeDasharray='5 6'
          strokeLinecap='round'
        />
      </g>
      <circle cx='18' cy='84' r='4' fill='#ff5536' stroke='white' />
      <circle
        className={styles.dot}
        r='3.5'
        fill='#ff5536'
        stroke='white'
        style={{ offsetPath: `path('${route}')` }}
      />
      <g className={styles.pin}>
        <path fill='#f43e25' stroke='#fff5d8' d='M184 38Q165 17 184 15Q203 17 184 38' />
        <circle cx='184' cy='23' r='3.8' fill='white' />
      </g>
    </svg>
  );
}
