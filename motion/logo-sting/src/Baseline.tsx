import type {FC} from 'react';
import {interpolate, interpolateColors, useCurrentFrame} from 'remotion';
import {CAP_HEIGHT, FALL_FRAMES, FLOOR, WORDS, type Word} from './baseline-data';
import {SIM} from './physics';

export {FLOOR, LOGO_TOP} from './baseline-data';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

export const Particles: FC = () => {
  const frame = useCurrentFrame();
  const states = SIM.frames[Math.min(frame, SIM.frames.length - 1)];
  return (
    <g>
      {states.map((s, i) => {
        if (s.scale <= 0) return null;
        const {size, color} = SIM.info[i];
        const half = (size * s.scale) / 2;
        return (
          <rect
            key={i}
            x={s.x - half}
            y={s.y - half}
            width={half * 2}
            height={half * 2}
            fill={color}
            transform={`rotate(${s.angle} ${s.x} ${s.y})`}
          />
        );
      })}
    </g>
  );
};

// --- Tagline words (Linus Tech Tips style drop and rebound) ----------------

const BOUNCES = [
  {at: 0, height: 34, length: 8, squash: 0.24},
  {at: 8, height: 9, length: 4, squash: 0.09},
  {at: 12, height: 0, length: 0, squash: 0.03},
];

const DroppingWord: FC<{w: Word}> = ({w}) => {
  const frame = useCurrentFrame();
  const t = frame - w.drop;
  if (t < 0) return null;
  const T = FALL_FRAMES;
  const fallHeight = FLOOR + CAP_HEIGHT + 60;
  let y = 0;
  let rot = 0;
  let sy = 1;
  let x = 0;
  if (t < T) {
    const u = t / T;
    y = -fallHeight * (1 - u * u);
    rot = w.tilt * (0.55 + 0.45 * (1 - u));
    x = w.drift * (1 - u);
  } else {
    const tau = t - T;
    const b = [...BOUNCES].reverse().find((bb) => tau >= bb.at)!;
    const local = tau - b.at;
    if (b.length > 0 && local < b.length) {
      const u = local / b.length;
      y = -b.height * 4 * u * (1 - u);
    }
    sy = 1 - b.squash * Math.exp(-local / 1.6);
    rot = w.tilt * 0.55 * Math.exp(-tau / 3.5) * Math.cos(tau * 0.85);
  }
  const sx = 1 + (1 - sy) * 0.7;
  const tau = t - T;
  const fill = interpolateColors(tau, [0, 10], ['#0aebfb', '#fafafa']);
  const px = w.x + w.width / 2;
  return (
    <g
      transform={`translate(${x} ${y}) rotate(${rot} ${px} ${FLOOR}) translate(${px} ${FLOOR}) scale(${sx} ${sy}) translate(${-px} ${-FLOOR})`}
    >
      <path
        d={w.path}
        transform={`translate(${w.x} ${FLOOR})`}
        fill={fill}
        fillOpacity={tau < 0 ? 0 : 1}
        stroke="#0aebfb"
        strokeWidth={2}
        strokeOpacity={interpolate(tau, [0, 6], [1, 0], clamp)}
      />
    </g>
  );
};

export const Tagline: FC = () => (
  <g aria-label="Fun. Stylish. Private.">
    {WORDS.map((word) => (
      <DroppingWord key={word.text} w={word} />
    ))}
  </g>
);
