// Führt durch einen Plan. Rechnet nur mit der Uhr: Hält das Handy die App kurz an, stimmt
// danach trotzdem alles. Was gesagt wird, entscheidet diese Datei; wie, entscheidet voice.ts.
import type { Done, Moving, Phase } from './plan.ts';

/** change: neue Gangart · soon: gleich · nudge: Hinweis · done: fertig */
export interface Cue { text: string; kind: 'change' | 'soon' | 'nudge' | 'done' }
export interface Sense { gait: Moving | 'stand' | null; /** m/s */ speed: number | null }
export interface CoachState { phases: Phase[]; index: number; /** Beginn der Phase, Uhrzeit in ms */ since: number; pausedAt: number | null; done: Done[]; start: number; over: boolean }

const NAME: Record<Moving, string> = { walk: 'Schritt', trot: 'Trab', canter: 'Galopp' };
export const RULES = { soonS: 10, settleS: 15, wrongS: 12, wrongAgainS: 45, paceFromS: 25, paceS: 10, paceAgainS: 40, paceOff: 0.08 };

// Ausgeschrieben, damit die Stimme „zweieinhalb“ sagt.
const WORD = ['', 'ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn'];
export function spoken(s: number): string {
  const m = Math.floor(s / 60), r = Math.round(s % 60), a = m === 1 ? 'eine Minute' : `${m} Minuten`, b = r === 1 ? 'eine Sekunde' : `${r} Sekunden`;
  return m && r === 30 ? `${WORD[m] ?? m}einhalb Minuten` : [m && a, r && b].filter(Boolean).join(' ');
}
export function announce(p: Phase): string {
  const name = NAME[p.gait];
  if (p.kind === 'warm') return `Aufwärmen im ${name}, ${spoken(p.seconds)}.`;
  if (p.kind === 'cool') return `Geschafft. Jetzt ${spoken(p.seconds)} Schritt zum Erholen.`;
  if (p.kind === 'rest') return `${name}. Erholen, ${spoken(p.seconds)}.`;
  return `${name}. ${p.round === p.rounds && p.rounds > 1 ? 'Letztes Intervall' : `Intervall ${p.round} von ${p.rounds}`}, ${spoken(p.seconds)}${p.pace ? `, Tempo ${p.pace}` : ''}.`;
}

export class Coach {
  s: CoachState;
  private last = 0;
  private wrong = 0;
  private told = { soon: false, half: false, minute: false, wrongAt: -Infinity, paceAt: -Infinity };
  private speeds: { t: number; v: number }[] = [];
  private seen: { sensed: number; right: number; way: number; moved: number } = { sensed: 0, right: 0, way: 0, moved: 0 };

  constructor(phases: Phase[], now: number, state?: CoachState) {
    this.s = state ?? { phases, index: 0, since: now, pausedAt: null, done: [], start: now, over: !phases.length };
    this.last = now;
    // Nach einem Neustart nicht nachholen, was schon gesagt ist.
    if (state) { const e = this.elapsed(now), p = this.phase; this.told.soon = p.seconds - e < RULES.soonS; this.told.half = e > p.seconds / 2; this.told.minute = p.seconds - e < 60; }
  }
  get phase(): Phase { return this.s.phases[Math.min(this.s.index, this.s.phases.length - 1)]; }
  get next(): Phase | undefined { return this.s.phases[this.s.index + 1]; }
  elapsed(now: number) { return Math.max(0, ((this.s.pausedAt ?? now) - this.s.since) / 1000); }
  left(now: number) { return this.s.over ? 0 : Math.max(0, this.phase.seconds - this.elapsed(now)); }

  begin(): Cue[] { return this.s.over ? [] : [{ text: announce(this.phase), kind: 'change' }]; }
  pause(now: number) { this.s.pausedAt ??= now; }
  resume(now: number) { if (this.s.pausedAt !== null) { this.s.since += now - this.s.pausedAt; this.s.pausedAt = null; this.last = now; this.wrong = 0; } }
  /** Vorzeitig weiter */
  skip(now: number): Cue[] { if (this.s.over) return []; this.resume(now); this.close(now); return this.enter(now); }
  /** Beendet das Training, wo es gerade ist */
  stop(now: number) { if (!this.s.over) { this.resume(now); this.close(now); this.s.over = true; } }

