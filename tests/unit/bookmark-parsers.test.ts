import { describe, it, expect } from 'vitest';
import { detectFormat, parseJSON } from '../../src/utils/bookmark-parsers';

// ---------------------------------------------------------------------------
// detectFormat
// ---------------------------------------------------------------------------

describe('detectFormat', () => {
  it('detects Netscape HTML format by DOCTYPE', () => {
    const html = '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<DL><DT>...';
    expect(detectFormat(html)).toBe('netscape-html');
  });

  it('detects Netscape HTML format by leading <DL tag (case-insensitive)', () => {
    expect(detectFormat('<DL><p>')).toBe('netscape-html');
    expect(detectFormat('  <DL><p>')).toBe('netscape-html');
  });

  it('detects JSON format starting with [', () => {
    expect(detectFormat('[{"name":"cat"}]')).toBe('json');
  });

  it('detects JSON format starting with {', () => {
    expect(detectFormat('{"categories":[]}')).toBe('json');
  });

  it('detects JSON format with leading whitespace', () => {
    expect(detectFormat('  \n  [{"name":"cat"}]')).toBe('json');
  });

  it('returns "unknown" for arbitrary content', () => {
    expect(detectFormat('Hello World')).toBe('unknown');
    expect(detectFormat('')).toBe('unknown');
    expect(detectFormat('Some random text with no special start')).toBe('unknown');
  });
});

// ---------------------------------------------------------------------------
// parseJSON
// ---------------------------------------------------------------------------

