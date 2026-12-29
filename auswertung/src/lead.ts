import { FS, dominant, tone, type Signal } from './signal.ts';
import type { Gait, Hand, Jump, LeadReference, Span } from './types.ts';

/** Darunter ist sich die Rechnung nicht sicher und lässt die Stelle aus. */
export const LEAD_MIN_MATCH = 0.4;

/**
 * Links- und Rechtsgalopp sind Spiegelbilder: Der Rumpf schwenkt im selben
 * Takt, nur entgegengesetzt. Welche Richtung zu links gehört, hängt vom Pferd
 * und vom Sitz ab und wird deshalb gelernt: Auf dem Bogen galoppieren Pferde
 * meistens auf der passenden Hand. Wer einen ganzen Ritt lang nur Außengalopp
 * reitet, kehrt das Ergebnis um; dagegen hilft die gemerkte Seite früherer Ritte.
 */
export function findLeads(s: Signal, gaits: Span<Gait>[], hands: Span<Hand>[], jumps: Jump[], known?: LeadReference) {
  const size = 2 * FS, hop = FS / 2, frames: { t: number; re: number; im: number; hand: number }[] = [];
  for (const g of gaits) {
    if (g.value !== 'canter') continue;
    for (let from = Math.ceil(g.from * FS); from + size <= g.to * FS && from + size <= s.n; from += hop) {
      const t = (from + size / 2) / FS;
      if (jumps.some((j) => j.takeoff - 0.3 < (from + size) / FS && j.landing + 0.3 > from / FS)) continue;
      let ok = 0;
      for (let i = from; i < from + size; i++) ok += s.valid[i];
      if (ok < size) continue;
      const hz = dominant(s.up, from, from + size, 1.1, 2.4);
      const [a, b] = tone(s.up, from, from + size, hz), [c, d] = tone(s.yaw, from, from + size, hz), m = Math.hypot(a, b) || 1;
      const h = hands.find((p) => t >= p.from && t < p.to)?.value;
      frames.push({ t, re: (c * a + d * b) / m, im: (d * a - c * b) / m, hand: h === 'left' ? 1 : h === 'right' ? -1 : 0 });
    }
  }
  let ref = known ?? null;
  if (!ref) {
    let re = 0, im = 0, size2 = 0, n = 0;
    for (const f of frames) if (f.hand) { re += f.re * f.hand; im += f.im * f.hand; size2 += Math.hypot(f.re, f.im); n++; }
    // Heben sich die Stellen gegenseitig auf, gibt es nichts zu lernen.
    if (n >= 10 && Math.hypot(re, im) > 0.3 * size2) { const l = Math.hypot(re, im); ref = { re: re / l, im: im / l }; }
  }
  const leads: Span<'left' | 'right'>[] = [];
  let counterCanter = 0;
  if (ref) for (const f of frames) {
    const match = (f.re * ref.re + f.im * ref.im) / (Math.hypot(f.re, f.im) || 1);
    if (Math.abs(match) < LEAD_MIN_MATCH) continue;
    const value = match > 0 ? 'left' as const : 'right' as const, from = f.t - hop / FS / 2, to = from + hop / FS, last = leads.at(-1);
    if (f.hand && (f.hand > 0) !== (match > 0)) counterCanter += hop / FS;
    if (last && last.value === value && from - last.to < 0.01) last.to = to;
    else leads.push({ from, to, value });
  }
  return { leads, counterCanter, leadReference: ref };
}
