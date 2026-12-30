// Ein laufendes Training: Uhr, Sensor, Ansagen und das Merken über einen Neustart der App hinweg.
import { useSyncExternalStore } from 'react';
import { addTraining, command, holdLive, leaveLive, rejoin, snapshot, startLive, startPhone } from '../data/store.ts';
import { Coach, type CoachState, type Cue, type Sense } from './coach.ts';
import { phases, type Plan, type Training } from './plan.ts';
import { askNotifications, give, planNotifications } from './voice.ts';
import type { Place } from 'bascule-auswertung';
import { nudgeWatch, onWatch, toWatch } from './watch.ts';

export interface Run { plan: Plan; horse: string | null; coach: Coach; sense: Sense | null; /** letzter Hinweis und wann */ hint: { text: string; at: number } | null; tick: number; /** Warum nicht aufgenommen wird */ problem?: string }
const KEEP = 'bascule.training.laeuft';
let run: Run | null = null, timer: ReturnType<typeof setInterval> | undefined, ticks = 0;
const listeners = new Set<() => void>();
const show = (r: Run | null) => { run = r; listeners.forEach((f) => f()); };
export const useRun = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => run);

function keep() { if (run) localStorage.setItem(KEEP, JSON.stringify({ plan: run.plan, horse: run.horse, state: run.coach.s })); else localStorage.removeItem(KEEP); }
function changed() { keep(); toWatch(run?.coach.s ?? null); if (document.visibilityState === 'hidden') void planNotifications(run?.coach.ahead() ?? []); }

function sense(): Sense | null {
  const { live, sensor, phone } = snapshot();
  if (!live || live.lost) return null;
  return { gait: live.view.gait, speed: phone ? phone.speed : sensor.status?.speed ?? null };
}
function out(cues: Cue[]) {
  if (!cues.length || !run) return;
  give(cues);
  const c = cues.at(-1)!;
  if (c.kind === 'nudge') { run.hint = { text: c.text, at: Date.now() }; nudgeWatch(c); }
  if (c.kind === 'change' || c.kind === 'done') { run.hint = null; changed(); }
}
function beat() {
  if (!run) return;
  const now = Date.now(), s = sense(), cues = run.coach.tick(now, s);
  out(cues);
  show({ ...run, sense: s, tick: now });
  if (++ticks % 10 === 0 && snapshot().live?.lost) void rejoin();
  if (run.coach.s.over) finish();
}
function go(r: Run) { clearInterval(timer); holdLive(true); show(r); timer = setInterval(beat, 1000); }

/** source: ohne Sensor mit dem iPhone aufnehmen. Geht das nicht, läuft das Training trotzdem und sagt warum. */
export async function startRun(plan: Plan, horse: string | null, source: Place | null = null) {
  await askNotifications();
  const coach = new Coach(phases(plan), Date.now());
  go({ plan, horse, coach, sense: null, hint: null, tick: Date.now() });
  out(coach.begin());
  // Mit Sensor läuft die Aufnahme gleich mit, sonst fehlte der Anfang in der Auswertung.
  const { sensor } = snapshot();
  if (sensor.phase === 'on') { if (!sensor.status?.recording) await command('start', plan.work.gait === 'canter' ? 3 : undefined); await startLive(true); }
  else if (source) try { await startPhone(3, horse, source); } catch (e) { if (run) show({ ...run, problem: `Ohne Aufnahme: ${e instanceof Error ? e.message : String(e)}` }); }
}
export function control(what: 'pause' | 'resume' | 'skip') {
  if (!run) return;
  const now = Date.now();
  if (what === 'skip') out(run.coach.skip(now)); else { if (what === 'pause') run.coach.pause(now); else run.coach.resume(now); changed(); }
  show({ ...run, tick: now });
  if (run.coach.s.over) finish();
}
export function endRun() { run?.coach.stop(Date.now()); finish(); }

let last: Training | null = null;
/** Das eben beendete Training, für die Zusammenfassung */
export const lastTraining = () => last;
function finish() {
  if (!run) return;
  clearInterval(timer);
  const { plan, horse, coach } = run, s = coach.s;
  last = { id: crypto.randomUUID(), plan, horse, start: s.start, phases: s.done, finished: s.index >= s.phases.length };
  // Nur versehentlich angetippt: nicht merken.
  if (s.done.reduce((t, d) => t + d.to - d.from, 0) >= 30) addTraining(last);
  show(null);
  changed();
  void planNotifications([]);
  holdLive(false);
  leaveLive();
}

/** Vor dem ersten Bild: ein unterbrochenes Training wieder zeigen. Weiter zählt es erst mit geladenem Speicher. */
export function restoreRun() {
  try {
    const k = JSON.parse(localStorage.getItem(KEEP) ?? 'null') as { plan: Plan; horse: string | null; state: CoachState } | null;
    if (!k || Date.now() - k.state.since > 3 * 3600_000) { localStorage.removeItem(KEEP); return; }
    show({ plan: k.plan, horse: k.horse, coach: new Coach([], Date.now(), k.state), sense: null, hint: null, tick: Date.now() });
  } catch { localStorage.removeItem(KEEP); }
}
export function resumeRun() {
  onWatch(control);
  document.addEventListener('visibilitychange', () => {
    if (!run) return;
    if (document.visibilityState === 'hidden') void planNotifications(run.coach.ahead()); else { void planNotifications([]); beat(); }
  });
  if (run) { void planNotifications([]); go(run); changed(); }
}
