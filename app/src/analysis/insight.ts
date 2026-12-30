// Vergleich mit dem Üblichen und die Sätze dazu. Jeder Satz folgt einer Regel.
import { RHYTHM_LIMITS, type Analysis, type Gait } from 'bascule-auswertung';
import type { Metrics, Ride } from '../data/types.ts';

export const GAITS = ['walk', 'trot', 'canter'] as const;
export type Moving = (typeof GAITS)[number];
export const GAIT_NAME: Record<Gait, string> = { stand: 'Stehen', walk: 'Schritt', trot: 'Trab', canter: 'Galopp' };

export type Certainty = 'gemessen' | 'geschätzt' | 'Hinweis';
export interface MetricInfo { key: string; label: string; unit: string; digits: number; scale: number; higher: string; lower: string;
  /** Teil des Satzes nach der Gangart, „Trab … als üblich“ */
  above: string; below: string;
  certainty: Certainty; /** Fehlt: Bewegung am Gurt */ source?: 'gps'; what: string; affects: string;
  /** Was eine Abweichung heißen kann. Nie ein Urteil, höchstens eine Frage an den Ritt. */
  ifHigher: string; ifLower: string }
export const METRICS: MetricInfo[] = [
  { key: 'speed', label: 'Tempo', unit: 'm/min', digits: 0, scale: 1, higher: 'schneller', lower: 'langsamer', above: 'schneller', below: 'langsamer', certainty: 'gemessen', source: 'gps',
    what: 'Wie viele Meter ihr in dieser Gangart in einer Minute zurücklegt.', affects: 'Vor allem, was du geritten bist. Dazu Boden, Wendungen und Platzgröße.',
    ifHigher: 'Ihr wart schneller unterwegs als sonst. War das so geplant?', ifLower: 'Ihr wart langsamer unterwegs als sonst. War das so geplant?' },
  { key: 'cadence', label: 'Frequenz', unit: '/min', digits: 0, scale: 1, higher: 'schneller', lower: 'langsamer', above: 'im Takt schneller', below: 'im Takt langsamer', certainty: 'gemessen',
    what: 'Wie viele Tritte, Schritte oder Galoppsprünge das Pferd in einer Minute macht.', affects: 'Eile, Müdigkeit, Versammlung, Verstärkung und der Boden.',
    ifHigher: 'Kann Eile sein oder mehr Fleiß. Hat es sich hastig angefühlt?', ifLower: 'Kann Ruhe oder Versammlung sein, aber auch Müdigkeit.' },
  { key: 'steady', label: 'Taktreinheit', unit: '%', digits: 0, scale: 100, higher: 'gleichmäßiger', lower: 'unregelmäßiger', above: 'gleichmäßiger', below: 'unregelmäßiger', certainty: 'gemessen',
    what: 'Anteil der Tritte, die höchstens 6 % vom eigenen Takt der Nachbartritte abweichen. Übergänge und Sprünge zählen nicht mit.', affects: 'Stolpern, Scheuen, enge Wendungen, Anlehnung und Boden.',
    ifHigher: 'Das Pferd hielt seinen Takt länger als sonst.', ifLower: 'Kann am Boden liegen, an Ablenkung oder Stolpern. Wo es war, zeigt der Takt.' },
  { key: 'rise', label: 'Vertikale Bewegung', unit: 'cm', digits: 1, scale: 100, higher: 'höher', lower: 'flacher', above: 'höher', below: 'flacher', certainty: 'geschätzt',
    what: 'Wie weit sich der Rumpf am Gurt bei jedem Tritt hebt und senkt.', affects: 'Schwung, Tempo, Versammlung, Boden und wie fest der Gurt sitzt.',
    ifHigher: 'Kann mehr Schwung sein oder ein anderer Boden. Vergleich es mit dem Tempo.', ifLower: 'Kann weniger Schwung sein, tiefer Boden oder Müdigkeit.' },
  { key: 'light', label: 'Schwebephase', unit: 's', digits: 2, scale: 1, higher: 'länger', lower: 'kürzer', above: 'mit längerer Schwebe', below: 'mit kürzerer Schwebe', certainty: 'geschätzt',
    what: 'Zeit je Tritt, in der der Rumpf fast schwerelos ist. Eine Näherung: Die Hufe selbst sieht der Sensor nicht.', affects: 'Schwung und Versammlung, Tempo und Boden.',
    ifHigher: 'Der Rumpf war länger in der Luft. Das geht oft mit mehr vertikaler Bewegung einher.', ifLower: 'Der Rumpf war kürzer in der Luft als sonst.' },
  { key: 'symmetry', label: 'Gleichmaß der Tritte', unit: '%', digits: 0, scale: 100, higher: 'gleichmäßiger', lower: 'ungleicher', above: 'gleichmäßiger', below: 'ungleicher', certainty: 'geschätzt',
    what: 'Wie ähnlich sich die beiden Tritthälften im Trab sind. Welches Bein anders tritt, sagt der Wert nicht.', affects: 'Leichttraben senkt ihn immer. Auch Sitz, Sattel, Boden und das Pferd selbst.',
    ifHigher: 'Beide Tritthälften waren ähnlicher als sonst. Oft liegt das an mehr Aussitzen.', ifLower: 'Oft liegt es am Leichttraben. Bleibt es über mehrere Ritte, lass das Pferd ansehen.' },
  { key: 'nod', label: 'Wippen im Galopp', unit: '°', digits: 1, scale: 1, higher: 'mehr', lower: 'weniger', above: 'mit mehr Wippen', below: 'mit weniger Wippen', certainty: 'geschätzt',
    what: 'Um wie viel Grad der Rumpf in jedem Galoppsprung nach vorn und hinten kippt.', affects: 'Versammlung, Tempo, bergauf oder bergab.',
    ifHigher: 'Der Rumpf kippte stärker als sonst.', ifLower: 'Der Rumpf blieb ruhiger als sonst.' },
];
const STEP = { walk: 'Schritte', trot: 'Tritte', canter: '' }; // „Sprünge“ hieße hier zweierlei

