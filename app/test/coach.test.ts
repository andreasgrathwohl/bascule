import { expect, test } from 'vitest';
import { Coach, spoken, type Cue, type Sense } from '../src/training/coach.ts';
import { kept, keptRounds, nextStep, phases, TEMPLATES, total, type Plan, type Training } from '../src/training/plan.ts';

const PLAN: Plan = { id: 'x', name: 'Prüfung', warmWalk: 60, warmTrot: 0, repeats: 2, work: { gait: 'canter', seconds: 240, pace: 400 }, rest: { gait: 'walk', seconds: 60 }, cool: 60 };
function run(sense: (t: number, c: Coach) => Sense | null, to = 700, plan = PLAN) {
  const c = new Coach(phases(plan), 0), said: [number, Cue][] = c.begin().map((q) => [0, q]);
  for (let t = 1; t <= to; t++) for (const q of c.tick(t * 1000, sense(t, c))) said.push([t, q]);
  return { c, said, texts: said.map(([t, q]) => `${t} ${q.text}`) };
}
const good = (_: number, c: Coach): Sense => ({ gait: c.phase.gait, speed: c.phase.gait === 'canter' ? 400 / 60 : 1.7 });

test('Ablauf: nach dem letzten Intervall kommt gleich das Ausreiten', () => {
  expect(phases(PLAN).map((p) => `${p.kind} ${p.gait} ${p.seconds}`)).toEqual(['warm walk 60', 'work canter 240', 'rest walk 60', 'work canter 240', 'cool walk 60']);
  for (const p of TEMPLATES) expect(total(phases(p))).toBeLessThan(75 * 60);
});

test('wer es richtig macht, hört nur Wechsel, Halbzeit und Vorwarnung', () => {
  const { texts, c } = run(good);
  expect(texts).toEqual(['0 Aufwärmen im Schritt, eine Minute.', '50 Gleich Galopp.', '60 Galopp. Intervall 1 von 2, 4 Minuten, Tempo 400.', '180 Halbzeit.', '240 Noch eine Minute.', '290 Gleich Schritt.', '300 Schritt. Erholen, eine Minute.', '350 Gleich Galopp.',
    '360 Galopp. Letztes Intervall, 4 Minuten, Tempo 400.', '480 Halbzeit.', '540 Noch eine Minute.', '590 Gleich Schritt.', '600 Geschafft. Jetzt eine Minute Schritt zum Erholen.', '650 Gleich fertig.', '660 Training fertig. Gut gemacht.']);
  expect(c.s.done.filter(kept)).toHaveLength(2);
  expect(c.s.done[1].speed! * 60).toBeCloseTo(400, 0);
});

test('falsche Gangart und falsches Tempo: Hinweis, aber kein Dauerreden', () => {
  const wrong = run((_, c) => ({ gait: c.phase.gait === 'canter' ? 'trot' : 'walk', speed: 3 }), 299).said.filter(([, q]) => q.kind === 'nudge');
  expect(wrong[0]).toEqual([76, { text: 'Geplant ist Galopp.', kind: 'nudge' }]);
  expect(wrong.length).toBeLessThanOrEqual(6);
  const fast = run((_, c) => ({ gait: c.phase.gait, speed: c.phase.gait === 'canter' ? 7.5 : 1.7 }), 299).texts.filter((t) => t.includes('ruhiger'));
  expect(fast[0]).toBe('85 Etwas ruhiger, Tempo 450.');
  expect(fast.length).toBeLessThanOrEqual(6);
  expect(run(() => null).said.some(([, q]) => q.kind === 'nudge')).toBe(false);
});

test('App stand vier Minuten still: gesagt wird nur, was jetzt gilt, die Zeiten stimmen', () => {
  const c = new Coach(phases(PLAN), 0);
  c.tick(50_000, null);
  expect(c.tick(310_000, null).map((q) => q.text)).toEqual(['Schritt. Erholen, eine Minute.']);
  expect(c.left(310_000)).toBe(50);
  expect(c.s.done.map((d) => [d.from, d.to])).toEqual([[0, 60], [60, 300]]);
});

test('Pause hält die Uhr an, Weiter kürzt, Neustart macht weiter', () => {
  const c = new Coach(phases(PLAN), 0);
  c.tick(20_000, null); c.pause(20_000);
  expect(c.tick(90_000, null)).toEqual([]);
  expect(c.ahead()).toEqual([]);
  c.resume(120_000);
  expect(c.left(120_000)).toBe(40);
  expect(c.ahead()[0].at).toBe(160_000);
  expect(c.ahead()).toHaveLength(5);
  expect(c.skip(130_000)[0].text).toContain('Galopp');
  const again = new Coach([], 140_000, JSON.parse(JSON.stringify(c.s)));
  expect(again.left(140_000)).toBe(230);
  again.stop(150_000);
  expect(again.s.over).toBe(true);
  expect(again.s.done.at(-1)!.to - again.s.done.at(-1)!.from).toBe(20);
  expect(again.s.done.filter(kept)).toHaveLength(0);
});

test('Zeiten zum Vorlesen', () => { expect([30, 60, 90, 150, 180, 200].map(spoken)).toEqual(['30 Sekunden', 'eine Minute', 'eineinhalb Minuten', 'zweieinhalb Minuten', '3 Minuten', '3 Minuten 20 Sekunden']); });

test('nächster Schritt erst nach zwei ganz geschafften Trainings, eine Sache auf einmal', () => {
  const p = TEMPLATES[1], t = (start: number, plan = p, whole = true): Training => { const c = new Coach(phases(plan), 0); for (let s = 1; s < 5000; s++) c.tick(s * 1000, whole ? { gait: c.phase.gait, speed: null } : { gait: 'walk', speed: null }); return { id: String(start), plan, horse: null, start, phases: c.s.done, finished: true }; };
  expect(keptRounds(t(1))).toBe(3);
  expect(nextStep(p, [t(1)])).toBeNull();
  expect(nextStep(p, [t(1), t(2, p, false)])).toBeNull();
  expect(nextStep(p, [t(1), t(2)])!.plan.work.seconds).toBe(150);
  expect(nextStep(nextStep(p, [t(1), t(2)])!.plan, [t(1), t(2)])).toBeNull();
});
