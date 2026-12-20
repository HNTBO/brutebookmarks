// "Found it" • original 25-bar cue in F# minor. All sounds are synthesized here.
// Run with Node. The edit points below are seconds, the patterns are sixteenths.
import { mkdirSync, writeFileSync } from 'node:fs';

const hz = 48000;
const frames = 50 * hz;
const stereo = () => [new Float32Array(frames), new Float32Array(frames)];
const mix = stereo(),
  band = stereo(),
  room = stereo(),
  echo = stereo();
const { sin, exp, tanh, PI } = Math;
const tau = PI * 2;
const pitch = (note) => 440 * 2 ** ((note - 69) / 12);
const clamp = (x) => Math.max(0, Math.min(1, x));
const decay = (t, period) => exp(-t / period);
let seed = 551737;
function noise() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2147483648 - 1;
}

// Mono instruments feed a stereo stage, a short room and a quarter-note triplet delay.
function play(at, length, level, voice, pan = 0, send = 0, repeat = 0, bus = mix) {
  const start = Math.round(at * hz),
    end = Math.min(frames, start + Math.round(length * hz));
  const l = level * Math.cos(((1 + pan) * PI) / 4);
  const r = level * Math.sin(((1 + pan) * PI) / 4);
  for (let i = start; i < end; i++) {
    const t = (i - start) / hz;
    const x = voice(t) * clamp((end - i) / 128);
    if (i < 0) continue;
    bus[0][i] += x * l;
    bus[1][i] += x * r;
    room[0][i] += x * l * send;
    room[1][i] += x * r * send;
    echo[0][i] += x * r * repeat;
    echo[1][i] += x * l * repeat;
  }
}

// A pair of one-pole filters for different bands of air, skin and metal.
function grain(low, high) {
  let a = 0,
    b = 0;
  const slow = 1 - exp((-tau * low) / hz),
    fast = 1 - exp((-tau * high) / hz);
  return () => {
    const n = noise();
    a += slow * (n - a);
    b += fast * (n - b);
    return b - a;
  };
}

const pumps = [];
function kick(at, strength = 1) {
  pumps.push(at);
  const tick = grain(900, 6000);
  play(at, 0.42, strength * 0.95, (t) => {
    const a = tau * (46 * t + 2.12 * (1 - decay(t, 0.024)) + 0.38 * (1 - decay(t, 0.002)));
    const body = sin(a) + 0.25 * sin(2 * a + 0.2) * decay(t, 0.048);
    return (
      tanh(1.95 * body * decay(t, 0.118)) * decay(t, 0.27) * clamp(t * 1600) + tick() * 0.62 * decay(t, 0.004)
    );
  });
}

function snap(at, v = 1) {
  const snare = grain(800, 9900);
  play(
    at,
    0.27,
    v * 0.55,
    (t) => {
      const a = tau * (188 * t + 0.78 * (1 - decay(t, 0.009)));
      return (0.88 * sin(a) + 0.36 * sin(a * 1.65)) * decay(t, 0.048) + 1.2 * snare() * decay(t, 0.065);
    },
    0,
    0.22,
  );
  for (const [offset, pan] of [
    [-0.015, -0.48],
    [-0.006, 0.56],
    [0.004, -0.1],
    [0.013, 0.42],
  ]) {
    const skin = grain(850, 4300);
    play(at + offset, 0.22, v * 0.64, (t) => skin() * decay(t, offset > 0.01 ? 0.053 : 0.006), pan, 0.36);
  }
}

function hat(at, v, open, pan) {
  const fizz = grain(6800, 18700);
  play(
    at,
    open ? 0.34 : 0.11,
    v,
    (t) => {
      const ring = sin(tau * 7380 * t) * sin(tau * 3160 * t) * sin(tau * 1554 * t);
      return (fizz() + 0.135 * ring) * decay(t, open ? 0.079 : 0.021);
    },
    pan,
    0.2,
  );
}

