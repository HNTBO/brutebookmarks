---
plan: seo-discoverability
repo: HNTBO/brutebookmarks
target_branch: main
branch_prefix: feat/seo-discoverability-
baseline: cab443361bf89d836eded5f3fae7cf3b6a251012
created: 2026-12-21
status: active
---

# Make BruteBookmarks discoverable on search engines

## Goal

BruteBookmarks is a client-rendered single-page app whose homepage currently serves `<div id="app"></div>` and greets first-time visitors and crawlers with only the Welcome Gate. It has a brand-only `<title>` (`BruteBookmarks`), no canonical link, no `robots.txt` or `sitemap.xml`, no structured data, and no crawlable feature showcase page. At the baseline (`cab443361bf89d836eded5f3fae7cf3b6a251012`), the site already ships `public/social-card.png` (`1200×630`) with `og:image` and `twitter:card="summary_large_image"` tags, a static `public/privacy.html` rewritten from `/privacy` in `vercel.json`, and an offline app-shell service worker (`public/sw.js`) that passes non-`/` navigations through online.

Fred requested an educational, simplicity-first SEO plan on 2026-12-21, prioritizing execution efficiency over overengineering. Once the single stage below merges and Fred completes the post-deploy ops checklist, search engines and AI crawlers can discover, index, and accurately describe BruteBookmarks across `/`, `/features`, and `/privacy`, while returning users keep opening their bookmark dashboard directly at `/`.

