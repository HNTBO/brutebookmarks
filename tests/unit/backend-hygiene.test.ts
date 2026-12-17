import { describe, expect, it, vi } from 'vitest';
import { lookupCachedFavicons } from '../../convex/faviconCache';
import { getFoundingMemberStats } from '../../convex/preferences';
import { fetchPageTitle } from '../../convex/metadata';

const run = <A>(fn: unknown, ctx: unknown, args: A) => (fn as { _handler(c: unknown, a: A): Promise<unknown> })._handler(ctx, args);

describe('lookupCachedFavicons (#64)', () => {
  it('looks up at most 200 distinct domains per call', async () => {
    const first = vi.fn(async () => null);
    const ctx = { db: { query: () => ({ withIndex: () => ({ first }) }) } };
    const domains = [...Array.from({ length: 300 }, (_, i) => `site${i}.example`), 'site1.example'];
    await run(lookupCachedFavicons, ctx, { domains });
    expect(first).toHaveBeenCalledTimes(200);
  });
});

describe('getFoundingMemberStats (#64)', () => {
  it('counts through the founding-member index with a bounded read', async () => {
    const take = vi.fn(async (n: number) => Array.from({ length: Math.min(n, 3) }, () => ({})));
    const withIndex = vi.fn((_name: string, build: (q: { gt(field: string, value: number): unknown }) => unknown) => {
      build({ gt: (field: string) => { expect(field).toBe('foundingMemberSince'); return {}; } });
      return { take };
    });
    const collect = vi.fn();
    const ctx = { db: { query: () => ({ withIndex, collect }) } };
    expect(await run(getFoundingMemberStats, ctx, {})).toEqual({ count: 3, cap: 1000 });
    expect(withIndex).toHaveBeenCalledWith('by_founding_member', expect.any(Function));
    expect(take).toHaveBeenCalledWith(1000);
    expect(collect).not.toHaveBeenCalled();
  });
});

describe('fetchPageTitle fallback (#64)', () => {
  it('names an IP-address link by its address, not its first octet', async () => {
    const ctx = { auth: { getUserIdentity: async () => ({ subject: 'u' }) } };
    // Private addresses are never fetched, so this exercises the fallback.
    expect(await run(fetchPageTitle, ctx, { url: 'http://10.1.2.3/admin' })).toEqual({ title: '10.1.2.3' });
    expect(await run(fetchPageTitle, ctx, { url: 'http://[::1]/' })).toEqual({ title: '[::1]' });
  });
});

describe('cachedFavicons batching (#64)', () => {
  it('asks the cache in batches of 200 distinct domains', async () => {
    vi.resetModules();
    const query = vi.fn(async (_ref: unknown, args: { domains: string[] }) => args.domains.map((domain) => ({ domain, iconUrl: `https://${domain}/i.png`, source: 'html-favicon' })));
    vi.doMock('convex/browser', () => ({ ConvexHttpClient: class { query = query; } }));
    vi.stubEnv('VITE_CONVEX_URL', 'https://fixture.convex.cloud');
    const { cachedFavicons } = await import('../../src/data/favicon-lookup');
    const domains = Array.from({ length: 450 }, (_, i) => `site${i}.example`);
    const icons = await cachedFavicons([...domains, 'site0.example']);
    expect(query.mock.calls.map(([, args]) => args.domains.length)).toEqual([200, 200, 50]);
    expect(icons.size).toBe(450);
    vi.unstubAllEnvs();
    vi.doUnmock('convex/browser');
  });
});
