import { defineConfig } from 'wxt';
import { getPermissions, sharedBuild } from '../extensions-shared/build-config';

const { vite, zipSources } = sharedBuild('quicksave');

export default defineConfig({
  srcDir: 'src',
  outDirTemplate: '{{browser}}-mv{{manifestVersion}}{{modeSuffix}}',
  vite,
  zip: {
    name: 'brute-bookmarks-quick-save',
    ...zipSources,
  },
  manifest: ({ browser, mode }) => {
    const crxPublicKey = process.env.CRX_PUBLIC_KEY;
    if (browser === 'chrome' && mode === 'production' && !crxPublicKey) {
      throw new Error('Production Chromium builds require CRX_PUBLIC_KEY.');
    }

    return {
      name: 'BruteBookmarks Quick Save',
      description: 'Save pages to BruteBookmarks from any tab, with or without an account.',
      ...(browser === 'chrome' && crxPublicKey ? { key: crxPublicKey } : {}),
      ...getPermissions({ browser, mode, extraPermissions: ['tabs'] }),
      icons: {
        16: '/cws-quicksave-icon-16.png',
        32: '/cws-quicksave-icon-32.png',
        48: '/cws-quicksave-icon-48.png',
        128: '/cws-quicksave-icon-128.png',
        300: '/cws-quicksave-icon-300.png',
      },
      action: {
        default_title: 'BruteBookmarks Quick Save',
        default_icon: {
          16: '/quicksave-icon-16.png',
          32: '/quicksave-icon-32.png',
          48: '/quicksave-icon-48.png',
          128: '/quicksave-icon-128.png',
        },
      },
    };
  },
});
