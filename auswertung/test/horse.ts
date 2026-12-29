// Künstliches Pferd mit bekannter Lösung. Prüft die Rechnung, NICHT, ob ein
// echtes Pferd sich so bewegt: Das zeigt erst ein Ritt mit Video.
import type { Gait, Hand, RawRide } from '../src/types.ts';

/** turn: Grad/s auf dem Bogen (+ = links). arena: Bahn mit Ecken statt Zirkel. */
export interface Part { gait: Gait; s: number; hand: Hand; hz?: number; amp?: number; turn?: number; arena?: boolean }
export interface Options { seed?: number; noise?: number; bias?: number; gaps?: [number, number][]; hiccups?: number[]; asymmetry?: number }

const DEFAULTS = { stand: { hz: 0, amp: 0 }, walk: { hz: 1.8, amp: 0.12 }, trot: { hz: 2.7, amp: 0.6 }, canter: { hz: 1.65, amp: 0.7 } };
const RATE = 480;

export function ride(parts: Part[], o: Options = {}): RawRide {
  let seed = o.seed ?? 1;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  // Zufällige Einbaulage.
  const q = [gauss(), gauss(), gauss(), gauss()], ql = Math.hypot(...q), [w, x, y, z] = q.map((v) => v / ql);
  const R = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]];
  const turnTo = (v: number[]) => R.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
  const raw = { rate: RATE, index: [] as number[], acc: [] as number[][], gyro: [] as number[][] };
  let i = 0, phase = 0, drift = 0, now = 0;
  for (const p of parts) {
    const d = DEFAULTS[p.gait], hz = p.hz ?? d.hz, amp = p.amp ?? d.amp;
    const base = p.turn ?? { stand: 0, walk: 9, trot: 19, canter: 32 }[p.gait];
    for (let k = 0; k < p.s * RATE; k++, i++) {
      now = i / RATE;
      drift += (-drift * 0.5 + gauss() * 0.02) / RATE * 20; // Takt schwankt natürlich leicht
      const slow = (o.hiccups ?? []).some((h) => now >= h && now < h + 0.4) ? 0.7 : 1;
      const before = phase;
      phase += (hz * slow * (1 + drift * 0.1)) / RATE;
      void before;
      const a = 2 * Math.PI * phase, odd = Math.floor(phase) % 2 ? 1 + (o.asymmetry ?? 0) : 1;
      const up = amp * (Math.sin(a) * odd + 0.25 * Math.sin(2 * a + 1));
      const nod = p.gait === 'canter' ? 60 * Math.sin(a + 0.5) : 6 * Math.sin(a);
      const roll = p.gait === 'canter' ? 8 * Math.sin(a) : (p.gait === 'stand' ? 0 : 25) * Math.sin(a / 2);
      const sign = p.hand === 'left' ? 1 : p.hand === 'right' ? -1 : 0;
      // Bahn: Seite geradeaus, dann Ecke; im Mittel dieselbe Drehung.
      const on = !p.arena || (now * base) % 90 > 65;
      const yaw = sign * base * (p.arena ? (on ? 90 / 25 : 0) : 1) + (p.gait === 'stand' ? 0 : 12 * Math.sin(a / 2 + 1));
      if ((o.gaps ?? []).some(([f, t]) => now >= f && now < t)) continue;
      const n = o.noise ?? 0.03;
      raw.index.push(i);
      raw.acc.push(turnTo([0.2 * amp * Math.cos(a) + n * gauss(), 0.1 * amp * Math.sin(a / 2) + n * gauss(), 1 + up + n * gauss()]));
      raw.gyro.push(turnTo([roll + gauss(), nod + gauss(), yaw + gauss()]).map((v) => v + (o.bias ?? 0)));
    }
  }
  return raw;
}
