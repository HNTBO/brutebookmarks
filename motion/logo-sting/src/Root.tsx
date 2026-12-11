import type {ReactNode} from 'react';
import {AbsoluteFill, Composition, Easing, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {LOGO_TOP, Particles, Tagline} from './Baseline';
import {Letters, progress} from './Lettering';

const cyan = '#0aecfc';
const background = '#000c17';

function Lockup() {
  const frame = useCurrentFrame();
  const border = progress(frame, 2, 22);
  const plate = progress(frame, 12, 30);
  return (
    <g
      transform={`translate(960 ${LOGO_TOP + 194}) scale(${760 / 640}) translate(-320 -164)`}
      color={cyan}
    >
      <defs>
        <g id="upper-type">
          <Letters frame={frame} row="brute" />
        </g>
        <g id="lower-type">
          <Letters frame={frame} row="bookmarks" />
        </g>
        <clipPath id="lower-stage">
          <rect x={1.13} y={191} width={637.7} height={136} />
        </clipPath>
        <clipPath id="plate">
          <rect x={1.13} y={220.35} width={637.7 * plate} height={106.67} />
        </clipPath>
        <mask id="upper-panel" maskUnits="userSpaceOnUse" x={0} y={0} width={640} height={220}>
          <rect width={640} height={220} fill="white" />
          <use href="#upper-type" fill="black" color="white" />
        </mask>
        <mask id="lower-panel" maskUnits="userSpaceOnUse" x={0} y={191} width={640} height={137}>
          <use href="#lower-type" fill="white" />
          <g clipPath="url(#plate)">
            <rect x={1.13} y={220.35} width={637.7} height={106.67} fill="white" />
            <use href="#lower-type" fill="black" />
          </g>
        </mask>
      </defs>
      <g mask="url(#upper-panel)">
        <rect x={1.84} y={2} width={635.68} height={209.25} fill={background} />
        <use href="#upper-type" fill={background} />
      </g>
      {border > 0 && (
        <path
          d="M2 106.63V2H637.52V211.25H2Z"
          fill="none"
          stroke={cyan}
          strokeWidth={2.05}
          pathLength={1}
          strokeDasharray={border < 1 ? `${border} 1` : undefined}
        />
      )}
      <g clipPath="url(#lower-stage)" mask="url(#lower-panel)">
        <rect x={0} y={191} width={640} height={137} fill={cyan} />
      </g>
    </g>
  );
}

function Camera({children}: {children: ReactNode}) {
  const frame = useCurrentFrame();
  const {durationInFrames, width} = useVideoConfig();
  const scale = interpolate(frame, [0, durationInFrames - 1], [1.04, 1], {easing: Easing.out(Easing.quad)});
  const x = width / 2;
  const y = LOGO_TOP + 194;
  return <g transform={`translate(${x} ${y}) scale(${scale}) translate(${-x} ${-y})`}>{children}</g>;
}

function LogoSting() {
  return (
    <AbsoluteFill style={{backgroundColor: background}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Camera>
          <Particles />
          <Tagline />
          <Lockup />
        </Camera>
      </svg>
    </AbsoluteFill>
  );
}

export function RemotionRoot() {
  return (
    <Composition
      id="BruteBookmarks-LogoSting"
      component={LogoSting}
      durationInFrames={150}
      fps={30}
      width={1920}
      height={1080}
    />
  );
}
