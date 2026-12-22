import { AbsoluteFill, Interactive } from 'remotion';
import { Cursor, Light, Screen } from './Design';
import { cream, ink, paper, progress as p, smooth, waveEase, swift, useTime } from './motion';

const skins = [
  { name: 'group', accent: cream },
  { name: 'light', accent: '#002b36' },
  { name: 'violet', accent: '#bc97ff' },
  { name: 'lime', accent: '#baff29' },
  { name: 'group', accent: cream },
];

const swatchX = 165;
const swatchY = 702;
const spacing = 126;

// Start at the clicked swatch and ease across the full width over 34 frames.
function wave(t: number, i: number) {
  const x = swatchX + spacing * (i % 4);
  const reach = Math.hypot(1920 - x, swatchY) + 2;
  const radius = p(t, i + 1 - 1 / 60, i + 1 + 0.55, waveEase);
  return i === 0 || radius === 1
    ? undefined
    : 'circle(' + radius * reach + 'px at ' + x + 'px ' + swatchY + 'px)';
}
function Look({ index, t, selected }: { index: number; t: number; selected: number }) {
  const skin = skins[index];
  const bg = index === 1 ? '#fdf6e3' : ink;
  const fg = index === 1 ? ink : paper;
  const x = 130 - 160 * p(t, 0, 6, smooth);
  return (
    <AbsoluteFill
      style={{
        background: bg,
        color: fg,
        clipPath: wave(t, index),
      }}
    >
      <Light accent={skin.accent} light={index === 1} impact={index === 4 ? -2 : index + 1} />
      <div
        style={{
          position: 'absolute',
          top: 105,
          left: 870 + x,
          width: 1440,
          height: 900,
          overflow: 'hidden',
          transformOrigin: '0 50%',
          transform: 'perspective(3600px) rotateY(-16deg) rotateZ(-6deg) scale(1.05)',

          boxShadow: '0px 38px 96px ' + (index === 1 ? '#4028064d' : '#00090fb3'),
        }}
      >
        <Screen name={skin.name} />
      </div>
      <div
        style={{
          position: 'absolute',
          top: 300,
          left: 108,
          fontWeight: 900,
          letterSpacing: -7,
          fontSize: 154,
          lineHeight: 0.92,
          translate: (1 - p(t, -0.12, 0.53, swift) + p(t, 5.63, 6)) * -870 + 'px 0',
        }}
      >
        <Interactive.Div name="Personalization">MAKE IT</Interactive.Div>
        <Interactive.Div name="Accent" style={{ color: skin.accent }}>
          YOURS.
        </Interactive.Div>
        <div
          style={{ position: 'relative', display: 'flex', gap: spacing - 98, marginTop: 70, marginLeft: 8 }}
        >
          {skins.slice(0, 4).map(({ accent }, i) => (
            <div
              key={accent}
              style={{
                width: 98,
                height: 98,
                background: accent,
                outline: i === 1 && index !== 1 ? '2px solid #5e8792' : undefined,
                scale: String(
                  1 - 0.095 * (1 - p(Math.abs(t - (i === 0 && t > 4 ? 5 : i + 1)), 0, 0.12, smooth)),
                ),
                outlineOffset: 7,
              }}
            />
          ))}
          <div
            style={{
              position: 'absolute',
              top: -11,
              left: -11,
              width: 120,
              height: 120,
              border: '4px solid ' + fg,
              transform: 'translateX(' + spacing * selected + 'px)',
            }}
          />
        </div>
      </div>
    </AbsoluteFill>
  );
}

export function Customize() {
  const t = useTime();
  const index = Math.max(0, Math.min(4, Math.floor(t - 1 + 1 / 60)));
  const beat = Math.max(1, Math.min(5, Math.round(t)));
  const forward = p(t, 1.18, 1.98) + p(t, 2.38, 2.98) + p(t, 3.38, 3.98);
  const reset = p(t, 4.27, 4.98, smooth);
  const select = forward - 3 * reset;
  const ring =
    p(t, 1.76, 2.035, smooth) +
    p(t, 2.76, 3.035, smooth) +
    p(t, 3.76, 4.035, smooth) -
    3 * p(t, 4.47, 5.035, smooth);
  const enter = p(t, 0.42, 0.99, swift);
  return (
    <AbsoluteFill style={{ background: ink }}>
      {skins.map((skin, i) =>
        i >= index - 1 && i <= index ? <Look key={skin.name + i} index={i} t={t} selected={ring} /> : null,
      )}
      <div style={{ opacity: enter * (1 - p(t, 5.25, 5.6)) }}>
        <Cursor
          x={swatchX - 8 + spacing * select + 460 * (1 - enter)}
          y={
            swatchY -
            8 +
            330 * (1 - enter) +
            36 * Math.sin(forward * Math.PI) +
            54 * Math.sin(reset * Math.PI)
          }
          time={t - beat}
          pressed={Math.abs(t - beat) < 0.1}
        />
      </div>
    </AbsoluteFill>
  );
}
