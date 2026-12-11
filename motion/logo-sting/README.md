# BruteBookmarks logo sting

A five-second, silent Remotion composition at 1920 × 1080 and 30 fps. From this directory:

```sh
npm ci
npm run dev
```

`npm run render` writes `out/BruteBookmarks-LogoSting.mp4`. Run `npm run lint` for ESLint and TypeScript.

The first 50 frames build the stacked mark. The B's outer edge and counters draw at different speeds, the T lands as one shape, and the E's three arms extend on separate beats. The first O jumps into the second O's opening arc. The M unfolds and the S finishes along its spine. The whole scene scales from 104% on frame 0 to 100% on frame 149 around the fixed center of the logo. A quadratic ease-out slows the pullback throughout.

Edit the per-letter motion in `src/Lettering.tsx` and the panel and camera in `src/Root.tsx`. Letter contours and spacing come from the repository's `src/assets/brutebookmarks-stacked-logo.svg`. The checked-in `src/mark.json` contains the merged contours. If the logo changes, regenerate them with `python scripts/extract-mark.py` in a Python environment with fonttools and skia-pathops. The articulated E and M also use vertices from the original artwork.

The three tagline words hit the floor on frames 61, 75 and 89. The neon squares bounce on the same floor. On its final landing, each square starts shrinking as it slides. Lateral speed and individual friction set the glide distance. Its lowest corner stays on the floor as it rocks onto a flat side and finishes shrinking. The last 20 frames show the clean lockup as the camera finishes easing out. The tagline uses positioned Outfit outlines so rendering requires no installed fonts.
