// Springen: Werte je Ritt und je Sprung. Alles folgt aus Analysis.jumps, nichts ist geraten.
import type { Analysis, Jump } from 'bascule-auswertung';
import type { Metrics, Ride } from '../data/types.ts';
import { german, show, usual, type MetricInfo, type Usual } from './insight.ts';

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Letzter Galoppsprung gegen die davor: 0.1 = 10 % länger in der Zeit. Die Strecke misst der Sensor nicht. */
export function lastStride(j: Jump): number | null {
  if (j.approach.length < 3) return null;
  return j.approach.at(-1)! / median(j.approach.slice(0, -1)) - 1;
}

export interface JumpMetric extends MetricInfo { margin: number }
/** margin: kleinster auffälliger Abstand. Annahmen wie MARGIN in insight.ts. */
export const JUMP_METRICS: JumpMetric[] = [
  { key: 'height', label: 'Höhe', unit: 'cm', digits: 0, scale: 100, higher: 'höher', lower: 'niedriger', above: 'höher', below: 'niedriger', margin: 0.06, certainty: 'geschätzt',
    what: 'Weg des Sensors am Gurt nach oben, gerechnet ab seiner mittleren Höhe im Galopp. Nicht die Höhe des Hindernisses.', affects: 'Vor allem das Hindernis, dazu Absprungpunkt und Tempo.',
    ifHigher: 'Meist waren die Hindernisse höher.', ifLower: 'Meist waren die Hindernisse niedriger.' },
  { key: 'air', label: 'Flugzeit', unit: 's', digits: 2, scale: 1, higher: 'länger', lower: 'kürzer', above: 'länger', below: 'kürzer', margin: 0.04, certainty: 'gemessen',
    what: 'Zeit zwischen Absprung und Landung, in der der Boden den Rumpf kaum trägt.', affects: 'Höhe und Weite des Hindernisses, Tempo.',
    ifHigher: 'Meist waren die Hindernisse höher oder weiter.', ifLower: 'Meist waren die Hindernisse niedriger.' },
  { key: 'landing', label: 'Landestoß', unit: 'g', digits: 1, scale: 1, higher: 'härter', lower: 'weicher', above: 'härter', below: 'weicher', margin: 0.6, certainty: 'gemessen',
    what: 'Stärkster Stoß beim Landen, am Gurt gemessen. Was im Bein ankommt, ist etwas anderes.', affects: 'Höhe, Boden, steile Landung und wie fest der Gurt sitzt.',
    ifHigher: 'Kann am Boden liegen oder an höheren Sprüngen. Waren die Hindernisse wie sonst?', ifLower: 'Kann am Boden liegen oder an niedrigeren Sprüngen.' },
  { key: 'last', label: 'Letzter Galoppsprung', unit: '%', digits: 0, scale: 100, higher: 'länger', lower: 'kürzer', above: 'länger', below: 'kürzer', margin: 0.05, certainty: 'gemessen',
    what: 'Dauer des letzten Galoppsprungs vor dem Absprung gegen die beiden davor. Die Länge in Metern misst der Sensor nicht.', affects: 'Distanz zum Hindernis und wie das Pferd aufgenommen wird.',
    ifHigher: 'Das Pferd hat vor dem Absprung länger gewartet als sonst.', ifLower: 'Das Pferd kam vor dem Absprung schneller zum Boden als sonst.' },
];
export const showJump = (i: JumpMetric, v: number) => (i.key === 'last' ? `${v > 0.005 ? '+' : v < -0.005 ? '−' : ''}${german(Math.abs(v * 100), 0)} %` : show(i, v));
/** „2,8 bis 3,1 g“, bei gleichen Enden nur einmal */
export const jumpRange = (i: JumpMetric, u: Usual) => { const a = showJump(i, u.low), b = showJump(i, u.high); return a === b ? a : `${a.replace(/ .*$/, '')} bis ${b}`; };

const clean = (v: (number | null)[]) => v.filter((x): x is number => x !== null && Number.isFinite(x));
export function jumpMetrics(a: Analysis): Metrics {
  const out: Metrics = {}, put = (k: string, v: number[]) => { if (v.length) out[`jump.${k}`] = median(v); };
  if (!a.jumps.length) return out;
  out['jump.count'] = a.jumps.length;
  put('height', clean(a.jumps.map((j) => j.height)));
  put('air', a.jumps.map((j) => j.airTime));
  put('landing', a.jumps.map((j) => j.landingG));
  put('last', clean(a.jumps.map(lastStride)));
  return out;
}

