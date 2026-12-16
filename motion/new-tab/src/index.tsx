import { Composition, registerRoot, Still } from 'remotion';
import '@fontsource-variable/outfit';
import { Film, Poster } from './Film';

const Root = () => (
  <>
    <Composition
      id="BruteBookmarks"
      component={Film}
      width={1920}
      height={1080}
      fps={60}
      durationInFrames={3000}
    />
    <Still id="Poster" component={Poster} width={1920} height={1080} />
  </>
);
registerRoot(Root);
