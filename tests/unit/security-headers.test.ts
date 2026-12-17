import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CLERK_JS_INTEGRITY, CLERK_JS_VERSION } from '../../src/auth/clerk';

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

  it('allows scripts from jsDelivr only under the pinned Clerk package', () => {
    const clerkPath = `https://cdn.jsdelivr.net/npm/@clerk/clerk-js@${CLERK_JS_VERSION}/`;
    for (const policy of [metaPolicy, parsePolicy(header('Content-Security-Policy')!)]) {
      const jsdelivr = policy.get('script-src')!.filter((source) => source.includes('jsdelivr'));
      expect(jsdelivr).toEqual([clerkPath]);
    }
  });

  it('preloads the same Clerk version with the same integrity hash the loader uses', () => {
    const preload = /<link rel="preload" href="([^"]+)"\s+as="script" crossorigin="anonymous" integrity="([^"]+)">/.exec(html);
    expect(preload).not.toBeNull();
    expect(preload![1]).toBe(`https://cdn.jsdelivr.net/npm/@clerk/clerk-js@${CLERK_JS_VERSION}/dist/clerk.browser.js`);
    expect(preload![2]).toBe(CLERK_JS_INTEGRITY);
    expect(CLERK_JS_INTEGRITY).toMatch(/^sha384-[A-Za-z0-9+/]{64}$/);
  });
});
