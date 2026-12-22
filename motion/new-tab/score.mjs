// "Grain" · original 50-second cue. Times in seconds, notes in MIDI.
import { mkdirSync, writeFileSync } from 'node:fs';
import { recordings } from './recordings.mjs';

const takes = await recordings();
const hz = 48000;
const frames = 50 * hz;
const stereo = () => [new Float32Array(frames), new Float32Array(frames)];
const music = stereo(),
  effects = stereo(),
  room = stereo();
const { sin, exp, PI } = Math;
const tau = PI * 2;
const pitch = (note) => 440 * 2 ** ((note - 69) / 12);
const clamp = (x) => Math.max(0, Math.min(1, x));
const decay = (t, period) => exp(-t / period);
let seed = 89108;
function noise() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2147483648 - 1;
}

function play(at, length, level, voice, pan = 0, send = 0, bus = effects) {
  const start = Math.round(at * hz);
  const end = Math.min(frames, start + Math.round(length * hz));
  const l = level * Math.cos(((1 + pan) * PI) / 4);
  const r = level * Math.sin(((1 + pan) * PI) / 4);
  for (let i = start; i < end; i++) {
    const x = voice((i - start) / hz) * clamp((end - i) / 160);
    if (i < 0) continue;
    bus[0][i] += x * l;
    bus[1][i] += x * r;
    room[0][i] += x * l * send;
    room[1][i] += x * r * send;
  }
}

// Gentle filtering before the gain envelope keeps short notes soft.
function sample(id, at, speed, level, hold, release, pan, send, cutoff, attack = 0.001) {
  const pcm = takes[id];
  const rate = (speed * 44100) / hz;
  const length = Math.min(hold + release * 6, (pcm.length - 2) / (44100 * speed));
  const filter = 1 - exp((-tau * cutoff) / hz);
  let p = 0,
    a = 0,
    b = 0;
  play(
    at,
    length,
    level,
    (t) => {
      const i = Math.floor(p);
      const x = pcm[i] + (pcm[i + 1] - pcm[i]) * (p - i);
      p += rate;
      a += filter * (x - a);
      b += filter * (a - b);
      return b * clamp(t / attack) * decay(Math.max(0, t - hold), release);
    },
    pan,
    send,
    music,
  );
}

const piano = [
  [48, 'pC3'],
  [55, 'pG3'],
  [60, 'pC4'],
  [67, 'pG4'],
];
// MIDI reference pitches measured on the concert-pitch recordings.
const bass = [
  [34, 'bA#0'],
  [36, 'bC1'],
  [38, 'bD1'],
  [41.8, 'bF#1'],
];
function nearest(bank, n) {
  return bank.reduce((best, take) => (Math.abs(take[0] - n) < Math.abs(best[0] - n) ? take : best));
}
function felt(t, n, duration, velocity = 1) {
  const [base, id] = nearest(piano, n);
  sample(
    id,
    t,
    2 ** ((n - base + noise() * 0.025) / 12),
    0.26 * velocity,
    duration,
    0.123,
    (n - 57) * 0.036 + noise() * 0.055,
    0.5,
    1380 + velocity * 1120,
    0.004,
  );
}
function chord(t, notes, duration, velocity = 1) {
  notes.forEach((note, i) =>
    felt(t + 0.011 * i + noise() * 0.003, note, duration, velocity * (0.78 + noise() * 0.075)),
  );
}
function pluck(t, n, hold, v = 1) {
  const [base, id] = nearest(bass, n);
  const level = id === 'bD1' ? 0.43 : 0.54;
  sample(id, t, 2 ** ((n - base) / 12), level * v, hold, 0.055, 0, 0.085, 2400, 0.003);
  // A quiet fundamental under the woody attack evens out the individual takes.
  const f = pitch(n);
  play(
    t,
    hold + 0.25,
    0.17 * v,
    (x) => sin(tau * f * x) * clamp(x / 0.047) * decay(x, 0.54) * decay(Math.max(0, x - hold), 0.048),
    0,
    0,
    music,
  );
}

