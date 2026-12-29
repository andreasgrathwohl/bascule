// Vergleich mit dem Üblichen und die Sätze dazu. Jeder Satz folgt einer Regel.
import type { Analysis, Gait } from 'bascule-auswertung';
import type { Metrics, Ride } from '../data/types.ts';

export const GAITS = ['walk', 'trot', 'canter'] as const;
export type Moving = (typeof GAITS)[number];
export const GAIT_NAME: Record<Gait, string> = { stand: 'Stehen', walk: 'Schritt', trot: 'Trab', canter: 'Galopp' };

export interface MetricInfo { key: string; label: string; unit: string; digits: number; scale: number; higher: string; lower: string;
  /** Teil des Satzes nach der Gangart, „Trab … als üblich“ */
  above: string; below: string }
const info = (key: string, label: string, unit: string, digits: number, scale: number, higher: string, lower: string, above = higher, below = lower): MetricInfo => ({ key, label, unit, digits, scale, higher, lower, above, below });
export const METRICS: MetricInfo[] = [
  info('tempo', 'Takt', '/min', 0, 1, 'schneller', 'langsamer', 'im Takt schneller', 'im Takt langsamer'),
  info('steady', 'Im Takt', '%', 0, 100, 'gleichmäßiger', 'unregelmäßiger'),
  info('rise', 'Auf und Ab', 'cm', 1, 100, 'höher', 'flacher'),
  info('light', 'Fast schwerelos', 's', 2, 1, 'länger', 'kürzer', 'mit längerer Schwebe', 'mit kürzerer Schwebe'),
  info('symmetry', 'Gleichmaß der Tritte', '%', 0, 100, 'gleichmäßiger', 'ungleicher'),
  info('nod', 'Nicken im Sprung', '°', 1, 1, 'mehr', 'weniger', 'mit mehr Nicken', 'mit weniger Nicken'),
];

export const german = (v: number, digits: number) => v.toFixed(digits).replace('.', ',');
export const show = (m: MetricInfo, v: number) => `${german(v * m.scale, m.digits)}${m.unit === '°' ? '' : ' '}${m.unit}`;

export function toMetrics(a: Analysis): Metrics {
  const out: Metrics = {};
  for (const g of GAITS) {
    const r = a.rhythm[g], m = a.movement[g], add = (k: string, v: number | null | undefined) => { if (v !== null && v !== undefined && Number.isFinite(v)) out[`${g}.${k}`] = v; };
    add('tempo', r?.perMinute); add('steady', r?.steady); add('rise', m?.rise); add('light', m?.light); add('symmetry', m?.symmetry); add('nod', m?.nod);
  }
  return out;
}

export const COMPARE = { rides: 12, least: 6 };
export interface Usual { low: number; high: number; n: number }

/** Frühere Ritte desselben Pferds, die vergleichbar sind, neueste zuerst */
export const comparable = (ride: Ride, all: Ride[]): Ride[] =>
  all.filter((r) => r.id !== ride.id && !r.removed && r.state === 'ready' && ride.horse !== null && r.horse === ride.horse && r.sport === ride.sport && r.version === ride.version && r.start > 0 && r.start < ride.start)
    .sort((a, b) => b.start - a.start);

/** Bereich der letzten zwölf Ritte. Ab zehn Ritten fällt oben und unten einer weg. */
export function usual(key: string, before: Ride[]): Usual | null {
  const v = before.map((r) => r.metrics?.[key]).filter((x) => x !== undefined).slice(0, COMPARE.rides).sort((a, b) => a - b);
  if (v.length < COMPARE.least) return null;
  const cut = v.length >= 10 ? 1 : 0;
  return { low: v[cut], high: v[v.length - 1 - cut], n: v.length };
}

/**
 * Kleinster Abstand, ab dem ein Wert auffällt, in Einheiten der Rechnung.
 * Annahmen, bis zwei Sensoren nebeneinander gemessen haben (APP.md §8).
 */
