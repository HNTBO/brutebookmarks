import { useLayoutEffect, useRef } from 'react';
import { AbsoluteFill, Img, Interactive, staticFile } from 'remotion';
import { cream, ink, paper, progress as p, mix, smooth, swift, useTime } from './motion';

// Fixed monochrome grain keeps the gradient textured through shutter sampling.
function Grain() {
  const grain = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = grain.current!.getContext('2d')!;
    const { width, height } = ctx.canvas;
    const pixels = ctx.createImageData(width, height);
    let seed = 937;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = seed >>> 24;
      pixels.data[i + 3] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
  }, []);
  return (
    <canvas
      ref={grain}
      width={1920}
      height={1080}
      style={{ position: 'absolute', mixBlendMode: 'overlay', opacity: 0.12 }}
    />
  );
}

// Broad pools of light turn with the stickers, then wash out as the wordmark docks.
export function Light({
  accent = cream,
  light = false,
  impact = 3,
  intensity = 1,
  offset = 0,
}: {
  accent?: string;
  light?: boolean;
  impact?: number | null;
  intensity?: number;
  offset?: number;
}) {
  const t = useTime();
  const phase = t + offset;
  const hit = impact === null ? 0 :
    p(t, impact - 0.14, impact + 0.12, swift) - p(t, impact + 0.12, impact + 1.24, swift);
  const a = 20 + 18 * Math.sin(phase * 0.84) + hit * 23;
  const b = 62 + 22 * Math.cos(phase * 1.1);
  return (
    <AbsoluteFill style={{ background: light ? '#fdf6e3' : ink, overflow: 'hidden', isolation: 'isolate' }}>
      <AbsoluteFill style={{ opacity: intensity }}>
        <AbsoluteFill
          style={{
            inset: '-45%',
            width: '190%',
            height: '190%',
            rotate: a - 50 + 'deg',
            background:
              'radial-gradient(ellipse 42% 16% at ' +
              (47 + hit * 6) +
              '% ' +
              (26 + hit * 8) +
              '%, ' +
              accent +
              '70, transparent 96%),radial-gradient(ellipse 54% 17% at ' +
              b +
              '% ' +
              (72 - hit * 9) +
              '%, ' +
              accent +
              '56, transparent 99%)',
            opacity: light ? 0.45 : 0.74 + hit * 0.25,
          }}
        />
        <AbsoluteFill
          style={{
            background:
              'radial-gradient(ellipse 66% 52% at ' +
              (37 + 26 * Math.cos(phase * 0.8)) +
              '% 44%, ' +
              accent +
              '23, transparent 94%)',
            opacity: light ? 0.3 : 0.85,
          }}
        />
        <AbsoluteFill
          style={{
            background: 'radial-gradient(ellipse closest-side,' + accent + '96,transparent)',
            opacity: hit,
            scale: String(0.3 + hit * 1.15),
          }}
        />
      </AbsoluteFill>
      <Grain />
    </AbsoluteFill>
  );
}

export function Screen({
  name,
  bounds = { x: 0, y: 0, width: 1440, height: 940 },
}: {
  name: string;
  bounds?: { x: number; y: number; width: number; height: number };
}) {
  return (
    <Img
      src={staticFile(name + '.png')}
      style={{
        display: 'block',
        width: bounds.width,
        height: bounds.height,
        position: 'absolute',
        top: bounds.y,
        left: bounds.x,
      }}
    />
  );
}

// The first title, the question and the BruteBookmarks toolbar all
// share one cream strip. The captured header is the last pose of the strip.
export const dockAt = (t: number) => p(t, 3.94, 4.45, smooth);

