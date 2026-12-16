# BruteBookmarks product film

One 50-second film for the Quick Save and New Tab Chrome Web Store listings. The 1920 × 1080 master runs at 60 fps. All copy is on screen so the story also plays muted.

## Editorial timeline

| Seconds | What happens |
| --- | --- |
| 0–8 | The BruteBookmarks wordmark docks in the dashboard. Whole bookmarks curl and land in the regular skin. |
| 8–16 | Move a bookmark, group two categories, then switch tabs. |
| 16–32 | Change colors, adjust card size and page width, try wireframe mode, then hide and restore names. |
| 32–38 | Quick Save files the current page in Design without leaving the site. |
| 38–44 | New Tab opens the same dashboard. The saved card lands and the viewer sees the page reopen. |
| 44–50 | Privacy benefits, both extension names and brutebookmarks.com. |

## Rebuild

Use Node 22.23 or newer and desktop Chrome. Install the root dependencies with `npm ci` at the repository root first. From this directory run

```sh
npm ci
npm run assets
npm run check
npm run render
npm run poster
```

The two delivery files are `out/BruteBookmarks.mp4` and `out/BruteBookmarks.png`. Use `npm run dev` for Remotion Studio. Chromium uses ANGLE for Three.js. On a machine without a GPU, change the render command to use `--gl=swangle`.

## Edit

- `src/Film.tsx` contains the scene tracks and poster. The copy and timing live with each shot. The camera, stickers, cursor and wipes are driven by code.
- `capture.mjs` serves the actual app locally, opens fresh Chrome contexts with sample data, and captures the dashboard at 2× resolution. It uses Vite and Playwright from the root install. The site icons come from Gil Barbara’s SVG Logos via Iconify. Outfit is bundled via Fontsource. The three BruteBookmarks symbols come from the app and extension packages.
- `src/Orbit.tsx` animates the Three.js meshes into the measured card positions. The shader in `src/Stickers.ts` bends the card, icon and label as one sheet, then flattens it at landing. The backing and edge use dark shades of cyan. The soft reflection uses the camera position and a fixed light above the left of the scene.
- `src/Dashboard.tsx` moves the camera over real Chrome drag frames. The first three captions share a horizontal track so each new title pushes the previous one to the right. `drag-capture.mjs` uses the same pointer paths as the film and checks the insertion indicator, category target, grouping and tab change. Rebuild the captures after editing the paths.
- `src/Controls.tsx` magnifies the live size control with both button columns, shows wireframe mode and switches bookmark labels. `custom-capture.mjs` exercises those controls. Both capture and playback use `src/size-path.ts` for the controller gesture.
- `src/Extensions.tsx` draws a simplified Chrome window and the fictional Orbit Type page. `popup-capture.mjs` runs the real Quick Save picker and click handlers with sample categories and a simulated local save response. It checks the save message and captures the UI at 3× resolution. The matching dashboard is seeded separately with the saved bookmark.
- `src/Finish.tsx` contains the animated theme swatches, privacy claims and end card. The pointer and swatches illustrate the actions over the captured app states.
- `score.mjs` synthesizes the music and interaction sounds at 120 BPM. Run `node score.mjs` to rebuild only the 48 kHz stereo mix.

Generated inputs and exports stay out of Git. The capture uses no personal bookmarks, sign-in or live site requests.
