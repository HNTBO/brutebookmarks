import type {ReactNode} from 'react';
import {Easing, interpolate} from 'remotion';
import mark from './mark.json';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ease = Easing.bezier(0.35, 0, 0.18, 1);
const cap = 14.18;
type Glyph = {curves: string[]; x: number};

export function progress(frame: number, start: number, end: number) {
  return interpolate(frame, [start, end], [0, 1], {...clamp, easing: ease});
}

// Smooth between authored contacts, reversals and holds without drifting at rest.
function poses(t: number, frames: number[], values: number[]) {
  return interpolate(t, frames, values, {...clamp, easing: Easing.inOut(Easing.sin)});
}

function at(x: number, y: number, sx: number, sy: number, angle = 0) {
  return `translate(${x} ${y}) rotate(${angle}) scale(${sx} ${sy}) translate(${-x} ${-y})`;
}

function silhouette(glyph: Glyph) {
  return <path d={glyph.curves.join(' ')} fillRule="evenodd" />;
}

function outline(glyph: Glyph, timing?: (index: number) => number, phase = 0) {
  // The silhouette trims the inner half of the stroke and defines the hole in the panel matte.
  return (
    <g>
      {glyph.curves.map((d, index) => {
        const amount = timing ? timing(index) : 1;
        return (
          amount > 0 && (
            <path
              key={index}
              d={d}
              pathLength={1}
              stroke="currentColor"
              fill="none"
              strokeWidth={0.5}
              strokeDasharray={amount < 1 ? `${amount} ${1 - amount}` : undefined}
              strokeDashoffset={-phase}
            />
          )
        );
      })}
      <path d={glyph.curves.join(' ')} fillRule="evenodd" />
    </g>
  );
}

// A travelling brush is only a matte. The painted edge always belongs to the artwork.
function along(id: string, d: string, width: number, amount: number, artwork: ReactNode) {
  if (amount <= 0) return null;
  if (amount >= 1) return artwork;
  return (
    <g>
      <defs>
        <mask id={id} maskUnits="userSpaceOnUse" x={-15} y={-20} width={50} height={60}>
          <path
            d={d}
            fill="none"
            stroke="white"
            strokeWidth={width}
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
            strokeDasharray={`${amount} 2`}
          />
        </mask>
      </defs>
      <g mask={`url(#${id})`}>{artwork}</g>
    </g>
  );
}

function upper(frame: number): ReactNode[] {
  const [b, r, u, t, e] = mark.brute;
  const lift = poses(frame, [5, 12, 16, 20], [4.6, -0.92, 0.27, 0]);
  // The U's upstroke hands off to the crossbar of the T. Its stem follows under gravity.
  const fall = interpolate(frame, [16, 24], [0, 1], {...clamp, easing: Easing.in(Easing.quad)});
  const tFall = -7.2 * (1 - fall) + poses(frame, [25, 28, 32], [0, -1.32, 0]);
  const tHeight = poses(frame, [16, 23, 25, 29, 34], [0.42, 1.085, 0.83, 1.035, 1]);
  const tWidth = poses(frame, [16, 21, 23, 25, 30, 34], [0.46, 1, 0.95, 1.05, 0.99, 1]);
  // Grow E's fingers out of one continuous spine; each terminal has its own arrival.
  const finger = (from: number, to: number) =>
    3.575 + (to - 3.575) * poses(frame, [from, from + 6, from + 10], [0.4, 1.055, 1]);
  const ePath = `M0 14.18V0H${finger(22, 10.4)}V3.015H3.575V5.48H${finger(26, 9.79)}V8.415H3.575V11.165H${finger(24, 10.515)}V14.18Z`;
  return [
    // Start partway around the outside shoulder; the two counters close on separate beats.
    <g transform={at(4, cap, 1, poses(frame, [0, 6, 12, 17], [0.77, 1.045, 0.985, 1]))}>
      {outline(b, (i) => progress(frame, [-8, 1, -3][i], [12, 14, 8][i]), 0.16)}
    </g>,
    frame > 5 && (
      <g transform={`translate(0 ${lift}) ${at(5, cap, 1, poses(frame, [6, 13, 20], [0.65, 1.05, 1]))}`}>
        {outline(r, (i) => progress(frame, i === 0 ? 5 : 8, i === 0 ? 15 : 17), 0.34)}
      </g>
    ),
    along('u-brush', 'M1.8 -4 V8.6 C1.8 15 10.3 15 10.3 8.6 V-4', 5, progress(frame, 11, 26), outline(u)),
    frame > 16 && (
      <g transform={`translate(0 ${tFall}) ${at(6.13, cap, tWidth, tHeight)}`}>
        {outline(t, () => progress(frame, 16, 23), 0.29)}
      </g>
    ),
    frame > 20 && (
      <g transform={at(0, cap, 1, poses(frame, [20, 27, 31, 36], [0.27, 1.07, 0.98, 1]))}>
        {outline({...e, curves: [ePath]}, () => progress(frame, 20, 28))}
      </g>
    ),
  ];
}

