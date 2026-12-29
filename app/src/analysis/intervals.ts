// Intervalle eines Ritts: aus dem gemerkten Training, sonst an gleich langen Stücken erkannt.
import type { Analysis } from 'bascule-auswertung';
import type { Ride } from '../data/types.ts';
import type { Training } from '../training/plan.ts';

export interface Piece { from: number; to: number; gait: 'trot' | 'canter'; /** Sekunden wirklich in dieser Gangart */ ridden: number; planned: number | null; pace: number | null; /** m/min */ speed: number | null; /** Meter je Galoppsprung, im Trab je Trabtritt-Paar */ stride: number | null; perMinute: number | null }
export interface Intervals { pieces: Piece[]; training: Training | null }

export function trainingOf(ride: Ride, all: Training[]): Training | null {
  const from = ride.start, to = from + ride.seconds * 1000, share = (t: Training) => { const end = t.start + (t.phases.at(-1)?.to ?? 0) * 1000; return Math.max(0, Math.min(to, end) - Math.max(from, t.start)) / Math.max(1, end - t.start); };
  return from ? all.filter((t) => share(t) > 0.5).sort((a, b) => share(b) - share(a))[0] ?? null : null;
}

function measure(a: Analysis, from: number, to: number, gait: Piece['gait']): Pick<Piece, 'ridden' | 'speed' | 'stride' | 'perMinute'> {
  const own = a.gaits.filter((g) => g.value === gait).map((g) => [Math.max(from, g.from), Math.min(to, g.to)]).filter(([x, y]) => y > x), ridden = own.reduce((s, [x, y]) => s + y - x, 0);
  // Anreiten und Durchparieren gehören nicht zum Tempo des Intervalls.
  const inner = own.map(([x, y]) => [x + 4, y - 4]).filter(([x, y]) => y > x), inside = (t: number) => inner.some(([x, y]) => t >= x && t < y);
  const v = a.course?.v.filter((x, i): x is number => x !== null && inside(i)) ?? [], q = a.strides.filter((s) => s.gait === gait && inside(s.t)), each = q.length >= 10 ? q.reduce((s, x) => s + x.duration, 0) / q.length : null, speed = v.length >= 10 ? v.reduce((s, x) => s + x, 0) / v.length : null;
  return { ridden, speed, perMinute: each && 60 / each, stride: speed !== null && each ? (speed / 60) * each : null };
}

export const DETECT = { least: 60, pauseS: 25, alike: 1.4, count: 3 };
export function intervals(a: Analysis, training: Training | null, start: number): Intervals | null {
  if (training) {
    const off = (training.start - start) / 1000, pieces = training.phases.filter((p) => p.kind === 'work').map((p): Piece => { const from = Math.max(0, p.from + off), to = Math.min(a.duration, p.to + off), gait = p.gait as Piece['gait']; return { from, to, gait, planned: p.seconds, pace: p.pace, ...measure(a, from, to, gait) }; }).filter((p) => p.to - p.from > 10);
    return pieces.length ? { pieces, training } : null;
  }
  for (const gait of ['canter', 'trot'] as const) {
    const spans: [number, number][] = [];
    for (const g of a.gaits) if (g.value === gait) { const l = spans.at(-1); if (l && g.from - l[1] < 8) l[1] = g.to; else spans.push([g.from, g.to]); }
    const long = spans.filter(([x, y]) => y - x >= DETECT.least), len = long.map(([x, y]) => y - x);
    if (long.length >= DETECT.count && Math.max(...len) / Math.min(...len) <= DETECT.alike && long.every(([x], i) => !i || x - long[i - 1][1] >= DETECT.pauseS)) return { training: null, pieces: long.map(([from, to]) => ({ from, to, gait, planned: null, pace: null, ...measure(a, from, to, gait) })) };
  }
  return null;
}

/** Ohne gemerktes Training wird nur im Gelände gesucht: Beim Dressurreiten sind gleich lange Trabstücke normale Arbeit. */
export function intervalsOf(ride: Ride, a: Analysis, all: Training[]): Intervals | null {
  const t = trainingOf(ride, all);
  return t || ride.sport === 3 ? intervals(a, t, ride.start) : null;
}
export function intervalHeadline(d: Intervals): string {
  const f = fading(d.pieces), canter = d.pieces[0].gait === 'canter', s = Math.round(d.pieces.reduce((t, p) => t + p.ridden, 0));
  const say = f?.speed == null ? '' : f.speed < -0.05 ? ' Zuletzt langsamer.' : f.stride !== null && f.stride <= -SHORTER ? ` Zuletzt kürzere ${canter ? 'Galoppsprünge' : 'Tritte'}.` : f.stride !== null ? ' Bis zum Schluss gleichmäßig.' : '';
  return `${d.pieces.length} × ${canter ? 'Galopp' : 'Trab'}, ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min.${say}`;
}
/** Ab so viel kürzer ist die Sprunglänge eine Meldung wert */
export const SHORTER = 0.04;

/** Letztes gegen erstes Intervall. Die Sprunglänge sagt nur bei gleichem Tempo etwas. */
export function fading(l: Piece[]): { speed: number | null; stride: number | null } | null {
  const a = l[0], b = l.at(-1);
  if (!a || !b || l.length < 2) return null;
  const speed = a.speed && b.speed ? b.speed / a.speed - 1 : null, stride = speed !== null && Math.abs(speed) <= 0.05 && a.stride && b.stride ? b.stride / a.stride - 1 : null;
  return { speed, stride };
}
