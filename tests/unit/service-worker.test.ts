import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

const ORIGIN = 'https://app.test';
const source = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');

class FakeCache {
  entries = new Map<string, Response>();
  failPuts = false;
  private key(input: RequestInfo | URL) {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    return new URL(raw, ORIGIN).href;
  }
  async match(input: RequestInfo | URL) { return this.entries.get(this.key(input))?.clone(); }
  async put(input: RequestInfo | URL, response: Response) {
    if (this.failPuts) throw new DOMException('Quota exceeded', 'QuotaExceededError');
    this.entries.set(this.key(input), response);
  }
  async keys() { return [...this.entries.keys()].map((url) => new Request(url)); }
  async delete(input: RequestInfo | URL) { return this.entries.delete(this.key(input)); }
  paths() { return [...this.entries.keys()].map((url) => new URL(url).pathname).sort(); }
}

/** Run public/sw.js against a fake cache and network; expose its helpers. */
function loadWorker(network: Record<string, () => Response | Promise<Response>>) {
  const cache = new FakeCache();
  const caches = { open: async () => cache, match: (input: RequestInfo) => cache.match(input), keys: async () => ['bb-shell-v1'], delete: async () => true };
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, ORIGIN);
    const handler = network[url.pathname];
    if (!handler) throw new TypeError(`offline: ${url.pathname}`);
    return handler();
  });
  const self = { addEventListener: () => {}, location: { origin: ORIGIN }, skipWaiting: async () => {}, clients: { claim: async () => {} } };
  const worker = new Function('self', 'caches', 'fetch', `${source}\nreturn { cacheShell, handleAsset };`)(self, caches, fetchMock) as {
    cacheShell(response: Response): Promise<boolean>;
    handleAsset(request: Request): Promise<Response>;
  };
  return { worker, cache, fetchMock };
}

const html = (bundle: string) => new Response(
  `<!doctype html><script type="module" src="/assets/${bundle}.js"></script><link rel="stylesheet" href="/assets/${bundle}.css">`,
  { headers: { 'content-type': 'text/html' } },
);
const ok = (body = 'x') => () => new Response(body);

describe('service worker shell updates', () => {
  it('keeps the last working shell when the new build cannot be fully cached', async () => {
    const { worker, cache } = loadWorker({
      '/assets/v1.js': ok('v1'), '/assets/v1.css': ok(), '/assets/lazy-v1.js': ok(),
      '/sw-assets.json': () => Response.json(['/assets/v1.js', '/assets/v1.css', '/assets/lazy-v1.js']),
    });
    expect(await worker.cacheShell(html('v1'))).toBe(true);
    expect(await (await cache.match('/'))!.text()).toContain('/assets/v1.js');

    // A deploy: the new HTML arrives, then the network drops before v2.js.
    const update = loadWorker({ '/assets/v2.css': ok() });
    update.cache.entries = cache.entries;
    expect(await update.worker.cacheShell(html('v2'))).toBe(false);
    expect(await (await cache.match('/'))!.text()).toContain('/assets/v1.js');
    expect(cache.paths()).toContain('/assets/v1.js');
  });

  it('does not prune cached lazy chunks when the asset list cannot be read', async () => {
    const { worker, cache } = loadWorker({
      '/assets/v1.js': ok(), '/assets/v1.css': ok(), '/assets/lazy-v1.js': ok(),
      '/sw-assets.json': () => Response.json(['/assets/v1.js', '/assets/v1.css', '/assets/lazy-v1.js']),
    });
    await worker.cacheShell(html('v1'));
    expect(cache.paths()).toContain('/assets/lazy-v1.js');

    for (const brokenList of [() => new Response('nope', { status: 503 }), () => new Response('{not json')]) {
      const again = loadWorker({ '/assets/v1.js': ok(), '/assets/v1.css': ok(), '/sw-assets.json': brokenList });
      again.cache.entries = cache.entries;
      expect(await again.worker.cacheShell(html('v1'))).toBe(true);
      expect(cache.paths()).toContain('/assets/lazy-v1.js');
    }
  });

  it('never deletes cached assets while running (another shell may still need them)', async () => {
    const { worker, cache } = loadWorker({
      '/assets/v1.js': ok(), '/assets/v1.css': ok(),
      '/sw-assets.json': () => Response.json(['/assets/v1.js', '/assets/v1.css']),
    });
    await cache.put('/assets/old.js', new Response('old'));
    await worker.cacheShell(html('v1'));
    expect(cache.paths()).toEqual(['/', '/assets/old.js', '/assets/v1.css', '/assets/v1.js']);
  });

  it('recovers when Cache Storage itself fails: assets still load from the network', async () => {
    const { worker } = loadWorker({ '/assets/v1.js': ok('code') });
    // Rebuild the worker with a caches object whose every call rejects.
    const broken = { open: async () => { throw new Error('gone'); }, match: async () => { throw new Error('gone'); } };
    const fetchOnly = async () => new Response('code');
    const self = { addEventListener: () => {}, location: { origin: ORIGIN }, skipWaiting: async () => {}, clients: { claim: async () => {} } };
    const isolated = new Function('self', 'caches', 'fetch', `${source}\nreturn { handleAsset };`)(self, broken, fetchOnly) as typeof worker;
    expect(await (await isolated.handleAsset(new Request(`${ORIGIN}/assets/v1.js`))).text()).toBe('code');
  });

  it('still answers an asset request when the cache write fails', async () => {
    const { worker, cache } = loadWorker({ '/assets/v1.js': ok('code') });
    cache.failPuts = true;
    const response = await worker.handleAsset(new Request(`${ORIGIN}/assets/v1.js`));
    expect(await response.text()).toBe('code');
  });
});

describe('overlapping refreshes', () => {
  it('a slow refresh in one worker and a new shell from another worker sharing the cache both stay usable', async () => {
    let releaseLazy!: () => void;
    let lazyStarted!: () => void;
    const started = new Promise<void>((resolve) => { lazyStarted = resolve; });
    const gate = new Promise<void>((resolve) => { releaseLazy = resolve; });
    // Worker 1 (the active worker) refreshes build A and stalls on a lazy chunk.
    const active = loadWorker({
      '/assets/a.js': ok(), '/assets/a.css': ok(),
      '/assets/lazy-a.js': async () => { lazyStarted(); await gate; return new Response('lazy'); },
      '/sw-assets.json': () => Response.json(['/assets/a.js', '/assets/a.css', '/assets/lazy-a.js']),
    });
    const first = active.worker.cacheShell(html('a'));
    await started;
    // Worker 2 (a newly installing worker) stores build B in the same cache meanwhile.
    const installing = loadWorker({
      '/assets/b.js': ok(), '/assets/b.css': ok(),
      '/sw-assets.json': () => Response.json(['/assets/b.js', '/assets/b.css']),
    });
    installing.cache.entries = active.cache.entries;
    expect(await installing.worker.cacheShell(html('b'))).toBe(true);
    releaseLazy();
    await first;
    // Whichever HTML is cached, every file it loads is still there.
    const shell = await (await active.cache.match('/'))!.text();
    const needed = [...shell.matchAll(/\/assets\/[^"]+/g)].map((m) => m[0]);
    expect(needed.length).toBeGreaterThan(0);
    for (const path of needed) expect(active.cache.paths()).toContain(path);
    expect(active.cache.paths()).toEqual(expect.arrayContaining(['/assets/a.js', '/assets/b.js', '/assets/lazy-a.js']));
  });
});
