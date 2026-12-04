import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test, expect } from './fixtures/browser';

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

test('the app links to its standalone install manifest and usable PNG icons', async ({ page }) => {
  await page.goto('/');
  const manifestLink = page.locator('head link[rel="manifest"]');
  await expect(manifestLink).toHaveAttribute('href', '/manifest.webmanifest');
  const manifestUrl = await manifestLink.evaluate((link: HTMLLinkElement) => link.href);

  const response = await page.request.get(manifestUrl, { maxRedirects: 0 });
  await expect(response).toBeOK();
  const manifest = await response.json();
  expect(manifest).toMatchObject({
    name: 'BruteBookmarks',
    short_name: 'BruteBookmarks',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: expect.stringMatching(/^#[0-9a-f]{6}$/i),
    theme_color: expect.stringMatching(/^#[0-9a-f]{6}$/i),
  });

  const manifestIcons: ManifestIcon[] = manifest.icons;
  const icons = manifestIcons.map(icon => ({
    sizes: icon.sizes,
    purpose: icon.purpose ?? 'any',
  }));
  expect(icons).toEqual(expect.arrayContaining([
    { sizes: '192x192', purpose: 'any' },
    { sizes: '512x512', purpose: 'any' },
    { sizes: '512x512', purpose: 'maskable' },
  ]));

  for (const icon of manifestIcons) {
    expect(icon.type).toBe('image/png');
    const iconUrl = new URL(icon.src, manifestUrl);
    expect(iconUrl.origin).toBe(new URL(manifestUrl).origin);
    const iconResponse = await page.request.get(iconUrl.href, { maxRedirects: 0 });
    await expect(iconResponse).toBeOK();
    const png = await iconResponse.body();
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(png.toString('ascii', 12, 16)).toBe('IHDR');
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(icon.sizes);
  }

  const vercel = JSON.parse(readFileSync(resolve(__dirname, '../vercel.json'), 'utf8'));
  expect(vercel.headers).toEqual(expect.arrayContaining([
    expect.objectContaining({
      source: new URL(manifestUrl).pathname,
      headers: expect.arrayContaining([
        { key: 'Content-Type', value: 'application/manifest+json' },
      ]),
    }),
  ]));
});
