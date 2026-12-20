import { describe, expect, it, vi } from 'vitest';
import { resolveFavicon, resolveFaviconBulk } from '../../convex/favicons';
import { safeFetch } from '../../convex/ssrf_guard';

vi.mock('../../convex/ssrf_guard', async importOriginal => ({
  ...await importOriginal<typeof import('../../convex/ssrf_guard')>(),
  safeFetch: vi.fn(),
}));

const domain = 'fixture.example';
const horse = `https://icon.horse/icon/${domain}`;
const duck = `https://icons.duckduckgo.com/ip3/${domain}.ico`;
const icon = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle r="8"/></svg>';

describe('favicon provider selection', () => {
  it.each([
    { probe: 'HEAD', fallback: 'true', expected: 'duckduckgo' },
    { probe: 'GET', fallback: 'true', expected: 'duckduckgo' },
    { probe: 'HEAD', fallback: 'false', expected: 'icon-horse' },
  ])('handles X-Icon-Fallback=$fallback on $probe', async ({ probe, fallback, expected }) => {
    vi.mocked(safeFetch).mockImplementation(async (url, options) => {
      if (url !== horse && url !== duck) return new Response(null, { status: 404 });
      if (url === horse && probe === 'GET' && options?.method === 'HEAD') {
        return new Response(null, { status: 405 });
      }
      const headers = new Headers({ 'content-type': 'image/svg+xml', 'content-length': String(icon.length) });
      if (url === horse) headers.set('X-Icon-Fallback', fallback);
      return new Response(options?.method === 'HEAD' ? null : icon, { headers });
    });
    const ctx = {
      auth: { getUserIdentity: async () => ({ subject: 'fixture' }) },
      runQuery: vi.fn().mockResolvedValue(null),
      runMutation: vi.fn(),
    };
    // Invoke the registered Convex action with a local auth/cache context.
    const action = resolveFavicon as typeof resolveFavicon & {
      _handler(context: typeof ctx, args: { url: string }): Promise<{ source: string; iconUrl: string }>;
    };
    const result = await action._handler(ctx, { url: `https://${domain}` });
    expect(result).toEqual({ source: expected, iconUrl: expected === 'duckduckgo' ? duck : horse });
    expect(ctx.runMutation).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ domain, ...result }));
  });
});
it.each([200, 404])('checks the Google response status (%i) even with a decodable image body and a legacy cache hit', async status => {
  const google = 'https://s2.googleusercontent.com/s2/favicons?domain_url=https%3A%2F%2Ffixture.example&alt=404&sz=64';
  vi.mocked(safeFetch).mockImplementation(async (url, options) => {
    if (url !== google) return new Response(null, { status: 404 });
    const headers = { 'content-type': 'image/svg+xml', 'content-length': String(icon.length) };
    return new Response(options?.method === 'HEAD' ? null : icon, { status, headers });
  });
  const ctx = {
    auth: { getUserIdentity: async () => ({ subject: 'fixture' }) },
    runQuery: vi.fn().mockResolvedValue({ source: 'google-s2', iconUrl: 'old suggestion', fetchedAt: Date.now() }),
    runMutation: vi.fn(),
  };
  const action = resolveFavicon as typeof resolveFavicon & {
    _handler(context: typeof ctx, args: { url: string }): Promise<{ source: string; iconUrl: string | null }>;
  };
  expect(await action._handler(ctx, { url: `https://${domain}` })).toEqual(status === 200
    ? { source: 'google-s2-verified', iconUrl: google }
    : { source: 'not-found', iconUrl: null });
  expect(ctx.runMutation).toHaveBeenCalledTimes(status === 200 ? 1 : 0);
});
it('never requests private icon, manifest or bookmark URLs taken from page HTML', async () => {
  const page = [
    '<html><head>',
    '<link rel="icon" href="http://169.254.169.254/latest/meta-data/icon.png">',
    '<link rel="icon" href="http://[::ffff:127.0.0.1]/icon.png">',
    '<link rel="apple-touch-icon" href="http://localhost./touch.png">',
    '<link rel="mask-icon" href="http://example.com:6379/mask.svg">',
    '<link rel="manifest" href="http://[fd00::1]/manifest.json">',
    '</head></html>',
  ].join('');
  const requested: string[] = [];
  vi.mocked(safeFetch).mockImplementation(async (url) => {
    requested.push(url);
    if (url === `https://${domain}`) return new Response(page, { headers: { 'content-type': 'text/html' } });
    return new Response(null, { status: 404 });
  });
  const ctx = {
    auth: { getUserIdentity: async () => ({ subject: 'fixture' }) },
    runQuery: vi.fn().mockResolvedValue(null),
    runMutation: vi.fn(),
  };
  const action = resolveFavicon as typeof resolveFavicon & {
    _handler(context: typeof ctx, args: { url: string }): Promise<{ source: string; iconUrl: string | null }>;
  };
  expect(await action._handler(ctx, { url: `https://${domain}` })).toEqual({ source: 'not-found', iconUrl: null });
  expect(requested.length).toBeGreaterThan(0);
  for (const url of requested) expect(url).not.toMatch(/169\.254|::ffff|localhost|fd00|:6379/);

  requested.length = 0;
  for (const url of ['http://[fe80::1]/', 'http://10.0.0.1/', 'http://metadata.google.internal/']) {
    expect(await action._handler(ctx, { url })).toEqual({ source: 'not-found', iconUrl: null });
  }
  expect(requested).toEqual([]);
});

