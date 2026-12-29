import { findGaits } from './gait.ts';
import { findHands } from './hand.ts';
import { findStrides, summarize } from './rhythm.ts';
import { FS, prepare } from './signal.ts';
import type { Analysis, RawRide } from './types.ts';

export type * from './types.ts';

/** Fassung der Rechenwege. Verglichen werden nur Ritte derselben Fassung. */
export const ANALYSIS_VERSION = 1;

export function analyse(raw: RawRide): Analysis {
  const s = prepare(raw);
  const gaits = findGaits(s);
  const { spans: hands, changes } = findHands(s, gaits);
  const strides = findStrides(s, gaits);
  const row = () => ({ left: 0, right: 0, straight: 0 });
  const table = { walk: row(), trot: row(), canter: row() };
  for (const g of gaits) {
    if (g.value === 'stand') continue;
    for (const h of hands) table[g.value][h.value] += Math.max(0, Math.min(g.to, h.to) - Math.max(g.from, h.from));
  }
  const rhythm: Analysis['rhythm'] = {};
  for (const g of ['walk', 'trot', 'canter'] as const) { const r = summarize(strides, g); if (r) rhythm[g] = r; }
  return { duration: s.n / FS, missing: s.valid.reduce((a, v) => a + (v ? 0 : 1), 0) / FS, gaits, hands, handChanges: changes, table, strides, rhythm };
}
