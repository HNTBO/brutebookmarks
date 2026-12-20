import { Config } from '@remotion/cli/config';
Config.setRspack(true);
Config.setVideoImageFormat('png');
Config.setColorSpace('bt709');
Config.setOverwriteOutput(true);
Config.setDefaultPremountInSeconds(0);
Config.setChromiumOpenGlRenderer('angle');
