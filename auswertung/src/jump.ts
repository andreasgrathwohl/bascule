import { FS, dominant, smooth, type Signal } from './signal.ts';
import type { Gait, Jump, RawRide, Span } from './types.ts';

/** Annahmen, bis Sprünge mit Video vorliegen. */
export const JUMP_LIMITS = {
  /** Darunter trägt der Boden den Rumpf kaum: Flug */
  airG: 0.45,
  minAirS: 0.22,
  maxAirS: 1.1,
  /** So viel länger als die leichte Phase im eigenen Galopp */
  overCanter: 1.4,
  minLandingG: 1.6,
  /** Hindernisse in kürzerem Abstand gelten als Folge */
  lineS: 8,
};

const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];

export function findJumps(s: Signal, gaits: Span<Gait>[], raw: RawRide): Jump[] {
  const mag = new Float64Array(s.n);
  for (let i = 0; i < s.n; i++) mag[i] = Math.hypot(s.acc[0][i], s.acc[1][i], s.acc[2][i]);
  const soft = smooth(mag, s.valid, 2);
  const runs: [number, number][] = [];
  for (let i = 0, start = -1; i <= s.n; i++) {
    const low = i < s.n && s.valid[i] === 1 && soft[i] < JUMP_LIMITS.airG;
    if (low && start < 0) start = i;
    if (!low && start >= 0) {
      const last = runs.at(-1);
      if (last && start - last[1] < 0.04 * FS) last[1] = i; // kurzes Zucken im Flug
      else runs.push([start, i]);
      start = -1;
    }
  }
  const inGait = (i: number, g: Gait) => gaits.some((p) => p.value === g && i / FS >= p.from && i / FS < p.to);
  const own = runs.filter((r) => r[1] - r[0] > 0.04 * FS && inGait(r[0], 'canter')).map((r) => r[1] - r[0]);
  const least = Math.max(JUMP_LIMITS.minAirS * FS, own.length >= 8 ? median(own) * JUMP_LIMITS.overCanter : 0);

  const jumps: Jump[] = [];
  const canter = gaits.filter((g) => g.value === 'canter' && g.to - g.from > 4);
  for (const [a, b] of runs) {
    const air = b - a;
    if (air < least || air > JUMP_LIMITS.maxAirS * FS || inGait(a, 'stand')) continue;
    const landingG = peak(raw, s, a / FS, b / FS + 0.25, b / FS);
    if (landingG < JUMP_LIMITS.minLandingG) continue;
    const takeoff = a / FS, landing = b / FS, last = jumps.at(-1);
    // Eigener Galopptakt in der Nähe, für Höhe und Zählen.
    const near = canter.sort((p, q) => dist(p, takeoff) - dist(q, takeoff))[0];
    let period = 0.6;
    if (near) {
      const to = Math.min(a, Math.floor(near.to * FS)), from = Math.max(Math.floor(near.from * FS), to - 4 * FS);
      if (to - from >= 2 * FS) period = 1 / dominant(s.up, from, to, 1.1, 2.4);
    }
    const gap = last ? takeoff - last.landing : Infinity;
    const v = raw.speed?.filter((p) => p.t > takeoff - 1 && p.t < landing + 0.5).map((p) => p.v) ?? [];
    jumps.push({
      takeoff, landing, airTime: air / FS, height: height(s, a, b, Math.round(period * FS)),
      width: v.length >= 3 ? (median(v) / 60) * (air / FS) : null, landingG, approach: [],
      // Auffangen und Abdrücken dauern zusammen etwa zwei Drittel eines Galoppsprungs.
      stridesSinceLast: gap < JUMP_LIMITS.lineS ? Math.max(0, Math.round(gap / period - 0.65)) : null,
    });
  }
  return jumps;
}

const dist = (g: Span<Gait>, t: number) => (t < g.from ? g.from - t : t > g.to ? t - g.to : 0);

