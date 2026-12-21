---
plan: user-counting
repo: HNTBO/brutebookmarks
target_branch: main
branch_prefix: feat/user-counting-
baseline: 940ae650386a281efb86516070449e882f9834c8
created: 2026-12-21
status: active
---

# Count BruteBookmarks users without tracking

## Goal

Fred wants to know how many people use BruteBookmarks — split between local-mode and signed-in synced users — without introducing cookies, IP logging, user identifiers, or third-party analytics scripts. At the baseline (`940ae650386a281efb86516070449e882f9834c8`), signed-in users already have rows in Convex `userPreferences` (and `showWelcomeGate()` already queries Convex for founding-member stats via `src/data/founding-stats.ts`), while local-mode users are completely uncounted and `public/privacy.html` states that nothing is transmitted in local mode.

Once the single stage below merges and deploys to production, Fred can run a private Convex internal query (`stats:getUserCounts`) to see cumulative `localUsers`, `syncedUsers`, and `totalUsers`, while `public/privacy.html` and `README.md` transparently disclose the single anonymous `+1` counter sent on a browser's first local save.

Deliberately left out of this plan:
- IP-based deduplication, cookies, user IDs, fingerprinting, or third-party analytics scripts (Vercel Web Analytics, Plausible, Google Analytics).
- Ongoing daily or monthly active-user heartbeats (DAU/MAU) in local mode.
- Publicly displaying total user counts on the Welcome Gate or `/features`.
- An in-app opt-out toggle.
- Any telemetry inside the `newtab/` or `quicksave/` browser extensions (Chrome Web Store and Firefox Add-ons dashboards already report extension weekly active users).

## Fred's decisions

Decided by Fred on 2026-12-21.

1. **Local-mode counting trigger and dedupe:** Use a `localStorage` boolean flag (`bb_local_counted`) on production hosts only (`www.brutebookmarks.com` and `brutebookmarks.com`), triggered once on the user's first real local save (zero IP, zero cookies, filters bots and casual Welcome Gate clicks), paired with a transparent one-line update to `public/privacy.html`.
2. **Metrics scope:** Cumulative totals split by mode (local-mode users + synced accounts, plus combined total) — no ongoing local pings or active-user buckets.
3. **Visibility:** Private to Fred only via the Convex dashboard / internal query — zero public UI counter or Welcome Gate clutter.
4. **Opt-out UI:** No extra toggle; keep the implementation maximally simple and state the anonymous `+1` plainly in `public/privacy.html`.

## Stages

One Wave 1 stage delivers the Convex counter, client hook, privacy disclosure updates, and unit tests in a single small pull request. Note: `docs/plans/seo-discoverability/plan.md` (`seo-site`) also edits `public/privacy.html` (`<head>` only) and `README.md` (line 5 only); if `seo-site` is in flight, run `user-counter` after it merges or preserve its edits cleanly.

### `user-counter`: Anonymous local-save counter, private Convex totals query, and privacy disclosure

- Wave: 1
- Depends on: none
- Files: `convex/schema.ts`, `convex/stats.ts`, `convex/_generated/**`, `src/data/local-usage-counter.ts`, `src/data/store.ts`, `public/privacy.html`, `README.md`, `tests/unit/user-counter.test.ts`

**Brief.** After this stage merges, Convex stores a single-row cumulative counter for local-mode users, exposes a private `internalQuery` returning `{ localUsers, syncedUsers, totalUsers }`, fires one anonymous `+1` mutation on a browser's first real local save in production, and updates `public/privacy.html` and `README.md` to match.

Make these concrete changes:

1. **Convex counter table and functions (`convex/schema.ts`, `convex/stats.ts`, `convex/_generated/**`):**
   - Add a `usageCounters` table to `convex/schema.ts`:
     - Fields: `key: v.string()`, `count: v.float64()`, `updatedAt: v.float64()`.
     - Index: `.index('by_key', ['key'])`.
   - Create `convex/stats.ts` exporting:
     - `recordLocalUser`: a public `mutation` with empty `args: {}` that queries `usageCounters` via `.withIndex('by_key', (q) => q.eq('key', 'local_users')).first()`, patches `count: existing.count + 1` and `updatedAt: Date.now()` when present, or inserts `{ key: 'local_users', count: 1, updatedAt: Date.now() }` when absent. Store no user ID, IP, referrer, or bookmark metadata.
     - `getUserCounts`: a private `internalQuery` (not a public `query`, so browsers cannot invoke it — decision 3) that reads the `'local_users'` row (`0` if missing), counts existing rows in `userPreferences` (e.g. iterating `for await (const _ of ctx.db.query('userPreferences'))` so all pre-existing synced accounts are included), and returns `{ localUsers, syncedUsers, totalUsers: localUsers + syncedUsers }` (decision 2).
   - Keep `convex/_generated/**` in sync (adding `stats` to `convex/_generated/api.d.ts` via `npx convex codegen` or matching generated declarations) so `npm run ci:app` passes from a clean checkout without Convex deploy credentials.
   - Leave `convex/preferences.ts` and `getFoundingMemberStats` untouched.

