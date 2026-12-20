// Art-directed paths for the 24 stickers. Ring slot (of 24), offset from
// the chord at mid-flight in screen pixels and flight time in 60 fps frames.
// Separate the paths at takeoff so the phone stays readable as it turns.
const departures: Record<string, [number, number, number, number]> = {
  'google-gmail': [10, -75, 45, 64],
  'google-drive': [9, -65, 40, 69],
  'slack-icon': [8, -75, 42, 62],
  'google-calendar': [7, -125, 35, 60],
  figma: [6, -25, 65, 78],
  'notion-icon': [5, 90, 50, 72],
  'google-meet': [4, 100, -15, 63],
  'todoist-icon': [3, 155, -50, 55],
  'asana-icon': [2, 95, -15, 64],
  'dribbble-icon': [11, -175, -25, 64],
  sketch: [12, -130, 140, 68],
  pinterest: [13, -115, 80, 67],
  'adobe-photoshop': [14, -195, 110, 72],
  blender: [1, 50, -40, 61],
  'adobe-illustrator': [0, -55, 40, 67],
  'miro-icon': [23, -65, -75, 63],
  'spotify-icon': [15, -170, 85, 66],
  'youtube-icon': [16, -215, 80, 72],
  twitch: [17, -155, 75, 75],
  'vimeo-icon': [18, -180, 95, 67],
  soundcloud: [19, -155, 55, 70],
  'reddit-icon': [20, -170, 40, 66],
  'netflix-icon': [21, -125, 80, 65],
  'discord-icon': [22, -105, 125, 65],
};

function ease(t: number, start: number, end: number) {
  const x = Math.max(0, Math.min(1, (t - start) / (end - start)));
  return x * x * x * (10 + x * (6 * x - 15));
}

// Give the ending the same 24 positions, so the icons emerge from
// behind the mark in the order they circled the opening question.
export function orbitAngle(id: string, turn: number) {
  const phase = (departures[id][0] * Math.PI) / 12 + turn;
  return phase + 0.156 * Math.sin(2 * phase);
}

type Point = { x: number; y: number };
export function flight(
  t: number,
  id: string,
  i: number,
  seed: number,
  launch: number,
  start: Point,
  arrival: number,
  target: Point,
) {
  // Three's positive Y points up. Increasing phase therefore turns the ring
  // counterclockwise. Compensate for the ellipse so neighbours stay apart.
  const [slot, peelX, peelY, frames] = departures[id];
  const a = orbitAngle(id, 0.39 * (t - 4.43) - 0.565);
  const radius = 0.976 + (i % 3) * 0.016 + 0.022 * seed;
  const rx = 846 * radius * Math.cos(a);
  const ry = 419 * radius * Math.sin(a);
  const travel = ease(t, launch, launch + frames / 60);
  const left = slot >= 11 && slot <= 14;
  const right = slot === 1 || slot === 0 || slot === 23;
  // Fan the Design row in from both ends. Let the top of the ring
  // hold for an extra beat so Gmail clears Dribbble on the way in.
  const stagger = slot <= 10 ? 0.105 * Math.max(0, (slot - 5) / 5) : 0;
  const row = left ? slot - 11 : (25 - slot) % 24;
  const exit = left
    ? 4.12 - 0.1 * row
    : right
      ? 3.82 + 0.14 * row
      : 3.87 + stagger + 0.06 * seed + (arrival - 4.72) * 0.32;
  const settle = ease(t, exit, arrival);
  // Blend to a *moving* point. The first and second derivatives match the
  // orbit at either join. The cards peel out in two fans around the copy.
  const bow = 4 * travel * (1 - travel);
  const x = start.x + (rx - start.x) * travel + peelX * bow;
  const y = start.y + (ry - start.y) * travel + peelY * bow;
  const tuck = 4 * settle * (1 - settle);
  const fanX = left ? (row - 1.5) * 74 : right ? (row - 1) * 90 : 0;
  const fanY = left ? -row * 23 : right ? 96 - row * 36 : 0;
  return {
    x: x + (target.x - x) * settle + fanX * tuck,
    y: y + (target.y - y) * settle + fanY * tuck,
    travel,
    settle,
    bow,
  };
}