export function Hook() {
  const t = useTime();
  const enter = p(t, -0.093, 0.33, swift);
  const turn = p(t, 1.9, 2.52, smooth);
  const upper = p(t, 1.88, 2.155, smooth);
  const ask = p(t, 2.094, 2.39, smooth);
  const answer = p(t, 2.086, 2.532, smooth);
  const fold = p(t, 3.8, 4.075, smooth);
  const dock = dockAt(t);
  const roll = p(t, 3.978, 4.23, smooth);
  const brand = p(t, 4.175, 4.467, smooth);
  const w = mix(mix(1032, 1072, turn), 1090, dock);
  const h = mix(mix(156.56, 148.16, turn), 100, dock);
  const scale = mix(1 + turn * 0.03 * Math.min(0.99, Math.max(0, t - 2.7)), 1, dock);
  const tilt = mix(-3 - turn + 1.75 * Math.sin(Math.PI * turn), 0, dock);
  const x = mix(mix(612, 965, turn) - 108 * (1 - enter), 825, dock);
  const y = mix(mix(589, 616, turn) + 23 * Math.sin(Math.PI * turn) + 64 * (1 - enter), 239, dock);
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: 0,
        height: 0,
        transform: `rotate(${tilt}deg) scale(${scale})`,
        whiteSpace: 'nowrap',
        fontWeight: 830,
        letterSpacing: -5,
        fontSize: 127,
        lineHeight: 1.08,
        zIndex: t < 3.64 ? 2 : 0,
      }}
    >
      {fold < 1 && (
        <div
          style={{
            position: 'absolute',
            bottom: h / 2,
            left: -620,
            width: 1240,
            height: 154,
            overflow: 'hidden',
          }}
        >
          {upper < 1 && (
            <Interactive.Div
              name="Phone"
              style={{
                position: 'absolute',
                bottom: 8,
                left: 620 - w / 2 + 23,
                fontWeight: 820,
                fontSize: 103,
                lineHeight: 1.04,
                letterSpacing: -2.3,
                transform: `translate(${-53 * (1 - enter)}px,${151 * upper}px)`,
              }}
            >
              YOUR PHONE HAS A
            </Interactive.Div>
          )}
          {ask > 0 && (
            <Interactive.Div
              name="Question"
              style={{
                position: 'absolute',
                left: '50%',
                bottom: 0,
                background: ink,
                padding: '0 29px 11px',
                transform: `translate(-50%,${(1 - ask + fold) * 151}px)`,
              }}
            >
              WHY SHOULDN’T
            </Interactive.Div>
          )}
        </div>
      )}
      <div
        style={{
          position: 'absolute',
          left: -w / 2,
          top: -h / 2,
          width: w,
          height: h,
          background: cream,
          color: ink,
          overflow: 'hidden',
          textAlign: 'center',
          transformOrigin: 'left center',
          scale: String(0.85 + 0.15 * enter),
        }}
      >
        {answer < 0.5 && (
          <Interactive.Div
            name="Home screen"
            style={{
              position: 'absolute',
              width: '100%',
              fontSize: 139,
              fontWeight: 820,
              lineHeight: 1.04,
              letterSpacing: -4.8,
              transform: `perspective(2200px) rotateX(${180 * answer}deg)`,
            }}
          >
            HOME SCREEN.
          </Interactive.Div>
        )}
        {answer >= 0.5 && roll < 1 && (
          <Interactive.Div
            name="Browser"
            style={{
              position: 'absolute',
              width: '100%',
              transform: `translateY(${-159 * roll}px) perspective(2200px) rotateX(${180 * (answer - 1)}deg)`,
            }}
          >
            YOUR BROWSER?
          </Interactive.Div>
        )}
        {brand > 0 && (
          <div
            style={{
              position: 'absolute',
              top: h * (1 - brand),
              left: 0,
              width: 1090,
              height: 100,
              overflow: 'hidden',
              transformOrigin: '0 0',
              transform: `scale(${w / 1090},${h / 100})`,
            }}
          >
            <div style={{ position: 'absolute', top: -40, left: -40 }}>
              <Screen name="plate" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export const captionType = { fontWeight: 600, letterSpacing: 0.5 } as const;

export function Title({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 26,
        width: '100%',
        textAlign: 'center',
        fontSize: 80,
        ...captionType,
        lineHeight: 1.03,
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </div>
  );
}

export function Cursor({
  x,
  y,
  time,
  pressed = false,
}: {
  x: number;
  y: number;
  time: number;
  pressed?: boolean;
}) {
  const r = p(time, 0, 0.43, swift);
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        scale: String(pressed ? 0.84 : 1),
        transformOrigin: '8px 8px',
      }}
    >
      {time >= 0 && time < 0.43 && (
        <div
          style={{
            position: 'absolute',
            borderRadius: '50%',
            left: 8,
            top: 8,
            width: r * 160,
            height: r * 160,
            translate: '-50% -50%',
            border: '5px solid ' + cream,
            opacity: 1 - r,
          }}
        />
      )}
      <svg
        width={90}
        height={103}
        viewBox="-8 -8 90 103"
        style={{ filter: 'drop-shadow(6px 6px 0 #000c1780)' }}
      >
        <path
          d="M0 0L9 72 26 54 42 82 56 74 40 47 66 44Z"
          fill={paper}
          stroke={ink}
          strokeWidth={5}
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
