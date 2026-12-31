import React from 'react';

interface SalmonCascadeProps {
  /** Whether the Atlantic salmon run has been unlocked. */
  unlocked?: boolean;
  /** River continuity percentage (0-100) scaling water clarity and leaping activity. */
  continuity?: number;
  /** Compact strip for side panels, or larger hero banner for dialogs. */
  variant?: 'compact' | 'featured';
  /** Optional caption shown beneath the cascade illustration. */
  caption?: string;
}

const DROPLETS = [
  { x: 112, y: 128, dx: -16, dy: -22, r: 2.2, delay: '0s', dur: '1.9s' },
  { x: 118, y: 126, dx: -8, dy: -28, r: 1.7, delay: '0.18s', dur: '1.8s' },
  { x: 125, y: 127, dx: 9, dy: -24, r: 2.0, delay: '0.35s', dur: '2.0s' },
  { x: 132, y: 129, dx: 18, dy: -19, r: 1.6, delay: '0.52s', dur: '1.75s' },
  { x: 196, y: 98, dx: -18, dy: -26, r: 2.3, delay: '0.62s', dur: '2.1s' },
  { x: 204, y: 96, dx: -7, dy: -31, r: 1.8, delay: '0.78s', dur: '1.95s' },
  { x: 212, y: 97, dx: 11, dy: -25, r: 2.1, delay: '0.95s', dur: '2.05s' },
  { x: 220, y: 99, dx: 20, dy: -18, r: 1.6, delay: '1.12s', dur: '1.85s' },
  { x: 280, y: 68, dx: -14, dy: -24, r: 2.2, delay: '1.25s', dur: '2.0s' },
  { x: 288, y: 66, dx: 6, dy: -27, r: 1.8, delay: '1.42s', dur: '1.85s' },
  { x: 295, y: 68, dx: 16, dy: -20, r: 1.5, delay: '1.58s', dur: '1.9s' },
];

const BUBBLES = [
  { x: 86, y: 146, r: 2.1, delay: '0s', dur: '2.8s' },
  { x: 102, y: 149, r: 1.5, delay: '0.6s', dur: '2.4s' },
  { x: 138, y: 144, r: 2.4, delay: '1.1s', dur: '3.1s' },
  { x: 174, y: 116, r: 1.9, delay: '0.4s', dur: '2.6s' },
  { x: 192, y: 119, r: 1.4, delay: '1.4s', dur: '2.3s' },
  { x: 222, y: 112, r: 2.0, delay: '0.9s', dur: '2.9s' },
  { x: 256, y: 84, r: 1.8, delay: '0.2s', dur: '2.5s' },
  { x: 274, y: 88, r: 1.3, delay: '1.7s', dur: '2.2s' },
];

const GLINTS = [
  { x: 92, y: 135, delay: '0.2s' },
  { x: 148, y: 131, delay: '1.1s' },
  { x: 184, y: 103, delay: '0.7s' },
  { x: 230, y: 98, delay: '1.8s' },
  { x: 266, y: 72, delay: '1.4s' },
  { x: 316, y: 63, delay: '0.5s' },
  { x: 60, y: 138, delay: '1.6s' },
];

const MIST = [
  { x: 112, y: 126, rx: 28, ry: 10, delay: '0s' },
  { x: 198, y: 96, rx: 26, ry: 9, delay: '1.2s' },
  { x: 280, y: 66, rx: 24, ry: 8, delay: '2.1s' },
];

