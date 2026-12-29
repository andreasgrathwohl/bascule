// Intervallpläne: Aufwärmen, Arbeit und Erholung im Wechsel, Ausreiten. Reine Rechnung.
export type Moving = 'walk' | 'trot' | 'canter';
export interface Plan {
  id: string; name: string;
  /** Aufwärmen im Schritt und im Trab, Sekunden */
  warmWalk: number; warmTrot: number;
  repeats: number;
  work: { gait: 'trot' | 'canter'; seconds: number; /** m/min, null = ohne Vorgabe */ pace: number | null };
  rest: { gait: 'walk' | 'trot'; seconds: number };
  cool: number;
}
export interface Phase { kind: 'warm' | 'work' | 'rest' | 'cool'; gait: Moving; seconds: number; pace: number | null; /** Nummer des Intervalls ab 1 */ round: number; rounds: number }

/** Ausgangspunkte zum Anpassen, keine Vorgaben. Woher die Zeiten stammen: APP.md, Abschnitt Training. */
export const TEMPLATES: Plan[] = [
  { id: 'trab', name: 'Trab und Schritt', warmWalk: 600, warmTrot: 300, repeats: 4, work: { gait: 'trot', seconds: 180, pace: null }, rest: { gait: 'walk', seconds: 60 }, cool: 600 },
  { id: 'einstieg', name: 'Galopp zum Einstieg', warmWalk: 600, warmTrot: 300, repeats: 3, work: { gait: 'canter', seconds: 120, pace: 350 }, rest: { gait: 'walk', seconds: 180 }, cool: 600 },
  { id: 'ausdauer', name: 'Galopp-Ausdauer', warmWalk: 600, warmTrot: 480, repeats: 3, work: { gait: 'canter', seconds: 240, pace: 400 }, rest: { gait: 'walk', seconds: 180 }, cool: 720 },
  { id: 'wechsel', name: 'Galopp und Trab', warmWalk: 600, warmTrot: 480, repeats: 4, work: { gait: 'canter', seconds: 180, pace: 350 }, rest: { gait: 'trot', seconds: 120 }, cool: 720 },
];
export const LIMITS = { repeats: [1, 12, 1], work: [30, 900, 30], rest: [30, 600, 30], pace: [200, 600, 25], warmWalk: [0, 1800, 60], warmTrot: [0, 1200, 60], cool: [0, 1800, 60] } as const;

export function phases(p: Plan): Phase[] {
  const out: Phase[] = [], add = (kind: Phase['kind'], gait: Moving, seconds: number, round = 0, pace: number | null = null) => { if (seconds > 0) out.push({ kind, gait, seconds, pace, round, rounds: p.repeats }); };
  add('warm', 'walk', p.warmWalk); add('warm', 'trot', p.warmTrot);
  for (let i = 1; i <= p.repeats; i++) { add('work', p.work.gait, p.work.seconds, i, p.work.pace); if (i < p.repeats) add('rest', p.rest.gait, p.rest.seconds, i); }
  add('cool', 'walk', p.cool);
  return out;
}
export const total = (l: Phase[]) => l.reduce((s, p) => s + p.seconds, 0);
export const workSeconds = (p: Plan) => p.repeats * p.work.seconds;

/** Was von einem Training übrig bleibt. inGait: Sekunden in der geplanten Gangart, null = ohne Sensor geritten. */
export interface Done extends Phase { from: number; to: number; inGait: number | null; /** mittleres Tempo in m/min */ speed: number | null }
export interface Training { id: string; plan: Plan; horse: string | null; /** Millisekunden seit 1970 */ start: number; phases: Done[]; finished: boolean; example?: boolean }

/** Die ersten Trainings hatten m/s. Unter 20 m/min reitet niemand, daran sind sie zu erkennen. */
export const inMinutes = (t: Training): Training => ({ ...t, phases: t.phases.map((d) => (d.speed !== null && d.speed < 20 ? { ...d, speed: d.speed * 60 } : d)) });
export const kept = (d: Done) => d.kind === 'work' && d.to - d.from >= d.seconds * 0.95 && (d.inGait === null || d.inGait >= (d.to - d.from) * 0.8);
export const keptRounds = (t: Training) => t.phases.filter(kept).length;

/**
 * Nächster Schritt nach zwei ganz geschafften Trainings mit genau diesem Plan: eine Sache
 * auf einmal, höchstens ein Viertel mehr. Ein Vorschlag, der Mensch entscheidet.
 */
export function nextStep(p: Plan, done: Training[]): { text: string; plan: Plan } | null {
  const shape = (x: Plan) => JSON.stringify([x.repeats, x.work, x.rest]), last = done.filter((t) => t.plan.id === p.id && !t.example).sort((a, b) => b.start - a.start).slice(0, 2);
  if (last.length < 2 || last.some((t) => shape(t.plan) !== shape(p) || keptRounds(t) < p.repeats)) return null;
  if (p.work.seconds >= 120 && p.work.seconds + 30 <= 300) return { text: `je Intervall 30 Sekunden länger`, plan: { ...p, work: { ...p.work, seconds: p.work.seconds + 30 } } };
  if (p.repeats >= 4 && p.repeats < LIMITS.repeats[1]) return { text: 'ein Intervall mehr', plan: { ...p, repeats: p.repeats + 1 } };
  return p.repeats === 3 ? { text: 'ein Intervall mehr', plan: { ...p, repeats: 4 } } : null;
}