function bass(at, note, duration, level, slide = 0) {
  const f = pitch(note);
  let phase = 0;
  play(
    at,
    duration + 0.085,
    level,
    (t) => {
      const sweep = slide * clamp(1 - t / 0.088) + 0.58 * decay(t, 0.02);
      phase += (tau * f * 2 ** (sweep / 12)) / hz;
      const bite = decay(t, 0.062);
      const body =
        sin(phase) +
        (0.39 + bite * 0.38) * sin(2 * phase) +
        0.27 * sin(3 * phase) +
        bite * (0.31 * sin(4 * phase) + 0.21 * sin(6 * phase));
      return (
        tanh(1.47 * body) * clamp(t / 0.004) * (0.79 + 0.21 * bite) * decay(Math.max(0, t - duration), 0.022)
      );
    },
    0,
    0,
    0,
    band,
  );
}

// Stereo chord chops. The higher voices strike a few ms later like a strum.
function chord(at, notes, length, v, pad = false) {
  for (const [i, note] of notes.entries()) {
    for (const side of [-1, 1]) {
      const f = pitch(note) * (1 + side * (0.0028 + i * 0.00035));
      const start = noise() * 0.3;
      play(
        at + i * 0.006 + 0.002 * side,
        length + (pad ? 0.97 : 0.27),
        v,
        (t) => {
          const depth = pad ? 0.34 : 1.37 * decay(t, 0.083) + 0.35;
          const p = tau * f * t + start + 0.07 * sin(29 * t);
          const x = sin(p + depth * sin(p * 2.001)) + 0.29 * sin(2 * p) + 0.12 * sin(3 * p);
          const env =
            clamp(t / (pad ? 0.15 : 0.004)) *
            (0.63 + 0.37 * decay(t, 0.075)) *
            decay(Math.max(0, t - length), pad ? 0.32 : 0.055);
          return env * x;
        },
        side * 0.76,
        pad ? 0.4 : 0.22,
        0,
        band,
      );
    }
  }
}

function lead(at, note, length, v = 1, scoop = 0) {
  const f = pitch(note);
  let p = 0;
  play(
    at,
    length + 0.48,
    0.32 * v,
    (t) => {
      const bend = scoop * decay(t, 0.022) + 0.095 * sin(34 * t) * clamp(t * 4);
      p += (tau * f * 2 ** (bend / 12)) / hz;
      const x =
        sin(p + (0.18 + 0.88 * decay(t, 0.055)) * sin(p * 1.001)) +
        0.46 * sin(p * 0.5) +
        0.17 * sin(p * 2.004) +
        0.09 * sin(p * 3);
      return (
        tanh(1.24 * x) *
        clamp(t / 0.004) *
        (0.38 + 0.62 * decay(t, 0.123)) *
        decay(Math.max(0, t - length), 0.095)
      );
    },
    -0.08,
    0.27,
    0.23,
    band,
  );
}

function chime(at, note, v = 1, pan = 0) {
  const f = tau * pitch(note);
  play(
    at,
    1.35,
    v * 0.26,
    (t) => {
      const p = t * f;
      return (
        (sin(p) + 0.37 * sin(2.007 * p) * decay(t, 0.121) + 0.19 * sin(3.96 * p) * decay(t, 0.042)) *
        clamp(t / 0.0018) *
        decay(t, 0.224)
      );
    },
    pan,
    0.37,
    0.1,
  );
}

function key(at, v, transpose = 1, pan = 0) {
  for (const [offset, scale] of [
    [0, 1],
    [0.046, 0.54],
  ]) {
    const click = grain(450, 9900);
    play(
      at + offset,
      0.126,
      v * scale,
      (t) => {
        const p = tau * t * transpose * (offset ? 1.58 : 1);
        return (
          click() * 1.44 * decay(t, 0.007) +
          (0.65 * sin(235 * p) + 0.29 * sin(567 * p) + 0.21 * sin(1532 * p)) * decay(t, 0.013)
        );
      },
      pan,
      0.18,
    );
  }
}

// A sheet sweeps in from the left, its trailing edge flutters as it lands.
function paper(at, gain = 1) {
  for (const [offset, pan, level] of [[-0.085, -0.51, 0.88], [0, 0.43, 0.68]]) {
    const rustle = grain(290, offset ? 5600 : 3600);
    play(at + offset, 0.126, level * gain, (t) => {
      const envelope = sin(PI * t / 0.126) ** 2;
      const flutter = 0.82 + 0.18 * sin(tau * (57 * t - 160 * t * t));
      const flap = sin(tau * (204 * t - 484 * t * t));
      return envelope * (rustle() * flutter + 0.21 * flap);
    }, pan, 0.16);
  }
}

