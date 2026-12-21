---
plan: user-counting
repo: HNTBO/brutebookmarks
target_branch: main
branch_prefix: feat/user-counting-
baseline: 1667a6ce6fc1fef5a2821cd13b24e5a14e349a13
created: 2026-12-21
status: active
---

# Count BruteBookmarks users without tracking

## Goal

Fred wants to know how many people use BruteBookmarks — split between local-mode and signed-in synced users — without introducing cookies, IP logging, user identifiers, or third-party analytics scripts. At the baseline (`1667a6ce6fc1fef5a2821cd13b24e5a14e349a13`), signed-in users already have rows in Convex `userPreferences` (and `showWelcomeGate()` already queries Convex for founding-member stats via `src/data/founding-stats.ts`), while local-mode users are completely uncounted and `public/privacy.html` claims nothing is transmitted in local mode (even though adding a bookmark already queries Convex's domain-only favicon cache).

Once the single stage below merges and deploys to production, Fred can run a private Convex internal query (`stats:getUserCounts`) to see cumulative `localUsers`, `syncedUsers`, and `totalUsers`, while `public/privacy.html` and `README.md` accurately disclose the single anonymous `+1` counter and domain-only favicon lookups (`public/features.html` already defers privacy details to `/privacy` and needs no edit).

What the numbers mean: `localUsers` counts browser profiles that edited or imported locally since deploy (existing local users arrive on their next edit, read-only visitors are never counted, and incognito sessions, cleared storage, or second devices count again). `totalUsers` is simply `localUsers + syncedUsers` (recorded local profiles plus synced `userPreferences` rows), which can both overcount (e.g., someone who starts locally then signs in) and undercount (e.g., read-only visitors, shared profiles, or a tab closed before delivery).

Deliberately left out of this plan:
- IP-based deduplication, cookies, user IDs, fingerprinting, or third-party analytics scripts (Vercel Web Analytics, Plausible, Google Analytics).
- Ongoing daily or monthly active-user heartbeats (DAU/MAU) in local mode.
- Publicly displaying total user counts on the Welcome Gate or `/features`.
- An in-app opt-out toggle.
- Any telemetry inside the `newtab/` or `quicksave/` browser extensions (Chrome Web Store and Firefox Add-ons dashboards already report extension weekly active users).

## Fred's decisions

Decided by Fred on 2026-12-21. Priority stated by Fred: simplicity and execution efficiency first, no overengineering.

1. **Local-mode counting trigger and dedupe:** Use a `localStorage` boolean flag (`bb_local_counted`) on production hosts only (`www.brutebookmarks.com` and `brutebookmarks.com`), triggered once on the user's first real local save or import (zero IP storage, zero cookies, filters bots and casual Welcome Gate clicks), paired with a transparent update to `public/privacy.html`.
2. **Metrics scope:** Cumulative totals split by mode (`localUsers` + `syncedUsers`, plus `totalUsers`) — no ongoing local pings or active-user buckets.
3. **Visibility:** Private to Fred only via the Convex dashboard / `internalQuery` — zero public UI counter or Welcome Gate clutter.
4. **Opt-out UI:** No extra toggle; keep the implementation maximally simple and state the anonymous `+1` plainly in `public/privacy.html`.
5. **Local-mode favicon disclosure:** While rewriting the local-mode privacy bullet in `public/privacy.html`, add one clause noting that adding a bookmark also sends only the site's domain name to fetch its favicon (matching existing behavior in `src/components/modals/bookmark-modal.ts`).

## Stages

One Wave 1 stage delivers the Convex counter, client hook, privacy disclosure updates, and unit tests in a single small pull request.

### `user-counter`: Anonymous local-save counter, private Convex totals query, and privacy disclosure

- Wave: 1
- Depends on: none
- Files: `convex/schema.ts`, `convex/stats.ts`, `convex/_generated/api.d.ts`, `src/data/local-usage-counter.ts`, `src/data/store.ts`, `public/privacy.html`, `README.md`, `tests/unit/user-counter.test.ts`

**Brief.** After this stage merges, Convex stores a single-row cumulative counter for local-mode users, exposes a private `internalQuery` returning `{ localUsers, syncedUsers, totalUsers }`, fires one anonymous `+1` mutation on a browser's first real local save or import in production, and updates the privacy disclosures to match actual behavior.

Make these concrete changes:

1. **Convex counter table and functions (`convex/schema.ts`, `convex/stats.ts`, `convex/_generated/api.d.ts`):**
   - Add a `usageCounters` table to `convex/schema.ts` with `key: v.string()` and `count: v.float64()`, indexed by `.index('by_key', ['key'])`.
   - Create `convex/stats.ts` exporting:
     - `recordLocalUser`: a public `mutation` with empty `args: {}` that queries `usageCounters` via `.withIndex('by_key', (q) => q.eq('key', 'local_users')).first()`, patches `count: existing.count + 1` when present, or inserts `{ key: 'local_users', count: 1 }` when absent. Store only the running total — no IP, user ID, referrer, or bookmark metadata.
     - `getUserCounts`: a private `internalQuery` (not a public `query`, so browsers cannot invoke it — decision 3) that reads the `'local_users'` row (`0` if missing), counts existing rows in `userPreferences` via `(await ctx.db.query('userPreferences').collect()).length` (simple, includes all pre-existing synced accounts, and easy to unit-test with `_handler`), and returns `{ localUsers, syncedUsers, totalUsers: localUsers + syncedUsers }` (decision 2).
   - Hand-add the two `stats` lines (`import type * as stats from "../stats.js";` and `stats: typeof stats;` inside `fullApi`) in `convex/_generated/api.d.ts`. Do **not** run `npx convex codegen`, because `convex/_generated/api.d.ts` currently has unrelated stale module entries that should stay out of this diff.
   - Leave `convex/preferences.ts` and `getFoundingMemberStats` untouched.

2. **Client-side one-time local counter (`src/data/local-usage-counter.ts`, `src/data/store.ts`):**
   - Create `src/data/local-usage-counter.ts` exporting a pure `shouldCountLocalUser(...)` helper and an async `maybeCountLocalUser()` trigger using `localStorage` key `bb_local_counted` (`'1'` once recorded) (decision 1):
     - Read `globalThis.location?.hostname` safely (never assume `window` exists, because Vitest imports `store.ts` in a Node environment) and wrap the entire body of `maybeCountLocalUser()` in `try/catch` so neither Node tests nor offline browsers can ever throw or emit unhandled rejections.
     - Fire only when all of these hold: hostname is `'www.brutebookmarks.com'` or `'brutebookmarks.com'`, `import.meta.env.VITE_CONVEX_URL` is non-empty, `getAppMode() === 'local'`, and `localStorage.getItem('bb_local_counted') !== '1'`. Because Vite dev, Vite preview (`localhost` / `127.0.0.1`), and Playwright E2E (`127.0.0.1:4173` with empty `VITE_CONVEX_URL`) never match this allowlist, local dev and CI emit zero outbound requests (no separate `import.meta.env.PROD` gate needed).
     - Use a **flag-first** write for simple, best-effort deduplication across rapid consecutive saves and multiple tabs without module-level state or cross-tab locking: set `localStorage.setItem('bb_local_counted', '1')` before calling `new ConvexHttpClient(url).mutation(api.stats.recordLocalUser, {})` (matching `src/data/founding-stats.ts`; `connect-src` already permits `https://*.convex.cloud`), and remove `bb_local_counted` inside `catch` if the mutation rejects so an offline user retries on their next online save.
   - Do **not** add `bb_local_counted` to `LOCAL_LIBRARY_STORAGE_KEYS` or delete it in `eraseAllData()`, so erasing bookmarks on an already-counted browser profile never double-counts it.
   - In `src/data/store.ts`, leave `saveData()`'s signature unchanged and call `void maybeCountLocalUser()` after successful local persistence in three places:
     - `saveData()` (around line 681, after `writeSnapshotCache()` succeeds),
     - `batched()` (around line 889, right after `persistLibrary(_categories)` for local bulk edits),
     - local branch of `importBulk()` (around line 2018, right after `persistLibrary(nextCategories)` so users whose first local action is importing bookmarks are counted).
   - Leave deferred category/tab-group drag reorder (`scheduleDeferredLocalSnapshotWrite()` around line 400) unhooked; those users count on their next edit. Do **not** call `maybeCountLocalUser()` from `seedLocalDefaults()`, `initializeData()`, `restoreLocalLibrary()`, or `showWelcomeGate()`.
   - Leave `index.html`, `vercel.json`, `public/sw.js`, `src/components/welcome-gate.ts`, `newtab/`, and `quicksave/` untouched (decisions 3 and 4).

3. **Privacy disclosure updates (`public/privacy.html`, `README.md`):**
   - Match existing copy by quoted text (not line numbers).
   - In `public/privacy.html`:
     - Under `When used locally (no account):`, add a short mention of the `bb_local_counted` browser flag alongside the stored local items, and replace `Nothing is transmitted. Your data stays on your device.` with an accurate statement covering both: (a) your bookmarks and preferences stay on your device; (b) on your first local save or import, the app sends one anonymous counter increment (`+1`) to Convex where only a running total is stored (no IP address, identifier, cookies, or bookmark data recorded); and (c) adding a bookmark sends only its domain name to look up its favicon (decision 5).
     - Under `Third-Party Services`, add a brief clause to the `Convex` bullet noting that it also stores an anonymous aggregate counter of local-mode users (and domain-only cached favicons), not only signed-in bookmarks and preferences.
     - Update the `Last updated:` date to the implementation month and year, and preserve the `<head>` SEO canonical and description tags.
   - In `README.md` (under `## Why BruteBookmarks`), rewrite `When used locally, nothing leaves your browser.` without absolutes like "only" or "nothing else" — state plainly that in local mode your bookmarks and preferences stay in your browser, with a one-time anonymous `+1` counter on first local save and domain-only favicon lookups. Preserve the live site link near the top of `README.md`.
   - Leave `public/features.html` untouched (its FAQ already defers privacy details to `/privacy`).
   - The helper chooses the exact final phrasing within these factual bounds.

4. **Unit tests (`tests/unit/user-counter.test.ts`):**
   - Backend tests (following the `_handler` pattern in `tests/unit/backend-hygiene.test.ts`): verify `recordLocalUser` inserts `{ key: 'local_users', count: 1 }` when missing and increments existing `count` on repeat calls without storing any extra fields, and verify `getUserCounts` returns `{ localUsers, syncedUsers, totalUsers }` when `usageCounters` is empty and when populated alongside `userPreferences` rows.
   - Client and store tests: verify `shouldCountLocalUser` and `maybeCountLocalUser` skip `localhost`, `127.0.0.1`, missing hostname (Node environment), missing `VITE_CONVEX_URL`, sync mode, and already-counted browsers; verify flag-first sets `bb_local_counted = '1'` before the request settles so a rapid second call in the same tab does not fire twice; verify a rejected mutation clears `bb_local_counted` without throwing so a subsequent save retries; verify `localStorage` errors are swallowed safely; and add store-level tests verifying all three hooked paths (`saveData`, `batched`, and local `importBulk`) trigger `maybeCountLocalUser` on success, do not trigger when persistence fails, and that `seedLocalDefaults()` and `initializeData()` do not trigger it.

**Verification.** Run `npm run ci:app`, `npm run ci:browser`, and `npm run ci:extensions` locally; all three must pass with zero skips (confirming Playwright's browser network guard in `tests/fixtures/browser.ts` sees zero unexpected outbound requests during local-mode tests and `tests/unit/security-headers.test.ts` stays green). Inspect the `public/privacy.html` and `README.md` diffs to confirm every local-mode privacy statement matches actual code behavior.

## Final check

After `user-counter` merges to `main` and Vercel deploys production (running `npx convex deploy --yes && vite build` per `vercel.json`):

- Confirm the three GitHub Actions jobs (`App and backend`, `Browser tests`, `Extensions`) are green on the merged `main` commit and `https://www.brutebookmarks.com` loads normally.
- Confirm `https://www.brutebookmarks.com/privacy` renders the updated local-mode and Convex disclosures cleanly.
- Manual steps only Fred can perform after deploy:
  1. Run `stats:getUserCounts` in the Convex production dashboard (Functions → `stats:getUserCounts`, or `npx convex run --prod stats:getUserCounts`) and verify it returns `{ localUsers, syncedUsers, totalUsers }` with `syncedUsers` reflecting existing `userPreferences` rows.
  2. In a fresh production browser profile (or incognito window) **without** the Quick Save extension installed (pending extension saves auto-import right after "Use Locally"), open `https://www.brutebookmarks.com`, click **Use Locally**, and confirm `localUsers` has **not** incremented yet; then add or edit one bookmark and confirm `localUsers` increments by `1`, `localStorage.getItem('bb_local_counted') === '1'`, and a second edit does **not** increment again.
