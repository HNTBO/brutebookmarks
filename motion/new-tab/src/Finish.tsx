import { AbsoluteFill, Img, Interactive, Sequence, staticFile } from 'remotion';
import { Light } from './Design';
import { cream, ink, mix, paper, progress as p, smooth, swift, useTime } from './motion';
import { Orbit } from './Orbit';

// The same cream shape takes us from the privacy promise into the actual
// bookmark. Dimensions come from the Outfit lockup and the 128-unit SVG.
const promise = { left: -644, width: 1112, height: 202.32, y: 196.32 };
const mark = { width: (54.493 / 128) * 460, height: (70.023 / 128) * 460, notch: 28.009 / 70.023 };
const pose = (t: number) => {
  const lift = p(t, 1.61, 2.025, smooth);
  const pull = p(t, 1.788, 2.145, smooth);
  const rise = p(t, 1.76, 2.225, smooth);
  const spring = p(t, 2.05, 2.3, smooth) - p(t, 2.3, 2.645, smooth);
  const grow = 0.95 + Math.min(t, 1.79) * 0.045;
  const dock = p(t, 2.72, 3.27);
  const angle = mix(-5, 5, lift) + spring * 2 - 5 * dock;
  const size = 2.04 + spring * 0.114 - 1.04 * dock;
  const x = (promise.left + promise.width / 2) * (1 - lift) * grow;
  const y = promise.y * (1 - lift) * grow;
  return {
    grow,
    dock,
    size,
    angle,
    x,
    y,
    w: mix(promise.width * grow, mark.width * size, pull),
    h: mix(promise.height * grow, mark.height * size, rise),
    notch: p(t, 1.91, 2.225, smooth) * mark.notch,
  };
};

function Privacy({ t }: { t: number }) {
  const { grow } = pose(t);
  const hit = (delay: number) => p(t, delay, delay + 0.31, swift);
  const fold = (start: number) => p(t, start, start + 0.35, smooth);
  const ads = fold(1.545),
    tracking = fold(1.46);
  return (
    <div
      style={{
        position: 'absolute',
        top: '50%',
        left: '50%',
        width: 1240,
        height: 595,
        marginLeft: -620,
        marginTop: -297.5,
        fontWeight: 900,
        fontSize: 183,
        letterSpacing: -8,
        lineHeight: 1.04,
        whiteSpace: 'nowrap',
        transform: 'rotate(-5deg) scale(' + grow + ')',
      }}
    >
      <Interactive.Div
        name="Ad-free"
        style={{
          transformOrigin: '356px 50%',
          opacity: 1 - p(ads, 0.78, 1, smooth),
          transform:
            'translate(' +
            ((1 - hit(-0.03)) * -1580 + ads * 158) +
            'px,' +
            ads * 255 +
            'px) scale(' +
            (1 - 0.38 * ads) +
            ')',
        }}
      >
        NO ADS.
      </Interactive.Div>
      <Interactive.Div
        name="Tracking"
        style={{
          opacity: 1 - p(tracking, 0.83, 1, smooth),
          transform:
            'translate(' +
            ((1 - hit(0.34)) * 1980 - tracking * 77) +
            'px,' +
            tracking * 145 +
            'px) scale(' +
            (1 - 0.37 * tracking) +
            ')',
        }}
      >
        NO TRACKING.
      </Interactive.Div>
    </div>
  );
}

