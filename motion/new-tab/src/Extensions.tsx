import { Orbit } from './Orbit';
import { AbsoluteFill, Img, staticFile } from 'remotion';
import { Cursor, Light, Screen } from './Design';
import { cyan, ink, mix, paper, progress as p, swift, useTime } from './motion';

const orange = '#ff5c30';
const plum = '#18132a';
const chrome = '#333b47';

// A fictional type foundry gives the viewer one distinct page to follow through both extensions.
function SamplePage({ t }: { t: number }) {
  return (
    <AbsoluteFill style={{ background: orange, color: plum, overflow: 'hidden' }}>
      <div
        style={{
          margin: '37px 49px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: 35,
          letterSpacing: -1,
          fontWeight: 750,
        }}
      >
        <span>Orbit Type</span>
        <span style={{ fontSize: 25, fontWeight: 550 }}>Typefaces　　　 Studio　　　 Cart (0)</span>
      </div>
      <svg
        width={664}
        height={664}
        viewBox="-385 -385 770 770"
        style={{ position: 'absolute', right: -144, top: 86, rotate: t * 9 - 22 + 'deg' }}
      >
        {Array.from({ length: 11 }, (_, i) => (
          <ellipse
            key={i}
            rx={344}
            ry={148 + 22 * Math.sin(t + i * 0.13)}
            transform={'rotate(' + i * 14 + ')'}
            stroke={plum}
            strokeWidth={8}
            fill="none"
          />
        ))}
      </svg>
      <div
        style={{
          position: 'absolute',
          top: 152,
          left: 37,
          fontSize: 213,
          fontWeight: 790,
          letterSpacing: -6,
          lineHeight: 0.8,
        }}
      >
        Orbit
        <br />
        Type
      </div>
      <div
        style={{
          position: 'absolute',
          bottom: 50,
          left: 53,
          fontSize: 32,
          fontWeight: 600,
          letterSpacing: -1,
        }}
      >
        Explore the collection　↗
      </div>
    </AbsoluteFill>
  );
}

function ExtensionTitle({ tab, t }: { tab: boolean; t: number }) {
  const shift = tab ? 6 : 0;
  const enter = (delay: number) =>
    p(t, shift + delay, shift + delay + 0.55, swift) - (tab ? 0 : p(t, 5.64 + delay, 6 + delay));
  const move = (delay: number) => ({
    translate: '0 ' + (1 - enter(delay)) * 104 + '%',
    opacity: enter(delay),
  });
  return (
    <div style={{ position: 'absolute', top: 238, left: 91, width: 657 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          fontSize: 30,
          letterSpacing: 2,
          fontWeight: 700,
          color: cyan,
          ...move(0),
        }}
      >
        <Img
          src={staticFile(tab ? 'newtab.svg' : 'quick.svg')}
          width={82}
          height={82}
          style={{ marginLeft: -16, marginRight: 5 }}
        />
        CHROME EXTENSION　{tab ? '02' : '01'} / 02
      </div>
      <div style={{ fontSize: 185, letterSpacing: -10, fontWeight: 900, lineHeight: 0.95, marginTop: 18 }}>
        {[tab ? 'NEW' : 'QUICK', tab ? 'TAB' : 'SAVE'].map((word, i) => (
          <div key={word} style={{ overflow: 'hidden' }}>
            <div style={{ ...move(0.04 + i * 0.055), color: i ? cyan : paper, paddingBottom: 8 }}>{word}</div>
          </div>
        ))}
      </div>
      <div
        style={{
          ...move(0.15),
          fontSize: 54,
          fontWeight: 550,
          letterSpacing: -1.6,
          lineHeight: 1.07,
          marginTop: 35,
          marginLeft: 5,
        }}
      >
        {tab ? (
          <>
            Your dashboard on
            <br />
            every new tab.
          </>
        ) : (
          <>
            Save a page without
            <br />
            leaving it.
          </>
        )}
      </div>
    </div>
  );
}

function BrowserBar({ t }: { t: number }) {
  const second = p(t, 7.5, 7.83, swift);
  const third = p(t, 10.61, 10.94, swift);
  const active = t < 7.5 ? 0 : t < 10.61 ? 1 : 2;
  return (
    <div style={{ height: 140, background: '#191f2a' }}>
      <div style={{ display: 'flex', alignItems: 'end', height: 61, paddingLeft: 14 }}>
        {[1, second, third].map((amount, i) => (
          <div
            key={i}
            style={{
              display: 'flex',
              alignItems: 'center',
              overflow: 'hidden',
              whiteSpace: 'nowrap',
              height: 51,
              width: amount * 287,
              borderRadius: '16px 16px 0 0',
              background: i === active ? chrome : 'transparent',
              fontSize: 23,
              fontWeight: 500,
            }}
          >
            <Img
              src={staticFile(i === 1 ? 'brand.svg' : 'orbit.svg')}
              width={32}
              height={32}
              style={{ margin: '0 13px 0 17px' }}
            />
            {i === 1 ? 'BruteBookmarks' : 'Orbit Type'}
            <span style={{ marginLeft: 'auto', marginRight: 22 }}>×</span>
          </div>
        ))}
        <svg width={66} height={50} viewBox="0 0 66 50">
          {t > 7.23 && t < 7.5 && <circle cx="33" cy="25" r="20" fill="#435062" />}
          <path d="M22 25H44M33 14V36" stroke={paper} strokeWidth={3} />
        </svg>
      </div>
      <div style={{ height: 79, display: 'flex', alignItems: 'center', background: chrome }}>
        <svg width={151} height={51} viewBox="0 0 151 51" fill="none" stroke={paper} strokeWidth={3}>
          <path d="M52 26H24L36 14M24 26L36 38M117 25a14 14 0 1 1-4-10L117 19M117 8V19H106" />
        </svg>
        <div
          style={{
            background: '#191f2a',
            width: 761,
            height: 52,
            borderRadius: 32,
            display: 'flex',
            alignItems: 'center',
            paddingLeft: 26,
            fontSize: 24,
          }}
        >
          {active === 1 ? 'brutebookmarks.com' : 'orbit.example'}
        </div>
        <Img
          width={74}
          height={74}
          style={{
            marginLeft: 5,
            scale: String(1 + 0.36 * (p(t, 1.35, 1.88) - p(t, 2, 2.38))),
            background: t > 1.82 && t < 5.24 ? '#18212c' : 'transparent',
            borderRadius: '50%',
          }}
          src={staticFile('quick.svg')}
        />
        <span style={{ fontSize: 36, marginLeft: 9 }}>⋮</span>
      </div>
    </div>
  );
}

