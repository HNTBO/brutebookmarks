import { AbsoluteFill } from 'remotion';
import { mix, progress as p, smooth, swift } from './motion';

const cornflower = '#93afe2';
const plum = '#18132a';

// Positions inside the 1080 × 705 browser viewport. The same mark moves
// from this site into the measured Design cell, then opens the site again.
export const designCell = { x: 1203.7, y: 554.3 };
const pageScale = 0.75;
const poster = { x: 892, y: 418 };
const emblem = 168;
export const pickup = {
  x: poster.x / pageScale - designCell.x,
  y: designCell.y - poster.y / pageScale,
  // Phone.print centers the artwork on 51% of the sticker.
  width: emblem / (0.51 * pageScale),
};

export const closeup = { x: 540, y: 346, zoom: 4.65 };
export const viewport = { width: 1080, height: 705 };

// The DOM dashboard and the Three.js camera must agree even between frames.
export function cardView(t: number) {
  const focus = p(t, 8.29, 9.91, smooth);
  return {
    zoom: mix(pageScale, closeup.zoom, focus),
    cardX: mix(designCell.x * pageScale, closeup.x, focus),
    cardY: mix(designCell.y * pageScale, closeup.y, focus),
  };
}
const hover = {
  x: closeup.x - 1.9 * closeup.zoom,
  y: closeup.y - 5 * closeup.zoom,
  size: 32 * closeup.zoom,
};

// Eleven curves converge on the two ellipses of orbit.svg. At the handoff
// the Three.js decal has exactly the same artwork, center and scale.
function OrbitPrint({ t, returning }: { t: number; returning: boolean }) {
  const expand = returning ? p(t, 10.6, 11.27, smooth) : 1 - p(t, 6.99, 7.5, smooth);
  if (!returning && t >= 7.5) return null;
  const x = returning ? mix(hover.x, poster.x, p(t, 10.61, 11.17, smooth)) : poster.x;
  const y = returning ? mix(hover.y, poster.y, p(t, 10.61, 11.17, smooth)) : poster.y;
  const start = returning ? hover.size : emblem;
  return (
    <svg
      width={664}
      height={664}
      viewBox="-332 -332 664 664"
      style={{ position: 'absolute', left: x - 332, top: y - 332 }}
    >
      {Array.from({ length: 11 }, (_, i) => {
        const horizontal = i < 5;
        const track = i === 1 || i === 6;
        const width = mix(((horizontal ? 37 : 38) * start) / 100, 297, expand);
        const height = mix(((horizontal ? 24 : 20) * start) / 100, 128 + 19 * Math.sin(t + i * 0.13), expand);
        const angle = mix(horizontal ? 32 : 122, t * 9 - 22 + i * 14, expand);
        return (
          <ellipse
            key={i}
            rx={width}
            ry={height}
            transform={'rotate(' + angle + ')'}
            opacity={track ? 1 : p(expand, 0.01, 0.25, smooth)}
            stroke={plum}
            strokeWidth={mix(start * 0.055, 6.9, expand)}
            fill="none"
          />
        );
      })}
    </svg>
  );
}

const fullPageRadius =
  Math.hypot(Math.max(hover.x, viewport.width - hover.x), Math.max(hover.y, viewport.height - hover.y)) + 1;

export function SamplePage({ t }: { t: number }) {
  const returning = t >= 10.6;
  const intro = returning ? p(t, 10.84, 11.23, swift) : 1;
  const aperture = returning ? p(t, 10.6, 11.11, smooth) : 1;
  return (
    <AbsoluteFill
      style={{
        background: cornflower,
        color: plum,
        overflow: 'hidden',
        clipPath:
          aperture < 1
            ? 'circle(' +
              mix(hover.size * 0.48, fullPageRadius, aperture) +
              'px at ' +
              hover.x +
              'px ' +
              hover.y +
              'px)'
            : undefined,
      }}
    >
      <div
        style={{
          margin: '37px 49px',
          opacity: intro,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: 35,
          letterSpacing: -1,
          fontWeight: 750,
        }}
      >
        <span>Orbit Type</span>
        <span style={{ fontSize: 25, fontWeight: 550 }}>Typefaces　　　 Studio　　　 Cart (0)</span>
      </div>
      <OrbitPrint t={t} returning={returning} />
      <div
        style={{
          position: 'absolute',
          top: 152,
          transform: 'translateX(' + -165 * (1 - intro) + 'px)',
          opacity: intro,
          left: 37,
          fontSize: 213,
          fontWeight: 790,
          letterSpacing: -6,
          lineHeight: 0.8,
        }}
      >
        Orbit
        <br />
        Type
      </div>
      <div
        style={{
          position: 'absolute',
          bottom: 50,
          opacity: intro,
          left: 53,
          fontSize: 32,
          fontWeight: 600,
          letterSpacing: -1,
        }}
      >
        Explore the collection　↗
      </div>
    </AbsoluteFill>
  );
}
