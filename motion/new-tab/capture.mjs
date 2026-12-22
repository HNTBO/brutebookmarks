import palette from './palette.json' with { type: 'json' };
import { capturePopup } from './popup-capture.mjs';
import { captureDrags, captureTabs } from './drag-capture.mjs';
import { captureControls, captureDetails } from './custom-capture.mjs';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { icons } from '@iconify-json/logos';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

// Only example data. Never load a real browser profile, account or remote favicon.
const rows = [
  [
    'Daily',
    'Gmail:google-gmail',
    'Drive:google-drive',
    'Slack:slack-icon',
    'Calendar:google-calendar',
    'Figma:figma',
    'Notion:notion-icon',
    'Meet:google-meet',
    'Todoist:todoist-icon',
    'Asana:asana-icon',
  ],
  [
    'Design',
    'Dribbble:dribbble-icon',
    'Sketch:sketch',
    'Pinterest:pinterest',
    'Photoshop:adobe-photoshop',
    'Blender:blender',
    'Illustrator:adobe-illustrator',
    'Miro:miro-icon',
  ],
  [
    'Play',
    'Spotify:spotify-icon',
    'YouTube:youtube-icon',
    'Twitch:twitch',
    'Vimeo:vimeo-icon',
    'SoundCloud:soundcloud',
    'Reddit:reddit-icon',
    'Netflix:netflix-icon',
    'Discord:discord-icon',
  ],
  [
    'Projects',
    'Trello:trello',
    'Photos:google-photos',
    'Zoom:zoom-icon',
    'Dropbox:dropbox',
    'After Effects:adobe-after-effects',
    'Airtable:airtable',
    'Maps:google-maps',
  ],
];
function bookmark(item, i) {
  const [title, slug] = item.split(':');
  const { width = icons.width, height = icons.height, body } = icons.icons[slug];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${body}</svg>`;
  return {
    title,
    order: i + 1,
    id: slug,
    url: 'https://' + slug + '.example',
    iconPath: 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'),
  };
}
await mkdir('public', { recursive: true });
for (const [name, path] of [
  ['newtab', '../../newtab/public/newtab-icon.svg'],
  ['quick', '../../quicksave/public/quicksave-icon.svg'],
  ['brand', '../../public/favicon.svg'],
]) {
  const svg = await readFile(path, 'utf8');
  const mark = svg.replace(/<rect[^>]+\/>/, '').replace(/#0aebfb/gi, palette.darkAccent);
  await writeFile('public/' + name + '.svg', mark);
}
const orbit = await readFile('orbit.svg', 'utf8');
await writeFile('public/orbit.svg', orbit);
const server = await createServer({
  root: resolve('../..'),
  configFile: false,
  envDir: false,
  server: { host: '127.0.0.1', port: 5198, hmr: false },
});
await server.listen();
const [origin] = server.resolvedUrls.local;
const browser = await chromium.launch({ channel: 'chrome' });
async function capture(name, { moved = false, group = false, theme = 'dark', accent, names = true } = {}) {
  const data = structuredClone(rows);
  if (moved) data[1].splice(1, 0, data[0].splice(5, 1)[0]);
  const categories = data.map(([name, ...items], i) => ({
    name,
    id: name,
    order: i + 1,
    groupId: group && [1, 2].includes(i) ? 'tabs' : undefined,
    bookmarks: items.map(bookmark),
  }));
  if (name === 'with-orbit' || name === 'details') {
    const design = categories.find((c) => c.id === 'Design');
    design.bookmarks.push({
      title: 'Orbit Type',
      url: 'https://orbit.example/',
      id: 'orbit',
      order: 9,
      iconPath: 'data:image/svg+xml;base64,' + Buffer.from(orbit).toString('base64'),
    });
  }
  if (name === 'base') {
    // Use the same SVGs at phone resolution before the tiles become web bookmarks.
    const apps = categories.slice(0, 3).flatMap((category) => category.bookmarks);
    await writeFile(
      'public/phone.json',
      JSON.stringify(apps.map(({ id, title, iconPath }) => ({ id, title, iconPath }))),
    );
  }
  // Match the source sampling to the deepest zoom in each shot.
  const page = await browser.newPage({
    viewport: { width: 1440, height: 940 },
    deviceScaleFactor: { details: 10, tabs: 7, 'with-orbit': 5, base: 4 }[name] ?? 3,
  });
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith('https://fonts.googleapis.com'))
      return route.fulfill({
        contentType: 'text/css',
        body: '@font-face{font-family:Outfit;src:url(/outfit.woff2);font-weight:100 900}'.replace(
          '/outfit',
          origin + 'outfit',
        ),
      });
    if (url === origin + 'outfit.woff2')
      return route.fulfill({
        path: 'node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2',
        contentType: 'font/woff2',
      });
    return url.startsWith(origin) ? route.continue() : route.abort();
  });
  await page.addInitScript(
    (settings) => Object.entries(settings).forEach(([k, v]) => localStorage.setItem(k, v)),
    {
      appMode: 'local',
      theme,
      accentColor_dark: palette.darkAccent,
      cardSize: '112',
      pageWidth: '100',
      showCardNames: String(names),
      wireframe_dark: 'false',
      wireframe_light: 'false',
      speedDialData: JSON.stringify(categories),
      speedDialTabGroups: JSON.stringify(group ? [{ id: 'tabs', name: 'Tabs', order: 2 }] : []),
      ...(accent ? { ['accentColor_' + theme]: accent } : {}),
    },
  );
  await page.goto(origin);
  await page.waitForSelector('.bookmark-card');
  await page.addStyleTag({
    content:
      '*, *::before, *::after {animation:none!important;transition:none!important} body::before{display:none!important}',
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.querySelectorAll('.bookmark-icon')].map((img) => img.decode()));
    if (!document.fonts.check('700 72px Outfit') || document.documentElement.hasAttribute('data-wireframe'))
      throw Error('Unexpected skin');
  });
  const boxes = await page.evaluate(() =>
    [...document.querySelectorAll('.brute-header,.category-header,.tab-group-header,.tab,.bookmark-card')]
      .filter((e) => e.offsetWidth)
      .map((e) => {
        const { x, y, width: w, height: h } = e.getBoundingClientRect();
        return { id: e.dataset.bookmarkId || e.dataset.tabCategoryId || e.classList[0], x, y, w, h };
      }),
  );
  assert.ok(
    boxes.filter((b) => b.id === 'category-header' || b.id === 'tab-group-header')[2].y < 800,
    'Dashboard wrapped',
  );
  console.log(
    name,
    boxes.filter((b) =>
      ['Figma', 'figma', 'Design', 'Play', 'category-header', 'tab-group-header'].includes(b.id),
    ),
  );
  if (name === 'details' || name === 'tabs') {
    if (name === 'details') await captureDetails(page);
    else await captureTabs(page);
    await page.close();
    return;
  }
  await page.screenshot({ path: 'public/' + name + '.png' });
  if (name === 'with-orbit') {
    const item = page.locator('.bookmark-card[data-bookmark-id="orbit"]');
    const rect = await item.boundingBox();
    console.log('Orbit card', rect);
    assert.ok(Math.abs(rect.x - 1145.6) < 1 && Math.abs(rect.y - 496.2) < 1);
    await writeFile('public/orbit-card.json', JSON.stringify(boxes.filter((b) => b.id === 'orbit')));
  }
  if (name === 'base') {
    await writeFile('public/layout.json', JSON.stringify(boxes));
    const hide = await page.addStyleTag({ content: '.bookmark-card{visibility:hidden!important}' });
    await page.screenshot({ path: 'public/plate.png' });
    await hide.evaluate((el) => el.remove());
    await captureDrags(page);
  }
  if (name === 'group') {
    await captureControls(page);
  }
  await page.close();
}
try {
  const grouped = { moved: true, group: true };
  await capturePopup(browser, palette.darkAccent);
  await capture('with-orbit', grouped);
  await capture('details', grouped);
  await capture('tabs', grouped);
  await capture('base');
  await capture('group', grouped);
  await capture('light', { ...grouped, theme: 'light' });
  await capture('lime', { ...grouped, accent: '#baff29' });
  await capture('violet', { ...grouped, accent: '#bc97ff' });
} finally {
  await browser.close();
  await server.close();
}