function kick(t, v = 1) {
  sample('kick', t, 0.83, 0.46 * v, 0.026, 0.046, 0, 0.035, 1750);
  play(
    t,
    0.36,
    0.56 * v,
    (x) => sin(tau * (52 * x + 1.55 * (1 - decay(x, 0.018)))) * clamp(x / 0.002) * decay(x, 0.081),
    0,
    0,
    music,
  );
}
function backbeat(t, v = 1) {
  sample('snare', t, 0.84 + noise() * 0.022, 0.425 * v, 0.027, 0.039, -0.08, 0.19, 6200);
  sample('dry', t + 0.005, 0.88 + noise() * 0.018, 0.27 * v, 0.012, 0.028, 0.08, 0.105, 2000);
  sample('rim', t - 0.002, 0.82, 0.22 * v, 0.006, 0.02, -0.16, 0.14, 5200);
}
function knock(t, high, v) {
  sample(
    high ? 'high' : 'low',
    t,
    (high ? 0.91 : 1.04) + noise() * 0.035,
    0.35 * v,
    0.015,
    0.029,
    high ? 0.33 : -0.36,
    0.18,
    3500,
  );
}
function shaker(t, i, v) {
  sample(
    'sh' + (1 + (i % 4)),
    t,
    0.73 + noise() * 0.06,
    0.24 * v,
    0.014,
    0.02,
    0.32 + noise() * 0.15,
    0.115,
    5700,
  );
}

// Three bars per eight-second scene at 90 BPM. The shaker leads, the
// snare sits behind the pulse and the odd sixteenths swing a little.
const bpm = 90;
const tick = (i) => (i * 60) / (bpm * 4) + (i % 2 ? 0.024 : 0);
for (let bar = 0; bar < 17; bar++) {
  const time = (i) => tick(bar * 16 + i);
  const sparse = [0, 6, 7, 12].includes(bar);
  const stop = bar === 16 ? 8 : bar === 11 ? 14 : 16;
  const kicks = [
    [0, 6, 11],
    [0, 7, 10, 14],
    [0, 3, 9, 10],
  ][bar % 3];
  for (const i of sparse ? [0, 10] : kicks) {
    if (i < stop) kick(time(i), i === 0 ? 0.98 : i === 9 ? 0.45 : 0.8);
  }
  for (const i of [4, 12]) {
    if (i >= stop) continue;
    if (sparse) knock(time(i) + 0.016, true, 0.84);
    else backbeat(time(i) + 0.016 + noise() * 0.004, i === 4 ? 0.84 : 0.99);
  }
  if (!sparse && bar % 3 === 2) backbeat(time(7) + 0.008, 0.21);
  const pattern = [0.27, 0.12, 0.74, 0, 0.24, 0, 0.59, 0.18, 0.34, 0, 0.76, 0, 0.23, 0.15, 0.6, 0.24];
  for (let i = 0; i < stop; i++) {
    if (!pattern[i] || (sparse && i % 4 !== 2) || time(i) < 2) continue;
    shaker(time(i) - 0.01 + noise() * 0.006, i + bar, pattern[i] * (0.97 + noise() * 0.11));
  }
  if (!sparse) {
    for (const i of bar % 2 ? [3, 9, 14] : [2, 7, 13, 15]) {
      if (i < stop) knock(time(i) + 0.009, i === 7 || i === 14, i % 2 ? 0.36 : 0.52);
    }
  }
}

// A repeating low figure, with different pickups at each cut. The piano
// stays around middle C. The right hand answers the bass in short phrases.
const home = [50, 57, 61, 64]; // Bm11, bass supplies B
const open = [50, 56, 61, 66]; // E13
const suspended = [52, 57, 59, 64];
const lift = [49, 56, 59, 64];
const turn = [52, 57, 61, 66];
// Each row gives the sixteenth, MIDI note, hold in seconds and optional level.
const line = (at, notes) => {
  for (const [i, n, len, v] of notes) felt(at + tick(i) + 0.008, n, len, v);
};
const bottom = (at, notes) => {
  for (const [i, n, len, v] of notes) pluck(at + tick(i) + 0.003, n, len, v);
};

