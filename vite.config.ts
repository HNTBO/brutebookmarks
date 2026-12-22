import { defineConfig, type Plugin } from 'vite';

/**
 * Write the list of hashed build assets to sw-assets.json, so the service
 * worker (public/sw.js) can precache lazily imported chunks too (#60).
 */
function serviceWorkerAssetList(): Plugin {
  return {
    name: 'bb-sw-asset-list',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assets = Object.keys(bundle)
        .filter((fileName) => fileName.startsWith('assets/'))
        .map((fileName) => `/${fileName}`)
        .sort();
      this.emitFile({ type: 'asset', fileName: 'sw-assets.json', source: JSON.stringify(assets) });
    },
  };
}

export default defineConfig({
  plugins: [serviceWorkerAssetList()],
  build: {
    // Static pages that share styles, and the welcome page icons, with the app.
    rollupOptions: { input: ['index.html', 'features.html', 'privacy.html'] },
  },
  server: {
    port: 5173,
  },
});
