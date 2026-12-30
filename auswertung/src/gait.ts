import { FS, dominant, power, type Signal } from './signal.ts';
import type { Gait, Place, Span } from './types.ts';

/** Grenzwerte. Annahmen, bis Ritte mit Video vorliegen (APP.md §8). */
export const GAIT_LIMITS = {
  standG: 0.03,     // Streuung nach oben, darunter steht das Pferd
  walkG: 0.2,       // darunter Schritt
  walkMaxHz: 2.4,   // schneller ist auch flacher Trab kein Schritt
  canterMaxHz: 2.3, // Galopp: ein Stoß je Sprung, höchstens so schnell
  minSpanS: 2,
  /**
   * Handy am Reiter, abgeglichen an einem echten Ritt von 33 min mit GPS, ohne Video: Schritt bis 0,3 g, Trab ab 0,45 g.
   * Ein ganzer Trabtritt lag bei 1,2 bis 1,42 Hz, ein Galoppsprung bei 1,54 bis 1,76 Hz, dazwischen fast nichts.
   */
  riderWalkG: 0.3,
  risingMaxHz: 1.48,
  /** Anteil des ganzen Ablaufs gegen den halben. Im Galopp etwa gleich stark, beim Traben unter einem Zehntel */
  riderWhole: 0.15,
  /** Kürzerer Galopp ist am Reiter das Durchparieren */
  riderCanterS: 4,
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

  if (place === 'rider') return classifyRider(s, from, to, rms);

  let hz = 0, best = 0;
  for (let f = 1.1; f <= 3.6; f += 0.05) {
    const p = power(s.up, from, to, f);
    if (p > best) { best = p; hz = f; }
  }
  if (rms < GAIT_LIMITS.walkG && hz < GAIT_LIMITS.walkMaxHz) return { gait: 'walk', hz };
  if (hz > GAIT_LIMITS.canterMaxHz) return { gait: 'trot', hz };
  // Passage und Piaffe stoßen so langsam wie Galopp. Der Unterschied: Im
  // Trab wiegt der Rumpf je Diagonale einmal, also halb so schnell wie er
  // stößt; im Galopp nickt er im selben Takt.
  const tilt = (f: number) => power(s.tiltA, from, to, f) + power(s.tiltB, from, to, f);
  return { gait: tilt(hz / 2) > tilt(hz) ? 'trot' : 'canter', hz };
}

/**
 * Am Reiter stößt der Galopp zweimal je Sprung, mal ist der eine, mal der andere Stoß stärker.
 * Gesucht wird deshalb der ganze Ablauf samt seiner doppelten Frequenz, nicht die stärkste Schwingung.
 */
function classifyRider(s: Signal, from: number, to: number, rms: number): Frame {
  let hz = 0, best = 0, whole = 0;
  for (let f = 1.1; f <= 2.25; f += 0.025) {
    const one = power(s.up, from, to, f), two = power(s.up, from, to, 2 * f);
    if (one + two > best) { best = one + two; hz = f; whole = one / (two || 1e-12); }
  }
  if (rms < GAIT_LIMITS.riderWalkG) return { gait: 'walk', hz: dominant(s.up, from, to, 1.1, 2.4, 0.05) };
  return hz > GAIT_LIMITS.risingMaxHz && whole > GAIT_LIMITS.riderWhole ? { gait: 'canter', hz } : { gait: 'trot', hz: 2 * hz };
}

export function findGaits(s: Signal, place?: Place): Span<Gait>[] {
  const frames: Frame[] = [];
  for (let from = 0; from + WINDOW <= s.n; from += HOP) frames.push(classify(s, from, place));
  return joinFrames(frames, s.n, place);
}

/** Fenster im Abstand HOP zu Abschnitten; n = Länge in Proben */
export function joinFrames(frames: Frame[], n: number, place?: Place): Span<Gait>[] {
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
  const least = (g: Gait) => (place === 'rider' && g === 'canter' ? GAIT_LIMITS.riderCanterS : GAIT_LIMITS.minSpanS);
  // Zu kurze Stücke gehen je zur Hälfte an die Nachbarn.
  for (;;) {
    let k = -1;
    spans.forEach((p, i) => { if (p.value && spans.length > 1 && p.to - p.from < least(p.value) && (k < 0 || p.to - p.from < spans[k].to - spans[k].from)) k = i; });
    if (k < 0) break;
    const [p] = spans.splice(k, 1), a = spans[k - 1], b = spans[k];
    const mid = a && b ? (p.from + p.to) / 2 : a ? p.to : p.from;
    if (a) a.to = mid;
    if (b) b.from = mid;
    if (a && b && a.value === b.value) { a.to = b.to; spans.splice(k, 1); }
  }
  return spans.filter((p): p is Span<Gait> => p.value !== null);
}
