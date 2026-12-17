import { AbsoluteFill, Img, Interactive, staticFile } from 'remotion';
import { Burst, Cursor, Light, Screen } from './Design';
import { cyan, ink, paper, progress as p, swift, useTime } from './motion';
import { Orbit } from './Orbit';

const skins = [
  { name: 'group', accent: cyan },
  { name: 'light', accent: '#002b36' },
  { name: 'violet', accent: '#bc97ff' },
  { name: 'lime', accent: '#baff29' },
  { name: 'group', accent: cyan },
];

function Look({ index, t }: { index: number; t: number }) {
  const skin = skins[index];
  const bg = index === 1 ? '#fdf6e3' : ink;
  const fg = index === 1 ? ink : paper;
  const reveal = index === 0 ? 1 : p(t, index + 0.83, index + 1.23);
  const x = 130 - 160 * p(t, 0, 6);
  return (
    <AbsoluteFill
      style={{
        background: bg,
        color: fg,
        clipPath: 'polygon(0 0,' + (reveal * 145 - 20) + '% 0,' + reveal * 145 + '% 100%,0 100%)',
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
        <div style={{ display: 'flex', gap: 28, marginTop: 70, marginLeft: 8 }}>
          {skins.slice(0, 4).map(({ accent }, i) => (
            <div
              key={accent}
              style={{
                width: 98,
                height: 98,
                background: accent,
                outline:
                  index % 4 === i
                    ? '4px solid ' + fg
                    : i === 1 && index !== 1
                      ? '2px solid #5e8792'
                      : undefined,
                outlineOffset: 7,
              }}
            />
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
}

export function Customize() {
  const t = useTime();
  const index = Math.max(0, Math.min(4, Math.floor(t - 0.83)));
  const click = Math.max(1, Math.floor(t + 0.02));
  const select = p(t, 1.18, 1.98) + p(t, 2.38, 2.98) + p(t, 3.38, 3.98) - 3 * p(t, 4.27, 4.98);
  const enter = p(t, 0.42, 0.99, swift);
  return (
    <AbsoluteFill style={{ background: ink }}>
      {skins.map((skin, i) =>
        i >= index - 1 && i <= index ? <Look key={skin.name + i} index={i} t={t} /> : null,
      )}
      <div style={{ opacity: enter * (1 - p(t, 5.25, 5.6)) }}>
        <Cursor
          x={176 + 126 * select + 460 * (1 - enter)}
          y={712 + 330 * (1 - enter) + 36 * Math.sin(select * Math.PI)}
          time={t - click}
          pressed={Math.abs(t - click) < 0.12}
        />
      </div>
    </AbsoluteFill>
  );
}

export function Privacy() {
  const t = useTime();
  const hit = (delay: number) => p(t, delay, delay + 0.31, swift);
  return (
    <AbsoluteFill
      style={{ background: cyan, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' }}
    >
      <div
        style={{
          rotate: '-5deg',
          fontWeight: 900,
          fontSize: 183,
          letterSpacing: -8,
          lineHeight: 1.04,
          scale: String(0.95 + t * 0.045),
          color: ink,
        }}
      >
        <Interactive.Div name="Ad-free" style={{ translate: (1 - hit(-0.03)) * -1580 + 'px 0' }}>
          NO ADS.
        </Interactive.Div>
        <Interactive.Div name="Tracking" style={{ translate: (1 - hit(0.34)) * 1980 + 'px 0' }}>
          NO TRACKING.
        </Interactive.Div>
        <Interactive.Div
          name="Local use"
          style={{
            background: ink,
            color: cyan,
            padding: '0 24px 12px',
            marginLeft: -24,
            marginTop: 12,
            width: 'fit-content',
            translate: (1 - hit(0.75)) * -1700 + 'px 0',
          }}
        >
          NO SIGN-UP.
        </Interactive.Div>
      </div>
    </AbsoluteFill>
  );
}

export function End() {
  const t = useTime();
  const title = p(t, 1.06, 1.57, swift);
  const mark = p(t, 0.12, 0.69, swift);
  const dock = p(t, 0.72, 1.27);
  const options = p(t, 1.2, 1.67, swift);
  const cta = p(t, 1.46, 2.05, swift);
  return (
    <AbsoluteFill>
      <Light impact={0.43} />
      <Burst t={t - 0.21} />
      {t < 2.1 && <Orbit finish />}
      <Img
        src={staticFile('brand.svg')}
        style={{
          position: 'absolute',
          width: 460,
          height: 460,
          left: 730,
          top: 310 - 327 * dock,
          transform:
            'rotate(' +
            (-18 * (1 - mark) + 5 * (1 - dock)) +
            'deg) scale(' +
            mark * (2.04 - 1.04 * dock) +
            ')',
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: 372,
          left: 0,
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          flexDirection: 'column',
        }}
      >
        <Interactive.Div
          name="Wordmark"
          style={{
            backgroundColor: cyan,
            color: ink,
            fontSize: 135,
            lineHeight: 1.16,
            fontWeight: 700,
            letterSpacing: -3,
            padding: '0px 34px 6px',
            scale: String(title),
            whiteSpace: 'nowrap',
          }}
        >
          BRUTE<span style={{ opacity: 0.7 }}>BOOKMARKS</span>
        </Interactive.Div>
        <Interactive.Div
          name="Brand signature"
          style={{
            fontWeight: 600,
            fontSize: 68,
            marginTop: 21,
            opacity: options,
            translate: '0 ' + (1 - options) * 35 + 'px',
          }}
        >
          Your home screen <span style={{ color: cyan }}>for the web.</span>
        </Interactive.Div>
        <Interactive.Div
          name="Chrome extensions"
          style={{
            fontWeight: 700,
            fontSize: 46,
            letterSpacing: -1,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            marginTop: 25,
            opacity: options,
            translate: '0 ' + (1 - options) * 45 + 'px',
          }}
        >
          <Img width={80} height={80} src={staticFile('quick.svg')} />
          Quick Save
          <span style={{ width: 2, height: 52, background: '#49707a', margin: '0 25px 0 38px' }} />
          <Img width={80} height={80} src={staticFile('newtab.svg')} />
          New Tab
        </Interactive.Div>
        <Interactive.Div
          name="Call to action"
          style={{
            fontSize: 58,
            fontWeight: 650,
            letterSpacing: -1.6,
            marginTop: 42,
            backgroundColor: paper,
            color: ink,
            padding: '11px 33px 16px',

            scale: String(cta),
          }}
        >
          brutebookmarks.com
          <svg
            style={{ marginLeft: 25, translate: 6 * Math.sin(t * 7) + 'px 0' }}
            width={42}
            height={42}
            viewBox="0 0 42 42"
          >
            <path d="M1 21H39M21 3L39 21 21 39" stroke={ink} strokeWidth={5} fill="none" />
          </svg>
        </Interactive.Div>
      </div>
    </AbsoluteFill>
  );
}

// A short train of hard-edged panels covers editorial cuts at full speed.
export function Slash({ flip = false }: { flip?: boolean }) {
  const t = useTime();
  return (
    <AbsoluteFill style={{ transform: flip ? 'scaleX(-1)' : 'none' }}>
      {[cyan, ink, cyan].map((c, i) => (
        <div
          key={i}
          style={{
            position: 'absolute',
            top: -200,
            left: -400,
            width: 2720,
            height: 1480,
            background: c,
            transform:
              'translateX(' +
              (0.5 - p(t, i * 0.033, 0.48 + i * 0.033, (x) => x)) * 5600 +
              'px) skewX(-15deg)',
          }}
        />
      ))}
    </AbsoluteFill>
  );
}

export function PaperWipe() {
  const t = useTime();
  const k = p(t, 0, 0.23);
  return (
    <AbsoluteFill style={{ background: cyan, clipPath: 'ellipse(155% ' + k * 194 + '% at 20% 151%)' }} />
  );
}
