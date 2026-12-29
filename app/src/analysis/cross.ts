// Gelände: Werte je Ritt, Zieltempo und die Sätze dazu. Alles folgt aus Analysis.course.
import type { Analysis, Course, Stretch } from 'bascule-auswertung';
import type { Metrics, Ride } from '../data/types.ts';
import { german, show, usual, type MetricInfo, type Usual } from './insight.ts';

/** m/s in m/min, wie im Gelände üblich */
export const perMin = (v: number) => v * 60;
export const pace = (v: number) => `${german(perMin(v), 0)} m/min`;
export const km = (m: number) => (m < 950 ? `${german(Math.round(m / 10) * 10, 0)}\u00a0m` : `${german(m / 1000, 1)}\u00a0km`);

export interface CrossMetric extends MetricInfo { margin: number }
/** margin: kleinster auffälliger Abstand. Annahmen wie MARGIN in insight.ts. */
export const CROSS_METRICS: CrossMetric[] = [
  { key: 'pace', label: 'Galopptempo', unit: 'm/min', digits: 0, scale: 1, higher: 'schneller', lower: 'langsamer', above: 'schneller', below: 'langsamer', margin: 25, certainty: 'gemessen', source: 'gps',
    what: 'Mittleres Tempo im Galopp. 400 m/min sind 24 km/h.', affects: 'Vor allem, was du geritten bist. Dazu Boden, Steigung und Kondition.',
    ifHigher: 'Ihr wart schneller unterwegs als sonst.', ifLower: 'Ihr wart langsamer unterwegs als sonst. War das so geplant?' },
  { key: 'stride', label: 'Galoppsprung', unit: 'm', digits: 2, scale: 1, higher: 'länger', lower: 'kürzer', above: 'mit längeren Sprüngen', below: 'mit kürzeren Sprüngen', margin: 0.15, certainty: 'geschätzt', source: 'gps',
    what: 'Wie weit das Pferd mit einem Galoppsprung kommt, auf ebenem Boden: Tempo mal Dauer.', affects: 'Vor allem das Tempo. Bei gleichem Tempo Boden, Müdigkeit und Versammlung.',
    ifHigher: 'Meist ist das Tempo höher. Vergleich beides.', ifLower: 'Kann langsameres Tempo sein. War es gleich, dann tiefer Boden oder Müdigkeit.' },
  { key: 'lost', label: 'Zeit je Sprung', unit: 's', digits: 1, scale: 1, higher: 'mehr', lower: 'weniger', above: 'mit mehr Zeitverlust', below: 'mit weniger Zeitverlust', margin: 0.5, certainty: 'geschätzt', source: 'gps',
    what: 'Was ein Sprung im Mittel an Zeit kostet: Aufnehmen, Springen und wieder Fahrt aufnehmen gegen gleichmäßiges Tempo.', affects: 'Art des Hindernisses, Gelände davor und dahinter, wie früh du aufnimmst.',
    ifHigher: 'Unter „Sprünge“ siehst du, welcher am meisten gekostet hat.', ifLower: 'Ihr habt vor und nach den Sprüngen weniger Tempo verloren.' },
];
/** Werte für die Entwicklung, die kein Befund sind: Sie hängen allein an der Runde. */
export const CROSS_TOTALS: MetricInfo[] = [
  { key: 'distance', label: 'Strecke', unit: 'km', digits: 1, scale: 0.001, higher: 'weiter', lower: 'kürzer', above: '', below: '', certainty: 'gemessen', source: 'gps', what: '', affects: '', ifHigher: '', ifLower: '' },
  { key: 'canter', label: 'Galopp gesamt', unit: 'min', digits: 1, scale: 1, higher: 'mehr', lower: 'weniger', above: '', below: '', certainty: 'gemessen', what: '', affects: '', ifHigher: '', ifLower: '' },
  { key: 'climb', label: 'Höhenmeter', unit: 'm', digits: 0, scale: 1, higher: 'mehr', lower: 'weniger', above: '', below: '', certainty: 'geschätzt', source: 'gps', what: '', affects: '', ifHigher: '', ifLower: '' },
];
export const showCross = (i: MetricInfo, v: number) => show(i, v);
export const crossRange = (i: MetricInfo, u: Usual) => { const a = showCross(i, u.low), b = showCross(i, u.high); return a === b ? a : `${a.replace(/ .*$/, '')} bis ${b}`; };

