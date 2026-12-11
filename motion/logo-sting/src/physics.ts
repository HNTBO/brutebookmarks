import {CAP_HEIGHT, FALL_FRAMES, FLOOR, WORDS, rng} from './baseline-data';

const NEON = ['#0aebfb', '#ff2bd6', '#39ff14', '#fff01f', '#ff6b1a', '#b026ff', '#ff3864'];
const FPS = 30;
const GRAVITY = 3450; // px/s²
const FLOOR_FRICTION = 0.75;
const SUBSTEPS = 8;
const DT = 1 / (FPS * SUBSTEPS);
const QUARTER_TURN = Math.PI / 2;
const LAUNCH_SPEED_BY_WORD = [0.9, 1, 0.89];

export type ParticleState = {x: number; y: number; angle: number; scale: number};
export type ParticleInfo = {size: number; color: string; born: number; dies: number};

type Contact = {step: number; flat: number; tilt: number};
type Body = ParticleInfo & {
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  va: number;
  restitution: number;
  friction: number;
  rockSteps: number;
  holdFrames: number;
  shrinkFrames: number;
  contact?: Contact;
};

function spawn(): Body[] {
  const r = rng(101);
  const life = rng(202);
  const surface = rng(303);
  const bodies: Body[] = [];
  WORDS.forEach((word, wi) => {
    const impact = word.drop + FALL_FRAMES;
    const count = Math.round(8 + word.width / 20);
    const cx = word.x + word.width / 2;
    for (let i = 0; i < count; i++) {
      const x = word.x + 6 + r() * (word.width - 12);
      const side = Math.sign(x - cx) || 1;
      const size = 8 + Math.pow(r(), 1.5) * 16;
      const born = impact + Math.floor(r() * 3);
      bodies.push({
        size,
        born,
        x,
        color: NEON[Math.floor(r() * NEON.length)],
        y: FLOOR - size / 2 - r() * CAP_HEIGHT * 0.8,
        vx: (r() < 0.85 ? side : -side) * (200 + r() * 420),
        vy: -(420 + r() * 575) * LAUNCH_SPEED_BY_WORD[wi],
        a: r() * Math.PI,
        va: (r() - 0.5) * 26,
        restitution: 0.23 + 0.11 * life(),
        friction: 0.36 + 0.34 * surface(),
        rockSteps: Math.round((3.5 + 2.5 * life()) * SUBSTEPS),
        holdFrames: 4 + Math.floor(life() * 6),
        shrinkFrames: 2 + Math.floor(life() * 4),
        dies: Infinity, // Set on final contact, after this square's own flight.
      });
    }
  });
  return bodies;
}

function halfHeight(half: number, angle: number) {
  return half * (Math.abs(Math.cos(angle)) + Math.abs(Math.sin(angle)));
}

// Horizontal travel of the centre as a square pivots on its lower corner.
// When tilt changes sign the opposite corner takes the load.
function cornerTravel(half: number, tilt: number) {
  return half * (Math.sin(tilt) + Math.sign(tilt) * (1 - Math.cos(tilt)));
}

function step(b: Body, tick: number) {
  const half = b.size / 2;
  if (b.contact) {
    const {step: start, flat, tilt} = b.contact;
    const u = Math.min(1, (tick - start) / b.rockSteps);
    if (u === 1 && b.a === flat && b.vx === 0) return;
    // Dry friction removes speed along the floor, including after the square tips flat.
    const drag = FLOOR_FRICTION * b.friction * GRAVITY;
    const slidingTime = Math.min(DT, Math.abs(b.vx) / drag);
    const nextVx = Math.sign(b.vx) * Math.max(0, Math.abs(b.vx) - drag * DT);
    b.x += (b.vx + nextVx) * 0.5 * slidingTime;
    b.vx = nextVx;
    // The opposite edge takes a softer second impact before both corners rest.
    const nextTilt = tilt * (1 - u) ** 2 * Math.cos(1.45 * Math.PI * u);
    b.x += cornerTravel(half, nextTilt) - cornerTravel(half, b.a - flat);
    b.a = flat + nextTilt;
    b.y = FLOOR - halfHeight(half, nextTilt);
    return;
  }

  b.vy += GRAVITY * DT;
  b.x += b.vx * DT;
  b.y += b.vy * DT;
  b.a += b.va * DT;
  const extent = halfHeight(half, b.a);
  if (b.y + extent < FLOOR) return;
  b.y = FLOOR - extent;
  if (b.vy <= 0) return;
  const rebound = b.vy * b.restitution;
  if (rebound > 105) {
    b.vx *= 0.63;
    b.vy = -rebound;
    b.va = b.va * 0.55 + b.vx * 0.016;
    return;
  }

  const flat = Math.round(b.a / QUARTER_TURN) * QUARTER_TURN;
  b.contact = {step: tick, flat, tilt: b.a - flat};
  // Time the exit against the original landing beat so floor tuning preserves each out point.
  const referenceSlideSteps = Math.abs(b.vx) / (b.friction * GRAVITY * DT);
  const landingBeat = Math.ceil((tick + Math.max(b.rockSteps, referenceSlideSteps)) / SUBSTEPS);
  b.dies = landingBeat + b.holdFrames + b.shrinkFrames;
  const stoppedFrame = Math.ceil((tick + referenceSlideSteps / FLOOR_FRICTION) / SUBSTEPS);
  const shrinkStart = Math.max(landingBeat + 2, stoppedFrame);
  b.shrinkFrames = b.dies - shrinkStart;
}

function sample(b: Body, frame: number): ParticleState {
  const scale = Math.max(0, Math.min(1, (frame - b.born + 1) / 4, (b.dies - frame) / b.shrinkFrames));
  const shrinking = frame > b.dies - b.shrinkFrames;
  return {
    x: b.x,
    y: shrinking ? FLOOR - (b.size * scale) / 2 : b.y,
    angle: (b.a * 180) / Math.PI,
    scale,
  };
}

function simulate(): {info: ParticleInfo[]; frames: ParticleState[][]} {
  const bodies = spawn();
  const frames: ParticleState[][] = [];
  for (let f = 0; f < 150; f++) {
    frames.push(bodies.map((b) => sample(b, f)));
    for (const b of bodies) {
      if (f < b.born || f >= b.dies) continue;
      for (let s = 1; s <= SUBSTEPS; s++) step(b, f * SUBSTEPS + s);
    }
  }
  return {info: bodies.map(({size, color, born, dies}) => ({size, color, born, dies})), frames};
}

export const SIM = simulate();
