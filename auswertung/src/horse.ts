// Künstliches Pferd mit bekannter Lösung. Prüft die Rechnung, NICHT, ob ein
// echtes Pferd sich so bewegt: Das zeigt erst ein Ritt mit Video.
import type { Gait, Hand, RawRide, TrackPoint } from './types.ts';

/** turn: Grad/s auf dem Bogen (+ = links). arena: Bahn mit Ecken statt Zirkel. */
export interface Part { gait: Gait; s: number; hand: Hand; hz?: number; amp?: number; turn?: number; arena?: boolean; lead?: 'left' | 'right';
  /** Flugzeiten der Sprünge, `every` ganze Galoppsprünge dazwischen */
  jumps?: number[]; every?: number;
  /** Tempo in m/min, nur für track() */
  v?: number }
export interface Truth { takeoff: number; landing: number; height: number }
export interface Options { seed?: number; noise?: number; bias?: number; gaps?: [number, number][]; hiccups?: number[]; asymmetry?: number }

const DEFAULTS = { stand: { hz: 0, amp: 0 }, walk: { hz: 1.8, amp: 0.12 }, trot: { hz: 2.7, amp: 0.6 }, canter: { hz: 1.65, amp: 0.7 } };
const RATE = 480;

/** Höhe im Galopp als Vielfaches von amp·g/ω², aus up = amp·(sin a + ¼ sin(2a + 1)) */
const shape = (a: number) => -(Math.sin(a) + Math.sin(2 * a + 1) / 16);
const LOW = Array.from({ length: 2000 }, (_, k) => k / 2000).reduce((b, p) => (shape(2 * Math.PI * p) < shape(2 * Math.PI * b) ? p : b), 0);
/** Mittlere Höhe über dem tiefsten Punkt */
const meanLevel = (amp: number, hz: number) => (-shape(2 * Math.PI * LOW) * amp * 9.81) / (2 * Math.PI * hz) ** 2;
/** Vertikale Bewegung, die dieses Pferd wirklich macht */
export function trueRise(amp: number, hz: number) {
  const z = Array.from({ length: 2000 }, (_, k) => shape((2 * Math.PI * k) / 2000));
  return ((Math.max(...z) - Math.min(...z)) * amp * 9.81) / (2 * Math.PI * hz) ** 2;
}

export function ride(parts: Part[], o: Options = {}): RawRide & { truth: Truth[]; starts: number[] } {
  let seed = o.seed ?? 1;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  // Zufällige Einbaulage.
  const q = [gauss(), gauss(), gauss(), gauss()], ql = Math.hypot(...q), [w, x, y, z] = q.map((v) => v / ql);
  const R = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]];
  const turnTo = (v: number[]) => R.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
  const raw = { rate: RATE, index: [] as number[], acc: [] as number[], gyro: [] as number[], truth: [] as Truth[], starts: [] as number[] };
  let i = 0, phase = 0, drift = 0, now = 0;
  const emit = (acc: number[], gyro: number[]) => {
    const t = i / RATE, n = o.noise ?? 0.03;
    if ((o.gaps ?? []).some(([f, e]) => t >= f && t < e)) return;
    raw.index.push(i);
    raw.acc.push(...turnTo(acc.map((v) => v + n * gauss())).map((v) => Math.max(-16, Math.min(16, v))));
    raw.gyro.push(...turnTo(gyro.map((v) => v + gauss())).map((v) => v + (o.bias ?? 0)));
  };
  /**
   * Sprung ab dem tiefsten Punkt des Galoppsprungs: abdrücken, fliegen, auffangen.
   * Symmetrisch, also endet er so hoch und so schnell, wie er begann. Der Rumpf
   * kippt dabei 25° hoch und wieder hinunter.
   */
  const jump = (air: number, level: number) => {
    const push = 0.22, len = 2 * push + air, F = (Math.PI * air) / (4 * push), start = i / RATE;
    let v = 0, z = 0, top = 0;
    for (let k = 0; k < len * RATE; k++, i++) {
      const t = k / RATE, on = t < push ? Math.sin((Math.PI * t) / push) : t >= push + air ? Math.sin((Math.PI * (t - push - air)) / push) : null;
      const up = on === null ? -1 : F * on;
      v += (up * 9.81) / RATE; z += v / RATE; top = Math.max(top, z);
      const u = t / len, tilt = (25 * Math.PI / 180) * Math.sin(2 * Math.PI * u), rate = (25 / len) * 2 * Math.PI * Math.cos(2 * Math.PI * u);
      const f = up + 1, c = Math.cos(tilt), q = Math.sin(tilt);
      emit([-q * f, 0, c * f], [0, rate, 0]);
    }
    raw.truth.push({ takeoff: start + push, landing: start + push + air, height: top - level });
  };
  for (const p of parts) {
    raw.starts.push(i / RATE);
    const todo = [...(p.jumps ?? [])];
    let wait = 8;
    const d = DEFAULTS[p.gait], hz = p.hz ?? d.hz, amp = p.amp ?? d.amp;
    const base = p.turn ?? { stand: 0, walk: 9, trot: 19, canter: 32 }[p.gait];
    for (let k = 0; k < p.s * RATE; k++, i++) {
      now = i / RATE;
      drift += (-drift * 0.5 + gauss() * 0.02) / RATE * 20; // Takt schwankt natürlich leicht
      const slow = (o.hiccups ?? []).some((h) => now >= h && now < h + 0.4) ? 0.7 : 1;
      phase += (hz * slow * (1 + drift * 0.1)) / RATE;
      if (todo.length && Math.floor(phase - LOW) > Math.floor(phase - LOW - hz / RATE) && --wait <= 0) {
        jump(todo.shift()!, meanLevel(amp, hz));
        wait = p.every ?? 6;
      }
      const a = 2 * Math.PI * phase, odd = Math.floor(phase) % 2 ? 1 + (o.asymmetry ?? 0) : 1;
      const up = amp * (Math.sin(a) * odd + 0.25 * Math.sin(2 * a + 1));
      const nod = p.gait === 'canter' ? 60 * Math.sin(a + 0.5) : 6 * Math.sin(a);
      const roll = p.gait === 'canter' ? 8 * Math.sin(a) : (p.gait === 'stand' ? 0 : 25) * Math.sin(a / 2);
      const sign = p.hand === 'left' ? 1 : p.hand === 'right' ? -1 : 0;
      // Bahn: Seite geradeaus, dann Ecke; im Mittel dieselbe Drehung.
      const on = !p.arena || (now * base) % 90 > 65;
      const swing = p.gait === 'canter' ? 20 * ((p.lead ?? p.hand) === 'right' ? -1 : 1) * Math.sin(a + 1.2) : 0;
      const yaw = swing + sign * base * (p.arena ? (on ? 90 / 25 : 0) : 1) + (p.gait === 'stand' ? 0 : 12 * Math.sin(a / 2 + 1));
      emit([0.2 * amp * Math.cos(a), 0.1 * amp * Math.sin(a / 2), 1 + up], [roll, nod, yaw]);
    }
  }
  return raw;
}

