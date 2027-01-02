import { defineConfig } from 'wxt';
import { getPermissions, sharedBuild } from '../extensions-shared/build-config';

const { vite, zipSources } = sharedBuild('newtab');

export default defineConfig({
  srcDir: 'src',
  outDirTemplate: '{{browser}}-mv{{manifestVersion}}{{modeSuffix}}',
  vite,
  zip: {
    name: 'brute-bookmarks-new-tab',
    ...zipSources,
  },
  manifest: ({ browser, mode }) => {
    const crxPublicKey = process.env.CRX_PUBLIC_KEY_NEWTAB;

    return {
      name: 'BruteBookmarks New Tab',
      description: 'Open BruteBookmarks from your new tab with a cached fallback when the app is unreachable.',
      ...(browser === 'chrome' && crxPublicKey ? { key: crxPublicKey } : {}),
      ...getPermissions({ browser, mode, includeAppHost: true }),
      icons: {
        16: '/cws-newtab-icon-16.png',
        32: '/cws-newtab-icon-32.png',
        48: '/cws-newtab-icon-48.png',
        128: '/cws-newtab-icon-128.png',
        300: '/cws-newtab-icon-300.png',
      },
      action: {
        default_icon: {
          16: '/newtab-icon-16.png',
          32: '/newtab-icon-32.png',
          48: '/newtab-icon-48.png',
          128: '/newtab-icon-128.png',
        },
      },
      chrome_url_overrides: {
        newtab: 'ntp.html',
      },
    };
  },
});
