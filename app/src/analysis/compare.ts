// Zwei Ritte Wert für Wert. Sagt nur, was anders ist, nicht was besser ist.
import type { Analysis } from 'bascule-auswertung';
import type { Metrics } from '../data/types.ts';
import { CROSS_METRICS, CROSS_TOTALS } from './cross.ts';
import { GAIT_NAME, GAITS, german, MARGIN, METRICS, type MetricInfo, type Moving } from './insight.ts';
import { JUMP_METRICS } from './jumps.ts';

/** a und b fertig als Text ohne Einheit. clear: weicht deutlicher ab, als die Messung schwankt */
export interface Row { key: string; label: string; unit: string; a: string; b: string; diff: string; clear: boolean }
export interface Group { id: string; label: string; rows: Row[] }

const STEP = { walk: 'Schritte je min', trot: 'Tritte je min', canter: 'Sprünge je min' };
function row(i: MetricInfo, a: number | undefined, b: number | undefined, margin: number, gait?: Moving): Row[] {
  if (a === undefined && b === undefined) return [];
  const k = i.scale * (i.key === 'cadence' && gait !== 'canter' ? 2 : 1), text = (v: number | undefined) => (v === undefined ? '–' : german(v * k, i.digits).replace('-', '−')), d = a === undefined || b === undefined ? null : a - b;
  // Aus den gerundeten Zahlen, damit die Spalten zusammenpassen.
  const f = 10 ** i.digits, step = d === null ? 0 : (Math.round(a! * k * f) - Math.round(b! * k * f)) / f;
  return [{ key: gait ? `${gait}.${i.key}` : i.key, label: i.label, unit: i.key === 'cadence' && gait ? STEP[gait] : i.unit, a: text(a), b: text(b), diff: d === null ? '' : step === 0 ? 'gleich' : `${step > 0 ? '+' : '−'}${german(Math.abs(step), i.digits)}`, clear: d !== null && Math.abs(d) > margin }];
}
const time = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
function spent(key: string, label: string, a: number, b: number): Row[] {
  if (a < 1 && b < 1) return [];
  const d = a - b;
  return [{ key, label, unit: 'min', a: time(a), b: time(b), diff: Math.abs(d) < 1 ? 'gleich' : `${d > 0 ? '+' : '−'}${time(Math.abs(d))}`, clear: Math.abs(d) >= Math.max(30, 0.2 * Math.max(a, b)) }];
}

/** Zuerst, was die Sportart ausmacht, dann je Gangart. a ist der Ritt, von dem man kommt. */
export function compare(a: { sport: number; metrics: Metrics; analysis: Analysis }, b: { sport: number; metrics: Metrics; analysis: Analysis }): Group[] {
  const one = (i: MetricInfo & { margin?: number }, area: string) => row(i, a.metrics[`${area}.${i.key}`], b.metrics[`${area}.${i.key}`], i.margin ?? Infinity);
  const sum = (x: Analysis, g: Moving) => x.table[g].left + x.table[g].right + x.table[g].straight, hand = (x: Analysis, h: 'left' | 'right') => GAITS.reduce((s, g) => s + x.table[g][h], 0);
  const groups: Group[] = [], both = a.sport === b.sport;
  if (both && a.sport === 3) groups.push({ id: 'cross', label: 'Gelände', rows: [...CROSS_TOTALS, ...CROSS_METRICS].flatMap((i) => one(i, 'cross')) });
  if (both && a.sport === 2) groups.push({ id: 'jump', label: 'Sprünge', rows: JUMP_METRICS.flatMap((i) => one(i, 'jump')) });
  groups.push({ id: 'time', label: 'Zeiten', rows: [...spent('all', 'Dauer', a.analysis.duration, b.analysis.duration), ...GAITS.flatMap((g) => spent(g, GAIT_NAME[g], sum(a.analysis, g), sum(b.analysis, g))), ...spent('left', 'Linke Hand', hand(a.analysis, 'left'), hand(b.analysis, 'left')), ...spent('right', 'Rechte Hand', hand(a.analysis, 'right'), hand(b.analysis, 'right'))] });
  for (const g of GAITS) groups.push({ id: g, label: GAIT_NAME[g], rows: METRICS.flatMap((i) => row(i, a.metrics[`${g}.${i.key}`], b.metrics[`${g}.${i.key}`], MARGIN[i.key], g)) });
  return groups.filter((g) => g.rows.length);
}
