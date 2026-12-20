import { AbsoluteFill, Img, Interactive, staticFile } from 'remotion';
import { captionType, Cursor, Light, Screen, Title } from './Design';
import { cyan, ink, paper, mix, progress as p, swift, useTime } from './motion';
import { padLeft, sizeAt, toolbarWidth } from './size-path';
import { Controller, ResizePlate } from './ResizePlate';

function Axis({ vertical = false }: { vertical?: boolean }) {
  return (
    <svg width={49} height={49} style={{ rotate: vertical ? '90deg' : '0deg' }} viewBox="0 0 48 48">
      <path d="M4 24H44M16 12L4 24 16 36M32 12L44 24 32 36" stroke={cyan} strokeWidth={4} fill="none" />
    </svg>
  );
}

export function LayoutControl() {
  const t = useTime();
  const enter = p(t, 0, 0.62, swift),
    exit = p(t, 4.52, 4.98);
  const size = sizeAt(t - 1, enter);
  const zoom = mix(1.05, 0.79, enter) + 0.21 * exit;
  const panelX = mix(840, 598, enter) - 358 * exit;
  const panelY = mix(105, 194, enter) - 45 * exit;
  const width = 1440 + 160 * (enter - exit);
  const height = 900 + 40 * (enter - exit);
  const inset = (width - size.width) / 2;
  const toolbarX = inset + size.width - toolbarWidth;
  const ease = (u: number) => u * u * (3 - 2 * u);
  const mag = p(t, 0.44, 0.87, ease) - p(t, 4.5, 4.96, ease);
  const scale = mix(zoom, 1.75, mag);
  const ctrlX = mix(panelX + toolbarX * zoom, 76, mag);
  const ctrlY = mix(panelY + 40 * zoom, 416, mag);
  const grab = p(t, 0.67, 1, swift);
  const aimedX = ctrlX + (padLeft + size.x) * scale;
  const aimedY = ctrlY + size.y * scale;
  return (
    <AbsoluteFill>
      <Light impact={1} offset={6} />
      <div
        style={{
          position: 'absolute',
          transformOrigin: '0 50%',
          transform: `translate3d(${panelX}px,${panelY - (((1 - zoom) * height) / 2) * enter}px,0)
             perspective(3600px) rotateY(${-16 * (1 - enter)}deg) rotateZ(${-6 * (1 - enter)}deg) scale(${zoom})`,
          width,
          height,
          overflow: 'hidden',
          background: ink,
          boxShadow: '0px 30px 90px #00091088',
        }}
      >
        <div style={{ position: 'absolute', transform: `translate3d(${inset}px,0,0)` }}>
          <ResizePlate size={size} />
        </div>
        {/* Keep just one control visible while the magnified copy docks. */}
        <div
          style={{
            position: 'absolute',
            transform: `translate3d(${toolbarX}px,40px,0)`,
            opacity: mag === 0 ? 1 : p(mag, 0.22, 0.46, ease),
          }}
        >
          <Controller x={size.x} y={size.y} />
        </div>
      </div>
      <div
        style={{
          position: 'absolute',
          left: 88,
          top: 238,
          opacity: enter * (1 - exit),
          translate: -540 * (1 - enter) - 620 * exit + 'px 0',
          fontSize: 55,
          ...captionType,
          lineHeight: 1,
        }}
      >
        <div style={{ display: 'flex', gap: 20, alignItems: 'center' }}>
          <Axis />
          <Interactive.Span name="Horizontal axis">Page width</Interactive.Span>
        </div>
        <div style={{ display: 'flex', gap: 20, alignItems: 'center', marginTop: 423 }}>
          <Axis vertical />
          <Interactive.Span name="Vertical axis">Card size</Interactive.Span>
        </div>
      </div>
      {mag > 0 && (
        <div
          style={{
            position: 'absolute',
            transform: `translate3d(${ctrlX}px,${ctrlY}px,0) scale(${scale})`,
            transformOrigin: '0 0',
            boxShadow: `0 8px 36px rgba(0,8,18,${mag / 3})`,
          }}
        >
          <Controller x={size.x} y={size.y} />
        </div>
      )}
      <div
        style={{
          position: 'absolute',
          opacity: grab,
          transform: `translate3d(${aimedX + (1 - grab) * 220 - 8}px,${aimedY + (1 - grab) * 184 - 8}px,0)`,
        }}
      >
        <Cursor x={0} y={0} time={t < 4.5 ? t - 1 : t - 4.5} pressed={t >= 1 && t < 4.5} />
      </div>
      <div style={{ translate: '0 ' + -170 * (1 - enter + exit) + 'px' }}>
        <Title>
          <Interactive.Span name="Controller">Resize your layout </Interactive.Span>
          <Interactive.Span name="Gesture" style={{ color: cyan }}>
            in one drag.
          </Interactive.Span>
        </Title>
      </div>
    </AbsoluteFill>
  );
}

