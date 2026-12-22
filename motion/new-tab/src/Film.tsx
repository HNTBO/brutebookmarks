import { Orbit, type Cover } from './Orbit';
import { Extensions } from './Extensions';
import { LayoutControl, Wireframe, Names } from './Controls';
import {
  AbsoluteFill,
  Freeze,
  Sequence,
  useCurrentFrame,
  useRemotionEnvironment,
  staticFile,
} from 'remotion';
import { Audio } from '@remotion/media';
import { DashboardTitles, Opening, Organize } from './Dashboard';
import { Light, Screen, Cursor } from './Design';
import { Customize } from './Customize';
import { Finish } from './Finish';
import { Glass, glassClip } from './Glass';
import { cream, ink, paper, progress as p } from './motion';

const style = {
  backgroundColor: ink,
  color: paper,
  fontFamily: '"Outfit Variable",sans-serif',
  overflow: 'hidden',
} as const;

// Preroll the incoming first frame beneath the lens. Scene-local beat cues
// stay on the original timeline, including the two extension interactions.
const cuts = {
  color: { at: 960, start: 939, end: 981, flip: true },
  names: { at: 1800, start: 1769, end: 1819, flip: false },
  save: { at: 1920, start: 1899, end: 1941, flip: false },
  privacy: { at: 2640, start: 2620, end: 2660, flip: true },
};
type Cut = (typeof cuts)[keyof typeof cuts];
const sweep = (frame: number, cut: Cut) =>
  p(frame, cut.start, cut.end, (u) => u - 0.022 * Math.sin(2 * Math.PI * u));

function Reveal({ cut, children }: { cut: Cut; children: React.ReactNode }) {
  const frame = useCurrentFrame();
  if (frame < cut.start) return null;
  return (
    <AbsoluteFill style={{ clipPath: frame >= cut.end ? undefined : glassClip(sweep(frame, cut), cut.flip) }}>
      <Freeze frame={cut.at} active={frame < cut.at}>
        {children}
      </Freeze>
    </AbsoluteFill>
  );
}

function Picture() {
  const frame = useCurrentFrame();
  const cut = Object.values(cuts).find((c) => frame >= c.start && frame < c.end);
  return (
    <AbsoluteFill style={style}>
      <Glass progress={cut ? sweep(frame, cut) : 0} flip={cut?.flip}>
        <Sequence name="From phone to browser" durationInFrames={465}>
          <Opening />
        </Sequence>
        <Sequence name="Drag, drop and group" from={465} durationInFrames={cuts.color.end - 465}>
          <Organize />
        </Sequence>
        <Sequence name="Dashboard titles" durationInFrames={cuts.color.end}>
          <DashboardTitles />
        </Sequence>
        <Reveal cut={cuts.color}>
          <Sequence name="Color changes" from={cuts.color.at} durationInFrames={360}>
            <Customize />
          </Sequence>
        </Reveal>
        <Sequence name="2D controller" from={1320} durationInFrames={300}>
          <LayoutControl />
        </Sequence>
        <Sequence name="Wireframe mode" from={1620} durationInFrames={cuts.names.end - 1620}>
          <Wireframe />
        </Sequence>
        <Reveal cut={cuts.names}>
          <Sequence
            name="Bookmark names"
            from={cuts.names.at}
            durationInFrames={cuts.save.end - cuts.names.at}
          >
            <Names />
          </Sequence>
        </Reveal>
        <Reveal cut={cuts.save}>
          <Sequence
            name="Quick Save and New Tab"
            from={cuts.save.at}
            durationInFrames={cuts.privacy.end - cuts.save.at}
          >
            <Extensions />
          </Sequence>
        </Reveal>
        <Reveal cut={cuts.privacy}>
          <Sequence name="Privacy and signature" from={cuts.privacy.at} durationInFrames={360}>
            <Finish />
          </Sequence>
        </Reveal>
      </Glass>
    </AbsoluteFill>
  );
}