function Picker({ t }: { t: number }) {
  const amount = p(t, 2, 2.36, swift) - p(t, 5.16, 5.48);
  const saved = t >= 4.21;
  return (
    <Img
      src={staticFile((saved ? 'saved' : t >= 3.51 ? 'picker-hover' : 'picker') + '.png')}
      style={{
        position: 'absolute',
        top: 140,
        right: 30,
        width: 738,
        boxShadow: '0 20px 55px #12072180',
        opacity: amount,
        transformOrigin: '91% 0',
        scale: String(0.84 + 0.16 * amount),
      }}
    />
  );
}

export function Extensions() {
  const t = useTime();
  const open = p(t, 7.5, 7.89, swift);
  const focus = p(t, 8.21, 9.91, (u) => u * u * (3 - 2 * u));
  const follow = p(t, 10.61, 10.98, swift);
  const zoom = mix(0.75, 2.06, focus);
  const cardX = mix(1203.7 * 0.75, 664, focus);
  const cardY = mix(554.3 * 0.75, 355, focus);
  const toTool = p(t, 0.53, 1.93),
    toCategory = p(t, 2.57, 3.83),
    toPlus = p(t, 5.28, 7.39),
    toCard = p(t, 7.93, 10.26);
  const x =
    mix(mix(mix(mix(495, 973, toTool), 604, toCategory), 330, toPlus), cardX + 59, toCard) +
    195 * Math.sin(toCard * Math.PI);
  const y = mix(mix(mix(mix(639, 100, toTool), 441, toCategory), 33, toPlus), cardY + 161, toCard);
  const click = t < 3 ? 2 : t < 6 ? 4 : t < 9 ? 7.5 : 10.6;
  return (
    <AbsoluteFill>
      <Light impact={7.48} offset={2.2} />
      {t < 6.16 && <ExtensionTitle t={t} tab={false} />}
      {t >= 6 && <ExtensionTitle t={t} tab />}
      <div
        style={{
          position: 'absolute',
          left: 760,
          top: 116,
          width: 1080,
          height: 845,
          borderRadius: 18,
          overflow: 'hidden',
          boxShadow: '0 36px 94px #00091096',
          background: ink,
          transform: 'translateX(' + (1 - p(t, -0.12, 0.62, swift)) * 1090 + 'px)',
        }}
      >
        <BrowserBar t={t} />
        <div style={{ position: 'absolute', inset: '140px 0 0', overflow: 'hidden' }}>
          {(t < 8 || t >= 10.61) && <SamplePage t={t} />}
          {t >= 7.5 && t < 11 && (
            <AbsoluteFill
              style={{
                background: ink,
                opacity: 1 - follow,
                translate: (1 - open) * 1080 + 'px 0',
                transformOrigin: '664px 355px',
                scale: String(1 + 0.49 * follow),
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  left: cardX - 1203.7 * zoom,
                  top: cardY - 554.3 * zoom,
                  scale: String(zoom),
                  transformOrigin: '0 0',
                }}
              >
                <Screen name={t >= 9.66 ? 'with-orbit-hover' : 'with-orbit'} />
                {t < 9.6 && (
                  <>
                    <div
                      style={{
                        position: 'absolute',
                        left: 1144,
                        top: 495,
                        width: 119,
                        height: 119,
                        background: '#000c16',
                      }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        left: 1203.7 - 960,
                        top: 554.3 - 540,
                        width: 1920,
                        height: 1080,
                      }}
                    >
                      <Orbit saved />
                    </div>
                  </>
                )}
              </div>
            </AbsoluteFill>
          )}
        </div>
        {t >= 2 && t < 5.5 && <Picker t={t} />}
        <div style={{ opacity: p(t, 0.32, 0.72) * (1 - p(t, 10.68, 10.99)) }}>
          <Cursor x={x} y={y} time={t - click} pressed={Math.abs(t - click) < 0.1} />
        </div>
      </div>
    </AbsoluteFill>
  );
}
