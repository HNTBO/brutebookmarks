import { Extensions } from './Extensions';
import { LayoutControl, Wireframe, Names } from './Controls';
import { AbsoluteFill, Freeze, Sequence, useCurrentFrame, staticFile, Img } from 'remotion';
import { Audio } from '@remotion/media';
import { DashboardTitles, Opening, Organize } from './Dashboard';
import { Light, Screen, Cursor } from './Design';
import { Customize, End, Privacy } from './Finish';
import { Glass, glassClip } from './Glass';
import { cyan, ink, paper, progress as p } from './motion';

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

export const Film = () => {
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
          <Sequence name="Local mode" from={cuts.privacy.at} durationInFrames={120}>
            <Privacy />
          </Sequence>
        </Reveal>
        <Sequence name="BruteBookmarks" from={2760} durationInFrames={240}>
          <End />
        </Sequence>
      </Glass>
      <Audio src={staticFile('score.wav')} />
    </AbsoluteFill>
  );
};

export const Poster = () => (
  <AbsoluteFill style={style}>
    <Light />
    <div
      style={{
        position: 'absolute',
        top: 142,
        left: 889,
        width: 1440,
        height: 900,
        overflow: 'hidden',
        transformOrigin: '0 50%',
        transform: 'perspective(3600px) rotateY(-16deg) rotateZ(-7deg) scale(1.075)',

        boxShadow: '0 35px 100px #00070db3',
      }}
    >
      <Screen name="base" />
    </div>
    <div
      style={{
        position: 'absolute',
        left: 91,
        top: 209,
        fontSize: 110,
        lineHeight: 0.94,
        fontWeight: 810,
        letterSpacing: -3,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 13,
          fontSize: 64,
          letterSpacing: -1,
          marginBottom: 47,
        }}
      >
        <Img src={staticFile('brand.svg')} width={84} height={84} />
        BruteBookmarks
      </div>
      YOUR HOME
      <br />
      SCREEN
      <br />
      <span style={{ color: cyan }}>
        FOR THE
        <br />
        WEB.
      </span>
    </div>
    <Cursor x={1340} y={690} time={1} />
  </AbsoluteFill>
);
