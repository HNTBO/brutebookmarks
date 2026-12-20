// The page grid uses auto-fill, so an integer column change can jump a whole
// column in a single frame. Keep the actual settled poses and animate between
// their measured dimensions. The browser capture checks each of these poses.
export const padLeft = 36;
export const padWidth = 200;
export const toolbarWidth = padLeft + padWidth + 34;

function pose(t: number, page: number, card: number, viewport = 1600) {
  const width = Math.min(viewport, 800 + page * 8) - 80;
  const gap = Math.round(8 + ((card - 60) * 16) / 60);
  const columns = Math.floor((width + gap) / (card + gap));
  return {
    t,
    width,
    gap,
    edge: (width + gap) / columns - gap,
    x: 8 + ((page - 50) * (padWidth - 16)) / 50,
    y: 8 + ((card - 60) * 84) / 60,
  };
}

// Real bookmark counts on the three visible rows, excluding the Add buttons.
export const rowCounts = [8, 8, 7];
export const group = pose(0, 100, 112, 1440);
export const poses = [
  pose(0, 100, 112),
  pose(0.9, 51, 70),
  pose(1.8, 99, 70),
  pose(77 / 30, 97, 118),
  pose(94 / 30, 64, 88),
  pose(3.5, 80, 112),
];

function blend(a: typeof group, b: typeof group, k: number) {
  const mix = (x: number, y: number) => x + (y - x) * k;
  return {
    width: mix(a.width, b.width),
    gap: mix(a.gap, b.gap),
    edge: mix(a.edge, b.edge),
    x: mix(a.x, b.x),
    y: mix(a.y, b.y),
  };
}

export function sizeAt(time: number, enter = 1) {
  if (time <= 0) return blend(group, poses[0], enter);
  const i = poses.findIndex((key) => key.t >= time);
  if (i === -1) return poses[poses.length - 1];
  const a = poses[i - 1],
    b = poses[i];
  return blend(a, b, 0.5 - 0.5 * Math.cos((Math.PI * (time - a.t)) / (b.t - a.t)));
}
