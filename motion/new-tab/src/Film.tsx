import { LayoutControl, Wireframe, Names } from './Controls';
import { AbsoluteFill, Track, Sequence, staticFile, Img } from 'remotion';
import { Audio } from '@remotion/media';
import { Opening, Organize } from './Dashboard';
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
    <Track name="New Tab">
      <Sequence name="Where’s that link?" durationInFrames={465}>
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
      <Sequence name="Local mode" from={1920} durationInFrames={120}>
        <Privacy />
      </Sequence>
      <Sequence name="Add to Chrome" from={2040} durationInFrames={240}>
        <End />
      </Sequence>
    </Track>
    <Track name="Transitions">
      <Sequence name="Palette" from={944} durationInFrames={33}>
        <Slash flip />
      </Sequence>
      <Sequence name="Cyan" from={1906} durationInFrames={15}>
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
        fontSize: 146,
        lineHeight: 0.94,
        fontWeight: 900,
        letterSpacing: -7,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 13,
          fontSize: 52,
          letterSpacing: -1,
          marginBottom: 47,
        }}
      >
        <Img src={staticFile('newtab.svg')} width={84} height={84} />
        BruteBookmarks
      </div>
      YOUR
      <br />
      NEW TAB.
      <br />
      <span style={{ color: cyan }}>
        YOUR
        <br />
        LINKS.
      </span>
    </div>
    <Cursor x={1340} y={690} time={1} />
  </AbsoluteFill>
);