const MARGIN: Record<string, number> = { tempo: 1.5, steady: 0.03, rise: 0.006, light: 0.015, symmetry: 0.03, nod: 0.7 };

export interface Finding { gait: Moving; metric: MetricInfo; value: number; usual: Usual; direction: 'higher' | 'lower'; strength: number }
export function findings(metrics: Metrics, before: Ride[]): Finding[] {
  const out: Finding[] = [];
  for (const gait of GAITS) for (const metric of METRICS) {
    const value = metrics[`${gait}.${metric.key}`], u = usual(`${gait}.${metric.key}`, before);
    if (value === undefined || !u) continue;
    const away = Math.max(value - u.high, u.low - value), margin = MARGIN[metric.key];
    if (away > margin) out.push({ gait, metric, value, usual: u, direction: value > u.high ? 'higher' : 'lower', strength: away / margin });
  }
  return out.sort((a, b) => b.strength - a.strength);
}

const hands = (a: Analysis) => GAITS.reduce((s, g) => ({ left: s.left + a.table[g].left, right: s.right + a.table[g].right }), { left: 0, right: 0 });
export const handSums = hands;

export function handSentence(a: Analysis): string | null {
  const { left, right } = hands(a), more = Math.max(left, right), less = Math.min(left, right);
  if (more < 120) return null;
  const side = left > right ? 'links' : 'rechts', other = left > right ? 'rechts' : 'links', big = side[0].toUpperCase() + side.slice(1);
  if (less < 30) return `Fast nur ${side} herum.`;
  const f = more / less;
  if (f >= 1.8) return `${big} ${f >= 2.75 ? `etwa ${german(Math.round(f), 0)}-mal` : f >= 2.25 ? 'mehr als doppelt' : 'etwa doppelt'} so lange wie ${other}.`;
  if (f >= 1.3) return `${big} deutlich länger als ${other}.`;
  return 'Beide Hände etwa gleich lang.';
}

/** Der Satz über dem Ritt: erst was abweicht, dann Takt oder Hände. */
export function headline(a: Analysis, metrics: Metrics, before: Ride[]): string {
  if (!GAITS.some((g) => a.rhythm[g])) return 'Zu wenig Bewegung für eine Auswertung.';
  // Die Schwebe ist nur eine Näherung und steht deshalb hinter gemessenen Werten.
  const all = findings(metrics, before), f = all.find((x) => x.metric.key !== 'light') ?? all[0], hand = handSentence(a), uneven = hand && !hand.startsWith('Beide') ? hand : null;
  if (f) return `${GAIT_NAME[f.gait]} ${f.direction === 'higher' ? f.metric.above : f.metric.below} als üblich. ${uneven ?? ''}`.trim();
  const worst = GAITS.filter((g) => a.rhythm[g]).sort((x, y) => a.rhythm[x]!.steady - a.rhythm[y]!.steady)[0], s = a.rhythm[worst]!.steady;
  const beat = s >= 0.95 ? 'Gleichmäßig im Takt.' : `Im ${GAIT_NAME[worst]} ${Math.round((1 - s) * 100)} % aus dem Takt.`;
  return `${beat} ${hand ?? ''}`.trim();
}

const CODE: Record<Gait, number> = { stand: 0, walk: 1, trot: 2, canter: 3 };
/** Muster des Ritts: Gangart und Stärke je Balken */
export function pattern(a: Analysis, bars: number, stepS: number): [number, number][] {
  return Array.from({ length: bars }, (_, i) => {
    const from = (i / bars) * a.duration, to = ((i + 1) / bars) * a.duration, mid = (from + to) / 2;
    const v = a.level.slice(Math.floor(from / stepS), Math.max(Math.floor(from / stepS) + 1, Math.ceil(to / stepS))).filter((x) => x !== null);
    const g = a.gaits.find((s) => mid >= s.from && mid < s.to)?.value ?? 'stand';
    return [CODE[g], v.length ? Math.round((v.reduce((x, y) => x + y, 0) / v.length) * 100) / 100 : 0];
  });
}
