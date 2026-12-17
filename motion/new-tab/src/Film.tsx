import { Extensions } from './Extensions';
import { LayoutControl, Wireframe, Names } from './Controls';
import { AbsoluteFill, Track, Sequence, staticFile, Img } from 'remotion';
import { Audio } from '@remotion/media';
import { DashboardTitles, Opening, Organize } from './Dashboard';
import { Light, Screen, Cursor } from './Design';
import { Customize, End, Privacy, Slash, PaperWipe } from './Finish';
import { cyan, ink, paper } from './motion';

const style = {
  backgroundColor: ink,
  color: paper,
  fontFamily: '"Outfit Variable",sans-serif',
  overflow: 'hidden',
} as const;

export const Film = () => (
  <AbsoluteFill style={style}>
    <Track name="BruteBookmarks">
      <Sequence name="From phone to browser" durationInFrames={465}>
        <Opening />
      </Sequence>
      <Sequence name="Drag, drop and group" from={465} durationInFrames={495}>
        <Organize />
      </Sequence>
      <Sequence name="Color changes" from={960} durationInFrames={360}>
        <Customize />
      </Sequence>
      <Sequence name="2D controller" from={1320} durationInFrames={300}>
        <LayoutControl />
      </Sequence>
      <Sequence name="Wireframe mode" from={1620} durationInFrames={180}>
        <Wireframe />
      </Sequence>
      <Sequence name="Bookmark names" from={1800} durationInFrames={120}>
        <Names />
      </Sequence>
      <Sequence name="Quick Save and New Tab" from={1920} durationInFrames={720}>
        <Extensions />
      </Sequence>
      <Sequence name="Local mode" from={2640} durationInFrames={120}>
        <Privacy />
      </Sequence>
      <Sequence name="BruteBookmarks" from={2760} durationInFrames={240}>
        <End />
      </Sequence>
    </Track>
    <Track name="Captions">
      <Sequence name="Dashboard titles" durationInFrames={960}>
        <DashboardTitles />
      </Sequence>
    </Track>
    <Track name="Transitions">
      <Sequence name="Palette" from={944} durationInFrames={33}>
        <Slash flip />
      </Sequence>
      <Sequence name="Extensions" from={1904} durationInFrames={33}>
        <Slash />
      </Sequence>
      <Sequence name="Cyan" from={2626} durationInFrames={15}>
        <PaperWipe />
      </Sequence>
    </Track>
    <Audio src={staticFile('score.wav')} />
  </AbsoluteFill>
);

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