// A short virtual shutter integrates the fast moves between frames. The
// text pushes need more samples than the stickers to avoid repeated edges.
// Keep the Studio timeline and the stationary holds at a single sample.
function exposure(frame: number) {
  const between = (a: number, b: number) => frame >= a * 60 && frame < b * 60;
  if (between(7.36, 8.12) || between(11.19, 12.01)) return { samples: 17, span: 0.105 };
  const bands = Object.values(cuts).some((c) => frame >= c.start && frame < c.end);
  if (bands || between(22.5, 22.94) || between(26.5, 26.98)) return { samples: 11, span: 0.135 };
  if (between(1.86, 5.25) || between(39.5, 41.92) || between(45.44, 47.26)) return { samples: 5, span: 0.18 };
  if (between(22, 22.5) || between(37.66, 38.39) || between(42.6, 43.23)) return { samples: 5, span: 0.115 };
  return null;
}

function ExposedPicture() {
  const frame = useCurrentFrame();
  const { isRendering } = useRemotionEnvironment();
  const shutter = isRendering ? exposure(frame) : null;
  if (!shutter) return <Picture />;
  const { samples, span } = shutter;
  return (
    <>
      {Array.from({ length: samples }, (_, i) => {
        const at = frame + span * ((i + 0.5) / samples - 0.5);
        // Each new opaque picture contributes one equal share to the mean.
        return (
          <AbsoluteFill key={i} style={{ opacity: 1 / (i + 1) }}>
            <Freeze frame={at}>
              <Picture />
            </Freeze>
          </AbsoluteFill>
        );
      })}
    </>
  );
}

// Only the picture is sampled. The 48 kHz score plays once, at normal speed.
export const Film = () => (
  <AbsoluteFill style={style}>
    <ExposedPicture />
    <Audio src={staticFile('score.wav')} />
  </AbsoluteFill>
);

// Leave room at the center of the thumbnail for the play button.
const cover: Cover = {
  'google-gmail': [761, 154, 236, -0.29, -1.02, -0.22],
  'spotify-icon': [312, 156, 162, 0.42, 0.38, 0.56],
  figma: [961, 884, 317, -0.24, 0.81, -0.16],
  'youtube-icon': [564, 901, 205, -0.15, 2.51, 0.35],
  'google-drive': [205, 957, 173, 0.32, -0.78, -0.15],
};

export const Poster = () => (
  <AbsoluteFill style={style}>
    <Light offset={2.25} />
    <div
      style={{
        position: 'absolute',
        left: 1090,
        top: 140,
        width: 1440,
        height: 915,
        overflow: 'hidden',
        transformOrigin: '0 50%',
        transform: 'perspective(3600px) rotateY(-16deg) rotateZ(-6deg) scale(1.028)',
        boxShadow: '0 35px 100px #00070db3',
      }}
    >
      <Screen name="base" />
    </div>
    <div
      style={{
        position: 'absolute',
        left: 64,
        top: 284,
        scale: 0.844,
        transformOrigin: '0 50%',
        rotate: '-3deg',
        fontSize: 135,
        lineHeight: 0.94,
        fontWeight: 830,
        letterSpacing: -5,
        whiteSpace: 'nowrap',
      }}
    >
      <div style={{ marginLeft: 14 }}>YOUR HOME</div>
      <div style={{ fontWeight: 880, fontSize: 220, letterSpacing: -8 }}>SCREEN</div>
      <div
        style={{
          fontSize: 122,
          letterSpacing: -4,
          marginTop: 14,
          padding: '13px 22px 24px',
          color: ink,
          background: cream,
          boxShadow: '15px 15px 0 ' + ink,
        }}
      >
        FOR THE WEB.
      </div>
    </div>
    <div style={{ filter: 'drop-shadow(12px 24px 23px #00091074)' }}>
      <Orbit cover={cover} />
    </div>
    <Cursor x={1025} y={909} time={1} />
  </AbsoluteFill>
);
