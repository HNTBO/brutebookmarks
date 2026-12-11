import {CAP_HEIGHT, FALL_FRAMES, FLOOR, WORDS, rng} from './baseline-data';

const NEON = ['#0aebfb', '#ff2bd6', '#39ff14', '#fff01f', '#ff6b1a', '#b026ff', '#ff3864'];

// A small deterministic 2D sim: squares burst from behind each word on
// impact, fall under gravity and come to rest flat on the words' floor.
// Every frame is precomputed once, so rendering stays a pure function of frame.

export type ParticleState = {x: number; y: number; angle: number; scale: number};
export type ParticleInfo = {size: number; color: string; born: number; dies: number};

const GRAVITY = 2600; // px/s²
const RESTITUTION = 0.38;
const SUBSTEPS = 8;
// Every square has shrunk away by this frame, leaving the last ~20 frames clean.
const LAST_PARTICLE_FRAME = 130;
const SHRINK_FRAMES = 7;

type Body = ParticleInfo & {x: number; y: number; vx: number; vy: number; a: number; va: number};

function spawn(): Body[] {
  const r = rng(101);
  const life = rng(202); // separate stream, so lifetimes don't change trajectories
  const bodies: Body[] = [];
  WORDS.forEach((word, wi) => {
    const impact = word.drop + FALL_FRAMES;
    const count = Math.round(8 + word.width / 20);
    const cx = word.x + word.width / 2;
    for (let i = 0; i < count; i++) {
      const x = word.x + 6 + r() * (word.width - 12);
      const side = (x - cx) / (word.width / 2);
      const size = 8 + Math.pow(r(), 1.5) * 16;
      const born = impact + Math.floor(r() * 3);
      bodies.push({
        size,
        color: NEON[Math.floor(r() * NEON.length)],
        born,
        dies: Math.round(Math.min(LAST_PARTICLE_FRAME, born + 30 + life() * 40)),
        x,
        y: FLOOR - size / 2 - r() * CAP_HEIGHT * 0.8,
        // Mostly outward from the word's centre, so fewer squares pile up under the text.
        vx: (r() < 0.85 ? Math.sign(side || 1) : -Math.sign(side || 1)) * (200 + r() * 420),
        vy: -(420 + r() * 640) * (wi === 0 ? 0.9 : 1),
        a: r() * Math.PI,
        va: (r() - 0.5) * 26,
      });
    }
  });
  return bodies;
}

function simulate(): {info: ParticleInfo[]; frames: ParticleState[][]} {
  const bodies = spawn();
  const dt = 1 / (30 * SUBSTEPS);
  const frames: ParticleState[][] = [];
  const quarter = Math.PI / 2;

  for (let f = 0; f < 150; f++) {
    frames.push(
      bodies.map((b) => ({
        x: b.x,
        y: b.y,
        angle: (b.a * 180) / Math.PI,
        scale:
          f < b.born || f >= b.dies
            ? 0
            : Math.min(1, (f - b.born + 1) / 4, (b.dies - f) / SHRINK_FRAMES),
      })),
    );
    for (const b of bodies) {
      if (f < b.born) continue;
      for (let s = 0; s < SUBSTEPS; s++) {
        b.vy += GRAVITY * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.a += b.va * dt;
        const extent = (b.size / 2) * (Math.abs(Math.cos(b.a)) + Math.abs(Math.sin(b.a)));
        if (b.y + extent >= FLOOR) {
          b.y = FLOOR - extent;
          if (b.vy > 0) {
            b.vy = b.vy > 90 ? -b.vy * RESTITUTION : 0;
            b.vx *= 0.55;
            b.va = b.va * 0.5 + b.vx * 0.01;
          }
          // Resting contact: slide to a stop and tip onto a flat side.
          b.vx *= 1 - 9 * dt;
          const flat = Math.round(b.a / quarter) * quarter;
          b.va += -90 * (b.a - flat) * dt;
          b.va *= 1 - 10 * dt;
        }
      }
    }
  }
  return {info: bodies.map(({size, color, born, dies}) => ({size, color, born, dies})), frames};
}

export const SIM = simulate();
