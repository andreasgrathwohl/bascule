import { median } from './rhythm.ts';
import { FS, tone, type Signal } from './signal.ts';
import type { Gait, Movement, Stride } from './types.ts';

/** Kraft unter dem Rumpf in g, ab der er als schwerelos gilt. Annahme. */
export const LIGHT_G = 0.3;

/**
 * Höhe über einen ganzen Ablauf: Danach ist der Rumpf wieder gleich hoch und
 * gleich schnell. Das legt beide Unbekannten beim Aufsummieren fest.
 */
function path(s: Signal, t: number, length: number): Float64Array | null {
  const from = Math.round(t * FS), n = Math.round(length * FS);
  if (from + n > s.n) return null;
  let mean = 0;
  for (let i = from; i < from + n; i++) { if (!s.valid[i]) return null; mean += s.up[i] / n; }
  const v = new Float64Array(n), z = new Float64Array(n);
  let vm = 0;
  for (let k = 1; k < n; k++) v[k] = v[k - 1] + ((s.up[from + k] - mean) * 9.81) / FS;
  for (const x of v) vm += x / n;
  for (let k = 1; k < n; k++) z[k] = z[k - 1] + (v[k] - vm) / FS;
  return z;
}

export function measureMovement(s: Signal, strides: Stride[], gait: Gait): Movement | undefined {
  const step = gait === 'canter' ? 1 : 2, own = strides.filter((q) => q.gait === gait);
  const rise: number[] = [], light: number[] = [], nod: number[] = [];
  // Gleichmaß je zusammenhängendem Stück: Nur dort bleibt gerade und ungerade dasselbe Beinpaar.
  let low = 0, high = 0, run = 0, weight = 0, uneven = 0;
  const flush = () => { if (run >= 8) { uneven += Math.max(Math.abs(low), Math.abs(high)); weight += run; } low = high = run = 0; };
  let next = -1;
  for (let i = 0; i < own.length; i++) {
    const q = own[i];
    if (next >= 0 && q.t < next - q.duration / 2) continue; // jeden Ablauf einmal
    if (Math.abs(q.t - next) > q.duration / 2) flush();
    next = q.t + q.duration * step;
    const z = path(s, q.t, q.duration * step);
    if (!z) { flush(); continue; }
    const range = (a: number, b: number) => { let lo = Infinity, hi = -Infinity; for (let k = a; k < b; k++) { lo = Math.min(lo, z[k]); hi = Math.max(hi, z[k]); } return [lo, hi]; };
    const half = z.length >> 1, a = range(0, step === 1 ? z.length : half), b = step === 1 ? a : range(half, z.length);
    rise.push((a[1] - a[0] + b[1] - b[0]) / 2);
    let l = 0;
    for (let k = 0, from = Math.round(q.t * FS); k < z.length; k++) if (s.up[from + k] + 1 < LIGHT_G) l++;
    light.push(l / FS / step);
    low += a[0] - b[0]; high += a[1] - b[1]; run++;
    if (gait === 'canter' && i % 4 === 0) {
      const from = Math.round(q.t * FS), to = from + Math.round(4 * q.duration * FS), hz = 1 / q.duration;
      if (to <= s.n) { const A = tone(s.tiltA, from, to, hz), B = tone(s.tiltB, from, to, hz); nod.push((2 * 4 * Math.hypot(...A, ...B)) / (2 * Math.PI * hz)); }
    }
  }
  flush();
  if (rise.length < 10) return undefined;
  const r = median(rise);
  return { strides: rise.length, rise: r, light: median(light), symmetry: gait === 'trot' && weight ? Math.max(0, 1 - uneven / weight / r) : null, nod: nod.length ? median(nod) : null };
}
