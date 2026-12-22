import { tabView } from './detail-crops';
import { useLayoutEffect, useRef } from 'react';
import { AbsoluteFill, Interactive } from 'remotion';
import { Cursor, Light, Hook, dockAt, Screen, Title } from './Design';
import { pointer } from './drag-path';
import { Orbit } from './Orbit';
import { cream, heroY, ink, progress as p, swift, useTime } from './motion';

const continuousDrift = true;
const ease = (u: number) => u * u * (3 - 2 * u);

// Keep the plate and cursor on subpixel coordinates even at very low speeds.
const cameraTransform = (left: number, top: number, zoom: number) =>
  `translate3d(${left}px, ${top}px, 0) scale(${zoom})`;

// Overlap the moves so the push doesn't come to rest at the cut.
function framing(t: number) {
  const closer = p(t, 5.4, 7.6, ease);
  const punch = p(t, 7.16, 8.88, ease);
  const track = p(t, 8.98, 10.96, ease);
  const scroll = p(t, 11.45, 12.44, ease);
  const close = p(t, 13.5, 14.93, ease);
  // Ease into a steady creep after the stickers have landed.
  const elapsed = Math.max(0, Math.min(t, 16) - 5.4);
  const drift = continuousDrift ? 0.006 * (elapsed < 0.5 ? elapsed ** 2 : elapsed - 0.25) : 0;
  return {
    zoom: 1 + 0.055 * closer + 0.867 * punch + 0.052 * track - 0.104 * scroll + 1.33 * close + drift,
    left: 240 - 39.6 * closer - 205.4 * punch + 101 * track - 94 * scroll + 66 * close - 420 * drift,
    top: heroY - 24.75 * closer - 259.25 * punch - 36 * track - 407 * scroll - 462 * close - 420 * drift,
  };
}

// Fade the header before it passes behind the captions during the push-in.
function HeaderShade({ t }: { t: number }) {
  if (t < 7.09 || t > 8.88) return null;
  return (
    <div
      style={{
        position: 'absolute',
        inset: '0 0 auto',
        height: 149,
        background: ink,
        opacity: p(t, 7.09, 7.56),
      }}
    />
  );
}

// Fixed monochrome grain keeps the gradient textured through shutter sampling.
function OpeningBackground() {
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
    <AbsoluteFill style={{ background: ink, isolation: 'isolate' }}>
      <AbsoluteFill style={{ opacity: 0.66 }}>
        <Light impact={null} />
      </AbsoluteFill>
      <canvas
        ref={grain}
        width={1920}
        height={1080}
        style={{ position: 'absolute', mixBlendMode: 'overlay', opacity: 0.14 }}
      />
    </AbsoluteFill>
  );
}

export function Opening() {
  const t = useTime();
  const open = p(t, 4.095, 4.45, ease);
  const { zoom, left, top } = framing(t);
  const border = 1 - p(t, 7.25, 7.8);
  return (
    <AbsoluteFill>
      <OpeningBackground />
      <AbsoluteFill style={{ background: ink, opacity: 1 - border }} />

      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: 1440,
          height: 900,
          transformOrigin: '0 0',
          transform: cameraTransform(left, top + (1 - dockAt(t)) * 377, zoom),
          boxShadow: '0px 28px 80px #00091066',
          opacity: open,
          overflow: 'hidden',
        }}
      >
        <Screen name={t < 6.45 ? 'plate' : 'base'} />
        {t < 4.6 && (
          <div
            style={{
              position: 'absolute',
              top: 40,
              left: 40,
              height: 100,
              background: ink,
              width: 1090 + 270 * (1 - p(t, 4.35, 4.6, ease)),
            }}
          />
        )}
        <HeaderShade t={t} />
      </div>
      {t < 6.45 && (
        <AbsoluteFill
          style={{
            transformOrigin: '0 0',
            zIndex: 1,
            transform: cameraTransform(left - 240 * zoom, top - heroY * zoom, zoom),
          }}
        >
          <Orbit />
        </AbsoluteFill>
      )}
      {t < 4.6 && <Hook />}
    </AbsoluteFill>
  );
}

