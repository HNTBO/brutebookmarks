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

// The short word springs highest. Each successive landing has more weight.
const rebounds = [
  {height: 41, duration: 9, squash: 0.27},
  {height: 34, duration: 8, squash: 0.23},
  {height: 27, duration: 7, squash: 0.2},
];

function arc(t: number, duration: number) {
  const u = t / duration;
  return Math.max(0, 4 * u * (1 - u));
}

function wordPose(w: Word, bounce: (typeof rebounds)[number], tau: number) {
  if (tau < 0) {
    // Accelerate up to cruising speed so the leading edge emerges below the plate before the hit.
    const u = 1 + tau / FALL_FRAMES;
    const ramp = 0.4;
    const distance = u < ramp ? (u * u) / (2 * ramp) : u - ramp / 2;
    const fall = distance / (1 - ramp / 2);
    return {
      x: w.drift * (1 - fall),
      y: -(FLOOR + CAP_HEIGHT + 60) * (1 - fall),
      rot: w.tilt * (1 - fall * fall),
      sy: 1 + 0.14 * fall,
    };
  }

  const {height, duration, squash} = bounce;
  const first = arc(tau, duration);
  const second = arc(tau - duration, 4);
  // Uncoil on takeoff and flatten on each of the three contacts. Rotation follows the
  // free-flight arcs, so both ends of a word share the baseline on every landing.
  const compression = interpolate(
    tau,
    [0, 1, 2, duration / 2, duration - 1, duration, duration + 1, duration + 3, duration + 4, duration + 6],
    [1, 0.36, -0.36, 0, -0.12, 0.42, -0.08, 0, 0.12, 0],
    clamp,
  );
  return {
    x: w.drift * (0.08 * first - 0.02 * second),
    y: -height * (first + 0.22 * second),
    rot: w.tilt * (-0.3 * first + 0.075 * second),
    sy: 1 - squash * compression,
  };
}

const DroppingWord: FC<{w: Word; bounce: (typeof rebounds)[number]}> = ({w, bounce}) => {
  const frame = useCurrentFrame();
  if (frame < w.drop) return null;
  const tau = frame - w.drop - FALL_FRAMES;
  const {x, y, rot, sy} = wordPose(w, bounce, tau);
  const sx = 1 + (1 - sy) * 0.58;
  const fill = interpolateColors(tau, [0, 10], ['#0aebfb', '#fafafa']);
  const px = w.x + w.width / 2;
  const path = `translate(${w.x} ${FLOOR})`;
  return (
    <g
      transform={`translate(${x} ${y}) rotate(${rot} ${px} ${FLOOR}) translate(${px} ${FLOOR}) scale(${sx} ${sy}) translate(${-px} ${-FLOOR})`}
    >
      {tau < 0 ? (
        <path
          d={w.path}
          transform={path}
          fill="none"
          stroke="#0aebfb"
          strokeWidth={2}
          opacity={0.26}
          filter="url(#fall-trail)"
        />
      ) : (
        <path d={w.path} transform={path} fill="none" stroke="#000c17" strokeWidth={5} strokeLinejoin="round" />
      )}
      <path
        d={w.path}
        transform={path}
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
    <defs>
      <filter id="fall-trail" x="-10%" y="-50%" width="120%" height="170%">
        <feGaussianBlur stdDeviation="0 4" />
        <feOffset dy="-4" />
      </filter>
    </defs>
    {WORDS.map((word, i) => (
      <DroppingWord key={word.text} w={word} bounce={rebounds[i]} />
    ))}
  </g>
);