function swoop(at, length, power, pan = 0.7, rising = true) {
  for (const side of [-1, 1]) {
    let mid = 0,
      low = 0;
    play(
      at - length,
      length + 0.23,
      power,
      (t) => {
        const u = clamp(t / length);
        const s = rising ? u : 1 - u;
        const f = 0.035 + 0.53 * s ** 4;
        low += f * mid;
        mid += f * (noise() - low - 0.52 * mid);
        return mid * u * decay(Math.max(0, t - length), 0.047) * (1 + side * pan * (u * 2 - 1));
      },
      side * 0.78,
      0.35,
    );
  }
}

const fs = [57, 61, 64, 68],
  d = [57, 61, 64, 66];
const b = [57, 61, 62, 66],
  e = [56, 59, 62, 66],
  cs = [53, 59, 64, 68];
const sequence = [d, cs, fs, d, b, e, fs, d, b, e, cs, cs, fs, d, b, e, cs, fs, d, fs, d, e];
const roots = [38, 37, 30, 38, 35, 40, 30, 38, 35, 40, 37, 37, 30, 38, 35, 40, 37, 30, 38, 30, 38, 40];
const swing = (step) => step * 0.125 + (step % 2 ? 0.009 : 0);

// Phone: a glassy double tone answers the first two notes of the hook.
chord(0, d, 1.26, 0.074, true);
chord(2, cs, 0.76, 0.079, true);
for (const [i, n] of [68, 69, 73, 76, 80, 81].entries()) {
  const t = [0, 0.25, 0.75, 1.375, 2, 2.25][i];
  lead(t, n, 0.081, 0.86);
}
chime(0.015, 80, 0.78, 0.32);
chime(0.26, 81, 0.94, 0.47);

// Short, accelerating grains pull away from the glass in staggered waves.
for (const [i, pan] of [0.64, 0.4, 0.17, -0.19, -0.57].entries()) {
  const hiss = grain(1100, 8400);
  const span = 0.152 - i * 0.009;
  play(1.96 + 0.123 * i, span, 0.48, (t) => {
    const u = t / span;
    const ripple = sin(tau * (4 * u + 5 * u * u));
    const flex = sin(tau * (168 * t + 620 * t * t));
    return sin(PI * u) ** 2 * (hiss() * (0.28 + 0.92 * ripple ** 4) + 0.23 * flex);
  }, pan, 0.14);
}
// Anchor the drum and transition noise so opening edits leave the groove intact.
seed = 3022574475;
for (const at of [0, 1, 1.75, 2, 2.5]) kick(at, 0.57);
swoop(2.95, 0.87, 0.37, -0.74);
paper(2.95);
kick(3);
chime(3, 73, 1.18);
swoop(3.986, 0.55, 0.46);

// Cards settle left to right with a soft papery slap and a low, damped thump.
for (const [i, pan] of [-0.75, -0.47, -0.18, 0.16, 0.46, 0.72].entries()) {
  const dust = grain(600, 5400);
  play(4.65 + 0.125 * i, 0.11, 0.44, (t) => {
    const body = sin(tau * ((175 + i * 14) * t + 0.86 * (1 - decay(t, 0.006))));
    return clamp(t / 0.001) * (1.24 * dust() * decay(t, 0.019) + 0.55 * body * decay(t, 0.014));
  }, pan);
}
seed = 4211492939;

function groove(bar, fill = false) {
  const t = bar * 2;
  const root = roots[bar],
    notes = sequence[bar];
  const kicks = bar % 2 ? [0, 3, 8, 11] : [0, 6, 8, 14];
  for (const i of kicks) if (!fill || i < 12) kick(t + swing(i), i % 4 ? 0.88 : 1);
  for (const i of [4, 12]) snap(t + swing(i) + 0.007);
  if (bar % 2) snap(t + swing(7), 0.23);
  if (fill) for (const i of [13, 14, 15]) snap(t + swing(i), (i - 11) * 0.17);
  for (let i = 0; i < 16; i++) {
    if (i % 2 && bar < 6 && i !== 7 && i !== 15) continue;
    const open = i % 8 === 2;
    const v = [0.27, 0.15, 0.55, 0.22][i % 4];
    hat(t + swing(i) + noise() * 0.003, v, open, i % 2 ? 0.4 : -0.31);
  }
  const riff =
    bar % 2
      ? [
          [0, 0, 2.2],
          [3, 0, 1],
          [6, 12, 1.3],
          [8, 0, 2.4],
          [11, 0, 1],
          [14, 7, 0.8],
        ]
      : [
          [0, 0, 2.8],
          [3, 12, 0.7],
          [6, 0, 1.45],
          [8, 0, 1.8],
          [10, 7, 1.2],
          [13, 12, 0.7],
          [14, 0, 1.5],
        ];
  for (const [i, interval, len] of riff) {
    if (fill && i > 12) continue;
    bass(t + swing(i), root + interval, len * 0.125, interval ? 0.49 : 0.63, i === 8 ? 5 : 0);
  }
  chord(t, notes, 1.58, 0.046, true);
  for (const i of bar % 2 ? [2, 5, 10, 14] : [0, 3, 7, 10, 13]) {
    if (fill && i > 12) continue;
    chord(t + swing(i), notes, i % 2 ? 0.067 : 0.139, i % 2 ? 0.082 : 0.107);
  }
}

