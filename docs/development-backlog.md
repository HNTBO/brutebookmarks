# BruteBookmarks Development Backlog

This document preserves the forward-looking product and engineering ideas that were previously tracked in beads. It is now the durable project backlog for long-range BruteBookmarks development notes.

The original bead ids are kept only as historical anchors.

## Active Workstreams

### Durable Extension Auth

Original beads: `brute-bookmarks-xjkn`, `brute-bookmarks-d95d`, `brute-bookmarks-w6f6`, `brute-bookmarks-pgmz`, `brute-bookmarks-2ty2`

Durable auth has shipped for Chromium, with the website bridge as the fallback elsewhere: see `docs/extension-auth-arc.md`.

Specific remaining work:

- Test the website bridge fallback in Firefox.
- Add focused tests and manual verification scripts for token expiry, browser restart, sign-out propagation, reconnect flows, and at least one fallback path.
- Add enough observability to diagnose auth drift in production without exposing sensitive tokens.
- Run the browser-level rollout matrix for the published Clerk-enabled builds (both extension origins were added to production `allowed_origins` on November 6, 2026).
- Retrieve and track the New Tab developer public key if stable unpacked-build IDs are required.
- Decide whether to upgrade Clerk from Hobby to Pro to increase the production maximum session lifetime from the current 7 days (inactivity timeout is currently disabled).

### Icon Studio

Original bead: `brute-bookmarks-68q`

Plan an in-app icon editing feature so bookmarks look good on both light and dark themes without external tools.

Product idea:

- Users currently need to process icons manually in tools like Photoshop to make them work across themes.
- BruteBookmarks could offer simple icon cleanup controls directly in the app.
- This is a strong candidate for a Studio or premium tier because it solves a real personalization pain point.

Potential capabilities:

- Desaturate or recolor icons.
- Generate light-theme and dark-theme variants.
- Preview icons against both theme backgrounds.
- Save processed variants per bookmark.

### Editable Background

Explore editable background styling and better hover gradient behavior, especially in light mode.

Product idea:

- Let users adjust or choose the app background treatment.
- Improve the current hover gradient so it feels intentional and readable in light mode.
- Explore whether an overlay layer could make hover states work better across both dark and light themes.

Open design questions:

- Should the background be a simple theme setting, a premium personalization control, or part of a broader Studio feature?
- Should hover gradients adapt automatically from the accent color, or should users control them directly?
- Would a subtle overlay solve the light-mode contrast issue without adding visual clutter?

### Custom App Name

Original bead: `brute-bookmarks-a4x`

Top-tier personalization feature: allow users to rename BruteBookmarks to a custom app name.

Product positioning:

- Bundle with Icon Studio access.
- This belongs in the highest personalization/subscription tier.
- The value proposition is full branding of the user experience.

Dependency:

- Plan Icon Studio first, because custom naming likely belongs in the same premium personalization package.

## Completed Strategic Context

The beads archive also contained many closed implementation tasks. The useful completed themes were:

- Convex backend migration and real-time sync.
- Local-only versus sync-mode onboarding.
- Security hardening after audit findings.
- Chrome/Firefox extension foundation.
- Browser bookmark import through an extension bridge.
- Quick Save, including signed-out local Quick Save.
- New Tab and Quick Save package split.
- Durable extension auth on Chromium, and the New Tab Chrome Web Store release.
- Multi-tier favicon resolver (`convex/favicons.ts`).
- Mobile interaction phases, including long-press menus, tab carousel, and iOS safe areas.
- Pointer Events interaction overhaul.
- Undo/redo system.
- Accessibility improvements for focus, dialogs, labels, tab patterns, and keyboard interaction.
- Drag-and-drop reliability, tab grouping, and cross-tab group movement.
- Startup cache/watermark work to avoid blank sync startup.
- Performance work around rebuild debouncing, subscription lifecycle, localStorage writes, layout reads, and auto-scroll.

For detailed archaeology, use Git history around the original bead ids and the historical commits from February through May 2026.
