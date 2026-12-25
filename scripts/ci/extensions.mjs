import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const root = fileURLToPath(new URL('../../', import.meta.url));
const npm = process.env.npm_execpath;
assert.ok(npm, 'Run this check with npm run ci:extensions');

// Start each build with OS/tool paths and the public settings for that extension.
const systemKeys = new Set([
  'PATH', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'SYSTEMROOT',
  'COMSPEC', 'PATHEXT', 'TEMP', 'TMP', 'TMPDIR', 'LANG', 'LC_ALL',
]);
const systemEnv = Object.fromEntries(Object.entries(process.env)
  .filter(([key]) => systemKeys.has(key.toUpperCase())));

// Both extensions carry their own copy of the auth, bridge and save code.
// Until they share one, any edit must land in both (#62).
const sharedFiles = [
  'entrypoints/background.ts', 'entrypoints/content.ts',
  'lib/action-icon.ts', 'lib/api.ts', 'lib/auth.ts', 'lib/chromium-clerk.ts',
  'lib/extension-auth.ts', 'lib/local-quick-save.ts', 'lib/types.ts',
];
const readSource = (extension, file) =>
  readFileSync(join(root, extension, 'src', file), 'utf8').replace(/\r\n/g, '\n');
for (const file of sharedFiles) {
  assert.equal(readSource('newtab', file), readSource('quicksave', file),
    `quicksave/src/${file} and newtab/src/${file} must stay identical`);
}

// A production build must never reach a local development server, directly
// or through a pattern broad enough to cover one.
function isLocalOrBroad(pattern) {
  return pattern === '<all_urls>' ||
    pattern.startsWith('http://') ||
    /^[^:]+:\/\/\*(\/|$)/.test(pattern) ||
    /^[^:]+:\/\/(localhost|127\.0\.0\.1|\[::1\])([:/]|$)/i.test(pattern);
}
function assertNoLocalHosts(patterns, label) {
  for (const pattern of patterns ?? []) assert.ok(!isLocalOrBroad(pattern), `${label} must not include ${pattern}`);
}
for (const pattern of ['<all_urls>', '*://*/*', 'https://*/*', 'http://brutebookmarks.com/*', 'https://localhost/*', '*://127.0.0.1:5173/*']) {
  assert.ok(isLocalOrBroad(pattern), `The manifest guard must reject ${pattern}`);
}
for (const pattern of ['https://brutebookmarks.com/*', 'https://*.convex.cloud/*']) {
  assert.ok(!isLocalOrBroad(pattern), `The manifest guard must accept ${pattern}`);
}

for (const extension of ['quicksave', 'newtab']) {
  const cwd = join(root, extension);
  const overrides = readdirSync(cwd).filter(name =>
    (name === '.env' || name.startsWith('.env.')) &&
    !['.env.production', '.env.example'].includes(name));
  assert.equal(overrides.length, 0, `Use a clean ${extension} checkout without dotenv overrides`);

  const production = parseEnv(readFileSync(join(cwd, '.env.production'), 'utf8'));
  const keys = ['VITE_CLERK_PUBLISHABLE_KEY', 'VITE_CLERK_FRONTEND_API', 'VITE_CLERK_SYNC_HOST'];
  if (extension === 'quicksave') keys.push('CRX_PUBLIC_KEY');
  const env = { ...systemEnv, CI: '1' };
  for (const key of keys) {
    assert.ok(production[key], `Missing ${key} in ${extension}/.env.production`);
    env[key] = production[key];
  }

  const run = (...args) => execFileSync(process.execPath, [npm, ...args], { cwd, env, stdio: 'inherit' });
  run('ci');
  // wxt build does not typecheck, so do it here against WXT's generated types.
  run('exec', '--', 'wxt', 'prepare');
  run('exec', '--', 'tsc', '--noEmit', '-p', '.');
  for (const [build, output, version] of [
    ['build', 'chrome-mv3', 3],
    ['build:firefox', 'firefox-mv2', 2],
  ]) {
    run('run', build);
    const manifest = JSON.parse(readFileSync(join(cwd, '.output', output, 'manifest.json'), 'utf8'));
    assert.equal(manifest.manifest_version, version);
    for (const script of manifest.content_scripts ?? []) assertNoLocalHosts(script.matches, `${output} content_scripts.matches`);
    assertNoLocalHosts(manifest.host_permissions, `${output} host_permissions`);
    assertNoLocalHosts(manifest.permissions?.filter((permission) => permission.includes('://') || permission === '<all_urls>'), `${output} permissions`);
    if (version === 3) {
      assert.ok(manifest.permissions.includes('cookies'), 'Missing cookies permission');
      for (const key of ['VITE_CLERK_FRONTEND_API', 'VITE_CLERK_SYNC_HOST']) {
        const permission = `${new URL(env[key]).origin}/*`;
        assert.ok(manifest.host_permissions.includes(permission), `Missing ${permission}`);
      }
    }
    // Only Chrome signs in through Clerk. Its bundle must not reach Firefox.
    const shipsClerk = readdirSync(join(cwd, '.output', output), { recursive: true })
      .filter(name => name.endsWith('.js'))
      .some(name => readFileSync(join(cwd, '.output', output, name), 'utf8').includes('@clerk/chrome-extension'));
    assert.equal(shipsClerk, version === 3, `${extension} ${output}: Clerk must ship in Chrome only`);
    console.log(`Verified ${manifest.name} (${output})`);
  }
}