// Main groove. Two cycles with drum fills, then an ascending run of palette flips.
for (let bar = 2; bar <= 10; bar++) groove(bar, [5, 7, 10].includes(bar));

const hook = [
  [0, 73, 3, -3],
  [3, 76, 1],
  [6, 78, 4, -2],
  [11, 76, 1],
  [14, 73, 2],
  [18, 69, 3],
  [22, 73, 2, -4],
  [25, 71, 2],
  [28, 69, 2],
];
for (const t of [4, 12]) {
  for (const [i, n, length, bend] of hook) lead(t + swing(i), n, length * 0.115, 1, bend);
}
for (const [i, n] of [
  [0, 71],
  [3, 73],
  [6, 74],
  [14, 73],
  [19, 71],
  [22, 68],
  [26, 64],
]) {
  lead(8 + swing(i), n, 0.17, 0.85, -1.5);
}
for (const [i, n] of [
  [0, 74],
  [3, 73],
  [6, 71],
  [10, 78],
  [14, 76],
  [16, 80],
  [19, 78],
  [22, 76],
  [27, 71],
  [30, 68],
  [32, 73],
  [35, 76],
  [38, 77],
  [40, 80],
]) {
  lead(16 + swing(i), n, 0.17, 0.94, i % 2 ? 0 : -2);
}

// UI foley: grab, travel, land, group, switch.
const logo = 46;
// The titles push to the right. The glass cut and the camera move back left.
for (const t of [4, 8, 12, 16, logo]) swoop(t + 0.2, 0.22, t === logo ? 0.26 : 0.34, 0.3, false);
for (const [at, pan] of [[7.78, 0.67], [11.65, 0.67], [15.99, -0.67], [21.99, -0.67], [logo - 0.01, 0]]) {
  swoop(at, 0.54, 0.37, pan);
}
for (const [at, n] of [
  [9, 81],
  [10.5, 76],
  [13.5, 78],
  [15, 81],
]) {
  key(at, 0.87, at === 9 ? 1.4 : 0.87);
  chime(at, n, 1.08, 0.27);
  if (at !== 9) swoop(at - 0.02, 0.26, 0.31, 0.75, false);
}
for (const [i, n] of [71, 74, 76, 80, 85].entries()) {
  // The short upward bend starts with the swatch and resolves into its chime.
  const pan = [-0.46, -0.31, -0.17, 0.04, -0.46][i];
  const at = 17 + i;
  const f = pitch(n);
  swoop(at + 0.26, 0.245, 0.094, 0.68, false);
  key(at, 0.46, 0.88 + i * 0.16, pan);
  play(at + 0.006, 0.21, 0.318, (t) => {
    const phase = tau * f * (t - 0.0135 * (1 - decay(t, 0.025)));
    return (sin(phase) + 0.14 * sin(phase * 2)) * clamp(t / 0.003) * decay(t, 0.043);
  }, pan, 0.14);
  chime(at + 0.075, n, 0.82, pan * 0.2);
}

// A short dominant chord introduces the size control, Quick Save and the privacy copy.
function punctuate(t) {
  kick(t, 0.69);
  key(t, 0.78, 0.82);
  chord(t, cs, 0.125, 0.139);
}
for (const t of [22, 32, 44]) punctuate(t);