export interface JumpFinding { metric: JumpMetric; value: number; usual: Usual; direction: 'higher' | 'lower'; strength: number }
export function jumpFindings(m: Metrics, before: Ride[]): JumpFinding[] {
  const out: JumpFinding[] = [];
  for (const metric of JUMP_METRICS) {
    const value = m[`jump.${metric.key}`], u = usual(`jump.${metric.key}`, before);
    if (value === undefined || !u) continue;
    const away = Math.max(value - u.high, u.low - value);
    if (away > metric.margin) out.push({ metric, value, usual: u, direction: value > u.high ? 'higher' : 'lower', strength: away / metric.margin });
  }
  return out.sort((a, b) => b.strength - a.strength);
}

/** Erstes gegen letztes Drittel, ab sechs Sprüngen. Verschieden hohe Hindernisse verfälschen die Höhe, deshalb zählt nur der Stoß je Flugzeit. */
export function fading(jumps: Jump[]): { first: number; last: number } | null {
  if (jumps.length < 6) return null;
  const n = Math.floor(jumps.length / 3), hard = (l: Jump[]) => median(l.map((j) => j.landingG / j.airTime));
  return { first: hard(jumps.slice(0, n)), last: hard(jumps.slice(-n)) };
}

const count = (n: number) => (n === 1 ? 'Ein Sprung' : `${n} Sprünge`);
/** Satz über dem Springritt. Die Höhe allein ist kein Befund: Sie hängt am Hindernis. */
export function jumpHeadline(a: Analysis, m: Metrics, before: Ride[]): string {
  const n = a.jumps.length;
  if (!n) return 'Kein Sprung erkannt.';
  const f = jumpFindings(m, before).find((x) => x.metric.key === 'landing' || x.metric.key === 'last');
  if (f?.metric.key === 'landing') return `${count(n)}. Landung ${f.metric[f.direction]} als üblich.`;
  if (f) return `${count(n)}. Letzter Galoppsprung ${f.metric[f.direction]} als üblich.`;
  const x = fading(a.jumps);
  if (x && x.last > x.first * 1.2) return `${count(n)}. Zum Ende härter gelandet.`;
  const h = clean(a.jumps.map((j) => j.height));
  return h.length ? `${count(n)}, der höchste ${german(Math.max(...h) * 100, 0)} cm.` : `${count(n)}.`;
}

/** Was am einzelnen Sprung zu sehen ist, verglichen mit den anderen dieses Ritts. */
export function describe(j: Jump, all: Jump[]): string[] {
  const out: string[] = [], others = all.filter((x) => x !== j), last = lastStride(j);
  if (last !== null) out.push(Math.abs(last) < 0.06 ? 'Der letzte Galoppsprung war so lang wie die davor.' : `Der letzte Galoppsprung dauerte ${Math.round(Math.abs(last) * 100)} % ${last > 0 ? 'länger' : 'kürzer'} als die davor.`);
  if (others.length >= 3) {
    const usualG = median(others.map((x) => x.landingG)), d = j.landingG / usualG - 1;
    out.push(Math.abs(d) < 0.15 ? 'Gelandet wie bei den anderen Sprüngen.' : `Der Landestoß war ${Math.round(Math.abs(d) * 100)} % ${d > 0 ? 'stärker' : 'schwächer'} als bei den anderen.`);
  }
  if (j.stridesSinceLast !== null) out.push(`${j.stridesSinceLast === 1 ? 'Ein Galoppsprung' : `${j.stridesSinceLast} Galoppsprünge`} seit dem Hindernis davor.`);
  return out;
}

/** Landestoß je Hand, ab drei Sprüngen auf jeder. */
export function byHand(a: Analysis) {
  const side = (hand: 'left' | 'right') => { const l = a.jumps.filter((j) => a.hands.some((h) => h.value === hand && j.takeoff >= h.from && j.takeoff < h.to)); return { n: l.length, landing: l.length ? median(l.map((j) => j.landingG)) : 0 }; };
  const left = side('left'), right = side('right');
  return left.n >= 3 && right.n >= 3 ? { left, right } : null;
}
