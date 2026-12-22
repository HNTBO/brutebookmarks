import { tabView } from './detail-crops';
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

// Split at the empty gutter between the toolbar and the Daily row.
const pushStart = 7.36;
const pushEnd = 8.12;
const rowsOnly = 'inset(156px 0 0)';
const toolbar = framing(pushStart);

export function Opening() {
  const t = useTime();
  const open = p(t, 4.095, 4.45, ease);
  const { zoom, left, top } = framing(t);
  const border = 1 - p(t, 6.7, pushStart, ease);
  return (
    <AbsoluteFill>
      <Light impact={null} intensity={0.66} />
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
          boxShadow: `0px 28px 80px rgba(0, 9, 16, ${0.4 * border})`,
          clipPath: t >= pushStart ? rowsOnly : undefined,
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
  const position = p(t, pushStart, pushEnd) + p(t, 11.23, 12.01);
  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        width: '100%',
        height: t < pushEnd ? 300 : 159,
        overflow: 'hidden',
      }}
    >
      {t >= pushEnd && <AbsoluteFill style={{ background: ink }} />}
      <AbsoluteFill style={{ translate: position * 100 + '% ' + -145 * (1 - enter) + 'px' }}>
        {t >= pushStart && t < pushEnd && (
          <div
            style={{
              position: 'absolute',
              width: 1440,
              height: 141,
              overflow: 'hidden',
              transformOrigin: '0 0',
              transform: cameraTransform(toolbar.left, toolbar.top, toolbar.zoom),
            }}
          >
            <Screen name="base" />
          </div>
        )}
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
          clipPath: t >= 11.15 ? 'inset(392px 0 0)' : rowsOnly,
        }}
      >
        <Screen
          name={name === 'base' ? 'base' : 'drag/' + name}
          bounds={['group', 'tab', 'play'].includes(name) ? tabView : undefined}
        />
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
