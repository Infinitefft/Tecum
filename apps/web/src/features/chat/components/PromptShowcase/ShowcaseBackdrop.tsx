import styles from './ShowcaseBackdrop.module.css';

export function ShowcaseBackdrop() {
  return (
    <svg
      className={styles.art}
      viewBox='0 0 1200 300'
      preserveAspectRatio='none'
      aria-hidden='true'
    >
      <defs>
        <filter
          id='chat-crayon'
          x='-2%'
          y='-10%'
          width='104%'
          height='120%'
          colorInterpolationFilters='sRGB'
        >
          <feTurbulence type='fractalNoise' baseFrequency='.42' numOctaves='2' result='noise' />
          <feDisplacementMap
            in='SourceGraphic'
            in2='noise'
            scale='4'
            xChannelSelector='R'
            yChannelSelector='G'
          />
          <feComposite in2='noise' operator='in' />
        </filter>
      </defs>
      <g className={styles.wash} strokeWidth='98'>
        <path stroke='#ffbf87' d='M-40 193 Q174 -54 424 118 T790 151' />
        <path stroke='#83d6b9' d='M475 149 C685 353 873 -36 1064 163 S1230 215 1280 183' />
      </g>
      <g filter='url(#chat-crayon)'>
        <path
          className={styles.ribbon}
          pathLength='1'
          stroke='#708ee8'
          strokeWidth='9'
          d='M-20 110 C92 274 129 55 281 147 S785 7 651 13 S379 233 681 171 S1018 60 944 162 S1120 153 1220 125'
        />
        <g className={styles.marks} strokeWidth='4'>
          <path
            stroke='#ff9563'
            d='M118 66 Q232 -21 172 49 T219 47 T257 41 M763 273 C729 242 822 201 820 241 S747 286 780 246 S864 240 798 271'
          />
          <path
            stroke='#f9b93e'
            d='M17 205Q53 178 78 188M21 214Q58 189 84 195 M285 42l27 -31 -16 35 33 -33 -19 32 32 -27 M850 225l39 -28 -27 29 32 -18'
          />
          <path
            stroke='#86b994'
            d='M222 263Q279 208 360 251T514 246 M229 268Q280 219 351 256 M983 44l25 -14 -14 17 20 -12'
          />
          <path
            stroke='#909de4'
            d='M1085 53 C1228 -27 1084 93 1111 73 S1214 29 1142 82 M253 275l39 -19 -25 22 37 -20'
          />
          <path
            stroke='#f4b14b'
            strokeWidth='2.5'
            d='M219 250Q279 197 354 239T509 232 M681 91Q774 -1 839 19 M695 90Q783 9 828 25'
          />
          <path
            stroke='#81bf9e'
            strokeWidth='8'
            strokeDasharray='1 17'
            d='M482 38l57 -21M499 49l39 -14M1157 195l42 -35M1164 212l37 -29'
          />
          <path
            stroke='#8298e6'
            strokeWidth='7'
            strokeDasharray='1 15'
            d='M65 240l50 23M79 234l51 23'
          />
        </g>
      </g>
    </svg>
  );
}
