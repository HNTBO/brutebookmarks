# BruteBookmarks product film

“Your home screen for the web.” One 50-second film for the Quick Save and New Tab Chrome Web Store listings. Both the 1920 × 1080 review cut and the 3840 × 2160 master run at 60 fps in Rec. 709. All copy is on screen so the story also plays muted.

## Approved cut

**Brutebookmark Global Promo 01** was approved on 21 December 2026 for Quick Save and New Tab. Use **V9, Lawn version 7** in the private BruteBookmarks folder for the 4K master. Lawn version 6 is the 1080p review copy. Both use “Everything Greener” by Daniel Fridell and Sven Lindvall, with “Fast, Clothy” on both drag gestures.

Team members can retrieve the private dashboard link with the Lawn CLI.

```sh
lawn search "Brutebookmark Global Promo 01" --team hntbo
```

The approved master is `Brutebookmark Global Promo 01 - 4K.mp4` (3840 × 2160, 60 fps, 50 seconds). Its SHA-256 is `33a74e96d462ebfae565e1c74a90e9b9bdd197f8874172bd305136e06179447b`.

The licensed audio and private link stay outside Git. The rebuild instructions below generate the earlier V8 soundtrack. To recover the approved master, use the original file from Lawn version 7.

## Cream revision

V17 (Lawn version 15, `BruteBookmarks-v17-4K.mp4`) removes the background pulses during the bookmark lift and logo morph. Revert `dbe44ca` to restore just those two cues. Audio and timing match V16.

V16 (Lawn version 14, `BruteBookmarks-v16-4K.mp4`) holds Quick Save at 821 composition pixels after its quick entrance. The wireframe, card names and privacy pulses can be restored independently of the popup by reverting `7c484c3`. Audio and timing match V15.

V15 (Lawn version 13, `BruteBookmarks-v15-4K.mp4`) applies lighter grain to all moving gradients. The toolbar exits with the first dashboard caption, and the pointer stays white while pressed. Audio and timing match V14.

V14 (Lawn version 12, `BruteBookmarks-v14-4K.mp4`) softens the opening background and removes its three-second pulse. Fine stationary grain sits behind the opening artwork to reduce banding. The V13 audio is unchanged.

V13 (Lawn version 11, `BruteBookmarks-v13-4K.mp4`) corrects the duplicate cursor entry in the V11 and V12 exports. The cursor moves directly to blue once. For partial renders, start at frame 750 or earlier to include the full cursor entrance. Starting at the keyframe at 1000 leaves the earlier movement in the film.

V12 (Lawn version 10) uses Cornflower (`#93afe2`) for the Orbit Type page and favicon. The icon carries through the sticker morph into the saved bookmark. The 4K review file `BruteBookmarks-v12-4K.mp4` keeps the V11 timing and audio.

V11 (Lawn version 9) skips the redundant first click on cream. The cursor goes straight to the blue swatch at 18 seconds. The private V11 mix removes the matching 17-second click from the foley before mastering. Use the V11 audio for this revision.

V10 is available for review as Lawn version 8. The 4K file is `BruteBookmarks-v10-4K.mp4` (SHA-256 `17271630771b7ad5012339386e0178bfc6e6e8025f044ecf42e7ecd1e4b1d4a5`).

V10 uses Cream (`#eee3c4`) on ink for dark mode. The shared `palette.json` value drives the Remotion graphics, Three.js sticker trace and phone wallpaper, Chrome captures, Quick Save popup and extension marks. The other customization swatches keep their own palettes.

For the V10 soundtrack, keep the approved V9 master in `out/` and run the following after `npm run master`. This copies the rendered picture and the original licensed audio without re-encoding either stream.

```sh
ffmpeg -i out/BruteBookmarks-4K.mp4 -i "out/Brutebookmark Global Promo 01 - 4K.mp4" -map 0:v:0 -map 1:a:0 -c copy -movflags +faststart out/BruteBookmarks-v10-4K.mp4
```

## Editorial timeline

| Seconds | What happens |
| --- | --- |
| 0–8 | A phone pivots around its center and disappears. Its 16 app icons peel away, join eight more in a counterclockwise orbit and land on the regular dashboard. The cream title strip becomes the toolbar. Frames draw around the icons and names type in. |
| 8–16 | Move a bookmark, group two categories, then switch tabs. |
| 16–32 | Change colors, adjust card size and page width, try wireframe mode, then hide and restore names. |
| 32–38 | Quick Save files the current page in Design without leaving the site. |
| 38–44 | The artwork on the saved page becomes the bookmark in New Tab. Clicking the bookmark opens the page again. |
| 44–50 | The last privacy claim folds into the BruteBookmarks symbol. The tagline, both extension names and brutebookmarks.com hold through the end. |