function Signature({ t }: { t: number }) {
  const { grow, dock, size, angle, x, y, w, h, notch } = pose(t);
  const press = p(t, 1.63, 1.85, smooth);
  const enter = p(t, 0.75, 1.06, swift);
  const pivot = 'rotate(' + angle + 'deg) translate(' + ((1 - enter) * -1700 * grow + x) + 'px,' + y + 'px)';
  return (
    <div
      style={{
        position: 'absolute',
        left: 960,
        top: 540 - 327 * dock,
        width: 0,
        height: 0,
        transform: pivot,
      }}
    >
      {t < 2.25 ? (
        <div
          style={{
            position: 'absolute',
            left: -w / 2,
            top: -h / 2,
            width: w,
            height: h,
            overflow: 'hidden',
            background: cream,
            clipPath: 'polygon(0 0,100% 0,100% 100%,50% ' + (100 - 100 * notch) + '%,0 100%)',
          }}
        >
          {press < 1 && (
            <Interactive.Div
              name="Local use"
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                width: promise.width,
                height: promise.height,
                marginLeft: -promise.width / 2,
                marginTop: -promise.height / 2,
                fontWeight: 900,
                fontSize: 183,
                lineHeight: 1.04,
                letterSpacing: -8,
                whiteSpace: 'nowrap',
                paddingLeft: 24,
                color: ink,
                transform: 'scale(' + grow + ') translateY(' + press * 205 + 'px)',
              }}
            >
              NO SIGN-UP.
            </Interactive.Div>
          )}
        </div>
      ) : (
        <Img
          src={staticFile('brand.svg')}
          width={460}
          height={460}
          style={{ position: 'absolute', left: -230, top: -230, scale: String(size) }}
        />
      )}
    </div>
  );
}

function Lockup() {
  const t = useTime();
  const title = p(t, 1.07, 1.39, smooth);
  const print = (delay: number) => ({
    display: 'inline-block',
    translate: `0 ${110 * (1 - p(t, 1.33 + delay, 1.583 + delay, smooth))}%`,
  });
  const strap = p(t, 1.425, 1.845, swift);
  const options = p(t, 1.525, 1.93, swift);
  const cta = p(t, 1.655, 1.99, smooth);
  const push = p(t, 1.935, 2.14, smooth);
  return (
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
          position: 'relative',
          overflow: 'hidden',
          color: ink,
          fontSize: 135,
          lineHeight: 1.16,
          fontWeight: 700,
          letterSpacing: -3,
          padding: '0px 34px 6px',
          whiteSpace: 'nowrap',
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: cream,
            transform: 'scale(' + title + ',' + (0.1 + 0.9 * title) + ')',
          }}
        />
        <span style={print(0)}>BRUTE</span>
        <span style={{ ...print(0.045), opacity: 0.7 }}>BOOKMARKS</span>
      </Interactive.Div>
      <Interactive.Div
        name="Brand signature"
        style={{
          fontWeight: 600,
          fontSize: 68,
          marginTop: 21,
          opacity: strap,
          translate: '0 ' + (1 - strap) * 35 + 'px',
        }}
      >
        Your home screen <span style={{ color: cream }}>for the web.</span>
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

          opacity: cta,
          transform:
            'translateY(' + 29 * (1 - cta) + 'px) scale(' + (0.86 + 0.172 * cta - 0.032 * push) + ')',
        }}
      >
        brutebookmarks.com
        <svg
          style={{
            marginLeft: 25,
            translate: 16 * (p(t, 1.88, 2.1, smooth) - p(t, 2.1, 2.38, smooth)) - 21 * (1 - cta) + 'px 0',
          }}
          width={42}
          height={42}
          viewBox="0 0 42 42"
        >
          <path d="M1 21H39M21 3L39 21 21 39" stroke={ink} strokeWidth={5} fill="none" />
        </svg>
      </Interactive.Div>
    </div>
  );
}

export function Finish() {
  const t = useTime();
  return (
    <AbsoluteFill style={{ background: ink, overflow: 'hidden' }}>
      {t < 2.22 && <Light impact={0.79} offset={9} />}
      <AbsoluteFill style={{ opacity: p(t, 1.44, 2.22, smooth) }}>
        <Light impact={2.43} offset={-2} />
      </AbsoluteFill>
      {t < 1.91 && <Privacy t={t} />}
      <Sequence from={112} durationInFrames={83}>
        <Orbit finish />
      </Sequence>
      <Signature t={t} />
      <Sequence from={120}>
        <Lockup />
      </Sequence>
    </AbsoluteFill>
  );
}
