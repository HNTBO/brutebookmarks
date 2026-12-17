import { expect, it, vi } from 'vitest';
import { fetchPageTitle } from '../../convex/metadata';
import { safeFetch } from '../../convex/ssrf_guard';

vi.mock('../../convex/ssrf_guard', async importOriginal => ({
  ...await importOriginal<typeof import('../../convex/ssrf_guard')>(),
  safeFetch: vi.fn(async () => new Response('<title>Public page</title>', { headers: { 'content-type': 'text/html' } })),
}));

const ctx = { auth: { getUserIdentity: async () => ({ subject: 'fixture' }) } };
const action = fetchPageTitle as typeof fetchPageTitle & {
  _handler(context: typeof ctx, args: { url: string }): Promise<{ title: string | null }>;
};

it.each([
  'http://[::1]/',
  'http://[fd12::1]/admin',
  'http://[::ffff:169.254.169.254]/latest/meta-data/',
  'http://localhost./',
  'http://100.100.100.200/',
  'http://example.com:8080/',
  'ftp://example.com/',
])('does not fetch %s', async (url) => {
  vi.mocked(safeFetch).mockClear();
  const { title } = await action._handler(ctx, { url });
  expect(title).not.toBe('Public page');
  expect(safeFetch).not.toHaveBeenCalled();
});

it('fetches public pages', async () => {
  expect(await action._handler(ctx, { url: 'https://example.com/' })).toEqual({ title: 'Public page' });
});