describe('parseJSON', () => {
  it('parses a valid category array', () => {
    const input = JSON.stringify([
      {
        id: 'c1',
        name: 'Dev Tools',
        bookmarks: [
          { id: 'b1', title: 'GitHub', url: 'https://github.com', iconPath: null },
        ],
      },
    ]);
    const result = parseJSON(input).categories;
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe('Dev Tools');
    expect(result[0].bookmarks).toHaveLength(1);
    expect(result[0].bookmarks[0].url).toBe('https://github.com');
  });

  it('throws on non-array input', () => {
    expect(() => parseJSON('{"name":"not an array"}')).toThrow(
      'Expected an array of categories',
    );
  });

  it('throws on invalid category structure (missing name)', () => {
    const input = JSON.stringify([{ bookmarks: [] }]);
    expect(() => parseJSON(input)).toThrow('Invalid category structure');
  });

  it('throws on invalid category structure (missing bookmarks array)', () => {
    const input = JSON.stringify([{ name: 'Test' }]);
    expect(() => parseJSON(input)).toThrow('Invalid category structure');
  });

  it('throws on invalid bookmark structure (missing title)', () => {
    const input = JSON.stringify([
      { name: 'Cat', bookmarks: [{ url: 'https://example.com' }] },
    ]);
    expect(() => parseJSON(input)).toThrow('Invalid bookmark structure');
  });

  it('throws on invalid bookmark structure (missing url)', () => {
    const input = JSON.stringify([
      { name: 'Cat', bookmarks: [{ title: 'Test' }] },
    ]);
    expect(() => parseJSON(input)).toThrow('Invalid bookmark structure');
  });

  it('skips non-web links instead of failing the whole import, and counts them', () => {
    const input = JSON.stringify([
      {
        name: 'Cat',
        bookmarks: [
          { title: 'XSS', url: 'javascript:alert(1)' },
          { title: 'Spaced', url: ' javascript:alert(1)' },
          { title: 'Tabbed', url: 'java\tscript:alert(1)' },
          { title: 'Data', url: 'data:text/html,hi' },
          { title: 'Mail', url: 'mailto:a@b.example' },
          { title: 'Extension', url: 'chrome-extension://abc/page.html' },
          { title: 'FTP', url: 'ftp://example.com/' },
          { title: 'Web', url: '  https://example.com/ok  ' },
        ],
      },
    ]);
    const result = parseJSON(input);
    expect(result.categories[0].bookmarks.map((b) => b.url)).toEqual(['https://example.com/ok']);
    expect(result.skipped).toBe(7);
  });

  it('truncates category name longer than 200 characters', () => {
    const longName = 'A'.repeat(250);
    const input = JSON.stringify([
      {
        name: longName,
        bookmarks: [
          { title: 'Test', url: 'https://example.com', iconPath: null },
        ],
      },
    ]);
    const result = parseJSON(input);
    expect(result.categories[0].name).toHaveLength(200);
    expect(result.truncated).toBe(1);
  });

  it('truncates bookmark title longer than 500 characters', () => {
    const longTitle = 'B'.repeat(600);
    const input = JSON.stringify([
      {
        name: 'Cat',
        bookmarks: [
          { title: longTitle, url: 'https://example.com', iconPath: null },
        ],
      },
    ]);
    const result = parseJSON(input).categories;
    expect(result[0].bookmarks[0].title).toHaveLength(500);
  });

  it('skips a bookmark whose URL exceeds 2048 characters', () => {
    const longUrl = 'https://example.com/' + 'x'.repeat(2048);
    const input = JSON.stringify([
      {
        name: 'Cat',
        bookmarks: [{ title: 'Test', url: longUrl, iconPath: null }],
      },
    ]);
    const result = parseJSON(input);
    expect(result.categories[0].bookmarks).toEqual([]);
    expect(result.skipped).toBe(1);
  });

  it('nullifies iconPath when it is not a string', () => {
    const input = JSON.stringify([
      {
        name: 'Cat',
        bookmarks: [
          { title: 'Test', url: 'https://example.com', iconPath: 12345 },
        ],
      },
    ]);
    const result = parseJSON(input).categories;
    expect(result[0].bookmarks[0].iconPath).toBeNull();
  });

  it('nullifies a remote icon URL when it exceeds 2048 characters', () => {
    const longIcon = 'https://example.com/' + 'i'.repeat(2048);
    const input = JSON.stringify([
      {
        name: 'Cat',
        bookmarks: [
          { title: 'Test', url: 'https://example.com', iconPath: longIcon },
        ],
      },
    ]);
    const result = parseJSON(input).categories;
    expect(result[0].bookmarks[0].iconPath).toBeNull();
  });

  function importIcon(iconPath: string) {
    const bookmark = { title: 'Fixture', url: 'https://fixture.example', iconPath };
    return parseJSON(JSON.stringify([{ name: 'Icons', bookmarks: [bookmark] }])).categories[0].bookmarks[0].iconPath;
  }

  it('retains remote icon URLs and falls back for unsupported schemes', () => {
    const remote = 'https://fixture.example/favicon.ico';
    expect(importIcon(remote)).toBe(remote);
    expect(importIcon('file:///missing.png')).toBeNull();
  });

  it('preserves an embedded image up to the 50,000-character storage limit', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16"/></svg>';
    const icon = ('data:image/svg+xml,' + encodeURIComponent(svg)).padEnd(50_000, ' ');
    expect(importIcon(icon) === icon).toBe(true);
    expect(importIcon(icon + ' ')).toBeNull();
  });

  it('reports oversized backup images and trusts provenance only on a supported embedded icon', () => {
    const link = { title: 'Fixture', url: 'https://fixture.example/', iconPath: 'data:image/png;base64,YQ==' };
    const { categories, oversizedImages } = parseJSON(JSON.stringify([{ name: 'Icons', bookmarks: [
      link, { ...link, importedFavicon: true }, { ...link, importedFavicon: 'true' },
      { ...link, iconPath: link.iconPath.padEnd(50_001, ' '), importedFavicon: true },
      { ...link, iconPath: 'https://fixture.example/icon', importedFavicon: true },
    ] }]));
    expect(oversizedImages).toBe(1);
    expect(categories[0].bookmarks.map(b => b.importedFavicon)).toEqual([undefined, true, undefined, undefined, undefined]);
  });

  it.each(['data:text/plain;base64,YQ==', 'data:image/png;base64,', 'data:image/png;base64,%%%'])(
    'drops unsupported or malformed embedded data: %s', icon => {
      expect(importIcon(icon)).toBeNull();
    },
  );
});