function SalmonShape({ coral }: { coral: boolean }) {
  const belly = coral ? '#fce5d4' : '#e6f2f4';
  const flank = coral ? '#e88263' : '#76a6b2';
  const back = coral ? '#365863' : '#3a6169';
  const fin = coral ? '#d96b4d' : '#a9cfd6';
  return (
    <g className="sc-fish-body">
      {/* Caudal (forked tail) fin */}
      <path d="M-21,0 L-32,-8 L-28,0 L-32,8 Z" fill={fin} />
      {/* Dorsal & anal fins */}
      <path d="M-3,-6 L3,-13 L10,-5 Z" fill={fin} opacity="0.92" />
      <path d="M-9,5 L-5,10 L1,5 Z" fill={fin} opacity="0.85" />
      {/* Streamlined body */}
      <path
        d="M-22,0 C-15,-8 4,-9 21,-1 C23,0 23,1 21,2 C4,9 -15,8 -22,0 Z"
        fill={flank}
      />
      {/* Darker dorsal stripe & silver belly */}
      <path
        d="M-19,-1 C-11,-7 6,-8 20,-1 C9,-2 -6,-1 -19,-1 Z"
        fill={back}
        opacity="0.82"
      />
      <path
        d="M-16,2 C-6,7 7,7 19,1.5 C8,4 -6,4 -16,2 Z"
        fill={belly}
        opacity="0.92"
      />
      {/* Specular scale dots */}
      <circle cx="-6" cy="-2" r="0.9" fill="#183238" opacity="0.55" />
      <circle cx="0" cy="-3" r="0.9" fill="#183238" opacity="0.55" />
      <circle cx="6" cy="-2" r="0.8" fill="#183238" opacity="0.5" />
      <circle cx="-11" cy="-1" r="0.8" fill="#183238" opacity="0.45" />
      {/* Pectoral fin & eye */}
      <path d="M4,2 L-2,7 L7,4 Z" fill={belly} opacity="0.8" />
      <circle cx="15" cy="-1.2" r="1.5" fill="#13262b" />
      <circle cx="15.5" cy="-1.7" r="0.55" fill="#ffffff" />
    </g>
  );
}

