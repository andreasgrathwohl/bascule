import type { RawRide } from './types.ts';

export const FS = 120; // Hz, reicht für alles unter 50 Hz

export interface Signal {
  n: number;
  /** Beschleunigung nach oben in g, ohne Schwerkraft */
  up: Float64Array;
  /** Drehung um die Hochachse in Grad/s, positiv = nach links */
  yaw: Float64Array;
  /** Drehrate quer zur Hochachse, zwei Richtungen */
  tiltA: Float64Array;
  tiltB: Float64Array;
  valid: Uint8Array;
  /** g und Grad/s in den Achsen des Sensors */
  acc: Float64Array[];
  gyro: Float64Array[];
}

/** Gleitendes Mittel über Fenster ±half, Lücken zählen nicht mit. */
export function smooth(x: Float64Array, valid: Uint8Array, half: number): Float64Array {
  const out = new Float64Array(x.length);
  let sum = 0, count = 0;
  for (let i = -half; i < x.length; i++) {
    const add = i + half, drop = i - half - 1;
    if (add < x.length && valid[add]) { sum += x[add]; count++; }
    if (drop >= 0 && valid[drop]) { sum -= x[drop]; count--; }
    if (i >= 0) out[i] = count ? sum / count : 0;
  }
  return out;
}

/**
 * Bringt die Proben auf 120 Hz und in ein Bezugssystem, das nicht davon
 * abhängt, wie schief der Sensor am Gurt sitzt: Über einige Sekunden gemittelt
 * zeigt die Beschleunigung nach oben, weil das Pferd weder steigt noch sinkt.
 */
export function prepare(raw: RawRide): Signal {
  const count = raw.index.length;
  const first = count ? raw.index[0] : 0;
  const span = count ? raw.index[count - 1] - first + 1 : 0;
  const n = Math.ceil((span / raw.rate) * FS);
  const ch = Array.from({ length: 6 }, () => new Float64Array(n));
  const hits = new Float64Array(n);
  for (let k = 0; k < count; k++) {
    const i = Math.min(n - 1, Math.floor(((raw.index[k] - first) / raw.rate) * FS));
    const a = raw.acc[k], g = raw.gyro[k];
    for (let c = 0; c < 3; c++) { ch[c][i] += a[c]; ch[3 + c][i] += g[c]; }
    hits[i]++;
  }
  const valid = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (!hits[i]) continue;
    valid[i] = 1;
    for (const c of ch) c[i] /= hits[i];
  }
  const mean = [0, 1, 2].map((c) => smooth(ch[c], valid, 2 * FS));
  const s: Signal = { n, valid, acc: ch.slice(0, 3), gyro: ch.slice(3), up: new Float64Array(n), yaw: new Float64Array(n), tiltA: new Float64Array(n), tiltB: new Float64Array(n) };
  for (let i = 0; i < n; i++) {
    if (!valid[i]) continue;
    const m = [mean[0][i], mean[1][i], mean[2][i]];
    const len = Math.hypot(m[0], m[1], m[2]);
    if (len < 0.3) { valid[i] = 0; continue; }
    const u = m.map((v) => v / len);
    const a = [ch[0][i], ch[1][i], ch[2][i]], g = [ch[3][i], ch[4][i], ch[5][i]];
    s.up[i] = a[0] * u[0] + a[1] * u[1] + a[2] * u[2] - len;
    s.yaw[i] = g[0] * u[0] + g[1] * u[1] + g[2] * u[2];
    // Zwei Achsen quer dazu; welche davon vorn ist, spielt hier keine Rolle.
    const k = Math.abs(u[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
    const d = k[0] * u[0] + k[1] * u[1] + k[2] * u[2];
    const p = k.map((v, c) => v - d * u[c]), pl = Math.hypot(p[0], p[1], p[2]);
    const e = p.map((v) => v / pl);
    const f = [u[1] * e[2] - u[2] * e[1], u[2] * e[0] - u[0] * e[2], u[0] * e[1] - u[1] * e[0]];
    s.tiltA[i] = g[0] * e[0] + g[1] * e[1] + g[2] * e[2];
    s.tiltB[i] = g[0] * f[0] + g[1] * f[1] + g[2] * f[2];
  }
  return s;
}

/** Stärkste Frequenz im Bereich */
export function dominant(x: Float64Array, from: number, to: number, lo: number, hi: number, step = 0.02): number {
  let hz = lo, best = 0;
  for (let f = lo; f <= hi; f += step) { const p = power(x, from, to, f); if (p > best) { best = p; hz = f; } }
  return hz;
}

/** Leistung bei einer Frequenz mit Hann-Fenster, Mittelwert entfernt. */
export function power(x: Float64Array, from: number, to: number, hz: number): number {
  const [re, im] = tone(x, from, to, hz);
  return re * re + im * im;
}

/** Schwingung bei einer Frequenz als komplexe Zahl; Betrag = Ausschlag / 4 */
export function tone(x: Float64Array, from: number, to: number, hz: number): [number, number] {
  const n = to - from;
  let mean = 0;
  for (let i = from; i < to; i++) mean += x[i];
  mean /= n;
  let re = 0, im = 0;
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)), v = (x[from + i] - mean) * w, a = (2 * Math.PI * hz * i) / FS;
    re += v * Math.cos(a);
    im -= v * Math.sin(a);
  }
  return [re / n, im / n];
}