/** Größter Stoß; über 14 g zählt der ±80-g-Kanal. */
function peak(raw: RawRide, s: Signal, from: number, to: number, after: number): number {
  let best = 0;
  const first = raw.index[0], idx = (t: number) => first + t * raw.rate;
  let lo = 0, hi = raw.index.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (raw.index[m] < idx(Math.max(from, after - 0.05))) lo = m + 1; else hi = m; }
  for (let k = lo; k < raw.index.length && raw.index[k] < idx(to); k++) best = Math.max(best, Math.hypot(raw.acc[3 * k], raw.acc[3 * k + 1], raw.acc[3 * k + 2]));
  for (const h of raw.high ?? []) if (h.index >= idx(after - 0.05) && h.index < idx(to)) best = Math.max(best, Math.hypot(h.g[0], h.g[1], h.g[2]));
  return s.n ? best : 0;
}

/**
 * Weg nach oben. Die Drehraten richten jede Messung auf dieselbe Lage aus; was
 * im Mittel übrig bleibt, ist die Schwerkraft. Danach zweimal aufsummieren. Vor
 * und nach dem Sprung hebt und senkt sich das Pferd im Mittel nicht, damit
 * verschwinden die Fehler. Gilt für ebenen Boden.
 */
function height(s: Signal, a: number, b: number, period: number): number | null {
  const margin = Math.round(0.3 * FS), from = a - margin - period, to = b + margin + period;
  if (from < 0 || to > s.n) return null;
  const n = to - from, w: number[][] = [];
  let R = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const sum = [0, 0, 0];
  for (let k = 0; k < n; k++) {
    const i = from + k;
    if (!s.valid[i]) return null;
    const v = [s.acc[0][i], s.acc[1][i], s.acc[2][i]];
    const q = [0, 1, 2].map((r) => R[3 * r] * v[0] + R[3 * r + 1] * v[1] + R[3 * r + 2] * v[2]);
    q.forEach((x, c) => { sum[c] += x; });
    w.push(q);
    R = turn(R, [0, 1, 2].map((c) => ((s.gyro[c][i] * Math.PI) / 180) / FS));
  }
  const len = Math.hypot(sum[0], sum[1], sum[2]);
  if (len / n < 0.7 || len / n > 1.3) return null;
  const u = sum.map((x) => x / len), vel = new Float64Array(n), z = new Float64Array(n);
  for (let k = 1; k < n; k++) vel[k] = vel[k - 1] + ((w[k][0] * u[0] + w[k][1] * u[1] + w[k][2] * u[2] - 1) * 9.81) / FS;
  const mean = (x: Float64Array, p: number) => { let t = 0; for (let k = p; k < p + period; k++) t += x[k]; return t / period; };
  const far = n - period, v0 = mean(vel, 0), v1 = mean(vel, far), half = (period - 1) / 2;
  for (let k = 0; k < n; k++) vel[k] -= v0 + ((v1 - v0) * (k - half)) / far;
  for (let k = 1; k < n; k++) z[k] = z[k - 1] + (vel[k] + vel[k - 1]) / 2 / FS;
  const z0 = mean(z, 0), z1 = mean(z, far);
  let top = -Infinity;
  for (let k = a - from; k < b - from; k++) top = Math.max(top, z[k] - z0 - ((z1 - z0) * (k - half)) / far);
  return top > 0 && top < 3 ? top : null;
}

/** Dreht R um den kleinen Winkel d (Rodrigues). */
function turn(R: number[], d: number[]): number[] {
  const t = Math.hypot(d[0], d[1], d[2]);
  if (t < 1e-9) return R;
  const [x, y, z] = d.map((v) => v / t), c = Math.cos(t), s = Math.sin(t), k = 1 - c;
  const D = [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
  return [0, 1, 2].flatMap((r) => [0, 1, 2].map((q) => R[3 * r] * D[q] + R[3 * r + 1] * D[3 + q] + R[3 * r + 2] * D[6 + q]));
}