chord(0, home, 1.08, 0.97);
pluck(0.006, 35, 0.77);
felt(1.02, 66, 0.23, 0.7);
felt(1.36, 61, 0.38, 0.9);
knock(1.72, false, 0.73);
chord(2.01, suspended, 0.46, 0.74);
pluck(2, 33, 0.37, 0.76);
knock(2.51, true, 0.45);
pluck(2.68, 40, 0.64, 0.96);
chord(3.025, open, 0.58, 0.86);
knock(3.84, false, 0.67);

function phrase(t, answer) {
  bottom(t, [
    [0, 35, 0.55],
    [6, 35, 0.19, 0.66],
    [9, 42, 0.18, 0.7],
    [12, 33, 0.4, 0.94],
    [16, 40, 0.61],
    [23, 40, 0.18, 0.66],
    [26, 38, 0.44, 0.74],
    [30, 37, 0.21, 0.65],
    [32, 35, 0.6],
    [38, 42, 0.15, 0.57],
    [42, 33, 0.34, 0.8],
    [46, 34, 0.135, 0.55],
  ]);
  chord(t, home, 0.46);
  chord(t + tick(7), [57, 61, 64], 0.18, 0.79);
  chord(t + 2, turn, 0.41, 0.88);
  chord(t + tick(16), open, 1.01, 0.92);
  chord(t + tick(26), [54, 59, 64], 0.47, 0.84);
  chord(t + tick(32), home, 0.83);
  chord(t + tick(41), suspended, 0.34, 0.78);
  if (answer)
    line(t, [
      [3, 69, 0.39, 0.68],
      [6, 66, 0.35, 0.76],
      [12, 64, 0.18, 0.8],
      [20, 61, 0.12, 0.75],
      [22, 59, 0.43, 0.84],
      [30, 56, 0.41, 0.7],
      [38, 61, 0.49, 0.79],
      [45, 59, 0.16, 0.71],
    ]);
  else
    line(t, [
      [2, 66, 0.35, 0.84],
      [5, 61, 0.36, 0.83],
      [10, 59, 0.21, 0.71],
      [19, 64, 0.27, 0.68],
      [22, 66, 0.24, 0.77],
      [29, 61, 0.46, 0.78],
      [37, 59, 0.12, 0.72],
      [39, 61, 0.26, 0.88],
    ]);
}

bottom(4, [
  [0, 35, 0.64],
  [6, 35, 0.14, 0.74],
  [8, 40, 0.72],
  [14, 38, 0.27, 0.61],
  [18, 37, 0.39, 0.82],
  [22, 34, 0.16, 0.54],
]);
chord(4, home, 0.76);
chord(5.36, open, 0.54, 0.93);
chord(6.7, lift, 0.64, 0.86);
line(4, [
  [3, 66, 0.29, 0.81],
  [6, 61, 0.18, 0.83],
  [12, 64, 0.36, 0.86],
  [15, 59, 0.29, 0.8],
  [21, 56, 0.19, 0.64],
]);
phrase(8, false);

// Strip back the right hand and let the color clicks play its part.
bottom(16, [
  [0, 35, 0.78],
  [10, 35, 0.28, 0.67],
  [16, 40, 0.59],
  [26, 40, 0.34, 0.64],
  [32, 37, 0.6],
  [38, 35, 0.19, 0.73],
  [42, 33, 0.38, 0.92],
]);
chord(16, home, 1.6, 0.89);
chord(18.69, open, 1.28, 0.86);
chord(21.34, lift, 0.37, 0.89);
chord(22, suspended, 0.71);
line(22, [
  [5, 59, 0.18, 0.82],
  [7, 61, 0.43, 0.72],
  [10, 56, 0.23, 0.64],
]);
phrase(24, true);

