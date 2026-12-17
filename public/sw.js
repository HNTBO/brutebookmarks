/*
 * BruteBookmarks app-shell service worker (#60).
 *
 * Lets the installed app open without a network. Local mode then works fully
 * from localStorage; sync mode shows its loading shell until it reconnects.
 *
 * - Navigations: network first, so a deploy is picked up on the next online
 *   load; the last good page is served when the network is unavailable.
 * - Hashed build assets (/assets/*): precached from the build's list
 *   (sw-assets.json) and served cache first. Their names change with their
 *   content, so a cached copy is never stale.
 * - Other same-origin static files (theme script, icons, manifest): served
 *   from the cache and refreshed in the background.
 * - Never cached: anything from another origin (Convex, Clerk, Google, CDNs,
 *   favicon providers) and any non-GET request. Those go straight to the
 *   network as if there were no service worker.
 */

const CACHE = 'bb-shell-v1';
const SHELL_URL = '/';
const STATIC_FILES = [
  '/theme-init.js',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/favicon-32x32.png',
  '/favicon-48x48.png',
  '/apple-touch-icon.png',
  '/pwa-icons/icon-192.png',
  '/pwa-icons/icon-512.png',
  '/pwa-icons/icon-maskable-512.png',
];

/** Same-origin script and stylesheet URLs referenced by the shell HTML. */
function shellAssets(html) {
  const urls = new Set();
  const pattern = /(?:src|href)\s*=\s*["'](\/assets\/[^"'?#]+)["']/g;
  let match;
  while ((match = pattern.exec(html))) urls.add(match[1]);
  return [...urls];
}

/**
 * Every hashed asset of the current build, including lazily imported chunks
 * the page has not loaded yet (written by the Vite build as sw-assets.json).
 */
async function buildAssets() {
  try {
    const response = await fetch('/sw-assets.json', { cache: 'no-store' });
    if (!response.ok) return [];
    const list = await response.json();
    return Array.isArray(list) ? list.filter((url) => typeof url === 'string' && url.startsWith('/assets/')) : [];
  } catch {
    return [];
  }
}

/** Store a fresh shell and everything it needs; drop assets it no longer uses. */
async function cacheShell(response) {
  const cache = await caches.open(CACHE);
  const html = await response.clone().text();
  const assets = [...new Set([...shellAssets(html), ...await buildAssets()])];
  await cache.put(SHELL_URL, response.clone());
  await Promise.all(assets.map(async (url) => {
    if (await cache.match(url)) return;
    const asset = await fetch(url, { cache: 'reload' });
    if (asset.ok) await cache.put(url, asset);
  }));
  const keep = new Set(assets);
  for (const request of await cache.keys()) {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/assets/') && !keep.has(path)) await cache.delete(request);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(STATIC_FILES.map(async (url) => {
      try {
        const response = await fetch(url, { cache: 'reload' });
        if (response.ok) await cache.put(url, response);
      } catch {
        // A missing icon must not block installing the shell.
      }
    }));
    const shell = await fetch(SHELL_URL, { cache: 'reload' });
    if (shell.ok) await cacheShell(shell);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('bb-shell-') && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

async function handleNavigation(event) {
  try {
    const response = await fetch(event.request);
    // Only the app page itself is the shell; other pages (privacy) pass through.
    const path = new URL(event.request.url).pathname;
    if (response.ok && (path === '/' || path === '/index.html')) {
      event.waitUntil(cacheShell(response.clone()).catch(() => {}));
    }
    return response;
  } catch (error) {
    const cached = await caches.match(SHELL_URL);
    if (cached) return cached;
    throw error;
  }
}

async function handleAsset(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(CACHE);
    await cache.put(request, response.clone());
  }
  return response;
}

async function handleStatic(event) {
  const cached = await caches.match(event.request);
  const refresh = fetch(event.request).then(async (response) => {
    if (response.ok) {
      const cache = await caches.open(CACHE);
      await cache.put(event.request, response.clone());
    }
    return response;
  });
  if (cached) {
    event.waitUntil(refresh.catch(() => {}));
    return cached;
  }
  return refresh;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(event));
    return;
  }
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(handleAsset(request));
    return;
  }
  if (STATIC_FILES.includes(url.pathname) && !url.search) {
    event.respondWith(handleStatic(event));
  }
  // Everything else (including this script) goes to the network untouched.
});