const known = (c: Course) => c.jumps.map((j) => j.lost).filter((x): x is number => x !== null);
export function crossMetrics(a: Analysis): Metrics {
  const c = a.course, out: Metrics = {};
  if (!c) return out;
  out['cross.canter'] = Math.round((a.table.canter.left + a.table.canter.right + a.table.canter.straight) / 6) / 10;
  out['cross.distance'] = c.distance; out['cross.climb'] = c.up;
  if (c.canterSpeed !== null) out['cross.pace'] = perMin(c.canterSpeed);
  if (c.slopes.flat) out['cross.stride'] = c.slopes.flat.stride;
  const lost = known(c);
  if (lost.length >= 3) out['cross.lost'] = lost.reduce((s, x) => s + x, 0) / lost.length;
  return out;
}

export interface CrossFinding { metric: CrossMetric; value: number; usual: Usual; direction: 'higher' | 'lower'; strength: number }
export function crossFindings(m: Metrics, before: Ride[]): CrossFinding[] {
  return CROSS_METRICS.flatMap((metric) => {
    const value = m[`cross.${metric.key}`], u = usual(`cross.${metric.key}`, before);
    if (value === undefined || !u) return [];
    const away = Math.max(value - u.high, u.low - value);
    return away > metric.margin ? [{ metric, value, usual: u, direction: value > u.high ? 'higher' as const : 'lower' as const, strength: away / metric.margin }] : [];
  }).sort((a, b) => b.strength - a.strength);
}

/** Ab dieser Änderung wird Nachlassen genannt; darunter ist es Streuung. */
export const TIRING = 0.04;
export const tired = (a: Analysis) => { const t = a.course?.tiring; return t && Math.abs(t.change) >= TIRING ? t : null; };
export const percent = (x: number) => `${Math.round(Math.abs(x) * 100)} %`;

/** Satz über dem Geländeritt: erst die Runde, dann was auffällt. */
export function crossHeadline(a: Analysis, m: Metrics, before: Ride[], fallback: () => string): string {
  const c = a.course;
  if (!c) return fallback();
  const t = tired(a), f = crossFindings(m, before)[0], way = `${km(c.distance)}${c.up >= 15 ? `, ${german(c.up, 0)}\u00a0m bergauf` : ''}.`;
  if (t && t.change < 0) return `${way} Zum Ende kürzere Galoppsprünge.`;
  if (f) return `${way} ${f.metric.key === 'pace' ? `Galopp ${f.metric[f.direction]}` : f.metric.key === 'stride' ? `Galoppsprünge ${f.metric[f.direction]}` : `Je Sprung ${f.metric[f.direction]} Zeit verloren`} als üblich.`;
  const longest = Math.max(0, ...c.stretches.map((s) => s.distance));
  return longest ? `${way} Längster Galopp ${km(longest)}.` : way;
}

export const TARGET = { low: 250, high: 650, step: 25, first: 400, near: 0.05 };
export interface Against { ideal: number; diff: number; slow: number; near: number; fast: number }
/** Galoppstrecke gegen das Ziel: Idealzeit, Unterschied in Sekunden (+ = zu langsam) und Anteile der Zeit */
export function against(c: Course, s: Stretch, target: number): Against {
  const v = target / 60, ridden = s.to - s.from - s.missing, ideal = s.distance / v, own = c.v.slice(s.from, s.to).filter((x) => x !== null), share = (f: (x: number) => boolean) => own.filter(f).length / Math.max(1, own.length);
  return { ideal, diff: ridden - ideal, slow: share((x) => x < v * (1 - TARGET.near)), near: share((x) => x >= v * (1 - TARGET.near) && x <= v * (1 + TARGET.near)), fast: share((x) => x > v * (1 + TARGET.near)) };
}
