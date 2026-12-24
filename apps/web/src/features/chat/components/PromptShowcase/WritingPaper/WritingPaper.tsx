import styles from './WritingPaper.module.css';

const handwriting =
  'M40 101 C47 96 58 89 54 94 S39 104 49 100 Q64 93 59 98 T72 97 Q66 102 80 98 T87 99 Q94 96 98 99 L108 98';

export function WritingPaper() {
  return (
    <svg
      className={styles.paper}
      viewBox='0 0 144 132'
      aria-hidden='true'
      strokeLinecap='round'
      strokeLinejoin='round'
    >
      <path fill='#b9deea' stroke='#88b8ca' d='M34 15L140 20 119 129 8 126Z' />
      <path fill='#fffaf2' stroke='#e4d9cb' d='M20 9L132 11 115 102Q112 118 91 121L3 119Z' />
      <path fill='#eee3d4' d='M90 121Q105 119 104 108Q111 110 115 102Q112 117 90 121' />
      <g fill='none'>
        <path stroke='#ffdf66' opacity='.65' strokeWidth='6' d='M36 54l67 -1' />
        <g stroke='#245796' strokeWidth='1.25'>
          <path d='M38 31q19 -15 8 -5t9 1q-6 5 10 1t9 0q8 -3 13 0t24 -1 M36 43q18 -13 9 -4t9 1q-3 5 21 0' />
          <path d='M39 56q19 -14 9 -5t9 1q-2 4 9 0t7 0q4 4 13 0t12 1 M33 68q15 -11 9 -4t11 0q-3 4 21 1 M47 82q19 -15 8 -5t9 0q0 4 8 1t17 0' />
          <path
            className={styles.highlight}
            stroke='#ffd94a'
            strokeWidth='6'
            d='M40 99l66 -1'
            pathLength='1'
          />
          <path className={styles.ink} pathLength='1' d={handwriting} />
        </g>
        <path
          stroke='#409dd3'
          strokeWidth='2.3'
          d='M26 8C26 -2 40 -2 38 10L36 23C35 30 27 28 28 22L30 9'
        />
        <path stroke='#79b9e5' d='M27 7C28 0 39 0 37 10L35 23' />
        <path stroke='#649653' d='M14 113Q25 100 23 82M20 103L31 95' />
      </g>
      <path fill='#94b262' d='M19 106Q9 99 14 94Q21 98 19 106M20 105Q32 96 32 102Q29 106 20 105' />
      {[
        [23, 82],
        [31, 94],
      ].map(([x, y]) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <path
            fill='#6cb6dc'
            d='M0 0C-10 -1 -5 -8 -1 -2C-4 -10 5 -8 1 -2C7 -8 10 1 2 0C9 5 1 8 0 2C-5 9 -9 1 0 0'
          />
          <circle r='1.6' fill='#ffbd34' />
        </g>
      ))}
      <g className={styles.pen} style={{ offsetPath: `path('${handwriting}')` }}>
        <g transform='rotate(25)' strokeWidth='.6'>
          <path fill='#a79c92' stroke='#554c43' d='M-2 -12L0 0 2 -12M-2 -83v-6h4v6' />
          <rect x='-4' y='-84' width='8' height='74' rx='3' fill='#ff8057' stroke='#c35c39' />
          <path stroke='#ffd8bd' strokeWidth='1.4' d='M-2 -80v65M-3 -23h6M-3 -20h6' />
          <path stroke='#95837a' strokeWidth='2' fill='none' d='M3 -80q4 0 3 5v21' />
          <path stroke='#fff' d='M4 -80q3 0 2 5v20' />
        </g>
      </g>
    </svg>
  );
}