it('tries at most 8 declared icons from a page that lists hundreds', async () => {
  const page = '<html><head>' + Array.from({ length: 300 }, (_, i) => `<link rel="icon" href="/i${i}.png">`).join('') + '</head></html>';
  const requested: string[] = [];
  vi.mocked(safeFetch).mockImplementation(async (url) => {
    requested.push(url);
    if (url === `https://${domain}`) return new Response(page, { headers: { 'content-type': 'text/html' } });
    return new Response(null, { status: 404 });
  });
  const ctx = {
    auth: { getUserIdentity: async () => ({ subject: 'fixture' }) },
    runQuery: vi.fn().mockResolvedValue(null),
    runMutation: vi.fn(),
  };
  const action = resolveFavicon as typeof resolveFavicon & {
    _handler(context: typeof ctx, args: { url: string }): Promise<unknown>;
  };
  await action._handler(ctx, { url: `https://${domain}` });
  const declared = new Set(requested.filter((url) => /\/i\d+\.png$/.test(url)));
  expect(declared.size).toBeLessThanOrEqual(8);
});

it('a forced refresh within 10 minutes of the last lookup is served from cache', async () => {
  vi.mocked(safeFetch).mockClear();
  vi.mocked(safeFetch).mockImplementation(async () => new Response(null, { status: 404 }));
  const cached = { source: 'html-favicon', iconUrl: 'https://fixture.example/icon.png', fetchedAt: Date.now() - 60_000 };
  const ctx = {
    auth: { getUserIdentity: async () => ({ subject: 'fixture' }) },
    runQuery: vi.fn().mockResolvedValue(cached),
    runMutation: vi.fn(),
  };
  const action = resolveFavicon as typeof resolveFavicon & {
    _handler(context: typeof ctx, args: { url: string; forceRefresh?: boolean }): Promise<unknown>;
  };
  expect(await action._handler(ctx, { url: `https://${domain}`, forceRefresh: true })).toEqual({ iconUrl: cached.iconUrl, source: cached.source });
  expect(safeFetch).not.toHaveBeenCalled();
});

it('bulk lookups resolve at most 200 domains per call', async () => {
  vi.mocked(safeFetch).mockClear();
  vi.mocked(safeFetch).mockImplementation(async () => new Response(null, { status: 404 }));
  const ctx = {
    auth: { getUserIdentity: async () => ({ subject: 'fixture' }) },
    runQuery: vi.fn().mockResolvedValue({ source: 'html-favicon', iconUrl: 'https://cached.example/i.png', fetchedAt: Date.now() }),
    runMutation: vi.fn(),
  };
  const bulk = resolveFaviconBulk as typeof resolveFaviconBulk & {
    _handler(context: typeof ctx, args: { bookmarks: { bookmarkId: string; url: string }[] }): Promise<{ bookmarkId: string }[]>;
  };
  const bookmarks = Array.from({ length: 250 }, (_, i) => ({ bookmarkId: `b${i}`, url: `https://site${i}.example/` }));
  const results = await bulk._handler(ctx, { bookmarks });
  expect(ctx.runQuery).toHaveBeenCalledTimes(200);
  expect(results).toHaveLength(200);
});