// A one-bar pickup, then bring back the groove under the hands-on demo.
bass(22, 37, 0.61, 0.58);
chord(22.25, cs, 1.27, 0.046, true);
for (const i of [2, 6, 8, 10, 12, 13, 14, 15]) hat(22 + swing(i), 0.32, i === 6, -0.3);
for (const i of [6, 8, 11]) {
  kick(22 + swing(i), 0.86);
  bass(22 + swing(i), 37, 0.19, 0.59);
}
snap(22.5, 0.79);
snap(23.5, 0.81);
for (let bar = 12; bar <= 15; bar++) groove(bar, bar === 15);

// The pitch and stereo position follow the size control back and forth.
key(23, 0.96, 1.43);
for (const [at, notes, pan] of [
  [23, [80, 77, 73, 68], -0.61],
  [24, [69, 73, 76, 78], 0.61],
  [25, [78, 76, 73, 69], -0.61],
  [26, [69, 73, 78], 0.61],
]) {
  const span = at === 26 ? 0.5 : 0.75;
  for (const [i, note] of notes.entries()) {
    lead(at + i * 0.25, note, i === notes.length - 1 ? 0.19 : 0.097, 0.88, pan * -4);
  }
  swoop(at + span, span, 0.23, pan, pan > 0);
}
key(26.5, 0.93, 0.84);
chime(26.5, 85, 0.84);

// Wireframe, then names. Give the two switches distinct pairs of earcons.
for (const [at, from, to] of [
  [27.5, 78, 81],
  [29.25, 81, 78],
  [30.5, 76, 71],
  [31.25, 71, 76],
]) {
  const up = to > from;
  swoop(at, 0.22, 0.28, up ? 0.6 : -0.6, up);
  key(at, 0.94, up ? 1.33 : 0.89);
  chime(at, from, 1.03, -0.25);
  chime(at + 0.125, to, 0.87, 0.25);
}
for (const [i, n] of [
  [0, 76], [3, 73], [6, 69], [8, 71], [11, 73], [14, 74],
  [17, 78], [22, 74], [24, 71], [28, 68], [31, 71], [33, 76],
]) lead(27 + swing(i), n, 0.13, 0.88, -2);
swoop(31.99, 0.54, 0.37, 0.67);

// Quick Save: drop to half time so the toolbar, category and save each read clearly.
for (let bar = 16; bar < 19; bar++) {
  const t = bar * 2;
  const root = roots[bar];
  chord(t + 0.05, sequence[bar], 1.62, 0.064, true);
  if (bar !== 16) kick(t, 0.73);
  kick(t + 0.75, 0.81);
  snap(t + 1, 0.91);
  kick(t + swing(11), 0.77);
  for (const i of [0, 6, 11]) bass(t + swing(i), root, i ? 0.19 : 0.46, 0.58);
  for (const i of [5, 10, 14]) chord(t + swing(i), sequence[bar], 0.084, 0.091);
  for (const i of [4, 6, 7, 10, 12, 14, 15]) hat(t + swing(i), i % 2 ? 0.21 : 0.4, i === 10, -0.32);
}
for (const [i, n] of [[2, 68], [5, 73], [8, 77], [11, 76], [14, 73], [19, 69], [22, 73], [25, 76], [28, 73]]) {
  lead(32 + swing(i), n, 0.153, 0.89, -2);
}
key(34, 0.67, 1.36, 0.31);
swoop(34.15, 0.16, 0.29, -0.63, false);
key(36, 0.7, 0.98, 0.2);

// Repeat the save confirmation when the same card lands on the New Tab dashboard.
for (const at of [36.3, 40.5]) {
  chime(at, 78, 1.26, -0.18);
  chime(at + 0.125, 85, 1.05, 0.22);
}
for (const i of [13, 14, 15]) snap(36 + swing(i), (i - 11) * 0.16);
swoop(37.99, 0.48, 0.36, -0.68);

// New Tab: return to the hook and bring the kit back to full speed.
for (let bar = 19; bar <= 21; bar++) groove(bar, bar === 21);
for (const [i, n, length, bend] of hook) lead(38 + swing(i), n, length * 0.115, 0.94, bend);
swoop(38.2, 0.22, 0.4, 0.3, false);
key(39.5, 0.76, 1.21);
paper(39.61);
swoop(40.48, 0.3, 0.32, 0.64, false);
key(40.5, 0.74, 0.69);
key(42.6, 0.75, 1.42, -0.2);
swoop(42.87, 0.17, 0.29, 0.6);
for (const [i, n] of [[0, 71], [3, 68], [7, 71], [10, 76], [12, 80]]) {
  lead(42 + swing(i), n, 0.139, 0.94, -1.5);
}
swoop(43.99, 0.54, 0.37, -0.67);