// Quick Save pares down to the bass and a held chord. The opening
// voicing comes back when the saved page crosses into New Tab.
bottom(32, [
  [0, 40, 0.85],
  [10, 38, 0.34, 0.71],
  [16, 37, 0.6],
  [22, 37, 0.14, 0.57],
  [26, 35, 0.4],
  [30, 33, 0.28, 0.71],
  [32, 35, 0.56],
  [38, 42, 0.21, 0.68],
  [42, 40, 0.56],
]);
chord(32, open, 1.4);
chord(33.71, turn, 0.52, 0.7);
chord(34.69, lift, 0.66);
chord(36.35, home, 0.68, 0.89);
chord(38, open, 0.84);
line(32, [
  [6, 61, 0.74, 0.66],
  [14, 59, 0.18, 0.7],
  [20, 56, 0.37, 0.64],
  [33, 66, 0.37, 0.79],
  [36, 61, 0.19, 0.73],
  [40, 59, 0.22, 0.71],
  [45, 56, 0.41, 0.76],
]);
bottom(40, [
  [0, 35, 0.64],
  [6, 35, 0.18, 0.66],
  [11, 42, 0.12, 0.68],
  [12, 33, 0.45, 0.82],
  [16, 40, 0.61],
]);
chord(40, home, 0.61);
chord(42, turn, 0.38, 0.82);
chord(42.69, open, 0.61, 0.89);
line(40, [
  [3, 66, 0.28, 0.83],
  [6, 61, 0.51, 0.75],
  [14, 64, 0.22, 0.62],
  [20, 59, 0.25, 0.7],
]);

// Three spare accents for privacy and the fold. A final chord rings
// through the end card without a second logo jingle.
kick(44, 0.92);
pluck(44, 37, 0.41);
chord(44, lift, 0.54, 0.89);
knock(44.68, true, 0.56);
pluck(45, 33, 0.3, 0.85);
chord(45, suspended, 0.38, 0.82);
knock(45.51, false, 0.58);
kick(46, 0.99);
pluck(46, 35, 0.75);
chord(46, home, 0.87);
felt(46.69, 66, 0.32, 0.72);
felt(47.03, 61, 0.28, 0.82);
knock(47.36, true, 0.51);
kick(47.99, 0.77);
pluck(48, 35, 0.85, 0.85);
chord(48, [47, 54, 59, 61, 64], 1.29, 0.92);

// With the pedal down, a pair of quieter notes bridges the gaps
// between phrases. Take the hammer out of the attack.
function pedal(at, notes, length, v = 1) {
  notes.forEach((note, i) => {
    const [base, id] = nearest(piano, note);
    const side = i % 2 ? 1 : -1;
    sample(
      id,
      at + i * 0.047,
      2 ** ((note - base + side * 0.04) / 12),
      v * 0.112,
      length,
      0.31,
      side * 0.74,
      0.63,
      1250,
      0.19,
    );
  });
}
pedal(0, [54, 61], 1.92);
pedal(2.2, [59, 64], 1.56);
for (const t of [4, 8, 16, 24, 40]) {
  pedal(t, [54, 61], 1.93, 0.89);
  pedal(t + 2, [59, 64], 1.53, 0.81);
}
for (const t of [8, 16, 24, 32]) {
  pedal(t + 4, [54, 59], 1.33, 0.75);
  pedal(t + 5.33, [57, 64], 1.91, 0.86);
}
pedal(32, [59, 64], 2.1);
pedal(34.56, [56, 64], 1.15);
pedal(46, [54, 61], 2.96, 0.89);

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

function key(at, v, transpose = 1, pan = 0) {
  for (const [offset, scale] of [
    [0, 1],
    [0.046, 0.54],
  ]) {
    const click = grain(370, 6600);
    play(
      at + offset,
      0.126,
      v * scale,
      (t) => {
        const p = tau * t * transpose * (offset ? 1.58 : 1);
        return (
          click() * 1.22 * decay(t, 0.007) +
          (0.65 * sin(235 * p) + 0.29 * sin(567 * p) + 0.21 * sin(1532 * p)) * decay(t, 0.013)
        );
      },
      pan,
    );
  }
}

// A sheet sweeps in from the left, its trailing edge flutters as it lands.
function paper(at, gain = 1) {
  for (const [offset, pan, level] of [
    [-0.085, -0.51, 0.88],
    [0, 0.43, 0.68],
  ]) {
    const rustle = grain(290, offset ? 3100 : 2100);
    play(
      at + offset,
      0.126,
      level * gain,
      (t) => {
        const envelope = sin((PI * t) / 0.126) ** 2;
        const flutter = 0.82 + 0.18 * sin(tau * (57 * t - 160 * t * t));
        const flap = sin(tau * (204 * t - 484 * t * t));
        return envelope * (rustle() * flutter * 0.74 + 0.26 * flap);
      },
      pan,
    );
  }
}

