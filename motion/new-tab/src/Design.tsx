import { AbsoluteFill, Img, Interactive, staticFile } from 'remotion';
import { cyan, ink, paper, progress as p, swift, useTime } from './motion';

export function Grid() {
  const t = useTime();
  return (
    <AbsoluteFill style={{ background: ink }}>
      <svg width="1920" height="1080">
        <defs>
          <pattern
            id="grid"
            width="100"
            height="100"
            x={-70 + t * 6}
            y={-60 + t * 4}
            patternUnits="userSpaceOnUse"
          >
            <path d="M0 100V0H100" fill="none" stroke="#103343" strokeWidth="1.5" />
            <path
              d="M0 6V0H6 M94 0H100V6 M0 94V100H6 M94 100H100V94"
              fill="none"
              stroke="#217285"
              strokeWidth="2"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#grid)" />
      </svg>
    </AbsoluteFill>
  );
}

export function Screen({ name }: { name: string }) {
  return (
    <Img
      src={staticFile(name + '.png')}
      style={{ display: 'block', width: 1440, height: 940, position: 'absolute', top: 0, left: 0 }}
    />
  );
}

export function Hook() {
  const t = useTime();
  const exit = p(t, 2.14, 2.55);
  const pop = p(t, -0.14, 0.36, swift);
  return (
    <AbsoluteFill
      style={{
        justifyContent: 'center',
        alignItems: 'center',
        scale: String((0.77 + 0.23 * pop + 0.04 * t) * (1 - exit)),
        rotate: -4 + exit * 12 + 'deg',
      }}
    >
      <Interactive.Div
        name="Question"
        style={{
          fontWeight: 900,
          fontSize: 176,
          lineHeight: 0.96,
          letterSpacing: -8,
          color: paper,
          background: ink,
          padding: '0px 34px 16px',
          overflow: 'hidden',
        }}
      >
        <div style={{ translate: '0 ' + (1 - pop) * 85 + '%' }}>WHERE’S</div>
      </Interactive.Div>
      <Interactive.Div
        name="Missing link"
        style={{
          fontWeight: 900,
          fontSize: 183,
          letterSpacing: -9,
          lineHeight: 1.04,
          padding: '0 36px 14px 26px',
          color: ink,
          background: cyan,
          boxShadow: '14px 14px 0 ' + ink,
          scale: String(p(t, 0.2, 0.52, swift)),
        }}
      >
        THAT LINK?
      </Interactive.Div>
    </AbsoluteFill>
  );
}

export function Title({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 33,
        width: '100%',
        textAlign: 'center',
        fontSize: 87,
        fontWeight: 800,
        lineHeight: 1.03,
        letterSpacing: -3.8,
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </div>
  );
}

export function Burst({ t }: { t: number }) {
  const k = p(t, 0, 0.62, swift);
  if (t < 0 || t > 0.62) return null;
  return (
    <svg style={{ position: 'absolute', inset: 0 }} width={1920} height={1080}>
      {Array.from({ length: 42 }, (_, i) => (
        <path
          key={i}
          transform={'translate(960 540) rotate(' + (i * 360) / 42 + ')'}
          d={'M ' + (190 + k * 1000) + ' 0 h ' + (90 + (i % 5) * 60) * (1 - k)}
          stroke={i % 3 === 0 ? paper : cyan}
          strokeWidth={3 + (i % 5)}
        />
      ))}
    </svg>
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
        transformOrigin: '0 0',
      }}
    >
      {time >= 0 && time < 0.43 && (
        <div
          style={{
            position: 'absolute',
            borderRadius: '50%',
            width: r * 160,
            height: r * 160,
            translate: '-50% -50%',
            border: '5px solid ' + cyan,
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
          fill={pressed ? cyan : paper}
          stroke={ink}
          strokeWidth={5}
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
