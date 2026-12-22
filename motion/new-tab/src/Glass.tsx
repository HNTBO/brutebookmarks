import { useId, useMemo, type ReactNode } from 'react';
import { AbsoluteFill } from 'remotion';
import { cream, ink } from './motion';

const width = 1920;
const height = 1080;
const lean = 135;
const halfWidth = 460;
const slope = (2 * lean) / height;
const margin = lean + halfWidth + 18;

// The reveal and the optical profile travel together, including on mirrored passes.
function seam(progress: number, flip: boolean) {
  const x = (width + margin * 2) * progress - margin;
  const direction = flip ? -1 : 1;
  const center = flip ? width - x : x;
  return { center, direction, top: center + direction * lean, bottom: center - direction * lean };
}

export function glassClip(progress: number, flip = false) {
  const { top, bottom } = seam(progress, flip);
  const start = flip ? '100%' : '0%';
  return `polygon(${start} 0,${top}px 0,${bottom}px 100%,${start} 100%)`;
}

// The solid strips shear past one another. Only their two transparent
// neighbours refract the artwork, so the reveal stays under opaque cream.
function strips(progress: number) {
  const slip = 2 * progress - 1;
  const front = 158 + slip * 61;
  const back = -222 + slip * 58;
  return {
    front,
    back,
    lenses: [
      { x: back - 61, r: 60 },
      { x: front + 77, r: 76 },
    ],
  };
}

// Distance across a curved cross-section, ray offset and coverage. The outer
// shoulders compress the image, the center of the lens enlarges it.
const profile = [
  [-1, 0, 0],
  [-0.97, -0.11, 1],
  [-0.89, -0.19, 1],
  [-0.84, 0.02, 1],
  [-0.8, 0.35, 1],
  [-0.7, 0.29, 1],
  [-0.52, 0.16, 1],
  [-0.24, 0.066, 1],
  [0, 0, 1],
  [0.35, -0.078, 1],
  [0.59, -0.17, 1],
  [0.74, -0.32, 1],
  [0.79, -0.37, 1],
  [0.85, 0.14, 1],
  [0.95, 0.08, 1],
  [1, 0, 0],
];

// Chromium skips displacement for a map that references an inline SVG node.
// A same-origin raster map keeps the filter usable on the live scene instead.
function lensMap(center: number, direction: number, progress: number) {
  if (typeof document === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = width / 2;
  canvas.height = height / 2;
  const ctx = canvas.getContext('2d')!;
  const dx = (halfWidth * direction) / (1 + slope * slope);
  const dy = dx * direction * slope;
  ctx.scale(0.5, 0.5);
  const gradient = ctx.createLinearGradient(center - dx, height / 2 - dy, center + dx, height / 2 + dy);
  for (const { x, r } of strips(progress).lenses) {
    for (const [distance, offset, coverage] of profile) {
      const red = 255 * (0.5 + offset * direction);
      const green = 255 * (0.5 + offset * slope);
      gradient.addColorStop(
        0.5 + (x + distance * r) / (2 * halfWidth),
        'rgb(' + red + ',' + green + ',' + 255 * coverage + ')',
      );
    }
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  return canvas.toDataURL();
}

export function Glass({
  progress,
  flip = false,
  children,
}: {
  progress: number;
  flip?: boolean;
  children: ReactNode;
}) {
  const id = 'glass' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const active = progress > 0 && progress < 1;
  const { center, direction } = seam(progress, flip);
  const { front, back, lenses } = strips(progress);
  const map = useMemo(
    () => (active ? lensMap(center, direction, progress) : undefined),
    [active, center, direction, progress],
  );
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      {active && (
        <svg width={0} height={0} style={{ position: 'absolute' }} aria-hidden>
          <defs>
            <filter
              id={id}
              x={0}
              y={0}
              width={width}
              height={height}
              filterUnits="userSpaceOnUse"
              colorInterpolationFilters="sRGB"
            >
              {/* R and G encode refraction along the lens normal. B limits
                  the effect to the glass so text outside stays pixel sharp. */}
              <feImage href={map} preserveAspectRatio="none" result="rays" />
              <feColorMatrix in="rays" result="mask" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0" />
              {[108, 116, 125].map((scale, i) => (
                <feDisplacementMap
                  key={scale}
                  in="SourceGraphic"
                  in2="rays"
                  xChannelSelector="R"
                  yChannelSelector="G"
                  scale={scale}
                  result={'beam' + i}
                />
              ))}
              <feColorMatrix in="beam0" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="red" />
              <feColorMatrix in="beam1" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="green" />
              <feColorMatrix in="beam2" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="blue" />
              <feBlend in="red" in2="green" mode="screen" result="rg" />
              <feBlend in="rg" in2="blue" mode="screen" result="rgb" />
              <feComposite in="rgb" in2="mask" operator="in" result="lens" />
              <feComposite in="lens" in2="SourceGraphic" operator="over" />
            </filter>
          </defs>
        </svg>
      )}
      <AbsoluteFill style={{ filter: active ? `url(#${id})` : undefined }}>{children}</AbsoluteFill>
      {active && (
        <div
          style={{
            position: 'absolute',
            left: center - halfWidth,
            top: 0,
            width: halfWidth * 2,
            height,
            transform: `scaleX(${direction}) skewX(${-Math.atan(slope)}rad)`,
          }}
        >
          <div
            style={{ position: 'absolute', left: halfWidth + back, width: -back, height, background: ink }}
          />
          <div
            style={{
              position: 'absolute',
              left: halfWidth - 156,
              width: front + 156,
              height,
              background: cream,
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: halfWidth + front + 151,
              width: 68,
              height,
              background: cream,
            }}
          />
          {lenses.map(({ x, r }, i) => (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: halfWidth + x - r,
                width: 2 * r,
                height,
                transform: i ? 'none' : 'scaleX(-1)',
                background: `linear-gradient(90deg, #fff4d999, #a591684a 2%, #00152f55 7%, #fff9ecaf 8%,
                ${cream}6b 9%, #fbe5be19 14%, #eddcb10a 37%, #17408110 78%, #0009254a 87%,
                ${cream}88 89%, #ffffffc7 90%, #f3d9a432 91%, #c4966635 97%, transparent)`,
              }}
            >
              <AbsoluteFill
                style={{
                  background: `radial-gradient(ellipse 96px 260px at 89% ${progress * 140 - 20}%, #e8ffff6b, transparent),
                    radial-gradient(ellipse 88px 250px at 9% ${120 - progress * 140}%, #88ffff57, transparent)`,
                }}
              />
            </div>
          ))}
        </div>
      )}
    </AbsoluteFill>
  );
}
