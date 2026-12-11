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
  const lift = poses(frame, [6, 12, 16, 20], [7, -1.05, 0.32, 0]);
  const tFall = poses(frame, [17, 24, 28, 33], [-6.3, 0, -1.65, 0]);
  const tHeight = poses(frame, [17, 22, 24, 28, 33], [0.48, 1.09, 0.78, 1.07, 1]);
  // Grow E's fingers out of one continuous spine; each terminal has its own arrival.
  const finger = (from: number, to: number) =>
    3.575 + (to - 3.575) * poses(frame, [from, from + 6, from + 10], [0.4, 1.055, 1]);
  const ePath = `M0 14.18V0H${finger(22, 10.4)}V3.015H3.575V5.48H${finger(26, 9.79)}V8.415H3.575V11.165H${finger(24, 10.515)}V14.18Z`;
  return [
    // Start partway around the outside shoulder; the two counters close on separate beats.
    <g transform={at(4, cap, 1, poses(frame, [0, 6, 12, 17], [0.77, 1.045, 0.985, 1]))}>
      {outline(b, (i) => progress(frame, [-6, 3, -2][i], [13, 15, 8][i]), 0.32)}
    </g>,
    frame > 6 && (
      <g transform={`translate(0 ${lift}) ${at(5, cap, 1, poses(frame, [6, 13, 20], [0.65, 1.05, 1]))}`}>
        {outline(r, (i) => progress(frame, i === 0 ? 5 : 8, i === 0 ? 15 : 17), 0.34)}
      </g>
    ),
    along('u-brush', 'M1.8 -4 V8.6 C1.8 15 10.3 15 10.3 8.6 V-4', 5, progress(frame, 11, 26), outline(u)),
    frame >= 17 && (
      <g
        transform={`translate(0 ${tFall}) ${at(6.13, cap, poses(frame, [17, 23, 24, 28, 33], [0.34, 0.94, 1.05, 0.99, 1]), tHeight)}`}
      >
        {outline(t)}
      </g>
    ),
    frame > 21 && (
      <g transform={at(0, cap, 1, poses(frame, [21, 27, 31, 36], [0.44, 1.07, 0.98, 1]))}>
        {outline({...e, curves: [ePath]})}
      </g>
    ),
  ];
}

function lower(frame: number): ReactNode[] {
  const [b, o1, o2, k, m, a, r, k2, s] = mark.bookmarks;
  const diameter = poses(frame, [8, 14, 18, 22, 25], [0, 0.91, 1, 1.03, 1]);
  const jump = poses(frame, [8, 14, 20, 23, 26], [-2, -10, 0, -1.45, 0]);
  const pass = poses(frame, [8, 14, 20, 26], [-3.4, -1.7, 1.4, 0]);
  const receive = poses(frame, [17, 21, 26], [0, 1.9, 0]);
  const squash = poses(frame, [8, 16, 20, 23, 26], [1, 1.06, 0.74, 1.06, 1]);
  const slide = progress(frame, 9, 20);
  const unfold = poses(frame, [22, 28, 32, 35], [0.42, 1.07, 0.98, 1]);
  // Fold M at its central notch. Both feet extend from the same connected silhouette.
  const foot = poses(frame, [24, 31, 35, 38], [6.8, 14.7, 13.95, cap]);
  const mPath = `M0 ${foot}V0H2.575L7.402 7.302L12.215 0H14.79V${foot}H11.245V6.935L8.555 10.98H6.235L3.545 6.916V${foot}Z`;
  const peak = poses(frame, [27, 33, 38], [0.28, 1.06, 1]);
  return [
    // Lower B slides out of the left edge, into the space behind the airborne O.
    frame > 9 && <g transform={`translate(${-27 * (1 - slide)} 0)`}>{silhouette(b)}</g>,
    <g transform={`translate(${pass} ${jump}) ${at(7.57, cap, diameter, diameter * squash)}`}>
      {silhouette(o1)}
    </g>,
    <g transform={`translate(${receive} 0)`}>
      {along(
        'o-brush',
        'M1.8 7 A5.76 5.79 0 1 1 13.34 7 A5.76 5.79 0 1 1 1.8 7',
        4.8,
        progress(frame, 16, 29),
        silhouette(o2),
      )}
    </g>,
    frame > 21 && <g transform={at(1.7, 7, unfold, 1)}>{silhouette(k)}</g>,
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
    frame > 27 && <g transform={at(7.2, cap, 1, peak)}>{silhouette(a)}</g>,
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
      progress(frame, 35, 49),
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
