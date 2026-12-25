import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CLERK_SCRIPTS } from '../../src/auth/clerk';

const root = new URL('../../', import.meta.url);
const html = readFileSync(new URL('index.html', root), 'utf8');
const vercel = JSON.parse(readFileSync(new URL('vercel.json', root), 'utf8')) as {
  headers: { source: string; headers: { key: string; value: string }[] }[];
};

const parsePolicy = (policy: string) => new Map(policy.split(';').map((part) => part.trim()).filter(Boolean).map((directive) => {
  const [name, ...values] = directive.split(/\s+/);
  return [name, values] as const;
}));

const metaPolicy = parsePolicy(/http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)![1]);
const siteRule = vercel.headers.find((rule) => rule.source === '/(.*)')!;
const header = (key: string) => siteRule?.headers.find((h) => h.key.toLowerCase() === key.toLowerCase())?.value;

describe('security headers (#45)', () => {
  it('sends anti-framing and hardening headers for every path', () => {
    expect(siteRule).toBeDefined();
    expect(header('X-Frame-Options')).toBe('DENY');
    expect(header('X-Content-Type-Options')).toBe('nosniff');
    expect(header('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(parsePolicy(header('Content-Security-Policy')!).get('frame-ancestors')).toEqual(["'none'"]);
  });

  it('keeps the header CSP identical to the page CSP apart from frame-ancestors', () => {
    const headerPolicy = parsePolicy(header('Content-Security-Policy')!);
    headerPolicy.delete('frame-ancestors');
    expect(Object.fromEntries(headerPolicy)).toEqual(Object.fromEntries(metaPolicy));
    // Browsers ignore frame-ancestors in <meta>; it only belongs in the header.
    expect(metaPolicy.has('frame-ancestors')).toBe(false);
  });

  it('allows scripts from jsDelivr only under the pinned Clerk packages', () => {
    const clerkPaths = [CLERK_SCRIPTS.core, CLERK_SCRIPTS.ui].map(({ url }) => {
      expect(url).toMatch(/^https:\/\/cdn\.jsdelivr\.net\/npm\/@clerk\/[a-z-]+@\d+\.\d+\.\d+\/dist\//);
      return url.slice(0, url.indexOf('dist/'));
    });
    for (const policy of [metaPolicy, parsePolicy(header('Content-Security-Policy')!)]) {
      const jsdelivr = policy.get('script-src')!.filter((source) => source.includes('jsdelivr'));
      expect(jsdelivr).toEqual(clerkPaths);
    }
  });

  it('preloads the same Clerk scripts with the same integrity hashes the loader uses', () => {
    const preloads = [...html.matchAll(/<link rel="preload" href="([^"]+)"\s+as="script" crossorigin="anonymous" integrity="([^"]+)">/g)]
      .map(([, url, integrity]) => ({ url, integrity }));
    expect(preloads).toEqual([CLERK_SCRIPTS.core, CLERK_SCRIPTS.ui]);
    for (const { integrity } of preloads) expect(integrity).toMatch(/^sha384-[A-Za-z0-9+/]{64}$/);
  });
});