// All three captions share a single moving strip. It crosses the camera
// cut at 7.75s without restarting the motion or covering the outgoing text.
export function DashboardTitles() {
  const t = useTime();
  const enter = p(t, 4.36, 4.98, swift);
  const position = p(t, 7.36, 8.12) + p(t, 11.23, 12.01);
  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        width: '100%',
        height: 159,
        overflow: 'hidden',
      }}
    >
      <AbsoluteFill style={{ background: ink, opacity: p(t, 7.17, 7.48) }} />
      <AbsoluteFill style={{ translate: position * 100 + '% ' + -145 * (1 - enter) + 'px' }}>
        <Title>
          <Interactive.Span name="Dashboard benefit">Your home screen </Interactive.Span>
          <Interactive.Span name="Bookmarks" style={{ color: cream }}>
            for the web.
          </Interactive.Span>
        </Title>
        <AbsoluteFill style={{ left: '-100%' }}>
          <Title>
            <Interactive.Span name="Move bookmarks">Drag between </Interactive.Span>
            <Interactive.Span name="Categories" style={{ color: cream }}>
              categories.
            </Interactive.Span>
          </Title>
        </AbsoluteFill>
        <AbsoluteFill style={{ left: '-200%' }}>
          <Title>
            <Interactive.Span name="Tab groups">Group categories </Interactive.Span>
            <Interactive.Span name="Tabs" style={{ color: cream }}>
              as tabs.
            </Interactive.Span>
          </Title>
        </AbsoluteFill>
      </AbsoluteFill>
    </div>
  );
}

// Daily leaves as two whole pieces just ahead of the outgoing caption.
// The camera can then bring Play up without cropping the Daily heading.
function DailyExit({ t }: { t: number }) {
  const { left, top, zoom } = framing(Math.min(t, 11.45));
  const leave = (start: number) => p(t, start, start + 0.56, (u) => u * u * u * (4 - 3 * u));
  return (
    <div
      style={{
        position: 'absolute',
        width: 1440,
        height: 940,
        transformOrigin: '0 0',
        transform: cameraTransform(left, top, zoom),
      }}
    >
      <AbsoluteFill style={{ clipPath: 'inset(156px 0 704px)', translate: 960 * leave(11.2) + 'px 0' }}>
        <Screen name="drag/moved" />
      </AbsoluteFill>
      <AbsoluteFill style={{ clipPath: 'inset(236px 0 573px)', translate: 960 * leave(11.26) + 'px 0' }}>
        <Screen name="drag/moved" />
      </AbsoluteFill>
    </div>
  );
}

export function Organize() {
  const t = useTime() + 7.75;
  const { zoom, left, top } = framing(t);
  const { x, y, name } = pointer(Math.round(t * 60));
  const mx = left + x * zoom;
  const my = top + y * zoom;
  // Give the real drag proxy room for its label during the pickup.
  const cursorScale = 1 - 0.31 * (p(t, 8.98, 9.18, ease) - p(t, 10.5, 10.72, ease));
  const press = t >= 15 ? 15 : t >= 13.5 ? 13.5 : t >= 12.5 ? 12.5 : t >= 10.5 ? 10.5 : 9;
  return (
    <AbsoluteFill style={{ background: ink }}>
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          transform: cameraTransform(left, top, zoom),
          transformOrigin: '0 0',
          width: 1440,
          height: 900,
          overflow: 'hidden',
          clipPath: t >= 11.15 ? 'inset(392px 0 0)' : undefined,
        }}
      >
        <Screen
          name={name === 'base' ? 'base' : 'drag/' + name}
          bounds={['group', 'tab', 'play'].includes(name) ? tabView : undefined}
        />
        <HeaderShade t={t} />
      </div>
      {t >= 11.15 && t < 11.82 && <DailyExit t={t} />}
      <AbsoluteFill
        style={{
          opacity: p(t, 8.12, 8.37, swift),
          transformOrigin: '0 0',
          transform: cameraTransform(mx, my, cursorScale),
        }}
      >
        <Cursor
          x={-8}
          y={-8}
          time={t - press}
          pressed={(t >= 9 && t < 10.5) || (t >= 12.5 && t < 13.5) || (t >= 15 && t < 15.13)}
        />
      </AbsoluteFill>
    </AbsoluteFill>
  );
}