// Break, then a short sonic logo. Leave the final second for the tail.
punctuate(45);
for (const [i, n] of [68, 69, 73].entries()) lead(logo - 0.75 + 0.25 * i, n, 0.111, 0.94);
kick(logo);
snap(logo, 0.86);
bass(logo, 30, 1.35, 0.73, 12);
chord(logo, fs, 1.85, 0.105, true);
chord(logo, fs, 0.46, 0.134);
for (const [i, n, duration] of [
  [0, 73, 0.29],
  [3, 76, 0.14],
  [6, 78, 0.58],
  [14, 73, 0.19],
  [16, 78, 0.63],
]) {
  lead(logo + swing(i), n, duration, 1.1, -2);
  chime(logo + swing(i), n + 12, 0.68);
}
kick(logo + 1.75, 0.68);
kick(logo + 2, 0.87);
key(logo + 2, 0.76, 0.75);
bass(logo + 2, 30, 0.67, 0.64);
chord(logo + 2, fs, 0.405, 0.119);

// Keep these surface sounds on a separate noise sequence from the band.
seed = 749034;
key(12.5, 0.44, 1.32, -0.44);
swoop(22.78, 0.28, 0.23, -0.78, false);
swoop(26.77, 0.28, 0.2, 0.78);
swoop(29.92, 0.36, 0.22, 0.69);
paper(46.22, 0.51);
paper(47.37, 0.35);

// Duck instruments on downbeats without interrupting the ambience or the UI cues.
const gain = new Float32Array(frames).fill(1);
for (const at of pumps) {
  for (let i = -384; i < 0.29 * hz; i++) {
    const j = Math.round(at * hz) + i;
    if (j >= 0) gain[j] = Math.min(gain[j], 1 - 0.69 * (i < 0 ? 1 + i / 384 : decay(i / hz, 0.084)));
  }
}
for (let side = 0; side < 2; side++) {
  const channel = mix[side];
  const delay = Math.round(hz / 3);
  let tail = 0;
  for (let i = 0; i < frames; i++) {
    if (i >= delay) {
      tail += 0.41 * (echo[side][i - delay] - tail);
      echo[side][i] += tail * 0.32;
    }
    channel[i] += band[side][i] * gain[i] + tail;
  }
  for (const ms of [19, 29, 37, 47, 59, 71]) {
    const taps = Math.round((hz * (ms + side * 2.15)) / 1000);
    const line = new Float32Array(taps);
    let last = 0;
    for (let i = 0; i < frames; i++) {
      const j = i % taps;
      last += 0.49 * (line[j] - last);
      line[j] = room[side][i] + 0.63 * last;
      channel[i] += last * 0.181;
    }
  }
}

// A linked stereo compressor followed by a soft ceiling. Write 24-bit PCM.
const wav = Buffer.alloc(44 + frames * 6);
wav.write('RIFF');
wav.writeUInt32LE(wav.length - 8, 4);
wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(2, 22);
wav.writeUInt32LE(hz, 24);
wav.writeUInt32LE(hz * 6, 28);
wav.writeUInt16LE(6, 32);
wav.writeUInt16LE(24, 34);
wav.write('data', 36);
wav.writeUInt32LE(wav.length - 44, 40);
let env = 0;
for (let i = 0; i < frames; i++) {
  const peak = Math.max(Math.abs(mix[0][i]), Math.abs(mix[1][i]));
  env += (peak - env) * (peak > env ? 0.014 : 0.00028);
  const level = 0.94 / Math.max(1, (env / 0.56) ** 0.59);
  const fade = clamp(i / 72) * clamp((frames - 1 - i) / (hz * 0.64));
  for (let side = 0; side < 2; side++) {
    const out = 0.816 * tanh(level * mix[side][i]) * fade;
    wav.writeIntLE(Math.round(out * 8388607), 44 + i * 6 + side * 3, 3);
  }
}
mkdirSync(new URL('./public/', import.meta.url), { recursive: true });
writeFileSync(new URL('./public/score.wav', import.meta.url), wav);