2. **Client-side one-time local save counter (`src/data/local-usage-counter.ts`, `src/data/store.ts`):**
   - Create `src/data/local-usage-counter.ts` with a pure `shouldCountLocalUser(...)` predicate and an async `maybeCountLocalUser()` trigger using `localStorage` key `bb_local_counted` (`'1'` once recorded) (decision 1):
     - Fire only when all of these hold: `import.meta.env.PROD` is true, `window.location.hostname` is `'www.brutebookmarks.com'` or `'brutebookmarks.com'`, `import.meta.env.VITE_CONVEX_URL` is non-empty, `getAppMode() === 'local'`, and `localStorage.getItem('bb_local_counted') !== '1'`. Because `vite` dev, `vite preview` on `localhost`/`127.0.0.1`, and Playwright E2E tests do not satisfy this guard, local development and CI tests emit zero outbound requests.
     - Keep an in-memory `_inFlight` boolean so rapid back-to-back local saves before the mutation settles cannot fire duplicate increments.
     - Call `new ConvexHttpClient(url).mutation(api.stats.recordLocalUser, {})` (matching `src/data/founding-stats.ts`; `connect-src` already permits `https://*.convex.cloud`, so no CSP changes are needed).
     - Write `localStorage.setItem('bb_local_counted', '1')` only after the mutation resolves (and reset `_inFlight` in `finally`). Catch and swallow network or storage errors silently so offline local mode never throws or blocks.
   - Do **not** add `bb_local_counted` to `LOCAL_LIBRARY_STORAGE_KEYS` or clear it during `eraseAllData()`, so erasing bookmarks on an already-counted browser profile does not double-count it.
   - In `src/data/store.ts`, invoke `void maybeCountLocalUser()` after a successful local persistence in:
     - `saveData()` (`src/data/store.ts:681`), except when called from `eraseAllData()` (`src/data/store.ts:1930`) — e.g. accept an optional parameter `{ countLocalUser?: boolean }` defaulting to `true` and pass `{ countLocalUser: false }` in `eraseAllData()`.
     - `batched()` (`src/data/store.ts:889`), right after `persistLibrary(_categories)` completes for local bulk edits.
   - Do **not** call `maybeCountLocalUser()` from `seedLocalDefaults()`, `initializeData()`, `restoreLocalLibrary()`, or `showWelcomeGate()`, so browsing default bookmarks or testing the Welcome Gate never increments the counter.
   - Leave `index.html`, `vercel.json`, `public/sw.js`, `src/components/welcome-gate.ts`, `newtab/`, and `quicksave/` untouched (decisions 3 and 4).

3. **Privacy disclosure updates (`public/privacy.html`, `README.md`):**
   - In `public/privacy.html` (under `When used locally (no account):`, line 90), replace `Nothing is transmitted. Your data stays on your device.` with a plain, accurate bullet stating that your bookmarks and preferences stay on your device, and on your first local save the app sends one anonymous counter increment (`+1`) to Convex with no cookies, IP address, user ID, or bookmark data so total users can be counted. Update the `Last updated:` line to the implementation month and year. Preserve any `<head>` SEO tags in `public/privacy.html`.
   - In `README.md` (line 16 under `## Why BruteBookmarks`), update `When used locally, nothing leaves your browser.` so it accurately matches `public/privacy.html` (for example: `When used locally, your bookmarks and preferences stay in your browser — only a single anonymous +1 counter fires on your first local save.`). Preserve the live site link on line 5.
   - The helper chooses the exact final wording within these factual bounds.

4. **Unit tests (`tests/unit/user-counter.test.ts`):**
   - Backend tests (following the `_handler` pattern in `tests/unit/backend-hygiene.test.ts`): verify `recordLocalUser` creates `count: 1` when missing and increments existing `count` without storing personal fields, and `getUserCounts` returns `{ localUsers, syncedUsers, totalUsers }` for both empty and populated tables.
   - Client tests: verify `shouldCountLocalUser` and `maybeCountLocalUser` skip non-production builds, non-production hostnames (`localhost`, `127.0.0.1`, preview hosts), sync mode, and already-counted browsers; deduplicate concurrent calls while in flight; set `bb_local_counted = '1'` only after a resolved mutation; retry on a subsequent save after a rejected mutation without throwing; and verify `eraseAllData()` neither triggers counting nor clears `bb_local_counted`.

**Verification.** Run `npm run ci:app`, `npm run ci:browser`, and `npm run ci:extensions` locally; all three must pass with zero skips (confirming Playwright's browser network guard in `tests/browser-network-guard.spec.ts` sees no unexpected outbound requests in local mode and `tests/unit/security-headers.test.ts` stays green). Inspect the `public/privacy.html` and `README.md` diff to confirm every local-mode privacy statement matches the code.

## Final check

After `user-counter` merges to `main` and Vercel deploys production (running `npx convex deploy --yes && vite build` per `vercel.json`):

- Confirm the three GitHub Actions jobs (`App and backend`, `Browser tests`, `Extensions`) are green on the merged `main` commit and `https://www.brutebookmarks.com` loads normally.
- Confirm `https://www.brutebookmarks.com/privacy` renders the updated local-mode disclosure cleanly.
- Manual steps only Fred can perform after deploy:
  1. Run `stats:getUserCounts` in the Convex production dashboard (Functions → `stats:getUserCounts`, or `npx convex run --prod stats:getUserCounts`) and verify it returns `{ localUsers, syncedUsers, totalUsers }` with `syncedUsers` reflecting existing `userPreferences` rows.
  2. In a fresh production browser profile (or incognito window), open `https://www.brutebookmarks.com`, click **Use Locally**, and confirm `localUsers` has **not** incremented yet; then add or edit one bookmark and confirm `localUsers` increments by `1`, `localStorage.getItem('bb_local_counted') === '1'`, and a second edit does **not** increment again.