export const german = (v: number, digits: number) => v.toFixed(digits).replace('.', ',');
export const show = (m: MetricInfo, v: number, gait?: Moving) => {
  // Gerechnet wird in ganzen Abläufen; gezählt werden im Sattel Tritte, zwei je Ablauf.
  if (m.key === 'cadence' && gait) return `${german(v * (gait === 'canter' ? 1 : 2), 0)} ${STEP[gait]}/min`;
  if (m.key === 'light' && v < 0.01) return 'kaum messbar';
  return `${german(v * m.scale, m.digits)}${m.unit === '°' ? '' : ' '}${m.unit}`;
};
/** Bereich ohne doppelte Einheit: „3,9 bis 4,3 cm“ */
export const showRange = (m: MetricInfo, u: Usual, gait?: Moving) => { const a = show(m, u.low, gait), b = show(m, u.high, gait); return a === b ? a : m.key === 'light' && u.low < 0.01 ? `bis ${b}` : `${a.replace(/[\s°].*$/, '')} bis ${b}`; };

/** Mittleres Tempo in m/min, ohne die Sekunden an den Übergängen. null ohne GPS oder unter 15 Sekunden */
function speedIn(a: Analysis, gait: Moving): number | null {
  const v = a.course ? a.gaits.filter((g) => g.value === gait).flatMap((g) => a.course!.v.slice(Math.ceil(g.from) + 2, Math.max(0, Math.floor(g.to) - 2))).filter((x): x is number => x !== null) : [];
  return v.length >= 15 ? v.reduce((s, x) => s + x, 0) / v.length : null;
}
export function toMetrics(a: Analysis): Metrics {
  const out: Metrics = {};
  for (const g of GAITS) {
    const r = a.rhythm[g], m = a.movement[g], add = (k: string, v: number | null | undefined) => { if (v !== null && v !== undefined && Number.isFinite(v)) out[`${g}.${k}`] = v; };
    add('speed', speedIn(a, g)); add('cadence', r?.perMinute); add('steady', r?.steady); add('rise', m?.rise); add('light', m?.light); add('symmetry', m?.symmetry); add('nod', m?.nod);
  }
  return out;
}

