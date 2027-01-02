import { afterEach, expect, it, vi } from 'vitest';
import { NEW_TAB, QUICK_SAVE } from '../../extensions-shared/profile';

// Loaded by URL: its types come from WXT, which only the extension packages install.
const background = new URL('../../extensions-shared/background.ts', import.meta.url).href;
const PENDING = 'bb_local_quick_save_pending';
const SNAPSHOT = 'bb_local_quick_save_snapshot';

afterEach(() => vi.unstubAllGlobals());

it.each([['Quick Save', QUICK_SAVE, true], ['New Tab', NEW_TAB, false]] as const)(
  '%s keeps and answers local saves only when it owns them', async (_name, profile, owns) => {
    const stored: Record<string, unknown> = { [PENDING]: [], [SNAPSHOT]: { categories: [] } };
    const on: Record<string, (...args: any[]) => unknown> = {};
    const event = (name: string) => ({ addListener: (listener: () => void) => { on[name] = listener; } });
    vi.stubGlobal('browser', {
      runtime: { onStartup: event('startup'), onInstalled: event('installed'), onMessage: event('message') },
      storage: { local: {
        get: async (key: string) => ({ [key]: stored[key] }),
        remove: async (keys: string[]) => keys.forEach((key) => delete stored[key]),
      } },
    });
    const { startBackground } = await import(background);
    startBackground(profile);
    on.installed!();
    await Promise.resolve();
    expect([PENDING in stored, SNAPSHOT in stored]).toEqual([owns, owns]);

    const reply = vi.fn();
    expect(on.message!({ type: 'BB_LOCAL_GET_DATA' }, {}, reply)).toBe(owns || undefined);
    await vi.waitFor(() => expect(reply).toHaveBeenCalledTimes(owns ? 1 : 0));
  });
