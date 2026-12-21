import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

// Versilian Studios Chamber Orchestra 2 Community Edition, CC0 1.0.
const revision = '440300901dfe9275fd84e0b7763af1f8443ae62e';
const cache = new URL('./out/vsco-' + revision + '/', import.meta.url);
const drums = 'VSCO 1 Percussion/drums/';
const samples = {
  ...Object.fromEntries(
    ['C3', 'G3', 'C4', 'G4'].map((n) => ['p' + n, 'Keys/Upright Nr1/UR1_' + n + '_pp_RR1']),
  ),
  ...Object.fromEntries(
    ['A#0', 'C1', 'D1', 'F#1'].map((n) => [
      'b' + n,
      'Strings/Solo Contrabass/Pizz/BKCtbss_Pizz_' + n + '_v1_rr1',
    ]),
  ),
  kick: drums + 'bass/bdrum3_mp_1',
  snare: drums + 'snare/drum1/snare1_p_1',
  dry: drums + 'snare/drum1/snare1_nosnare_mp_1',
  rim: drums + 'snare/drum1/snare1_click2',
  high: drums + 'other/ethnic/congo/muted/ethnicHigh_hit_mp_1',
  low: drums + 'other/ethnic/congo/muted/ethnicLow_hit_mp_1',
  ...Object.fromEntries(
    [1, 2, 3, 4].map((i) => ['sh' + i, "VSCO 1 Percussion/varWood/Camo's Shaker/shake" + i]),
  ),
};

export async function recordings() {
  mkdirSync(cache, { recursive: true });
  const result = {};
  const queue = Object.entries(samples);
  async function load() {
    while (queue.length) {
      const [id, path] = queue.shift();
      const file = new URL(encodeURIComponent(id) + '.wav', cache);
      if (!existsSync(file)) {
        const name = path.split('/').map(encodeURIComponent).join('/');
        const url = 'https://raw.githubusercontent.com/sgossner/VSCO-2-CE/' + revision + '/' + name + '.wav';
        const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
        if (!response.ok) throw Error(url + ' ' + response.status);
        const data = Buffer.from(await response.arrayBuffer());
        result[id] = decode(data, id);
        writeFileSync(file, data);
      } else result[id] = decode(readFileSync(file), id);
    }
  }
  await Promise.all(Array.from({ length: 4 }, load));
  return result;
}

// All the selected takes are stereo PCM, either 16 or 24 bit at 44.1 kHz.
function decode(data, id) {
  const size = data.readUInt16LE(34) / 8;
  const start = data.indexOf('data') + 8;
  const length = data.readUInt32LE(start - 4);
  if (
    data.toString('ascii', 0, 4) !== 'RIFF' ||
    data.readUInt16LE(20) !== 1 ||
    data.readUInt16LE(22) !== 2 ||
    data.readUInt32LE(24) !== 44100 ||
    ![2, 3].includes(size) ||
    start < 44 ||
    length + start > data.length ||
    !length ||
    length % (size * 2) !== 0
  ) {
    throw Error('Unexpected PCM format for ' + id);
  }
  // Center the low end and place each instrument in the new room ourselves.
  const pcm = new Float32Array(length / (2 * size));
  let peak = 0;
  for (let i = 0, p = start; i < pcm.length; i++, p += 2 * size) {
    pcm[i] = data.readIntLE(p, size) + data.readIntLE(p + size, size);
    peak = Math.max(peak, Math.abs(pcm[i]));
  }
  if (!peak) throw Error('Silent recording: ' + id);
  const onset = Math.max(0, pcm.findIndex((x) => Math.abs(x) > 0.04 * peak) - 100);
  return pcm.subarray(onset).map((x) => x / peak);
}
