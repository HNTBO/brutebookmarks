import { AbsoluteFill, Img, Interactive, staticFile } from 'remotion';
import { captionType, Cursor, Light, Screen, Title } from './Design';
import { cyan, paper, mix, progress as p, swift, useTime } from './motion';
import { sizeAt, lastSample } from './size-path';

// Chrome's .header-controls includes two button columns around the drag surface.
const leftColumn = 36;
const padWidth = 200;
const toolbarWidth = leftColumn + padWidth + 34;

function Axis({ vertical = false }: { vertical?: boolean }) {
  return (
    <svg width={49} height={49} style={{ rotate: vertical ? '90deg' : '0deg' }} viewBox="0 0 48 48">
      <path d="M4 24H44M16 12L4 24 16 36M32 12L44 24 32 36" stroke={cyan} strokeWidth={4} fill="none" />
    </svg>
  );
}

export function LayoutControl() {
  const t = useTime();
  const sample = Math.min(lastSample, Math.max(0, Math.round((t - 1) * 30)));
  const { left, x, y } = sizeAt(sample);
  const src = staticFile('size/' + sample + '.png');
  const enter = p(t, 0, 0.62, swift),
    exit = p(t, 4.52, 5);
  const zoom = mix(1.05, 0.79, enter) + 0.21 * exit;
  const panelX = mix(840, 598, enter) - 438 * exit,
    panelY = mix(105, 194, enter) - 45 * exit;
  const mag = p(t, 0.38, 0.84, swift) - p(t, 4.42, 4.91);
  const scale = mix(zoom, 1.75, mag);
  const ctrlX = mix(panelX + (left - leftColumn) * zoom, 76, mag);
  const ctrlY = mix(panelY + 40 * zoom, 416, mag);
  const grab = p(t, 0.67, 1, swift);
  const aimedX = ctrlX + (leftColumn + x) * scale;
  const aimedY = ctrlY + y * scale;
  return (
    <AbsoluteFill>
      <Light impact={1} offset={6} />
      <div
        style={{
          position: 'absolute',
          top: panelY - (1 - zoom) * 470 * enter,
          left: panelX + 80 * exit,
          transformOrigin: '0 50%',
          transform:
            'perspective(3600px) rotateY(' +
            -16 * (1 - enter) +
            'deg) rotateZ(' +
            -6 * (1 - enter) +
            'deg) scale(' +
            zoom +
            ')',
          width: 1600 - exit * 160,
          height: 940 - exit * 40,
          overflow: 'hidden',
          boxShadow: '0px 30px 90px #00091088',
        }}
      >
        <Img src={src} width={1600} height={940} style={{ marginLeft: -80 * exit }} />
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
      <div
        style={{
          position: 'absolute',
          opacity: p(t, 0.36, 0.41) * (1 - p(t, 4.84, 4.94)),
          top: ctrlY,
          left: ctrlX,
          width: toolbarWidth,
          height: 100,
          scale: String(scale),
          overflow: 'hidden',
          transformOrigin: '0 0',
          boxShadow: '0 8px 36px #00081255',
        }}
      >
        {/* Use the 2× header for crisp buttons and the live sample for the moving handle. */}
        <div style={{ position: 'absolute', top: -40, left: toolbarWidth - 1400 }}>
          <Screen name="group" />
        </div>
        <div
          style={{ position: 'absolute', left: leftColumn, width: padWidth, height: 100, overflow: 'hidden' }}
        >
          <Img src={src} style={{ position: 'absolute', top: -40, left: -left, width: 1600, height: 940 }} />
        </div>
      </div>
      <div style={{ opacity: grab }}>
        <Cursor
          x={aimedX + (1 - grab) * 220 - 8}
          y={aimedY + (1 - grab) * 184 - 8}
          time={t < 4.5 ? t - 1 : t - 4.5}
          pressed={t >= 1 && t < 4.5}
        />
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
    off = p(t, 2.5, 2.74);
  const lift = on - off;
  const fly = p(t, 2.71, 3);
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
          scale: String(1 + lift * 0.035 + fly * 1.3),
          opacity: 1 - fly,
        }}
      >
        <Screen name="solid" />
        <AbsoluteFill style={{ clipPath: 'circle(' + lift * 1500 + 'px at 1148px 56px)' }}>
          <Screen name="wire" />
        </AbsoluteFill>
      </div>
      <div style={{ translate: '0 ' + -164 * (1 - intro + fly) + 'px' }}>
        <Title>
          <Interactive.Span name="Wireframe">Switch to </Interactive.Span>
          <Interactive.Span name="Mode" style={{ color: cyan }}>
            wireframe.
          </Interactive.Span>
        </Title>
      </div>
      <div style={{ opacity: 1 - fly }}>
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
  const t = useTime(),
    enter = p(t, 0, 0.23, swift);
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
          scale: String(0.9 + enter * 0.1),
          opacity: enter,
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
          translate: '0 ' + (1 - enter) * 180 + 'px',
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
        x={1589 + 138 * drift + 188 * (1 - enter)}
        y={218 + 79 * drift}
        time={tap}
        pressed={tap >= 0 && tap < 0.12}
      />
    </AbsoluteFill>
  );
}
