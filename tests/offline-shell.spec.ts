import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test, expect } from './fixtures/browser';

// The service worker only registers in production builds, so this spec builds
// the app and serves it with `vite preview` on its own port.
const PORT = 4318;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const OUT_DIR = 'node_modules/.cache/offline-shell-dist';
const env = { ...process.env, VITE_CLERK_PUBLISHABLE_KEY: '', VITE_CONVEX_URL: '' };

test.use({
  baseURL: ORIGIN,
  serviceWorkers: 'allow',
  launchOptions: { args: [
    '--proxy-server=http://127.0.0.1:9',
    `--proxy-bypass-list=<-loopback>;127.0.0.1:${PORT}`,
  ] },
});
test.describe.configure({ mode: 'serial' });

let server: ChildProcess | undefined;

test.beforeAll(async () => {
  test.setTimeout(120_000);
  const build = spawnSync('npx', ['--no-install', 'vite', 'build', '--outDir', OUT_DIR, '--emptyOutDir'], { env, shell: true, encoding: 'utf8' });
  if (build.status !== 0) throw new Error(`vite build failed:\n${build.stdout}\n${build.stderr}`);
  // Own process group on Unix, so the whole tree can be stopped afterwards.
  server = spawn('npx', ['--no-install', 'vite', 'preview', '--outDir', OUT_DIR, '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
    env, shell: true, detached: process.platform !== 'win32',
  });
  // This build's asset list identifies it, so a stale server can't pass.
  const ownBuild = readFileSync(`${OUT_DIR}/sw-assets.json`, 'utf8');
  for (let i = 0; i < 100; i++) {
    // --strictPort exits when the port is taken: never test a stale server.
    if (server.exitCode !== null) throw new Error(`vite preview exited (${server.exitCode}); is port ${PORT} in use?`);
    try {
      const response = await fetch(`${ORIGIN}/sw-assets.json`);
      if (response.ok && (await response.text()) === ownBuild) return;
    } catch { /* not up yet */ }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('vite preview did not start');
});

test.afterAll(() => {
  if (!server?.pid) return;
  // `shell: true` starts a shell; stop the whole tree.
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F']);
  else process.kill(-server.pid, 'SIGTERM');
});

test('the installed app opens offline and shows the local library', async ({ page, context }) => {
  await page.addInitScript(() => {
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', JSON.stringify([{
      id: 'c1', name: 'Offline shelf', order: 1,
      bookmarks: [{ id: 'b1', title: 'Offline link', url: 'https://offline.example/', iconPath: null, order: 1 }],
    }]));
  });
  await page.goto('/');
  await expect(page.getByAltText('Offline link')).toBeVisible();

  // Wait until the worker controls the page and has the shell and the
  // lazily imported chunks in its cache.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const cached = async () => page.evaluate(async () => {
    const cache = await caches.open('bb-shell-v1');
    return (await cache.keys()).map((request) => request.url);
  });
  const expected = await (await fetch(`${ORIGIN}/sw-assets.json`)).json() as string[];
  await expect.poll(async () => {
    const urls = await cached();
    return expected.every((path) => urls.includes(`${ORIGIN}${path}`)) && urls.includes(`${ORIGIN}/`);
  }, { timeout: 15_000 }).toBe(true);

  // Nothing from another origin (Convex, Clerk, fonts, CDNs) is ever cached.
  for (const url of await cached()) expect(url.startsWith(`${ORIGIN}/`)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByAltText('Offline link')).toBeVisible();
  // A lazily imported chunk (the Lucide picker catalog) also works offline.
  const catalogOk = await page.evaluate(async (paths) => {
    const chunk = paths.find((path) => path.includes('lucide-catalog'));
    if (!chunk) return 'missing';
    return (await fetch(chunk)).ok ? 'ok' : 'failed';
  }, expected);
  expect(catalogOk).toBe('ok');
  await context.setOffline(false);
});
