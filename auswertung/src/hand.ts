import { FS, smooth, type Signal } from './signal.ts';
import type { Gait, Hand, Span } from './types.ts';

type Turning = Pick<Signal, 'n' | 'yaw' | 'valid'>;

export const HAND_LIMITS = {
  /** Grad/s: darunter gilt der Weg als gerade. Fängt den Nullfehler des Kreisels ab. */
  turnDps: 4,
  /** So viel muss es andersherum gehen, bevor die Hand gewechselt hat: mehr als eine Ecke. */
  changeDeg: 100,
  /** Sekunden ohne Bogen, ab denen es keine Hand mehr gibt (eine lange Seite ist kürzer) */
  straightS: { stand: Infinity, walk: 45, trot: 22, canter: 14 } satisfies Record<Gait, number>,
};

/** Eigener Nullpunkt des Kreisels aus den Zeiten, in denen das Pferd steht. */
function bias(yaw: Float64Array, s: Turning, gaits: Span<Gait>[]): number {
  const v: number[] = [];
  for (const g of gaits) if (g.value === 'stand') for (let i = Math.ceil((g.from + 1) * FS); i < (g.to - 1) * FS; i += 12) if (s.valid[i]) v.push(yaw[i]);
  if (v.length < 30) return 0;
  v.sort((a, b) => a - b);
  const m = v[v.length >> 1];
  return Math.abs(m) < 3 ? m : 0; // mehr wäre kein Nullfehler, sondern eine Drehung im Stand
}

/**
 * Folgt der Richtung des Pferds. Die Hand wechselt dort, wo der Bogen beginnt,
 * der es um mehr als eine Ecke andersherum führt.
 */
export function findHands(s: Turning, gaits: Span<Gait>[]): { spans: Span<Hand>[]; changes: number } {
  const yaw = smooth(s.yaw, s.valid, FS);
  const zero = bias(yaw, s, gaits);
  const turning = (i: number) => s.valid[i] === 1 && Math.abs(yaw[i] - zero) > HAND_LIMITS.turnDps;

  const flips: { at: number; hand: 'left' | 'right' }[] = [];
  let heading = 0, hi = 0, lo = 0, hiAt = 0, loAt = 0, dir = 0;
  for (let i = 0; i < s.n; i++) {
    if (!turning(i)) continue;
    heading += (yaw[i] - zero) / FS;
    if (heading >= hi) { hi = heading; hiAt = i; }
    if (heading <= lo) { lo = heading; loAt = i; }
    if (dir <= 0 && heading - lo > HAND_LIMITS.changeDeg) {
      flips.push({ at: dir ? loAt : 0, hand: 'left' });
      dir = 1; hi = heading; hiAt = i;
    } else if (dir >= 0 && hi - heading > HAND_LIMITS.changeDeg) {
      flips.push({ at: dir ? hiAt : 0, hand: 'right' });
      dir = -1; lo = heading; loAt = i;
    }
  }

  // Lange Strecken ohne Bogen haben keine Hand.
  const spans: Span<Hand>[] = [];
  const push = (from: number, to: number, value: Hand) => {
    if (to <= from) return;
    const last = spans.at(-1);
    if (last && last.value === value && Math.abs(last.to - from) < 1e-9) last.to = to;
    else spans.push({ from, to, value });
  };
  const straight: [number, number][] = [];
  for (const g of gaits) {
    let start = Math.round(g.from * FS);
    const end = Math.min(s.n, Math.round(g.to * FS));
    for (let i = start; i <= end; i++) {
      if (i < end && !turning(i)) continue;
      if ((i - start) / FS > HAND_LIMITS.straightS[g.value]) straight.push([start, i]);
      start = i + 1;
    }
  }
  const base = flips.length ? flips.map((f, k) => ({ from: f.at, to: flips[k + 1]?.at ?? s.n, hand: f.hand as Hand })) : [{ from: 0, to: s.n, hand: 'straight' as Hand }];
  for (const b of base) {
    let at = b.from;
    for (const [from, to] of straight) {
      const a = Math.max(from, b.from), z = Math.min(to, b.to);
      if (z <= a) continue;
      push(at / FS, a / FS, b.hand);
      push(a / FS, z / FS, 'straight');
      at = z;
    }
    push(at / FS, b.to / FS, b.hand);
  }
  return { spans, changes: Math.max(0, flips.length - 1) };
}