export function Wireframe() {
  const t = useTime();
  const intro = p(t, 0, 0.34, swift);
  const on = p(t, 0.5, 0.98, swift),
    off = p(t, 2.5, 3.08, (u) => u * u * (3 - 2 * u));
  const lift = on - off;
  const cursorX = 1524 - 136 * p(t, 0.01, 0.46) + 170 * (p(t, 0.6, 1.22) - p(t, 2.03, 2.47));
  const cursorY = 270 - 65 * p(t, 0.01, 0.46) + 172 * (p(t, 0.6, 1.22) - p(t, 2.03, 2.47));
  return (
    <AbsoluteFill>
      <Light impact={0.5} offset={11} />
      <div
        style={{
          position: 'absolute',
          top: 149,
          left: 240,
          width: 1440,
          height: 900,
          overflow: 'hidden',
          boxShadow: '0 28px 80px #00091077',
          transformOrigin: '18% 33%',
          scale: String(1 + lift * 0.035),
        }}
      >
        <Screen name="solid" />
        <AbsoluteFill style={{ clipPath: 'circle(' + lift * 1500 + 'px at 1148px 56px)' }}>
          <Screen name="wire" />
        </AbsoluteFill>
      </div>
      <div style={{ translate: '0 ' + -164 * (1 - intro) + 'px' }}>
        <Title>
          <Interactive.Span name="Wireframe">Switch to </Interactive.Span>
          <Interactive.Span name="Mode" style={{ color: cyan }}>
            wireframe.
          </Interactive.Span>
        </Title>
      </div>
      <div style={{ opacity: 1 - p(t, 2.65, 2.9) }}>
        <Cursor
          x={cursorX - 8 + lift * 31}
          y={cursorY - 8 - lift * 8}
          pressed={(t >= 0.5 && t < 0.62) || (t >= 2.5 && t < 2.62)}
          time={t >= 2.5 ? t - 2.5 : t - 0.5}
        />
      </div>
    </AbsoluteFill>
  );
}

export function Names() {
  const t = useTime();
  const enter = p(t, 0, 0.41, swift);
  const checked = t < 0.25 || t >= 1.5;
  const tap = t < 1.5 ? t - 0.25 : t - 1.5;
  const drift = p(t, 0.38, 0.76) - p(t, 1.05, 1.47);
  return (
    <AbsoluteFill>
      <Light impact={1.5} offset={14} />
      <div
        style={{
          position: 'absolute',
          top: 176,
          left: 276,
        }}
      >
        <Img
          src={staticFile('labels-' + checked + '.png')}
          width={1368}
          height={94}
          style={{ display: 'block' }}
        />
      </div>
      <div
        style={{
          position: 'absolute',
          top: 366,
          left: 138,
          width: 1644,
          height: 402,
          overflow: 'hidden',
        }}
      >
        <div style={{ position: 'absolute', left: -94, top: -717, scale: '3.0', transformOrigin: '0 0' }}>
          <Screen name={checked ? 'group' : 'unnamed'} />
        </div>
      </div>
      <div
        style={{
          position: 'absolute',
          width: '100%',
          top: 827,
          textAlign: 'center',
          fontSize: 76,
          ...captionType,

          color: paper,
        }}
      >
        Show or hide <span style={{ color: cyan }}>names.</span>
      </div>
      <Cursor
        x={1589 + 138 * drift + 76 * (1 - enter)}
        y={218 + 79 * drift}
        time={tap}
        pressed={tap >= 0 && tap < 0.12}
      />
    </AbsoluteFill>
  );
}
