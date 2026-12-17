import { AbsoluteFill, Interactive } from 'remotion';
import { Cursor, Light, Hook, Screen, Title } from './Design';
import { pointer } from './drag-path';
import { Orbit } from './Orbit';
import { cyan, heroY, ink, progress as p, swift, useTime } from './motion';

// Carry the push-in through the cut from the 3D landing to the draggable layers.
function framing(t: number) {
  const closer = p(t, 5.44, 7.36);
  const punch = p(t, 7.32, 8.29);
  return {
    zoom: 1 + 0.055 * closer + 0.867 * punch,
    left: 240 - 39.6 * closer - 205.4 * punch,
    top: heroY - 24.75 * closer - 259.25 * punch,
  };
}

// Fade the header before it passes behind the captions during the push-in.
function HeaderShade({ t }: { t: number }) {
  if (t < 7.09 || t > 8.3) return null;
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

export function Opening() {
  const t = useTime();
  const open = p(t, 4.06, 4.71, swift);
  const { zoom, left, top } = framing(t);
  const border = 1 - p(t, 7.25, 7.8);
  return (
    <AbsoluteFill>
      <Light />
      <AbsoluteFill style={{ background: ink, opacity: 1 - border }} />

      <div
        style={{
          position: 'absolute',
          top,
          left,
          width: 1440,
          height: 900,
          transformOrigin: '0 0',
          scale: String(zoom),
          boxShadow: '0px 28px 80px #00091066',
          opacity: open,
          translate: '0 ' + (1 - open) * 140 + 'px',
          overflow: 'hidden',
        }}
      >
        <Screen name={t < 5.4 ? 'plate' : 'base'} />
        <HeaderShade t={t} />
      </div>
      {t < 5.4 && <Orbit />}
      {t < 4.33 && <Hook />}
    </AbsoluteFill>
  );
}

// All three captions share a single moving strip. It crosses the camera
// cut at 7.75s without restarting the motion or covering the outgoing text.
export function DashboardTitles() {
  const t = useTime();
  const enter = p(t, 4.36, 4.98, swift);
  const position = p(t, 7.36, 8.12) + p(t, 11.4, 12.12);
  const exit = p(t, 15.81, 16.1);
  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        width: '100%',
        height: 159,
        overflow: 'hidden',
        translate: -exit * 1800 + 'px 0',
      }}
    >
      <AbsoluteFill style={{ background: ink, opacity: p(t, 7.17, 7.48) }} />
      <AbsoluteFill style={{ translate: position * 100 + '% ' + -145 * (1 - enter) + 'px' }}>
        <Title>
          <Interactive.Span name="Dashboard benefit">Your home screen </Interactive.Span>
          <Interactive.Span name="Bookmarks" style={{ color: cyan }}>
            for the web.
          </Interactive.Span>
        </Title>
        <AbsoluteFill style={{ left: '-100%' }}>
          <Title>
            <Interactive.Span name="Move bookmarks">Drag between </Interactive.Span>
            <Interactive.Span name="Categories" style={{ color: cyan }}>
              categories.
            </Interactive.Span>
          </Title>
        </AbsoluteFill>
        <AbsoluteFill style={{ left: '-200%' }}>
          <Title>
            <Interactive.Span name="Tab groups">Group categories </Interactive.Span>
            <Interactive.Span name="Tabs" style={{ color: cyan }}>
              as tabs.
            </Interactive.Span>
          </Title>
        </AbsoluteFill>
      </AbsoluteFill>
    </div>
  );
}

export function Organize() {
  const t = useTime() + 7.75;
  const { zoom, left, top } = framing(t);
  const track = p(t, 9.12, 10.76);
  const scroll = p(t, 11.55, 12.25);
  const close = p(t, 13.63, 14.56);
  const out = p(t, 15.81, 16.1);
  const scale = zoom + 0.052 * track - 0.104 * scroll + 1.33 * close;
  const tx = left + 55 * track - 48 * scroll + 66 * close;
  const ty = top - 36 * track - 407 * scroll - 462 * close;
  const { x, y, name } = pointer(Math.round(t * 60));
  const mx = tx + x * scale;
  const my = ty + y * scale;
  const press = t >= 15 ? 15 : t >= 13.5 ? 13.5 : t >= 12.5 ? 12.5 : t >= 10.5 ? 10.5 : 9;
  return (
    <AbsoluteFill style={{ background: ink, transform: 'translateX(' + -out * 1800 + 'px)' }}>
      <div
        style={{
          position: 'absolute',
          left: tx,
          top: ty,
          scale: String(scale),
          transformOrigin: '0 0',
          width: 1440,
          height: 900,
          overflow: 'hidden',
        }}
      >
        <Screen name={name === 'base' ? 'base' : 'drag/' + name} />
        <HeaderShade t={t} />
      </div>
      <div style={{ opacity: p(t, 8.12, 8.37, swift) }}>
        <Cursor
          x={mx}
          y={my}
          time={t - press}
          pressed={(t >= 9 && t < 10.5) || (t >= 12.5 && t < 13.5) || (t >= 15 && t < 15.13)}
        />
      </div>
    </AbsoluteFill>
  );
}