export const COMPARE = { rides: 12, least: 6 };
export interface Usual { low: number; high: number; n: number }

/**
 * Frühere Ritte desselben Pferds, die vergleichbar sind, neueste zuerst. Ist der Boden
 * eingetragen und gibt es genug Ritte auf gleichem, zählen nur diese.
 */
export function comparable(ride: Ride, all: Ride[]): Ride[] {
  const own = earlier(ride, all), going = ride.ground?.going, same = going ? own.filter((r) => r.ground?.going === going) : [];
  return same.length >= COMPARE.least ? same : own;
}
const earlier = (ride: Ride, all: Ride[]): Ride[] =>
  all.filter((r) => r.id !== ride.id && !r.removed && r.state === 'ready' && ride.horse !== null && r.horse === ride.horse && r.sport === ride.sport && r.source === ride.source && r.version === ride.version && r.start > 0 && r.start < ride.start)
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
export const MARGIN: Record<string, number> = { speed: 20, cadence: 1.5, steady: 0.03, rise: 0.006, light: 0.015, symmetry: 0.03, nod: 0.7 };

export interface Finding { gait: Moving; metric: MetricInfo; value: number; usual: Usual; direction: 'higher' | 'lower'; strength: number }
export function findings(metrics: Metrics, before: Ride[]): Finding[] {
  const out: Finding[] = [];
  for (const gait of GAITS) for (const metric of METRICS) {
    const value = metrics[`${gait}.${metric.key}`], u = usual(`${gait}.${metric.key}`, before);
    // Im Gelände meldet schon das Galopptempo dasselbe.
    if (value === undefined || !u || (metric.key === 'speed' && gait === 'canter' && metrics['cross.pace'] !== undefined)) continue;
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
export function headline(a: Analysis, metrics: Metrics, before: Ride[], rider = false): string {
  if (!GAITS.some((g) => a.rhythm[g])) return 'Zu wenig Bewegung für eine Auswertung.';
  // Die Schwebe ist nur eine Näherung und steht deshalb hinter gemessenen Werten.
  const all = findings(metrics, before), f = all.find((x) => x.metric.key !== 'light') ?? all[0], hand = handSentence(a), uneven = hand && !hand.startsWith('Beide') ? hand : null;
  if (f) return `${GAIT_NAME[f.gait]} ${f.direction === 'higher' ? f.metric.above : f.metric.below} als üblich. ${uneven ?? ''}`.trim();
  // Im Schritt bewegt sich der Reiter mehr als ihn das Pferd: kein Urteil über den Takt.
  const worst = GAITS.filter((g) => a.rhythm[g] && !(rider && g === 'walk')).sort((x, y) => a.rhythm[x]!.steady - a.rhythm[y]!.steady)[0];
  if (!worst) return hand ?? 'Im Schritt geritten.';
  const s = a.rhythm[worst]!.steady;
  const beat = s >= 0.95 ? 'Gleichmäßig im Takt.' : `Im ${GAIT_NAME[worst]} ${Math.round((1 - s) * 100)} % aus dem Takt.`;
  return `${beat} ${hand ?? ''}`.trim();
}

/** Takt je Hand, damit links und rechts nebeneinander stehen. Unter 20 Tritten keine Aussage. */
export function steadyByHand(a: Analysis, gait: Moving): Record<'left' | 'right', number | null> {
  const share = (hand: 'left' | 'right') => {
    const own = a.strides.filter((s) => s.gait === gait && s.deviation !== null && a.hands.some((h) => h.value === hand && s.t >= h.from && s.t < h.to));
    return own.length < 20 ? null : own.filter((s) => Math.abs(s.deviation!) <= RHYTHM_LIMITS.steady).length / own.length;
  };
  return { left: share('left'), right: share('right') };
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
