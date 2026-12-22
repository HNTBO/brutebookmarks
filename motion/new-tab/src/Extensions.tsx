import { savedCard } from './detail-crops';
import { Orbit } from './Orbit';
import { AbsoluteFill, Img, staticFile } from 'remotion';
import { Cursor, Light, Screen } from './Design';
import { cream, ink, mix, paper, progress as p, smooth, swift, useTime } from './motion';
import { SamplePage, designCell, cardView, closeup, viewport } from './OrbitType';

const chrome = '#333b47';

// Keep the chapter heading pinned as the two extension names change on
// the beat. Both words travel through the same window, a line at a time.
function Roll({
  children,
  amount,
  large = false,
}: {
  children: [React.ReactNode, React.ReactNode];
  amount: number;
  large?: boolean;
}) {
  return (
    <div style={{ display: 'grid', overflow: 'hidden', clipPath: large ? 'inset(10px 0 12px)' : undefined }}>
      {children.map((label, i) => (
        <div
          key={i}
          style={{
            gridArea: '1 / 1',
            translate: '0 ' + (i - amount) * 105 + '%',
            transform: large ? 'perspective(1500px) rotateX(' + (i - amount) * -62 + 'deg)' : undefined,
            opacity: 1 - Math.pow(Math.abs(i - amount), 2),
            whiteSpace: 'nowrap',
          }}
        >
          {label}
        </div>
      ))}
    </div>
  );
}

