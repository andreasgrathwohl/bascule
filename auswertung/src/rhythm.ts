import { FS, power, smooth, type Signal } from './signal.ts';
import type { Gait, Rhythm, Span, Stride } from './types.ts';

export const RHYTHM_LIMITS = {
  /** Weiter weg vom eigenen Takt gilt als Taktverlust */
  steady: 0.06,
  /** Verglichen wird mit so vielen Tritten davor und danach */
  neighbours: 5,
};

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Zeitpunkte gleicher Stelle in jedem Stoß: Nulldurchgang nach oben, zwischen den Proben genau. */
function beats(x: Float64Array, s: Signal, from: number, to: number, period: number): number[] {
  const out: number[] = [];
  let low = 0, level = 0;
  for (let i = from; i < to; i++) level += x[i] ** 2;
  level = Math.sqrt(level / Math.max(1, to - from));
  for (let i = from + 1; i < to; i++) {
    if (!s.valid[i]) { low = 0; out.push(NaN); continue; }
    low = Math.min(low, x[i]);
    if (x[i - 1] < 0 && x[i] >= 0 && low < -0.4 * level) {
      const t = (i - 1 + x[i - 1] / (x[i - 1] - x[i])) / FS, last = out.at(-1);
      low = 0;
      if (last !== undefined && t - last < 0.5 * period) continue; // Zittern um null
      out.push(t);
    }
  }
  return out;
}

export function findStrides(s: Signal, gaits: Span<Gait>[]): Stride[] {
  const strides: Stride[] = [];
  for (const g of gaits) {
    if (g.value === 'stand') continue;
    // Ränder weglassen: Übergänge sind kein Taktfehler.
    const from = Math.ceil((g.from + 0.5) * FS), to = Math.min(s.n, Math.floor((g.to - 0.5) * FS));
    if (to - from < 3 * FS) continue;
    // Takt des ganzen Abschnitts, höchstens 20 s aus der Mitte.
    const mid = (from + to) >> 1, half = Math.min(10 * FS, (to - from) >> 1);
    const [a, b] = g.value === 'canter' ? [1.1, 2.4] : g.value === 'trot' ? [1.5, 3.6] : [1.1, 2.4];
    let hz = a, best = 0;
    for (let f = a; f <= b; f += 0.02) { const p = power(s.up, mid - half, mid + half, f); if (p > best) { best = p; hz = f; } }
    // Zweimal über ein Drittel des Takts glätten lässt nur die Grundschwingung stehen.
    const w = Math.max(1, Math.round(FS / hz / 6));
    const slow = smooth(s.up, s.valid, Math.round(FS / hz));
    const x = smooth(smooth(s.up, s.valid, w), s.valid, w);
    for (let i = from; i < to; i++) x[i] -= slow[i];
    const t = beats(x, s, from, to, 1 / hz);
    // Ein ganzer Schritt oder Trabtritt hat zwei Stöße, ein Galoppsprung einen.
    // Über beide gemessen fällt ungleiches Auffußen links/rechts heraus.
    const step = g.value === 'canter' ? 1 : 2, own: Stride[] = [];
    for (let i = 0; i + step < t.length; i += 1) {
      const d = t[i + step] - t[i];
      if (Number.isFinite(d) && !t.slice(i, i + step).some(Number.isNaN) && d < (1.8 * step) / hz) own.push({ t: t[i], duration: d / step, gait: g.value, deviation: null });
    }
    own.forEach((q, i) => {
      const near = own.slice(Math.max(0, i - RHYTHM_LIMITS.neighbours), i + RHYTHM_LIMITS.neighbours + 1).filter((n) => Math.abs(n.t - q.t) < 6).map((n) => n.duration);
      if (near.length >= RHYTHM_LIMITS.neighbours) q.deviation = q.duration / median(near) - 1;
    });
    strides.push(...own);
  }
  return strides;
}

export function summarize(strides: Stride[], gait: Gait): Rhythm | undefined {
  const own = strides.filter((q) => q.gait === gait), rated = own.filter((q) => q.deviation !== null);
  if (rated.length < 10) return undefined; // zu wenig für eine Aussage
  const off = rated.filter((q) => Math.abs(q.deviation!) > RHYTHM_LIMITS.steady);
  const losses: number[] = [];
  let last = -Infinity;
  for (const q of off) { if (q.t - last > 2) losses.push(q.t); last = q.t; }
  return { strides: own.length, perMinute: 60 / median(own.map((q) => q.duration)) / (gait === 'canter' ? 1 : 2), steady: 1 - off.length / rated.length, losses };
}
