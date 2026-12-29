import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyse } from '../src/analyse.ts';
import { ride, track, type Outside, type Part } from '../src/horse.ts';

const near = (got: number, want: number, tol: number, what: string) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got.toFixed(3)} statt ${want.toFixed(3)} ± ${tol}`);
const outside = (parts: Part[], o: Outside = {}, seed = 3) => { const r = ride(parts, { seed }), g = track(parts, r, o); return { a: analyse({ ...r, track: g.points, speed: g.points }), r, g }; };
const canter = (s: number, x: Partial<Part> = {}): Part => ({ gait: 'canter', s, hand: 'left', turn: 3, v: 390, ...x });
/** Hoch und wieder hinunter, je 200 m, 5 % */
const hill = (d: number) => 10 * (Math.abs(((d / 200) % 2) - 1) * -1 + 1);

test('Weg, Höhenmeter und Galoppstrecken stimmen', () => {
  for (let seed = 1; seed <= 4; seed++) {
    const { a, g } = outside([{ gait: 'walk', s: 40, hand: 'left' }, canter(150), { gait: 'walk', s: 30, hand: 'right' }, canter(60, { v: 450 })], { hill, seed: seed * 7 }, seed), c = a.course!;
    near(c.distance, g.distance, 0.01 * g.distance, 'Weg');
    let up = 0; for (let d = 1; d < g.distance; d++) up += Math.max(0, hill(d) - hill(d - 1));
    near(c.up, up, 0.25 * up, 'bergauf');
    assert.equal(c.stretches.length, 2);
    near(c.stretches[0].distance, 150 * 6.5, 35, 'erste Strecke');
    near(c.stretches[1].distance / (c.stretches[1].to - c.stretches[1].from) * 60, 444, 15, 'Tempo der zweiten');
  }
});

test('ebener Boden gibt keine Höhenmeter und keine Steigung', () => {
  const c = outside([canter(200)]).a.course!;
  assert.ok(c.up < 8 && c.down < 8, `${c.up} ${c.down}`);
  const flat = c.grade.filter((g) => g !== null && Math.abs(g) <= 0.03).length / c.grade.filter((g) => g !== null).length;
  assert.ok(flat > 0.93, `nur ${flat} eben`);
});

test('Länge der Galoppsprünge, auch getrennt nach Steigung', () => {
  const c = outside([canter(240, { hz: 1.7 })], { hill }).a.course!;
  for (const w of ['up', 'down'] as const) near(c.slopes[w]!.stride, 6.5 / 1.7, 0.12, w);
  near(c.slopes.up!.perMinute, 102, 2, 'Galoppsprünge je Minute');
  near(c.canterSpeed!, 390, 6, 'Tempo');
});

test('Nachlassen zählt nur bei gleichem Tempo', () => {
  near(outside([canter(80, { hz: 1.6 }), canter(80, { hz: 1.7 }), canter(80, { hz: 1.78 })]).a.course!.tiring!.change, 1.6 / 1.78 - 1, 0.02, 'kürzer');
  near(outside([canter(240)]).a.course!.tiring!.change, 0, 0.015, 'gleich');
  assert.equal(outside([canter(80, { v: 300 }), canter(80, { v: 360 }), canter(80, { v: 420 })]).a.course!.tiring, null, 'anderes Tempo ist nicht vergleichbar');
});

test('Zeitverlust am Sprung, in einer Folge keine Aussage', () => {
  const c = outside([canter(20), canter(80, { jumps: [0.5, 0.5, 0.5], every: 22 })], { jumpCost: 0.9 }).a.course!;
  assert.equal(c.jumps.length, 3);
  for (const j of c.jumps) near(j.lost!, 0.9, 0.2, 'verloren');
  assert.ok(outside([canter(60, { jumps: [0.5, 0.5], every: 4 })], { jumpCost: 0.9 }).a.course!.jumps.every((j) => j.lost === null));
});

test('ohne oder mit schlechtem GPS keine Strecke, Lücken werden genannt', () => {
  const parts = [canter(100)], r = ride(parts, { seed: 2 }), bad = track(parts, r).points.map((p) => ({ ...p, hAcc: 40 }));
  assert.equal(analyse(r).course, null);
  assert.equal(analyse({ ...r, track: bad }).course, null);
  const c = outside(parts, { gaps: [[30, 33], [50, 70]] }).a.course!;
  near(c.missing, 20, 2, 'ohne Empfang');
  assert.ok(c.x[55] === null && c.x[31] !== null);
});