function ExtensionTitle({ t }: { t: number }) {
  const change = (delay: number) => p(t, 5.67 + delay, 6.17 + delay);
  const move = (delay: number) => {
    const enter = p(t, delay, delay + 0.55, swift);
    return { translate: '0 ' + (1 - enter) * 104 + '%', opacity: enter };
  };
  return (
    <div style={{ position: 'absolute', top: 238, left: 91, width: 657 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          fontSize: 30,
          letterSpacing: 2,
          fontWeight: 700,
          color: cream,
          ...move(0),
        }}
      >
        <div style={{ marginLeft: -16, marginRight: 5 }}>
          <Roll amount={change(0)}>
            <Img src={staticFile('quick.svg')} width={82} height={82} style={{ display: 'block' }} />
            <Img src={staticFile('newtab.svg')} width={82} height={82} style={{ display: 'block' }} />
          </Roll>
        </div>
        CHROME EXTENSION
        <div
          style={{ marginLeft: 25, marginRight: 10, lineHeight: '40px', fontVariantNumeric: 'tabular-nums' }}
        >
          <Roll amount={change(0)}>
            {'01'}
            {'02'}
          </Roll>
        </div>
        / 02
      </div>
      <div style={{ fontSize: 185, letterSpacing: -10, fontWeight: 900, lineHeight: 0.95, marginTop: 18 }}>
        {[
          ['QUICK', 'NEW'],
          ['SAVE', 'TAB'],
        ].map(([a, b], i) => (
          <div key={a} style={{ overflow: 'hidden', color: i ? cream : paper }}>
            <div style={{ ...move(0.04 + i * 0.055) }}>
              <Roll large amount={change(0.062 + i * 0.035)}>
                <div style={{ paddingBottom: 8 }}>{a}</div>
                <div style={{ paddingBottom: 8 }}>{b}</div>
              </Roll>
            </div>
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
        <Roll amount={change(0.18)}>
          <div style={{ paddingBottom: 10 }}>
            Save a page without
            <br />
            leaving it.
          </div>
          <div style={{ paddingBottom: 10 }}>
            Your dashboard on
            <br />
            every new tab.
          </div>
        </Roll>
      </div>
    </div>
  );
}

function BrowserBar({ t }: { t: number }) {
  const second = p(t, 7.5, 7.83, swift);
  const third = p(t, 10.6, 10.94, swift);
  const active = t < 7.5 ? 0 : t < 10.6 ? 1 : 2;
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

// Keep the real 6× extension artwork and let the view come in to meet
// the pointer as it reaches the category. Both share the same scale.
const pickerWidth = (t: number) => mix(754, 974, p(t, 2.1, 3.52, smooth));

function Picker({ t, hover }: { t: number; hover: boolean }) {
  const amount = p(t, 2, 2.36, swift) - p(t, 5.25, 5.53);
  const saved = p(t, 4.105, 4.37, smooth);
  const width = pickerWidth(t);
  const check = p(t, 4.26, 4.485, smooth);
  const thanks = p(t, 4.37, 4.59, swift);
  const popup = { position: 'absolute', inset: 0, width: '100%' } as const;
  return (
    <div
      style={{
        position: 'absolute',
        top: 140,
        right: 30,
        width,
        height: (mix(227, 160, saved) * width) / 360,
        overflow: 'hidden',
        background: ink,
        boxShadow: '0 20px 55px #12072180',
        opacity: amount,
        transformOrigin: '91% 0',
        scale: String(0.84 + 0.16 * amount),
      }}
    >
      <Img src={staticFile('saved.png')} style={{ ...popup, clipPath: 'inset(0 0 78% 0)' }} />
      {saved < 1 && (
        <Img
          src={staticFile((hover ? 'picker-hover' : 'picker') + '.png')}
          style={{ ...popup, clipPath: 'inset(14% 0 0 0)', opacity: 1 - saved }}
        />
      )}
      {saved > 0 && (
        <>
          <Img
            src={staticFile('saved.png')}
            style={{ ...popup, clipPath: 'inset(26% ' + (55 - 10 * check) + '% 34% 45%)' }}
          />
          <Img
            src={staticFile('saved.png')}
            style={{
              ...popup,
              clipPath: 'inset(66% 0 0 0)',
              opacity: thanks,
              translate: '0 ' + 16 * (1 - thanks) + 'px',
            }}
          />
        </>
      )}
    </div>
  );
}

export function Extensions() {
  const t = useTime();
  const open = p(t, 7.535, 7.955, smooth);
  const { zoom, cardX, cardY } = cardView(t);
  const toTool = p(t, 0.53, 1.93),
    toCategory = p(t, 2.57, 3.83),
    toPlus = p(t, 5.34, 7.39, smooth),
    toCard = p(t, 8.75, 10.36);
  // Land on the zoomed bookmark just after the last letter is drawn.
  const approach = Math.sin(toCard * Math.PI);
  const hoverTime = 9.6;
  const targetX = 1050 - pickerWidth(t) * (1 - 137 / 360);
  const targetY = 140 + (pickerWidth(t) * 146) / 360;
  const dim = p(t, 2, 2.4, smooth) - p(t, 5.23, 5.54, smooth);
  const x =
    mix(mix(mix(mix(495, 954, toTool), targetX, toCategory), 334, toPlus), closeup.x + 94, toCard) +
    93 * approach -
    8;
  const y =
    mix(mix(mix(mix(639, 100, toTool), targetY, toCategory), 36, toPlus), closeup.y + 177, toCard) -
    110 * approach -
    8;
  const click = t < 3 ? 2 : t < 6 ? 4 : t < 9 ? 7.5 : 10.6;
  return (
    <AbsoluteFill>
      <Light impact={7.48} offset={2.2} />
      <ExtensionTitle t={t} />
      <div
        style={{
          position: 'absolute',
          left: 760,
          top: 116,
          width: viewport.width,
          height: viewport.height + 140,
          borderRadius: 18,
          overflow: 'hidden',
          boxShadow: '0 36px 94px #00091096',
          background: ink,
          transform: 'translateX(' + (1 - p(t, -0.12, 0.62, swift)) * 1090 + 'px)',
        }}
      >
        <BrowserBar t={t} />
        <div style={{ position: 'absolute', inset: '140px 0 0', overflow: 'hidden' }}>
          {t < 8 && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                opacity: 1 - 0.26 * dim,
                filter: dim > 0 ? `blur(${dim * 5}px)` : undefined,
              }}
            >
              <SamplePage t={t} />
            </div>
          )}
          {t >= 7.5 && t < 11.12 && (
            <AbsoluteFill
              style={{
                background: ink,
                translate: (1 - open) * viewport.width + 'px 0',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  transform: `translate3d(${cardX - designCell.x * zoom}px, ${cardY - designCell.y * zoom}px, 0) scale(${zoom})`,
                  transformOrigin: '0 0',
                }}
              >
                {t >= hoverTime ? (
                  <Screen name="orbit-hover" bounds={savedCard} />
                ) : (
                  <Screen name="with-orbit" />
                )}
                {t < hoverTime && (
                  <div
                    style={{
                      position: 'absolute',
                      left: 1144,
                      top: 495,
                      width: 119,
                      height: 119,
                      background: ink,
                    }}
                  />
                )}
              </div>
            </AbsoluteFill>
          )}
          {t >= 7.5 && t < hoverTime && <Orbit saved />}
          {t >= 10.6 && <SamplePage t={t} />}
        </div>
        {t >= 2 && t < 5.54 && <Picker t={t} hover={y + 8 >= 140 + (pickerWidth(t) * 131) / 360} />}
        <div style={{ opacity: p(t, 0.32, 0.72) * (1 - p(t, 10.68, 10.99)) }}>
          <Cursor x={x} y={y} time={t - click} pressed={Math.abs(t - click) < 0.1} />
        </div>
      </div>
    </AbsoluteFill>
  );
}
