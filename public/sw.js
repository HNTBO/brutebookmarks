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
 *   content, so a cached copy is never stale. Nothing is pruned while the
 *   worker runs (see storeShell); bump CACHE to clear old builds.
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
    if (!response.ok) return null;
    const list = await response.json();
    if (!Array.isArray(list)) return null;
    return list.filter((url) => typeof url === 'string' && url.startsWith('/assets/'));
  } catch {
    return null; // Unknown: keep what is cached.
  }
}

/** Cache a response without letting a storage failure break the request. */
async function tryPut(cache, key, response) {
  try {
    await cache.put(key, response);
  } catch {
    // Storage full or unavailable: the page still gets its response.
  }
}

/** True when the URL is cached, or was fetched and cached now. */
async function ensureCached(cache, url) {
  if (await cache.match(url)) return true;
  try {
    const response = await fetch(url, { cache: 'reload' });
    if (!response.ok) return false;
    await cache.put(url, response);
    return true;
  } catch {
    return false;
  }
}

// Shell refreshes from this worker run one at a time (every tab shares it),
// so the newest response is the one left as the shell.
let shellQueue = Promise.resolve();

/** Queue a shell refresh; resolves to whether the new shell was stored. */
function cacheShell(response) {
  const run = shellQueue.then(() => storeShell(response));
  shellQueue = run.catch(() => false);
  return run;
}

/** Store a fresh shell once everything it loads is cached. */
async function storeShell(response) {
  const cache = await caches.open(CACHE);
  const html = await response.clone().text();
  const required = shellAssets(html);
  const listed = await buildAssets();

  // The new page replaces the cached one only once every script and
  // stylesheet it loads is cached; otherwise the last working shell stays.
  const results = await Promise.all(required.map((url) => ensureCached(cache, url)));
  if (results.includes(false)) return false;
  await cache.put(SHELL_URL, response.clone());

  // Lazy chunks are best effort. Nothing is deleted here: another tab's
  // refresh, or a newly installing worker, may be storing a shell that still
  // needs any cached file. Old hashed files are only dropped when the cache
  // name (CACHE) is bumped and the activate step removes the old cache.
  if (listed) await Promise.all(listed.map((url) => ensureCached(cache, url)));
  return true;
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
    // Without a usable shell, fail the install: the browser retries on a
    // later visit instead of activating a worker that can't open offline.
    const shell = await fetch(SHELL_URL, { cache: 'reload' });
    if (!shell.ok || !(await cacheShell(shell))) throw new Error('App shell could not be cached');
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
    const cached = await cachedResponse(SHELL_URL);
    if (cached) return cached;
    throw error;
  }
}

/** A cache lookup that treats an unavailable Cache Storage as a miss. */
async function cachedResponse(request) {
  try {
    return await caches.match(request);
  } catch {
    return undefined;
  }
}

/** Store a copy without letting Cache Storage problems affect the page. */
async function remember(request, response) {
  try {
    await tryPut(await caches.open(CACHE), request, response);
  } catch {
    // Cache Storage unavailable: the network response is still used.
  }
}

async function handleAsset(request) {
  const cached = await cachedResponse(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await remember(request, response.clone());
  return response;
}

async function handleStatic(event) {
  const cached = await cachedResponse(event.request);
  const refresh = fetch(event.request).then(async (response) => {
    if (response.ok) await remember(event.request, response.clone());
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