Deliberately left out of this plan:
- Moving the app off `/` to `/app` or introducing SSR or a static-site framework.
- Adding a second static page (`/extensions`) before Google Search Console shows demand — extensions live as a section inside `/features`.
- Adding a redundant `seo-metadata.test.ts` test that mirrors static HTML strings.
- Adding `FAQPage` JSON-LD schema or hand-maintained `lastmod` dates in `sitemap.xml`.
- Adding user-counting or analytics (kept separate so any change to `public/privacy.html`'s "nothing is transmitted" promise is decided independently).
- Updating Chrome Web Store extension manifest titles/summaries (`newtab/wxt.config.ts` and `quicksave/wxt.config.ts`), which is deferred to the next scheduled extension release because Chrome Web Store reads both from `manifest.json`.

## Fred's decisions

Decided by Fred on 2026-12-21. Priority stated by Fred: simplicity and execution efficiency first, no overengineering.

1. **Canonical URL:** Keep `https://www.brutebookmarks.com` as the canonical domain (preserving existing local-mode `localStorage`, PWA installs, and service-worker caches on `www.`) and switch Vercel's `brutebookmarks.com` to `www.brutebookmarks.com` redirect from `307` to `308`.
2. **Homepage `<title>` and `og:title`:** Use `BruteBookmarks: A Visual Bookmark Dashboard & Speed Dial` (colon with `A`, no em dash).
3. **Welcome Gate link row:** Add a subtle `Features · Privacy` link row below the two mode buttons in `#welcome-gate` (and keep user-counting out of this SEO change so privacy claims stay untouched).
4. **Hero visual on `/features`:** Embed a web-optimized silent MP4 of Fred's approved v9 picture-only cut (`public/media/brutebookmarks-demo.mp4`) using `<video poster="/social-card.png" muted loop playsinline autoplay controls preload="metadata">`, keeping it a one-file swap once audio is finalized.
5. **Browser extension links:** Keep `https://chromewebstore.google.com/search/brutebookmarks` on `/features` for now and swap in direct Chrome Web Store and Firefox Add-ons item URLs once ready.

## Stages

One Wave 1 stage delivers all repository changes in a single reviewable pull request. No multi-wave split is needed because the metadata, static showcase page, internal links, and test selector update are small, tightly coupled, and keep `main` working as one atomic change.

### `seo-site`: Crawlability, metadata, `/features` showcase page, and internal links

- Wave: 1
- Depends on: none
- Files: `index.html`, `public/privacy.html`, `public/robots.txt`, `public/sitemap.xml`, `public/features.html`, `public/media/brutebookmarks-demo.mp4`, `vercel.json`, `src/app.ts`, `src/styles/main.css`, `tests/security-check.spec.ts`, `README.md`, `docs/chrome-web-store-hybrid-new-tab-listing.md`

**Brief.** After this stage merges, `/` exposes descriptive metadata, canonical URL, Schema.org `WebApplication` JSON-LD, and a `<noscript>` fallback; `/robots.txt`, `/sitemap.xml`, and `/features` are served cleanly; `/privacy` has a canonical link and meta description; and `#welcome-gate` and `<footer>` link to `/features` and `/privacy`.

Make these concrete changes:

1. **Homepage metadata, JSON-LD, and `<noscript>` (`index.html`):**
   - Set `<title>` and `og:title` to `BruteBookmarks: A Visual Bookmark Dashboard & Speed Dial` (decision 2).
   - Set `<meta name="description">` and `og:description` to `A brutalist, privacy-first visual bookmark manager and new-tab speed dial. Works locally with no account, or syncs in real time across devices.`
   - Set `og:url` to `https://www.brutebookmarks.com/` and add `<link rel="canonical" href="https://www.brutebookmarks.com/">` (decision 1).
   - Keep the existing `public/social-card.png` `og:image*` and `twitter:*` tags intact (X/Twitter falls back to `og:title` and `og:description`).
   - Add a `<script type="application/ld+json">` block for Schema.org `WebApplication` with `name` (`BruteBookmarks`), `url` (`https://www.brutebookmarks.com/`), `applicationCategory` (`BrowserApplication`), `operatingSystem` (`Any`), `description`, `image` (`https://www.brutebookmarks.com/social-card.png`), `isAccessibleForFree` (`true`), `offers` (`@type: "Offer"`, `price: "0"`, `priceCurrency: "USD"`), and `sameAs` (`["https://github.com/HNTBO/brutebookmarks"]`).
   - Right after `<div id="app"></div>` inside `<body>`, add a `<noscript>` block containing an `<h1>BruteBookmarks</h1>`, two plain sentences explaining the local-first visual bookmark dashboard with optional real-time sync and Chrome/Firefox extensions, and plain links to `/features` and `/privacy`. This gives non-JS crawlers immediate text and internal links without rendering for JS-enabled users.
   - Leave the `<meta http-equiv="Content-Security-Policy">` tag and Clerk preload tags untouched (`tests/unit/security-headers.test.ts` asserts parity between `index.html` and `vercel.json`).

2. **Playwright inline-script check (`tests/security-check.spec.ts`):**
   - In `test('no inline script blocks', ...)` (currently querying `document.querySelectorAll('script:not([src])')`), narrow the selector by one clause to `script:not([src]):not([type="application/ld+json"])` so executable inline scripts remain blocked while inert JSON-LD data is allowed.

3. **Crawl files and `/privacy` metadata (`public/robots.txt`, `public/sitemap.xml`, `public/privacy.html`):**
   - Create `public/robots.txt` allowing all crawlers (`User-agent: *`, `Allow: /`) and pointing to `Sitemap: https://www.brutebookmarks.com/sitemap.xml`.
   - Create a valid `public/sitemap.xml` listing `https://www.brutebookmarks.com/`, `https://www.brutebookmarks.com/features`, and `https://www.brutebookmarks.com/privacy` (no `<lastmod>` tags).
   - In `public/privacy.html`, add `<link rel="canonical" href="https://www.brutebookmarks.com/privacy">` and `<meta name="description" content="BruteBookmarks privacy policy: no ads, no tracking, no data selling. Use locally in your browser or sync over an encrypted connection.">`. Leave the policy body text untouched.

4. **Static showcase page (`public/features.html`, `public/media/brutebookmarks-demo.mp4`, `vercel.json`):**
   - Add `{ "source": "/features", "destination": "/features.html" }` to `rewrites` in `vercel.json`. Leave `headers`, `buildCommand`, `git`, and `public/sw.js` untouched.
   - Transcode Fred's approved silent v9 picture-only cut into `public/media/brutebookmarks-demo.mp4` using FFmpeg (`H.264` `yuv420p`, `1280×720`, `-an` to strip audio, `-movflags +faststart`, target size at or under 4 MB). Note that the motion render output folder is gitignored and not committed on `origin/main`; if the source cut is not available in the helper's checkout, stop and ask Fred to supply it rather than inventing placeholder footage or silently omitting the video.
   - Build `public/features.html` as a zero-JavaScript, mobile-responsive static page with inline `<style>` matching `public/privacy.html`'s dark brutalist palette (`Outfit` font, `#0e0e0e` background, `#0AEBFB` accent).
   - Give `public/features.html` `<title>Features — BruteBookmarks Visual Bookmark Manager</title>`, a concise `<meta name="description">`, `<link rel="canonical" href="https://www.brutebookmarks.com/features">`, and `og:*` / `twitter:*` tags reusing `https://www.brutebookmarks.com/social-card.png`.
   - Structure `public/features.html` with:
     - Hero: `<h1>`, short tagline, primary CTA (`Open BruteBookmarks` linking to `/`), and `<video src="/media/brutebookmarks-demo.mp4" poster="/social-card.png" width="1280" height="720" muted loop playsinline autoplay controls preload="metadata">` (explicit dimensions prevent layout shift; same-origin media is already allowed by `default-src 'self'`).
     - Core features (`<h2>` sections) adapted from `README.md` and `src/components/modals/settings-modal.ts`: visual speed dial, categories and tab groups, drag and drop, dark/light/wireframe customization, smart icons (favicons, Wikimedia, emoji, Lucide, uploads), local-first vs. real-time sync, import/export, and open source (MIT).
     - Browser Extensions section covering **BruteBookmarks Quick Save** and **BruteBookmarks New Tab**, plain permission explanations, and a link to `https://chromewebstore.google.com/search/brutebookmarks` (decision 5).
     - Plain HTML FAQ (4–5 concise questions, no `FAQPage` JSON-LD) and footer links back to `/`, `/privacy`, and `https://github.com/HNTBO/brutebookmarks`.
   - The helper chooses the exact section layout, spacing, and FAQ phrasing within these requirements.

5. **Internal links (`src/app.ts`, `src/styles/main.css`):**
   - In `renderApp()` (`src/app.ts`), add a subtle `Features · Privacy` link row inside `#welcome-gate` directly below `.welcome-gate-options` (decision 3), using same-tab `<a href="/features">` and `<a href="/privacy">` links. Keep `showWelcomeGate()` in `src/components/welcome-gate.ts` focusing `#gate-local-btn` first (`focus-trap.ts` already supports `a[href]`).
   - In `src/styles/main.css`, keep `.welcome-gate` vertically scrollable without clipping the top on short landscape viewports by adding `overflow-y: auto` together with safe vertical centering (for example `margin-block: auto` on `.welcome-gate-content` with `align-items: flex-start`, or `align-items: safe center`), and style the Welcome Gate link row cleanly in the existing theme variables.
   - In `renderApp()` (`src/app.ts`), add subtle same-tab `Features` (`/features`) and `Privacy` (`/privacy`) links in `<footer>`. Keeping them same-tab (no `target="_blank"`) preserves the `footer a[target="_blank"]` check in `tests/security-check.spec.ts`.

6. **Selective documentation URL alignment (`README.md`, `docs/chrome-web-store-hybrid-new-tab-listing.md`):**
   - Update the live site link in `README.md` (line 5) and the `Learn more` / `Privacy policy` links in `docs/chrome-web-store-hybrid-new-tab-listing.md` (lines 46 and 48) to `https://www.brutebookmarks.com` and `https://www.brutebookmarks.com/privacy`.
   - Leave line 86 of `docs/chrome-web-store-hybrid-new-tab-listing.md` (`https://brutebookmarks.com/*` host permission justification) and both extensions' `.env.production` files untouched so `scripts/ci/extensions.mjs` stays accurate and green.

**Verification.** Run `npm run ci:app`, `npm run ci:browser`, and `npm run ci:extensions` locally; all three must pass with zero skips. Inspect `public/media/brutebookmarks-demo.mp4` with `ffprobe` to verify H.264 `yuv420p`, `1280×720`, zero audio streams, `+faststart` moov atom at front, and file size ≤ 4 MB. Validate the JSON-LD script from `/` against `https://validator.schema.org/` (zero errors). Because `vercel.json` disables automatic Vercel preview builds on non-`main` branches, run `npm run preview` and attach desktop and mobile screenshots to the pull request for Fred to approve visually before merge: before-and-after captures of `#welcome-gate` (including a short landscape mobile viewport confirming the top and bottom remain reachable) and after-only captures of the new showcase page (opened at `/features.html` in Vite preview, since Vite does not apply Vercel rewrites).

## Final check

After `seo-site` merges to `main` and Vercel deploys production:

- Fetch `https://www.brutebookmarks.com/`, `/features`, `/privacy`, `/robots.txt`, and `/sitemap.xml` and confirm HTTP 200, expected `<title>`, canonical links, JSON-LD, `<noscript>`, and playable demo video on `/features`.
- Confirm returning local-mode users on `https://www.brutebookmarks.com/` still land directly on their bookmarks with no regression, and first-time visitors see the updated Welcome Gate without clipping on desktop or mobile.
- Confirm the three GitHub Actions jobs (`App and backend`, `Browser tests`, `Extensions`) are green on the merged `main` commit.
- Manual steps only Fred can perform after deploy:
  1. **Vercel Domains:** Change the `brutebookmarks.com` → `www.brutebookmarks.com` redirect from `307 Temporary` to `308 Permanent` and verify with `curl -I https://brutebookmarks.com`.
  2. **Google Search Console:** Verify `brutebookmarks.com` as a Domain property via one DNS TXT record (no client-side scripts), submit `https://www.brutebookmarks.com/sitemap.xml`, and request indexing for `/`, `/features`, and `/privacy`.
  3. **Bing Webmaster Tools:** Import the verified property directly from Google Search Console.
  4. **GitHub repository metadata:** Set the repository Homepage URL to `https://www.brutebookmarks.com` and add topics (`bookmarks`, `bookmark-manager`, `speed-dial`, `new-tab`, `brutalist`, `local-first`, `privacy`, `chrome-extension`, `firefox-extension`).
  5. **Initial backlinks:** Add BruteBookmarks to AlternativeTo.net and share organically pointing to `https://www.brutebookmarks.com` or `https://www.brutebookmarks.com/features`.
  6. **Next extension release (separate, deferred):** Fold descriptive Chrome Web Store manifest `name` / `short_name` updates into `newtab/wxt.config.ts` and `quicksave/wxt.config.ts` (and mirror in `copy/` and `docs/`) when publishing the next extension version.
