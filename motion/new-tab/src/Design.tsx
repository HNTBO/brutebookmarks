import { AbsoluteFill, Img, Interactive, staticFile } from 'remotion';
import { cyan, ink, paper, progress as p, swift, useTime } from './motion';

// Broad pools of light turn with the stickers, then wash out as the wordmark docks.
export function Light({
  accent = cyan,
  light = false,
  impact = 3,
  offset = 0,
}: {
  accent?: string;
  light?: boolean;
  impact?: number;
  offset?: number;
}) {
  const t = useTime();
  const phase = t + offset;
  const hit = p(t, impact - 0.14, impact + 0.12, swift) - p(t, impact + 0.12, impact + 1.24, swift);
  const a = 20 + 18 * Math.sin(phase * 0.84) + hit * 23;
  const b = 62 + 22 * Math.cos(phase * 1.1);
  return (
    <AbsoluteFill style={{ background: light ? '#fdf6e3' : ink, overflow: 'hidden' }}>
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
  const turn = p(t, 1.9, 2.38);
  const enter = p(t, 2.16, 2.83, swift);
  const finish = p(t, 3.86, 4.3);
  return (
    <AbsoluteFill>
      {turn < 1 && (
        <div
          style={{
            position: 'absolute',
            top: 395,
            left: 116,
            rotate: '-3deg',
            fontWeight: 820,
            letterSpacing: -4.8,
            lineHeight: 1.04,
            fontSize: 139,
            translate: -1240 * turn + 'px 0',
          }}
        >
          <Interactive.Div
            name="Phone"
            style={{
              fontSize: 103,
              letterSpacing: -2.3,
              translate: (1 - p(t, -0.19, 0.33, swift)) * -187 + 'px 0',
            }}
          >
            YOUR PHONE HAS A
          </Interactive.Div>
          <Interactive.Div
            name="Home screen"
            style={{
              color: ink,
              background: cyan,
              width: 'fit-content',
              padding: '0 24px 12px',
              marginLeft: -23,
              marginTop: 8,
              transformOrigin: 'left center',
              scale: String(p(t, 0.04, 0.48, swift)),
            }}
          >
            HOME SCREEN.
          </Interactive.Div>
        </div>
      )}
      {enter > 0 && (
        <AbsoluteFill
          style={{
            justifyContent: 'center',
            alignItems: 'center',
            rotate: -4 + 8 * (1 - enter) + 'deg',
            scale: String((0.78 + 0.22 * enter + 0.03 * (t - 2.7)) * (1 - finish)),
            opacity: enter,
            fontWeight: 830,
            letterSpacing: -5,
            fontSize: 127,
            lineHeight: 1.08,
          }}
        >
          <Interactive.Div name="Question" style={{ background: ink, padding: '0 29px 11px' }}>
            WHY SHOULDN’T
          </Interactive.Div>
          <Interactive.Div
            name="Browser"
            style={{
              background: cyan,
              color: ink,
              padding: '0 29px 11px',
              scale: String(p(t, 2.34, 2.83, swift)),
            }}
          >
            YOUR BROWSER?
          </Interactive.Div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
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