## Rebuild

Use Node 22.23 or newer and desktop Chrome. Install the root dependencies with `npm ci` at the repository root first. From this directory run

```sh
npm ci
npm run assets
npm run check
npm run render
npm run poster
```

The review cut and thumbnail are `out/BruteBookmarks.mp4` and `out/BruteBookmarks.png`. Run `npm run master` for `out/BruteBookmarks-4K.mp4`. The master renders type and Three.js meshes directly at twice the resolution in each direction. Run `npm run assets` again after switching between edits to regenerate their matching browser captures and soundtrack. Use `npm run dev` for Remotion Studio. Chromium uses ANGLE for Three.js. On a machine without a GPU, change the render command to use `--gl=swangle`.

## Edit

- `src/Film.tsx` contains the scene tracks and poster. The copy and timing live with each shot. The `cuts` table sets the first frame, beat and last frame of each transition. `src/Glass.tsx` slides solid cream and ink bands across the two live shots. Refractive strips at each edge displace each color channel slightly. Fast moves use a short virtual shutter during export. Studio shows the center frame for faster scrubbing. The thumbnail leaves space for a play button.
- `capture.mjs` serves the actual app locally, opens fresh Chrome contexts with sample data, and captures the dashboard at 3× to 5× resolution. For the tight shots, `src/detail-crops.ts` keeps the 7× tab and 10× bookmark crops in the same coordinates as the full dashboard. It uses Vite and Playwright from the root install. The site icons come from Gil Barbara’s SVG Logos via Iconify. Outfit is bundled via Fontsource. The three BruteBookmarks symbols come from the app and extension packages.
- `src/Phone.ts` builds the handset, wallpaper and home screen. `capture.mjs` writes `public/phone.json` from the same sample data as the web dashboard. Keep the 16 app IDs in display order, with the dock last.
- `src/Orbit.tsx` animates the Three.js meshes into the measured card positions. `src/flight.ts` defines the departure of each icon and how it joins and leaves the orbit. Each app takes its initial position and orientation from the handset at the instant of release. The shader in `src/Stickers.ts` bends the rounded icons, fades their white backing and draws each card after its icon lands. The type-on uses letter widths and the captured label pixels. The saved bookmark uses the same shader with a slower trace. The backing and edge use muted shades of warm brown. The soft reflection uses the camera position and a fixed light above the left of the scene.
- `src/Dashboard.tsx` moves the camera over real Chrome drag frames. Set `continuousDrift` to `false` to disable the slow camera movement between gestures while retaining the longer easing. The first three captions share a horizontal track so each new title pushes the previous one to the right. `drag-capture.mjs` uses the same pointer paths as the film and checks the insertion indicator, category target, grouping and tab change. Rebuild the captures after editing the paths.
- `src/Customize.tsx` centers each color change on the selected swatch, revealing the next captured theme.
- `src/Controls.tsx` magnifies the live size control with both button columns, shows wireframe mode and switches bookmark labels. `custom-capture.mjs` exercises those controls. It checks the six layouts in `src/size-path.ts` against the real Chrome grid. `src/ResizePlate.tsx` draws the captured artwork at interpolated positions between those layouts every frame, smoothing the jumps when the app changes its column count.
- `src/Extensions.tsx` draws a simplified Chrome window. `src/OrbitType.tsx` supplies the fictional page and a shared camera move for the browser capture and 3D sticker. `popup-capture.mjs` runs the real Quick Save picker and click handlers with sample categories and a simulated local save response. It checks the save message and captures the UI at 6× resolution. The matching dashboard is seeded separately with the saved bookmark.
- `src/Finish.tsx` morphs the cream strip into the brand symbol before the sticker burst and end card.
- `score.mjs` arranges the 90 BPM cue “Grain” and builds the interaction sounds. The main groove spans three bars every eight seconds. Only the five color swatches have a pitched UI sound. The resize drag is silent between press and release.

## Audio

Run `node score.mjs` for the stereo mix in `public/score.wav`. Add `--stems` to also write `out/music.wav` and `out/foley.wav`. All three are 50 seconds of 24-bit PCM at 48 kHz starting on frame zero. The stems share the master gain, so play them together at unity without normalization to reproduce the mix.

On the first build, `recordings.mjs` downloads individual upright piano, contrabass and percussion takes from a pinned [VSCO 2 Community Edition revision](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e) by Versilian Studios and contributors ([CC0 1.0](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/LICENSE)). It caches them under `out/vsco-*/` for offline rebuilds. The arrangement, supplemental bass and drum synthesis, mouse clicks, color gestures, air and paper sounds are generated in this project.

Generated inputs and exports stay out of Git. The capture uses no personal bookmarks, sign-in or live site requests.
