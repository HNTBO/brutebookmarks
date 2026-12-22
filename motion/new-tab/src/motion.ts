import palette from '../palette.json';
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';

export const ink = '#000c17',
  cream = palette.darkAccent,
  paper = '#f8fcff';
export const mix = (a: number, b: number, p: number) => a + (b - a) * p;
export const smooth = (u: number) => u * u * (3 - 2 * u);
export const waveEase = (u: number) => u - 0.058 * Math.sin(2 * Math.PI * u);
export const swift = Easing.bezier(0.16, 1, 0.28, 1);
export const glide = Easing.bezier(0.73, 0, 0.24, 1);
export const progress = (t: number, a: number, b: number, easing = glide) =>
  interpolate(t, [a, b], [0, 1], { easing, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
export function useTime() {
  return useCurrentFrame() / useVideoConfig().fps;
}
export type Box = { id: string; x: number; y: number; w: number; h: number };
export const heroY = 149;