export function SalmonCascade({
  unlocked = false,
  continuity = 50,
  variant = 'compact',
  caption,
}: SalmonCascadeProps) {
  const clarity = Math.max(0, Math.min(1, continuity / 80));
  const id = React.useId().replace(/:/g, '');
  const showThird = unlocked || continuity >= 56;
  const showSecond = unlocked || continuity >= 32;

  return (
    <figure className={`salmon-cascade ${variant}`} data-unlocked={unlocked || undefined}>
      <svg
        viewBox="0 0 360 164"
        role="img"
        aria-label={
          unlocked
            ? 'Animierte Fischtreppe mit Wasserkaskaden und springenden Lachsen'
            : 'Animierte Wasserkaskade mit wandernden Fischen'
        }
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <linearGradient id={`sc-sky-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={unlocked ? '#c8e9f2' : '#d2e2e0'} />
            <stop offset="65%" stopColor={unlocked ? '#f4f0dc' : '#e6ebe3'} />
            <stop offset="100%" stopColor="#cce0d1" />
          </linearGradient>
          <linearGradient id={`sc-water-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={unlocked ? '#38a3ad' : '#4a8889'} />
            <stop offset="55%" stopColor={unlocked ? '#21758a' : '#356a6f'} />
            <stop offset="100%" stopColor={unlocked ? '#164d63' : '#254a52'} />
          </linearGradient>
          <linearGradient id={`sc-fall-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e8fdff" stopOpacity="0.95" />
            <stop offset="35%" stopColor="#7cd6e0" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#dcfaff" stopOpacity="0.96" />
          </linearGradient>
          <linearGradient id={`sc-stone-${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#8c9284" />
            <stop offset="55%" stopColor="#666f62" />
            <stop offset="100%" stopColor="#465047" />
          </linearGradient>
          <radialGradient id={`sc-sun-${id}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff4be" stopOpacity="0.88" />
            <stop offset="60%" stopColor="#ffe599" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#ffe599" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Background sky & valley glow */}
        <rect width="360" height="164" fill={`url(#sc-sky-${id})`} />
        <circle cx="305" cy="28" r="46" fill={`url(#sc-sun-${id})`} />

        {/* Distant Eifel hills */}
        <path
          d="M0,74 Q58,36 122,58 T254,44 Q310,24 360,48 L360,164 L0,164 Z"
          fill={unlocked ? '#7fa987' : '#859d84'}
          opacity="0.58"
        />
        <path
          d="M0,92 Q74,56 154,76 T304,52 Q335,44 360,56 L360,164 L0,164 Z"
          fill={unlocked ? '#558765' : '#638067'}
          opacity="0.68"
        />

        {/* Upper river reach & grassy left/right banks */}
        <path
          d="M286,52 L360,52 L360,82 L262,82 Z"
          fill={`url(#sc-water-${id})`}
        />
        <path
          d="M196,80 L282,80 L282,114 L176,114 Z"
          fill={`url(#sc-water-${id})`}
        />
        <path
          d="M108,110 L198,110 L198,144 L0,144 L0,126 L108,126 Z"
          fill={`url(#sc-water-${id})`}
        />
        {/* Deep lower foreground pool */}
        <path
          d="M0,128 Q54,122 118,128 T238,126 Q300,118 360,104 L360,164 L0,164 Z"
          fill={`url(#sc-water-${id})`}
          opacity={0.86 + clarity * 0.14}
        />

        {/* Stone fishway weir steps & mossy boulders */}
        <g fill={`url(#sc-stone-${id})`}>
          {/* Step 3 (upper weir) */}
          <path d="M278,48 Q289,45 297,50 L300,82 L274,82 Z" />
          {/* Step 2 (middle weir) */}
          <path d="M192,78 Q204,74 214,80 L216,114 L188,114 Z" />
          {/* Step 1 (lower weir) */}
          <path d="M106,108 Q119,104 128,110 L132,144 L101,144 Z" />
          {/* Foreground bank boulders */}
          <ellipse cx="32" cy="144" rx="28" ry="13" fill="#596458" />
          <ellipse cx="326" cy="128" rx="46" ry="26" fill="#526154" />
          <ellipse cx="300" cy="148" rx="34" ry="18" fill="#465448" />
          <ellipse cx="222" cy="146" rx="26" ry="14" fill="#546354" />
        </g>

        {/* Moss caps on rocks */}
        <g fill={unlocked ? '#6da863' : '#6c8d5e'} opacity="0.88">
          <ellipse cx="288" cy="48" rx="11" ry="3.5" />
          <ellipse cx="203" cy="77" rx="12" ry="3.8" />
          <ellipse cx="117" cy="107" rx="13" ry="4" />
          <ellipse cx="34" cy="134" rx="18" ry="4.5" />
          <ellipse cx="324" cy="106" rx="26" ry="6" />
        </g>

        {/* Swaying bank reeds */}
        <g className="sc-reeds" stroke={unlocked ? '#427850' : '#4e6f52'} strokeWidth="2.1" strokeLinecap="round" fill="none">
          <path d="M18,134 Q14,116 11,102" />
          <path d="M24,135 Q23,118 28,105" />
          <path d="M312,108 Q308,88 304,76" />
          <path d="M320,106 Q324,84 328,72" />
          <path d="M332,108 Q336,92 341,82" />
        </g>

        {/* Three stepped animated SVG water cascades */}
        <g className="sc-cascades">
          {/* Cascade 3 (top) */}
          <path d="M276,52 Q283,68 272,82 L292,82 Q297,66 290,52 Z" fill={`url(#sc-fall-${id})`} />
          <path className="sc-flow" d="M280,52 Q284,67 276,82" />
          <path className="sc-flow sc-flow-alt" d="M287,52 Q291,66 285,82" />
          {/* Cascade 2 (middle) */}
          <path d="M190,82 Q198,98 186,114 L208,114 Q214,96 206,82 Z" fill={`url(#sc-fall-${id})`} />
          <path className="sc-flow" d="M195,82 Q199,97 191,114" />
          <path className="sc-flow sc-flow-alt" d="M203,82 Q207,97 200,114" />
          {/* Cascade 1 (lower) */}
          <path d="M104,112 Q112,128 100,144 L124,144 Q130,126 121,112 Z" fill={`url(#sc-fall-${id})`} />
          <path className="sc-flow" d="M109,112 Q114,128 105,144" />
          <path className="sc-flow sc-flow-alt" d="M117,112 Q122,128 115,144" />
        </g>

        {/* Foaming plunge pool cushions */}
        <g fill="#e8fcff" opacity="0.72">
          <ellipse className="sc-foam" cx="112" cy="133" rx="22" ry="5.5" />
          <ellipse className="sc-foam sc-foam-b" cx="198" cy="103" rx="20" ry="5" />
          <ellipse className="sc-foam sc-foam-c" cx="282" cy="74" rx="18" ry="4.5" />
        </g>

        {/* Surface current highlights */}
        <g stroke="#dcfaff" strokeWidth="1.5" strokeLinecap="round" fill="none" opacity="0.55">
          <path className="sc-ripple" d="M24,138 Q48,135 72,138" />
          <path className="sc-ripple sc-ripple-b" d="M144,128 Q166,125 186,128" />
          <path className="sc-ripple sc-ripple-c" d="M228,96 Q248,93 266,96" />
          <path className="sc-ripple sc-ripple-b" d="M304,64 Q326,61 348,64" />
        </g>

        {/* Expanding splash ripples under each jump */}
        <g fill="none" stroke="#eefeff" strokeWidth="1.6">
          <ellipse className="sc-splash-ring sc-ring-1" cx="116" cy="132" rx="12" ry="4" />
          {showSecond && <ellipse className="sc-splash-ring sc-ring-2" cx="204" cy="102" rx="12" ry="4" />}
          {showThird && <ellipse className="sc-splash-ring sc-ring-3" cx="286" cy="72" rx="11" ry="3.8" />}
        </g>

        {/* Underwater bubbles */}
        <g fill="#e6fcff" opacity="0.68">
          {BUBBLES.map((b, i) => (
            <circle
              key={i}
              className="sc-bubble"
              cx={b.x}
              cy={b.y}
              r={b.r}
              style={{ animationDelay: b.delay, animationDuration: b.dur }}
            />
          ))}
        </g>

        {/* Leaping salmon arcing up the three fishway tiers */}
        <g className="sc-leap sc-leap-1">
          <g transform="scale(0.86)">
            <SalmonShape coral={unlocked} />
          </g>
        </g>
        {showSecond && (
          <g className="sc-leap sc-leap-2">
            <g transform="scale(0.95)">
              <SalmonShape coral={unlocked} />
            </g>
          </g>
        )}
        {showThird && (
          <g className="sc-leap sc-leap-3">
            <g transform="scale(0.82)">
              <SalmonShape coral={unlocked} />
            </g>
          </g>
        )}

        {/* Drifting mist puffs above the plunge pools */}
        <g fill="#f0fdff" opacity="0.44">
          {MIST.map((m, i) => (
            <ellipse
              key={i}
              className="sc-mist"
              cx={m.x}
              cy={m.y}
              rx={m.rx}
              ry={m.ry}
              style={{ animationDelay: m.delay }}
            />
          ))}
        </g>

        {/* Bursting spray droplet particles */}
        <g fill="#f3fdff">
          {DROPLETS.map((d, i) => (
            <circle
              key={i}
              className="sc-drop"
              cx={d.x}
              cy={d.y}
              r={d.r}
              style={
                {
                  '--dx': `${d.dx}px`,
                  '--dy': `${d.dy}px`,
                  animationDelay: d.delay,
                  animationDuration: d.dur,
                } as React.CSSProperties
              }
            />
          ))}
        </g>

        {/* Sunlit sparkle glints across the water */}
        <g fill="#fffbe0">
          {GLINTS.map((g, i) => (
            <path
              key={i}
              className="sc-glint"
              d={`M${g.x},${g.y - 4} L${g.x + 1.2},${g.y - 1.2} L${g.x + 4},${g.y} L${g.x + 1.2},${g.y + 1.2} L${g.x},${g.y + 4} L${g.x - 1.2},${g.y + 1.2} L${g.x - 4},${g.y} L${g.x - 1.2},${g.y - 1.2} Z`}
              style={{ animationDelay: g.delay }}
            />
          ))}
        </g>
      </svg>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
