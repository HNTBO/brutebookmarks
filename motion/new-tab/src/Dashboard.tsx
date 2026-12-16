import { AbsoluteFill, Interactive } from 'remotion';
import { Burst, Cursor, Light, Hook, Screen, Title } from './Design';
import { pointer } from './drag-path';
import { Orbit } from './Orbit';
import { cyan, heroY, ink, progress as p, swift, useTime } from './motion';

// Carry the push-in through the cut from the 3D landing to the draggable layers.
function framing(t: number) {
  const closer = p(t, 5.1, 7.36);
  const punch = p(t, 7.32, 8.29);
  return {
    zoom: 1 + 0.055 * closer + 0.867 * punch,
    left: 240 - 39.6 * closer - 205.4 * punch,
    top: heroY - 24.75 * closer - 259.25 * punch,
  };
}

export function Opening() {
  const t = useTime();
  const open = p(t, 3.54, 4.2, swift);
  const title = p(t, 3.87, 4.45, swift);
  const { zoom, left, top } = framing(t);
  const border = 1 - p(t, 7.25, 7.8);
  return (
    <AbsoluteFill>
      <Light />
      <AbsoluteFill style={{ background: ink, opacity: 1 - border }} />
      <Burst t={t - 2.95} />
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
          clipPath: open === 1 ? 'none' : 'inset(0 ' + (50 - 50 * open) + '%)',
          overflow: 'hidden',
        }}
      >
        <Screen name={t < 5 ? 'plate' : 'base'} />
      </div>
      {t < 5 && <Orbit />}
      {t < 2.58 && <Hook />}
      <AbsoluteFill style={{ translate: '0 ' + (-145 * (1 - title) - 155 * p(t, 7.3, 7.67)) + 'px' }}>
        <Title>
          <Interactive.Span name="New tab benefit">Your bookmarks. </Interactive.Span>
          <Interactive.Span name="New tab" style={{ color: cyan }}>
            Every new tab.
          </Interactive.Span>
        </Title>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}

function Caption({ amount, children }: { amount: number; children: React.ReactNode }) {
  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        width: '100%',
        height: 159,
        background: ink,
        translate: '0 ' + -160 * (1 - amount) + 'px',
        overflow: 'hidden',
      }}
    >
      <Title>{children}</Title>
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
      </div>
      {t > 8.3 && (
        <div style={{ position: 'absolute', top: 0, width: '100%', height: 159, background: ink }} />
      )}
      <Caption amount={p(t, 7.92, 8.32, swift) - p(t, 11.49, 11.82)}>
        <Interactive.Span name="Move bookmarks">Drag between </Interactive.Span>
        <Interactive.Span name="Categories" style={{ color: cyan }}>
          categories.
        </Interactive.Span>
      </Caption>
      <Caption amount={p(t, 11.76, 12.17, swift) - p(t, 15.79, 16.12)}>
        <Interactive.Span name="Tab groups">Group categories </Interactive.Span>
        <Interactive.Span name="Tabs" style={{ color: cyan }}>
          as tabs.
        </Interactive.Span>
      </Caption>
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
