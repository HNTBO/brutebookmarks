import { Easing } from 'remotion';

const glide = Easing.bezier(0.57, 0, 0.24, 1);
const point = (x: number, y: number, name: string) => ({ x, y, name });
const leg = (start: number, end: number, t: number) =>
  glide(Math.max(0, Math.min(1, (t - start) / (end - start))));

// Shared coordinates in the 1440 × 940 browser viewport. The pointer travels
// with the footage through a separate camera move in Dashboard.
export function pointer(frame: number) {
  const t = frame / 60;
  if (frame < 630) {
    const approach = 1 - leg(8.09, 8.94, t);
    const drag = leg(9, 10.32, t);
    const name = frame < 518 ? 'base' : frame < 540 ? 'hover' : frame < 620 ? 'card-' + frame : 'insert';
    return point(
      651 + 465 * approach - 585 * drag,
      308 + 242 * approach + 228 * drag - 25 * Math.sin(Math.PI * drag),
      name,
    );
  }
  if (frame < 810) {
    const leave = leg(10.61, 11.38, t);
    const arrive = leg(11.53, 12.41, t);
    const drag = leg(12.5, 13.29, t);
    const name = frame < 750 ? 'moved' : frame < 798 ? 'category-' + frame : 'merge';
    return point(
      66 + 238 * leave - 173 * arrive + 169 * drag,
      536 + 23 * leave + 139 * arrive - 178 * drag,
      name,
    );
  }
  const tab = leg(13.71, 14.91, t);
  const leave = leg(15.09, 15.77, t);
  return point(
    300 - 37 * tab + 163 * leave,
    520 - 72 * tab + 32 * leave,
    frame < 859 ? 'group' : frame < 900 ? 'tab' : 'play',
  );
}
