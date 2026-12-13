import { AbsoluteFill, Interactive } from 'remotion';
import { Burst, Cursor, Grid, Hook, Screen, Title } from './Design';
import { Orbit } from './Orbit';
import { cyan, heroY, ink, mix, progress as p, swift, useTime } from './motion';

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
      <Grid />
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
          boxShadow: '0 0 0 2px #146270, 14px 14px 0 #03121f',
          clipPath: 'inset(0 ' + (50 - 50 * open - 2 * open) + '%)',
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

const pitch = 138.2;
const side = 116.2;
// Move native screenshot regions independently without re-typesetting the product.
function Slice({
  name,
  x,
  y,
  w,
  h,
  dx = 0,
  dy = 0,
}: {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  dx?: number;
  dy?: number;
}) {
  return (
    <div style={{ position: 'absolute', left: x + dx, top: y + dy, width: w, height: h, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: -x, top: -y }}>
        <Screen name={name} />
      </div>
    </div>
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
  const pos = (x: number, y: number) => [tx + x * scale, ty + y * scale];
  const move = p(t, 9.03, 10.48),
    lift = p(t, 8.92, 9.25, swift) - p(t, 10.36, 10.64, swift);
  const x = mix(592.8, 40, move),
    y = mix(248, 496.2, move) - 96 * Math.sin(move * Math.PI);
  const slide = p(t, 9.12, 9.57),
    space = p(t, 9.77, 10.28);
  const grab = p(t, 12.46, 12.72, swift);
  const group = p(t, 12.58, 13.47);
  const headerX = 40 + 158 * group;
  const headerY = 676.4 - 176 * group;
  const point = () => {
    if (t < 11.5) {
      const approach = p(t, 8.15, 8.95, swift);
      return pos(
        x + 74 + 475 * (1 - approach) + 226 * p(t, 10.62, 11.49),
        y + 68 + 244 * (1 - approach) + 4 * p(t, 10.62, 11.49),
      );
    }
    if (t < 13.5) {
      const approach = p(t, 11.5, 12.5);
      return pos(headerX + 26 + 274 * (1 - approach), headerY + 22 - 130 * (1 - approach));
    }
    return pos(
      224 + 51 * p(t, 13.55, 14.96) + 148 * p(t, 15.1, 15.71),
      522 - 68 * p(t, 13.55, 14.96) + 58 * p(t, 15.1, 15.71),
    );
  };
  const [mx, my] = point();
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
        {t < 10.7 ? (
          <>
            <Screen name="plate" />
            <Slice name="base" x={40} y={248} w={540} h={117} />
            <Slice name="base" x={730} y={248} w={672} h={117} dx={-slide * pitch} />
            <Slice name="base" x={39} y={496} w={1110} h={117} dx={space * pitch} />
            <Slice name="base" x={39} y={744} w={1350} h={117} />
            <div
              style={{
                position: 'absolute',
                left: 40,
                top: 496,
                width: side,
                height: side,
                outline: '2px dashed ' + cyan,
                opacity: space * (1 - move),
              }}
            />
            <div
              style={{
                position: 'absolute',
                left: x,
                top: y,
                width: side,
                height: side,
                scale: String(1 + lift * 0.19),
                rotate: -9 * Math.sin(move * Math.PI) + 'deg',
                outline: lift * 2 + 'px solid ' + cyan,
                boxShadow: lift * 8 + 'px ' + lift * 8 + 'px 0 ' + cyan,
              }}
            >
              <Slice name="base" x={592.8} y={248} dx={-592.8} dy={-248} w={side} h={side} />
            </div>
          </>
        ) : t < 13.5 ? (
          <>
            <Screen name="moved" />
            <div
              style={{
                position: 'absolute',
                left: 40,
                top: 676,
                width: 1360,
                height: 186,
                background: ink,
                opacity: grab * 0.78,
              }}
            />
            {t > 13.08 && (
              <div
                style={{
                  position: 'absolute',
                  left: 36,
                  top: 424,
                  width: 1368,
                  height: 192,
                  outline: '2px solid ' + cyan,
                }}
              />
            )}
            {t > 12.29 && (
              <div
                style={{
                  position: 'absolute',
                  left: headerX,
                  top: headerY,
                  opacity: p(t, 12.29, 12.44, swift),
                  width: 210,
                  height: 44,
                  boxShadow: grab * 5 + 'px ' + grab * 5 + 'px 0 ' + cyan,
                  rotate: 3 * Math.sin(group * Math.PI) + 'deg',
                }}
              >
                <Slice name="moved" x={40} y={676.4} dx={-40} dy={-676.4} w={210} h={44} />
                <div style={{ position: 'absolute', inset: '9px auto auto 15px', fontSize: 18, color: ink }}>
                  ⠿
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <Screen name={t < 15 ? 'group' : 'play'} />
            {t < 13.81 && (
              <div
                style={{
                  position: 'absolute',
                  left: 214,
                  top: 428,
                  width: 96,
                  height: 44,
                  background: cyan,
                  opacity: 1 - p(t, 13.5, 13.81, swift),
                }}
              />
            )}
          </>
        )}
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
