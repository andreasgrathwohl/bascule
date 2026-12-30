import { measureCourse } from './course.ts';
import { findGaits } from './gait.ts';
import { findHands } from './hand.ts';
import { findJumps } from './jump.ts';
import { findLeads } from './lead.ts';
import { measureMovement } from './movement.ts';
import { findStrides, summarize } from './rhythm.ts';
import { FS, prepare, type Signal } from './signal.ts';
import type { Analysis, RawRide } from './types.ts';

export type * from './types.ts';
export { COURSE_LIMITS } from './course.ts';
export { RHYTHM_LIMITS } from './rhythm.ts';

/** Fassung der Rechenwege. Verglichen werden nur Ritte derselben Fassung. */
export const ANALYSIS_VERSION = 7;

export const LEVEL_S = 5;

function level(s: Signal): (number | null)[] {
  const step = LEVEL_S * FS;
  return Array.from({ length: Math.ceil(s.n / step) }, (_, k) => {
    let sum = 0, n = 0;
    for (let i = k * step; i < Math.min(s.n, (k + 1) * step); i++) if (s.valid[i]) { sum += s.up[i] ** 2; n++; }
    return n ? Math.round(Math.sqrt(sum / n) * 1000) / 1000 : null;
  });
}

export function analyse(raw: RawRide): Analysis {
  const s = prepare(raw);
  const gaits = findGaits(s, raw.phone);
  const { spans: hands, changes } = findHands(s, gaits);
  // Am Reiter gemessen sagen Flug, Hub und Schwenken etwas über ihn, nicht über das Pferd: lieber nichts als Falsches.
  const body = raw.phone === 'rider', jumps = body ? [] : findJumps(s, gaits, raw);
  const strides = findStrides(s, gaits, jumps, raw.phone);
  for (const j of jumps) j.approach = strides.filter((q) => q.gait === 'canter' && q.t < j.takeoff && q.t > j.takeoff - 3).slice(-3).map((q) => q.duration);
  const lead = body ? { leads: [], counterCanter: 0, leadReference: null } : findLeads(s, gaits, hands, jumps, raw.leadReference);
  const row = () => ({ left: 0, right: 0, straight: 0 });
  const table = { walk: row(), trot: row(), canter: row() };
  for (const g of gaits) {
    if (g.value === 'stand') continue;
    for (const h of hands) table[g.value][h.value] += Math.max(0, Math.min(g.to, h.to) - Math.max(g.from, h.from));
  }
  const rhythm: Analysis['rhythm'] = {}, movement: Analysis['movement'] = {};
  for (const g of ['walk', 'trot', 'canter'] as const) { const r = summarize(strides, g); if (r) rhythm[g] = body && g === 'walk' ? { ...r, losses: [] } : r; const m = body ? undefined : measureMovement(s, strides, g); if (m) movement[g] = m; }
  const away = raw.away && { seconds: raw.away.reduce((n, [a, b]) => n + b - a, 0), missing: raw.away.reduce((n, [a, b]) => { for (let i = Math.max(0, Math.round(a * FS)); i < Math.min(s.n, b * FS); i++) if (!s.valid[i]) n += 1 / FS; return n; }, 0) };
  return { ...(away && { away }), duration: s.n / FS, missing: s.valid.reduce((a, v) => a + (v ? 0 : 1), 0) / FS, gaits, hands, handChanges: changes, table, strides, rhythm, movement, jumps, course: measureCourse(raw, s.n / FS, gaits, strides, jumps), ...lead, level: level(s) };
}
