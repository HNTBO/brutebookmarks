// The controller moves with the header. X changes the page width and Y changes the cards.
export const lastSample = 105;
export function sizeAt(sample: number) {
  const keys = [
    [0, 100, 112],
    [27, 51, 70],
    [54, 99, 70],
    [77, 97, 118],
    [94, 64, 88],
    [105, 80, 112],
  ];
  const i = keys.findIndex(([frame]) => frame >= sample);
  const [end, width, size] = keys[i];
  const [start, w0, s0] = keys[Math.max(0, i - 1)];
  const k = i === 0 ? 1 : 0.5 - 0.5 * Math.cos((Math.PI * (sample - start)) / (end - start));
  const page = Math.round(w0 + (width - w0) * k);
  const card = Math.round(s0 + (size - s0) * k);
  return {
    page,
    card,
    left: 1200 + page * 4 - 274,
    x: 8 + ((page - 50) * 184) / 50,
    y: 8 + ((card - 60) * 84) / 60,
  };
}