  private close(at: number) {
    const p = this.phase, o = (this.s.since - this.s.start) / 1000, w = this.seen, len = (at - this.s.since) / 1000;
    this.s.done.push({ ...p, from: o, to: o + len, inGait: w.sensed > len / 2 ? Math.min(len, (w.right / w.sensed) * len) : null, speed: w.moved > 10 ? w.way / w.moved : null });
  }
  private enter(at: number): Cue[] {
    this.s.index++;
    this.s.since = at;
    this.wrong = 0; this.speeds = []; this.seen = { sensed: 0, right: 0, way: 0, moved: 0 };
    this.told = { soon: false, half: false, minute: false, wrongAt: -Infinity, paceAt: -Infinity };
    if (this.s.index >= this.s.phases.length) { this.s.over = true; return [{ text: 'Training fertig. Gut gemacht.', kind: 'done' }]; }
    return this.begin();
  }

  tick(now: number, sense: Sense | null): Cue[] {
    if (this.s.over || this.s.pausedAt !== null) return [];
    const dt = (now - this.last) / 1000;
    this.last = now;
    // Nach langem Aussetzen mehrere Phasen auf einmal: Gesagt wird nur, was jetzt gilt.
    let changed: Cue[] | null = null;
    while (!this.s.over && now >= this.s.since + this.phase.seconds * 1000) { const at = this.s.since + this.phase.seconds * 1000; this.close(at); changed = this.enter(at); }
    if (changed) return changed;
    const p = this.phase, e = this.elapsed(now), left = p.seconds - e, right = sense?.gait === p.gait || (p.gait === 'walk' && sense?.gait === 'stand'), T = this.told;
    if (sense?.gait && dt < 5) {
      this.seen.sensed += dt;
      if (right) { this.seen.right += dt; this.wrong = 0; } else this.wrong += dt;
      if (right && sense.speed !== null) { this.seen.way += sense.speed * dt; this.seen.moved += dt; this.speeds.push({ t: e, v: sense.speed }); while (this.speeds[0].t < e - RULES.paceS) this.speeds.shift(); } else this.speeds = [];
    } else { this.wrong = 0; this.speeds = []; }

    if (!T.soon && p.seconds > 20 && left <= RULES.soonS) { T.soon = true; return [{ text: this.next ? `Gleich ${NAME[this.next.gait]}.` : 'Gleich fertig.', kind: 'soon' }]; }
    if (left <= RULES.soonS + 3) return [];
    if (p.kind === 'work' && p.seconds >= 180 && !T.minute && left <= 60) { T.minute = true; return [{ text: 'Noch eine Minute.', kind: 'soon' }]; }
    if (p.kind === 'work' && p.seconds >= 180 && !T.half && e >= p.seconds / 2) { T.half = true; if (left > 75) return [{ text: 'Halbzeit.', kind: 'soon' }]; }
    if (e > RULES.settleS && this.wrong >= RULES.wrongS && e - T.wrongAt >= RULES.wrongAgainS) { T.wrongAt = e; return [{ text: `Geplant ist ${NAME[p.gait]}.`, kind: 'nudge' }]; }
    if (p.pace && e >= RULES.paceFromS && e - T.paceAt >= RULES.paceAgainS && this.speeds.length > 2 && e - this.speeds[0].t >= RULES.paceS - 3) {
      const v = (60 * this.speeds.reduce((a, x) => a + x.v, 0)) / this.speeds.length, off = v / p.pace - 1;
      if (Math.abs(off) > RULES.paceOff) { T.paceAt = e; return [{ text: `${off > 0 ? 'Etwas ruhiger' : 'Etwas mehr vorwärts'}, Tempo ${Math.round(v / 10) * 10}.`, kind: 'nudge' }]; }
    }
    return [];
  }

  /** Alle kommenden Wechsel mit Uhrzeit, für Mitteilungen bei gesperrtem Bildschirm und für die Uhr */
  ahead(): { at: number; text: string }[] {
    if (this.s.over || this.s.pausedAt !== null) return [];
    let at = this.s.since + this.phase.seconds * 1000;
    const out: { at: number; text: string }[] = [];
    for (let i = this.s.index + 1; i <= this.s.phases.length; i++) { const p = this.s.phases[i]; out.push({ at, text: p ? announce(p) : 'Training fertig.' }); if (p) at += p.seconds * 1000; }
    return out;
  }
}