export interface Outside { hill?: (metres: number) => number; noise?: number; seed?: number; /** Zeit, die jeder Sprung kostet */ jumpCost?: number; gaps?: [number, number][] }
/** GPS-Spur zu einem künstlichen Ritt, 10 Hz, mit bekanntem Weg und bekannter Höhe */
export function track(parts: Part[], r: RawRide & { truth: Truth[]; starts: number[] }, o: Outside = {}): { points: TrackPoint[]; distance: number } {
  let seed = o.seed ?? 5;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const hill = o.hill ?? (() => 0), n = o.noise ?? 1, end = r.index[r.index.length - 1] / r.rate, points: TrackPoint[] = [];
  const NORMAL = { stand: 0, walk: 102, trot: 222, canter: 372 }, off = [0, 0, 0];
  let v = 0, east = 0, north = 0, d = 0, heading = 0.6;
  for (let k = 0, i = 0; k / 10 < end; k++) {
    const t = k / 10;
    while (i + 1 < parts.length && t >= r.starts[i + 1]) i++;
    const p = parts[i], jump = r.truth.reduce((s, j) => s + Math.exp(-(((t - (j.takeoff + j.landing) / 2) / 1.1) ** 2)), 0);
    v += ((p.v ?? NORMAL[p.gait]) - v) * 0.08;
    const now = v * (1 - ((o.jumpCost ?? 0) / (1.1 * Math.sqrt(Math.PI))) * jump), z = hill(d);
    heading += (((p.hand === 'left' ? 1 : p.hand === 'right' ? -1 : 0) * (p.turn ?? 3)) * Math.PI) / 1800;
    east += (now / 600) * Math.cos(heading); north += (now / 600) * Math.sin(heading); d += now / 600;
    off.forEach((x, c) => { off[c] = x * 0.997 + gauss() * n * (c === 2 ? 0.2 : 0.09); }); // GPS-Fehler wandern langsam
    if ((o.gaps ?? []).some(([a, b]) => t >= a && t < b)) continue;
    points.push({ t, east: east + off[0], north: north + off[1], height: 420 + z + off[2], v: Math.max(0, now + gauss() * 3.6 * n), up: (hill(d) - z) * 10 + gauss() * 0.12 * n, hAcc: 1.8, sAcc: 0.2 });
  }
  return { points, distance: d };
}