// Foley follows contact. No sound during the resize drag, just down and up.
seed = 749034;
for (const [at, transpose, pan] of [
  [9, 1.4, 0],
  [10.5, 0.87, 0],
  [12.5, 1.32, -0.44],
  [13.5, 0.87, 0],
  [15, 0.87, 0],
  [23, 1.43, 0],
  [26.5, 0.84, 0],
  [27.5, 1.33, 0],
  [29.25, 0.89, 0],
  [30.5, 0.89, 0],
  [31.25, 1.33, 0],
  [34, 1.36, 0.31],
  [36, 0.98, 0.2],
  [39.5, 1.21, 0],
  [40.5, 0.69, 0],
  [42.6, 1.42, -0.2],
])
  key(at, 0.16, transpose, pan);

for (const [i, n] of [71, 74, 76, 80, 85].entries()) {
  if (i === 0) continue; // Cream is already selected on entry.
  const pan = [-0.46, -0.31, -0.17, 0.04, -0.46][i];
  const at = 17 + i;
  const f = pitch(n);
  key(at, 0.165, 0.88 + i * 0.16, pan);
  play(
    at + 0.006,
    0.19,
    0.105,
    (t) => {
      const phase = tau * f * (t - 0.0135 * (1 - decay(t, 0.025)));
      return (sin(phase) + 0.14 * sin(phase * 2)) * clamp(t / 0.003) * decay(t, 0.043);
    },
    pan,
  );
}
paper(39.61, 0.215);
paper(46.22, 0.27);
paper(47.37, 0.115);

// A single soft displacement of air as the phone turns edge-on.
const air = grain(55, 240);
let smooth = 0;
play(
  2.49,
  0.79,
  0.53,
  (t) => {
    smooth += 0.038 * (air() - smooth);
    return smooth * sin((PI * t) / 0.79) ** 2;
  },
  -0.15,
);

// A short, damped stereo room around the instruments only.
for (let side = 0; side < 2; side++) {
  for (const ms of [19, 29, 37, 47, 59, 71]) {
    const taps = Math.round((hz * (ms + side * 2.15)) / 1000);
    const line = new Float32Array(taps);
    let last = 0;
    for (let i = 0; i < frames; i++) {
      const j = i % taps;
      last += 0.33 * (line[j] - last);
      line[j] = room[side][i] + 0.69 * last;
      music[side][i] += last * 0.242;
    }
  }
}

function wavFile(name, channels) {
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

  for (let i = 0; i < frames; i++) {
    for (let s = 0; s < 2; s++) {
      const value = channels[s][i];
      if (!Number.isFinite(value) || Math.abs(value) >= 1)
        throw Error('Invalid level at ' + i + ': ' + value);
      wav.writeIntLE(Math.round(value * 8388607), 44 + i * 6 + s * 3, 3);
    }
  }
  writeFileSync(new URL(name, import.meta.url), wav);
}

// Apply the same gain to the separate tracks so they sum to the master.
const mix = stereo();
let env = 0;
for (let i = 0; i < frames; i++) {
  const peak = Math.max(Math.abs(music[0][i] + effects[0][i]), Math.abs(music[1][i] + effects[1][i]));
  env += (peak - env) * (peak > env ? 0.014 : 0.00025);
  const fade = clamp(i / 144) * clamp((frames - i - 1) / (hz * 0.6));
  const gain = (1.51 * fade) / Math.max(1, (env / 0.34) ** 0.6);
  for (let s = 0; s < 2; s++) {
    const x = (music[s][i] + effects[s][i]) * gain;
    const g = gain * (x === 0 ? 1 : (0.82 * Math.tanh(x / 0.82)) / x);
    music[s][i] *= g;
    effects[s][i] *= g;
    mix[s][i] = music[s][i] + effects[s][i];
  }
}
mkdirSync(new URL('./public/', import.meta.url), { recursive: true });
wavFile('./public/score.wav', mix);
if (process.argv.includes('--stems')) {
  wavFile('./out/music.wav', music);
  wavFile('./out/foley.wav', effects);
}
