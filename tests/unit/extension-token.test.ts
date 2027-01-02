import { afterEach, describe, expect, it, vi } from 'vitest';

const jwt = (payload: Record<string, unknown>) => {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'RS256' })}.${encode(payload)}.signature`;
};
const future = () => Math.floor(Date.now() / 1000) + 3600;

async function load() {
  vi.resetModules();
  return import('../../extensions-shared/auth');
}

describe('isAcceptableAppToken (#49)', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('accepts a current token from the configured Clerk issuer', async () => {
    vi.stubEnv('VITE_CLERK_FRONTEND_API', 'https://clerk.brutebookmarks.com');
    const { isAcceptableAppToken } = await load();
    expect(isAcceptableAppToken(jwt({ iss: 'https://clerk.brutebookmarks.com', exp: future() }))).toBe(true);
  });

  it.each([
    ['another issuer', jwt({ iss: 'https://evil.example', exp: future() })],
    ['an expired token', jwt({ iss: 'https://clerk.brutebookmarks.com', exp: 1 })],
    ['no expiry', jwt({ iss: 'https://clerk.brutebookmarks.com' })],
    ['not a JWT', 'planted-token'],
    ['empty header and signature', `.${Buffer.from(JSON.stringify({ iss: 'https://clerk.brutebookmarks.com', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.`],
    ['a non-string', 42],
  ])('refuses %s', async (_label, token) => {
    vi.stubEnv('VITE_CLERK_FRONTEND_API', 'https://clerk.brutebookmarks.com');
    const { isAcceptableAppToken } = await load();
    expect(isAcceptableAppToken(token)).toBe(false);
  });
});
