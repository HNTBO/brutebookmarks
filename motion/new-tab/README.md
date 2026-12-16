# BruteBookmarks New Tab trailer

A 38-second Chrome Web Store video at 1920 × 1080, 60 fps. All copy is on screen so the story also plays muted. The regular skin is primary. A short wireframe demonstration runs from 27 to 30 seconds.

## Rebuild

Use Node 22.23 or newer and desktop Chrome. Install the root dependencies with `npm ci` at the repository root first. From this directory run

```sh
npm ci
npm run assets
npm run check
npm run render
npm run poster
```

The two delivery files are `out/BruteBookmarks-New-Tab.mp4` and `out/BruteBookmarks-New-Tab.png`. Use `npm run dev` for Remotion Studio. Chromium uses ANGLE for Three.js. If the machine has no GPU, use `--gl=swangle` instead in the render command.

## Edit

- `src/Film.tsx` contains the scene tracks and poster. The copy and timing live with the individual shots. The camera, stickers, cursor and wipes are driven by code.
- `capture.mjs` serves the actual app locally, opens a fresh Chrome context with sample data, and captures the dashboard at 2× resolution. The controller sequence uses 1600 × 940 captures. It uses Vite and Playwright from the root install. The site icons come from Gil Barbara’s SVG Logos via Iconify. Outfit is bundled via Fontsource. The plus comes from the New Tab extension.
- `src/Orbit.tsx` renders the keycaps and the extruded plus, and animates the stickers into the measured card positions. The shader in `src/Stickers.ts` curls the free edge of each icon around a cylinder, then flattens it at landing.
- `src/Dashboard.tsx` moves the camera over real Chrome drag frames. `drag-capture.mjs` uses the same pointer paths as the film and checks the insertion indicator, category target, grouping and tab change. Rebuild the captures after editing the paths.
- `src/Controls.tsx` magnifies the live size control, shows wireframe mode and switches bookmark labels. `custom-capture.mjs` exercises those controls. Both capture and playback use `src/size-path.ts` for the controller gesture.
- `src/Finish.tsx` contains the animated theme swatches, privacy claims and end card. The pointer and swatches illustrate the actions. They are motion graphics over the captured app states.
- `score.mjs` synthesizes the music and interaction sounds at 120 BPM. Run `node score.mjs` to rebuild only the 48 kHz stereo mix.

Generated inputs and exports stay out of Git. The capture uses no personal bookmarks, sign-in or live site requests.
