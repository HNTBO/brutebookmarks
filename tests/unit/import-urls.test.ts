import { describe, expect, it } from 'vitest';
import { ConvexError } from 'convex/values';
import { convertBrowserBookmarks } from '../../src/utils/browser-bookmark-converter';
import { normalizeWebUrl } from '../../src/utils/web-url';
import { importBulk } from '../../convex/bookmarks';

describe('normalizeWebUrl', () => {
  it.each([
    ['https://example.com/', 'https://example.com/'],
    ['  http://example.com/a  ', 'http://example.com/a'],
    ['javascript:alert(1)', null], [' javascript:alert(1)', null], ['java\tscript:alert(1)', null],
    ['data:text/html,x', null], ['vbscript:x', null], ['mailto:a@b.example', null], ['ftp://example.com', null],
    ['chrome-extension://id/x.html', null], ['file:///etc/passwd', null], ['not a url', null], ['', null],
    [`https://example.com/${'x'.repeat(2048)}`, null],
  ])('%j -> %j', (input, expected) => {
    expect(normalizeWebUrl(input)).toBe(expected);
  });
});

describe('convertBrowserBookmarks', () => {
  it('keeps only web links, cuts long titles and folder names, and reports both', () => {
    const tree = [{ id: 'root', title: '', children: [
      { id: 'bar', title: 'Bookmarks bar', children: [
        { id: '1', title: 'Good', url: 'https://good.example/' },
        { id: '2', title: 'Ext', url: 'chrome-extension://id/page.html' },
        { id: '3', title: 'Mail', url: 'mailto:x@y.example' },
        { id: '4', title: 'T'.repeat(600), url: 'https://long.example/' },
      ] },
      { id: 'f', title: 'F'.repeat(250), children: [{ id: '5', title: 'In folder', url: 'https://folder.example/' }] },
      { id: '6', title: 'Root data', url: 'data:text/plain,hi' },
    ] }];
    const result = convertBrowserBookmarks(tree);
    const urls = result.categories.flatMap((c) => c.bookmarks.map((b) => b.url));
    expect(urls).toEqual(['https://good.example/', 'https://long.example/', 'https://folder.example/']);
    expect(result.skipped).toBe(3);
    expect(result.truncated).toBe(2);
    expect(result.categories.find((c) => c.bookmarks[0]?.url === 'https://long.example/' || c.bookmarks.some((b) => b.url === 'https://long.example/'))!
      .bookmarks.find((b) => b.url === 'https://long.example/')!.title).toHaveLength(500);
    expect(result.categories.some((c) => c.name.length === 200)).toBe(true);
  });
});

describe('importBulk errors', () => {
  it('names the bookmark the server refuses, in an error production does not redact', async () => {
    const ctx = {
      auth: { getUserIdentity: async () => ({ subject: 'user' }) },
      db: { insert: async () => { throw new Error('should not insert'); } },
    };
    const handler = importBulk as unknown as { _handler(c: typeof ctx, a: unknown): Promise<void> };
    const error = await handler._handler(ctx, {
      replace: false,
      data: [{ name: 'Work', bookmarks: [{ title: 'Ok', url: 'https://ok.example/' }, { title: 'Mailbox', url: 'mailto:x@y.example' }] }],
    }).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ConvexError);
    expect((error as ConvexError<{ message: string }>).data.message).toMatch(/Bookmark "Mailbox" in "Work" can't be imported/);
  });
});

describe('long folder names', () => {
  it('folders sharing a long prefix stay separate categories', () => {
    const prefix = 'F'.repeat(250);
    const tree = [{ id: 'root', title: '', children: [
      { id: 'a', title: `${prefix}-alpha`, children: [{ id: '1', title: 'A', url: 'https://a.example/' }] },
      { id: 'b', title: `${prefix}-beta`, children: [{ id: '2', title: 'B', url: 'https://b.example/' }] },
    ] }];
    const result = convertBrowserBookmarks(tree);
    expect(result.categories).toHaveLength(2);
    expect(result.categories.every((c) => c.name.length === 200)).toBe(true);
  });
});

describe('countUnsyncableBookmarks', () => {
  it('counts the local bookmarks a sync migration has to leave out', async () => {
    const { countUnsyncableBookmarks } = await import('../../src/data/store');
    expect(countUnsyncableBookmarks([
      { id: 'c', name: 'Old', bookmarks: [
        { id: '1', title: 'Web', url: 'https://ok.example/', iconPath: null },
        { id: '2', title: 'File', url: 'file:///tmp/notes.html', iconPath: null },
        { id: '3', title: 'Script', url: 'javascript:void(0)', iconPath: null },
      ] },
    ])).toBe(2);
  });
});

describe('folder names that are Object.prototype keys', () => {
  it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])('a folder named %s imports normally', (name) => {
    const tree = [{ id: 'root', title: '', children: [
      { id: 'f', title: name, children: [{ id: '1', title: 'A', url: 'https://a.example/' }] },
    ] }];
    const result = convertBrowserBookmarks(tree);
    expect(result.categories.map((c) => c.name)).toEqual([name]);
  });
});

describe('countShortenedForSync', () => {
  it('counts long titles and names a migration has to shorten', async () => {
    const { countShortenedForSync } = await import('../../src/data/store');
    expect(countShortenedForSync([
      { id: 'c', name: 'N'.repeat(250), bookmarks: [
        { id: '1', title: 'T'.repeat(600), url: 'https://ok.example/', iconPath: null },
        { id: '2', title: 'T'.repeat(600), url: 'file:///x', iconPath: null },
      ] },
    ])).toBe(2);
  });
});