// A radial cut keeps both edges of the O together, even on the first few degrees.
function ring(glyph: Glyph, amount: number) {
  if (amount <= 0) return null;
  if (amount >= 1) return silhouette(glyph);
  const angle = amount * 2 * Math.PI;
  const dx = -12 * Math.cos(angle);
  const dy = -12 * Math.sin(angle);
  return (
    <g>
      <clipPath id="ring">
        <path d={`M7.57 7.07h-12a12 12 0 ${amount > 0.5 ? 1 : 0} 1 ${12 + dx} ${dy}Z`} />
      </clipPath>
      <g clipPath="url(#ring)">{silhouette(glyph)}</g>
    </g>
  );
}

function lower(frame: number): ReactNode[] {
  const [b, o1, o2, k, m, a, r, k2, s] = mark.bookmarks;
  const diameter = poses(frame, [8, 14, 18, 22, 25], [0, 0.91, 1, 1.03, 1]);
  const jump = poses(frame, [8, 13, 20, 23, 26], [-2, -6.85, 0, -1.45, 0]);
  const pass = poses(frame, [8, 14, 20, 26], [-3.4, -1.7, 1.4, 0]);
  const receive = poses(frame, [17, 21, 26], [0, 1.9, 0]);
  const squash = poses(frame, [8, 16, 20, 23, 26], [1, 1.06, 0.74, 1.06, 1]);
  const slide = progress(frame, 9, 20);
  const unfold = poses(frame, [20, 27, 31, 35], [0, 1.045, 0.98, 1]);
  // Fold M at its central notch. Both feet extend from the same connected silhouette.
  const foot = poses(frame, [24, 31, 35, 38], [6.8, 14.7, 13.95, cap]);
  const mPath = `M0 ${foot}V0H2.575L7.402 7.302L12.215 0H14.79V${foot}H11.245V6.935L8.555 10.98H6.235L3.545 6.916V${foot}Z`;
  const peak = poses(frame, [26, 33, 38], [0.75, 1.06, 1]);
  // Run up the left leg, over the apex, then grow the crossbar into the right leg.
  const bridge = poses(frame, [32, 37, 40], [0, 1.06, 1]);
  const arch = 'M0 14.18 5.505 0H8.965L14.415 14.18H10.675L7.208 4.122L3.67 14.18Z';
  return [
    // Lower B slides out of the left edge, into the space behind the airborne O.
    frame > 9 && <g transform={`translate(${-27 * (1 - slide)} 0)`}>{silhouette(b)}</g>,
    <g transform={`translate(${pass} ${jump}) ${at(7.57, cap, diameter, diameter * squash)}`}>
      {silhouette(o1)}
    </g>,
    <g transform={`translate(${receive} 0)`}>{ring(o2, progress(frame, 16, 29))}</g>,
    frame > 20 && (
      <g transform={at(1.7, 7, unfold, poses(frame, [20, 25, 29], [0.2, 1.08, 1]))}>{silhouette(k)}</g>
    ),
    frame > 23 && (
      <g
        transform={at(
          7.4,
          8.5,
          poses(frame, [23, 29, 34, 38], [0, 0.82, 1.04, 1]),
          poses(frame, [23, 29, 38], [0, 0.82, 1]),
        )}
      >
        {silhouette({...m, curves: [mPath]})}
      </g>
    ),
    frame > 26 && (
      <g transform={at(7.2, cap, 1, peak)}>
        {bridge >= 1 ? (
          silhouette(a)
        ) : (
          <>
            <clipPath id="arch">
              <rect x={0} y={14.18 * (1 - progress(frame, 26, 30))} width={7.21} height={15} />
              <rect x={7.2} y={0} width={7.3} height={14.18 * progress(frame, 30, 36)} />
            </clipPath>
            <path d={arch} clipPath="url(#arch)" />
            {bridge > 0 && <path transform={at(4, 10, bridge, 1)} d="M4 8.865H10.2V11.705H4Z" />}
          </>
        )}
      </g>
    ),
    frame > 29 && (
      <g transform={`translate(0 ${poses(frame, [30, 36, 39, 42], [21, -1.4, 0.3, 0])})`}>{silhouette(r)}</g>
    ),
    frame > 32 && (
      <g
        transform={at(
          2,
          cap,
          poses(frame, [33, 39, 43], [0, 1.035, 1]),
          poses(frame, [33, 39, 43], [0, 1.04, 1]),
          poses(frame, [33, 39, 43], [-17, 2, 0]),
        )}
      >
        {silhouette(k2)}
      </g>
    ),
    along(
      's-brush',
      // Enter and leave through the midpoints of the two slanted terminals.
      'M11.5 4.35 L9.985 2.85 C7.2 0.1 2.75 0.8 2.75 3.9 C2.75 7.1 9.375 6.35 9.375 10.15 C9.375 13.85 3.95 14 1.13 11.02 L-0.4 9.49',
      4.65,
      interpolate(frame, [35, 49], [0, 1], {...clamp, easing: Easing.inOut(Easing.sin)}),
      silhouette(s),
    ),
  ];
}

export function Letters({frame, row}: {frame: number; row: 'brute' | 'bookmarks'}) {
  const letters = row === 'brute' ? upper(frame) : lower(frame);
  return (
    <g
      transform={
        row === 'brute'
          ? 'translate(0.831433 1.532835) scale(8.202293 8.205895)'
          : 'translate(48.705996 219.800955) scale(4.101167 4.102968)'
      }
    >
      {mark[row].map((glyph, i) => (
        <g key={glyph.x} transform={`translate(${glyph.x} 5.82)`}>
          {letters[i]}
        </g>
      ))}
    </g>
  );
}
