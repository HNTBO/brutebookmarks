import { describe, expect, it } from 'vitest';
import { getTokenExpiry, isConnected } from '../../extensions-shared/auth';

function makeToken(expiresAtSeconds: number): string {
  const payload = btoa(JSON.stringify({ exp: expiresAtSeconds, marker: '>>>30' }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `header.${payload}.signature`;
}

describe('extension token parsing', () => {
  it('decodes unpadded base64url JWT payloads', () => {
    const expiresAtSeconds = Math.floor(Date.now() / 1000) + 120;
    const token = makeToken(expiresAtSeconds);

    expect(token.split('.')[1]).toMatch(/[-_]/);
    expect(getTokenExpiry(token)).toBe(expiresAtSeconds * 1000);
    expect(isConnected(token)).toBe(true);
  });

  it('refreshes tokens before they are too close to expiry', () => {
    const token = makeToken(Math.floor(Date.now() / 1000) + 20);

    expect(isConnected(token)).toBe(true);
    expect(isConnected(token, 30_000)).toBe(false);
  });

  it('rejects malformed and expired tokens', () => {
    const expired = makeToken(Math.floor(Date.now() / 1000) - 1);

    expect(getTokenExpiry('not-a-jwt')).toBeNull();
    expect(isConnected('not-a-jwt')).toBe(false);
    expect(isConnected(expired)).toBe(false);
  });
});
