import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

export async function capturePopup(browser, darkAccent) {
  const popup = '../../quicksave/src/entrypoints/popup';
  const [html, css, source, font] = await Promise.all([
    readFile(`${popup}/index.html`, 'utf8'),
    readFile(`${popup}/style.css`, 'utf8'),
    readFile(`${popup}/main.ts`, 'utf8'),
    readFile('node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2'),
  ]);

  // Keep the extension's render and click handlers, skipping imports and account startup.
  const file = ts.createSourceFile('main.ts', source, ts.ScriptTarget.Latest);
  const declarations = file.statements
    .filter((node) => ts.isFunctionDeclaration(node) || ts.isVariableStatement(node))
    .map((node) => node.getText(file))
    .join('\n');
  const { outputText } = ts.transpileModule(declarations, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  });

  const page = await browser.newPage({ viewport: { width: 360, height: 600 }, deviceScaleFactor: 6 });
  try {
    await page.route('**/*', (route) => route.abort());
    await page.setContent(html.replace(/<link[^>]*>|<script[^>]*><\/script>/g, ''));
    await page.addStyleTag({
      content: `
      @font-face {
        font-family: Outfit;
        src: url(data:font/woff2;base64,${font.toString('base64')}) format('woff2');
        font-weight: 100 900;
      }
      ${css}
      :root { --accent: ${darkAccent}; }
    `,
    });
    await page.addScriptTag({ content: outputText });
    const tab = { title: 'Orbit Type', url: 'https://orbit.example/' };
    const rows = [
      ['Daily', 8],
      ['Design', 8],
      ['Play', 8],
      ['Projects', 7],
    ];
    await page.evaluate(
      async ({ tab, rows }) => {
        _currentTab = tab;
        _saveMode = 'local';
        _cachedCategories = rows.map(([name]) => ({ _id: name, name }));
        _cachedBookmarks = rows.flatMap(([categoryId, length]) =>
          Array.from({ length }, () => ({ categoryId })),
        );
        window.browser = {
          runtime: {
            sendMessage: async (message) => {
              window.saved = message;
              return { success: true };
            },
          },
        };
        window.close = () => {};
        await showCategoryPicker();
        await document.fonts.ready;
      },
      { tab, rows },
    );

    const app = page.locator('#app');
    const capture = (name) => app.screenshot({ path: `public/${name}.png`, animations: 'disabled' });
    assert.deepEqual(
      await app.locator('.category-count').allTextContents(),
      rows.map(([, n]) => String(n)),
    );
    const design = app.locator('.category-item').filter({ hasText: 'Design' });
    console.log('Picker', await app.boundingBox(), 'Design', await design.boundingBox());
    await capture('picker');
    await design.hover();
    await capture('picker-hover');
    await design.click();
    await page.locator('#view-success').waitFor({ state: 'visible' });
    assert.deepEqual(await page.evaluate(() => window.saved), {
      type: 'BB_LOCAL_SAVE_BOOKMARK',
      categoryId: 'Design',
      ...tab,
    });
    console.log('Saved', await app.boundingBox());
    await capture('saved');
  } finally {
    await page.close();
  }
}
