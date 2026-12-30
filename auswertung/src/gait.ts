import { FS, power, type Signal } from './signal.ts';
import type { Gait, Place, Span } from './types.ts';

/** Grenzwerte. Annahmen, bis Ritte mit Video vorliegen (APP.md §8). */
export const GAIT_LIMITS = {
  standG: 0.03,     // Streuung nach oben, darunter steht das Pferd
  walkG: 0.2,       // darunter Schritt
  walkMaxHz: 2.4,   // schneller ist auch flacher Trab kein Schritt
  canterMaxHz: 2.3, // Galopp: ein Stoß je Sprung, höchstens so schnell
  minSpanS: 2,
  /** Handy am Reiter: Leichttraben hebt ihn einmal je ganzem Trabtritt (1,2 bis 1,45 Hz), Galopp ist schneller */
  risingMaxHz: 1.48,
};

export const WINDOW = 4 * FS, HOP = FS / 2;

export interface Frame { gait: Gait | null; hz: number }

export function classify(s: Signal, from: number, place?: Place): Frame {
  const to = from + WINDOW;
  let ok = 0, sum = 0, sum2 = 0;
  for (let i = from; i < to; i++) if (s.valid[i]) { ok++; sum += s.up[i]; sum2 += s.up[i] ** 2; }
  if (ok < WINDOW * 0.8) return { gait: null, hz: 0 };
  const rms = Math.sqrt(Math.max(0, sum2 / ok - (sum / ok) ** 2));
  if (rms < GAIT_LIMITS.standG) return { gait: 'stand', hz: 0 };

  let hz = 0, best = 0;
  for (let f = 1.1; f <= 3.6; f += 0.05) {
    const p = power(s.up, from, to, f);
    if (p > best) { best = p; hz = f; }
  }
  if (rms < GAIT_LIMITS.walkG && hz < GAIT_LIMITS.walkMaxHz) return { gait: 'walk', hz };
  if (hz > GAIT_LIMITS.canterMaxHz) return { gait: 'trot', hz };
  if (place === 'rider') return hz < GAIT_LIMITS.risingMaxHz ? { gait: 'trot', hz: 2 * hz } : { gait: 'canter', hz };
  // Passage und Piaffe stoßen so langsam wie Galopp. Der Unterschied: Im
  // Trab wiegt der Rumpf je Diagonale einmal, also halb so schnell wie er
  // stößt; im Galopp nickt er im selben Takt.
  const tilt = (f: number) => power(s.tiltA, from, to, f) + power(s.tiltB, from, to, f);
  return { gait: tilt(hz / 2) > tilt(hz) ? 'trot' : 'canter', hz };
}

export function findGaits(s: Signal, place?: Place): Span<Gait>[] {
  const frames: Frame[] = [];
  for (let from = 0; from + WINDOW <= s.n; from += HOP) frames.push(classify(s, from, place));
  return joinFrames(frames, s.n);
}

/** Fenster im Abstand HOP zu Abschnitten; n = Länge in Proben */
export function joinFrames(frames: Frame[], n: number): Span<Gait>[] {
  if (!frames.length) return [];
  // Mehrheit über 5 Fenster nimmt einzelne Ausreißer (Sprung, Stolpern) weg.
  const votes = frames.map((_, i) => {
    const count = new Map<Gait | null, number>();
    for (let k = Math.max(0, i - 2); k <= Math.min(frames.length - 1, i + 2); k++) count.set(frames[k].gait, (count.get(frames[k].gait) ?? 0) + 1);
    const own = frames[i].gait;
    return [...count].reduce((a, b) => (b[1] > a[1] || (b[1] === a[1] && b[0] === own) ? b : a))[0];
  });
  const spans: Span<Gait | null>[] = [];
  votes.forEach((g, i) => {
    // Jedes Fenster steht für die halbe Sekunde um seine Mitte.
    const from = i ? (i * HOP + WINDOW / 2 - HOP / 2) / FS : 0;
    const to = i === votes.length - 1 ? n / FS : (i * HOP + WINDOW / 2 + HOP / 2) / FS;
    const last = spans.at(-1);
    if (last && last.value === g) last.to = to;
    else spans.push({ from, to, value: g });
  });
  // Zu kurze Stücke gehen je zur Hälfte an die Nachbarn.
  for (;;) {
    let k = -1;
    spans.forEach((p, i) => { if (p.value && spans.length > 1 && p.to - p.from < GAIT_LIMITS.minSpanS && (k < 0 || p.to - p.from < spans[k].to - spans[k].from)) k = i; });
    if (k < 0) break;
    const [p] = spans.splice(k, 1), a = spans[k - 1], b = spans[k];
    const mid = a && b ? (p.from + p.to) / 2 : a ? p.to : p.from;
    if (a) a.to = mid;
    if (b) b.from = mid;
    if (a && b && a.value === b.value) { a.to = b.to; spans.splice(k, 1); }
  }
  return spans.filter((p): p is Span<Gait> => p.value !== null);
}
