import { useId, useMemo, type ReactNode } from 'react';
import { AbsoluteFill } from 'remotion';

const width = 1920;
const height = 1080;
const lean = 135;
const radius = 85;
const slope = (2 * lean) / height;
const margin = lean + radius + 40;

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
function lensMap(center: number, direction: number) {
  if (typeof document === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = width / 2;
  canvas.height = height / 2;
  const ctx = canvas.getContext('2d')!;
  const dx = (radius * direction) / (1 + slope * slope);
  const dy = dx * direction * slope;
  ctx.scale(0.5, 0.5);
  const gradient = ctx.createLinearGradient(center - dx, height / 2 - dy, center + dx, height / 2 + dy);
  for (const [distance, offset, coverage] of profile) {
    const red = 255 * (0.5 + offset * direction);
    const green = 255 * (0.5 + offset * slope);
    gradient.addColorStop((distance + 1) / 2, 'rgb(' + red + ',' + green + ',' + 255 * coverage + ')');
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
  const map = useMemo(() => (active ? lensMap(center, direction) : undefined), [active, center, direction]);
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
            left: center - radius,
            top: 0,
            width: radius * 2,
            height,
            transform: `scaleX(${direction}) skewX(${-Math.atan(slope)}rad)`,
            background: `linear-gradient(90deg, transparent, #96ffff99 1%, #14839b4a 2%, #00152f55 7%,
              #eefcffaf 8%, #0aebfb6b 9%, #68feff19 14%, #52b7ff0a 37%, #0aebfb50 49%,
              #8dfaffd9 50%, #0aebfb90 51%, #28b2e722 57%, #17408110 78%, #0009254a 87%,
              #0aebfb88 89%, #ffffffc7 90%, #6dfaff32 91%, #776cff35 97%, transparent)`,
            boxShadow: '8px 0 22px #000b1d44',
          }}
        >
          <AbsoluteFill
            style={{
              background: `radial-gradient(ellipse 96px 260px at 89% ${progress * 140 - 20}%, #e8ffff6b, transparent),
                radial-gradient(ellipse 88px 250px at 9% ${120 - progress * 140}%, #88ffff57, transparent)`,
            }}
          />
        </div>
      )}
    </AbsoluteFill>
  );
}
