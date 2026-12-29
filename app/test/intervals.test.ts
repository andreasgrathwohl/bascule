import { analyse } from 'bascule-auswertung';
import { decode, readPage, toRaw } from 'bascule-auswertung/recording';
import { expect, test } from 'vitest';
import { byGround } from '../src/analysis/ground.ts';
import { comparable, toMetrics } from '../src/analysis/insight.ts';
import { fading, intervalHeadline, intervals, intervalsOf, trainingOf } from '../src/analysis/intervals.ts';
import { exampleRides } from '../src/demo/rides.ts';
import type { Ride } from '../src/data/types.ts';
import { inMinutes, phases, TEMPLATES, type Training } from '../src/training/plan.ts';

const demos = exampleRides(Date.UTC(2026, 11, 20)), demo = demos.find((r) => r.id === 23)!, a = analyse(toRaw(decode(demo.pages.map((p) => readPage(p)!))));
const ride = { id: 'r', sport: 3, horse: 'h', start: demo.startUnix * 1000, seconds: a.duration, state: 'ready' } as Ride;

test('drei gleich lange Galopps werden erkannt, der letzte mit kürzeren Sprüngen', () => {
  const d = intervals(a, null, ride.start)!;
  expect(d.pieces).toHaveLength(3);
  for (const p of d.pieces) { expect(p.gait).toBe('canter'); expect(Math.abs(p.ridden - 80)).toBeLessThan(6); expect(Math.abs(p.speed! - 396)).toBeLessThan(16); }
  const f = fading(d.pieces)!;
  expect(Math.abs(f.speed!)).toBeLessThan(0.03);
  expect(f.stride!).toBeLessThan(-0.045); expect(f.stride!).toBeGreaterThan(-0.09); // 1,68 zu 1,80 Sprünge je Sekunde = 6,7 % kürzer
  expect(intervalHeadline(d)).toMatch(/^3 × Galopp, 4:0\d min\. Zuletzt kürzere Galoppsprünge\.$/);
});

test('andere Geländeritte und Dressur gelten nicht als Intervalle', () => {
  for (const x of demos.filter((r) => r.sport === 3 && r.id !== 23)) expect(intervals(analyse(toRaw(decode(x.pages.map((p) => readPage(p)!)))), null, x.startUnix * 1000), String(x.id)).toBeNull();
  expect(intervalsOf({ ...ride, sport: 1 }, a, [])).toBeNull();
}, 60000);

test('gemerktes Training: Grenzen aus dem Plan, auch wenn der Sensor später begann', () => {
  let at = 0;
  const plan = { ...TEMPLATES[1], warmWalk: 40, warmTrot: 35, work: { gait: 'canter' as const, seconds: 80, pace: 400 }, rest: { gait: 'walk' as const, seconds: 45 }, cool: 40 };
  const t: Training = { id: 't', plan, horse: 'h', start: ride.start - 10_000, finished: true, phases: phases(plan).map((p) => { const from = at; at += p.seconds; return { ...p, from, to: at, inGait: null, speed: null }; }) };
  expect(trainingOf(ride, [t])).toBe(t);
  expect(trainingOf(ride, [{ ...t, start: t.start - 86_400_000 }])).toBeNull();
  const d = intervals(a, t, ride.start)!;
  expect(d.pieces.map((p) => p.planned)).toEqual([80, 80, 80]);
  for (const p of d.pieces) expect(p.ridden).toBeGreaterThan(70);
});

test('Boden: Vergleich im Ritt erst mit zwei Sorten, zwischen Ritten erst ab sechs gleichen', () => {
  const s = a.course!.stretches;
  expect(byGround(a, { going: 'good' })).toEqual([]);
  const rows = byGround(a, { going: 'good', at: { [Math.round(s[2].from)]: 'soft' } });
  expect(rows.map((r) => r.going)).toEqual(['good', 'soft']);
  expect(rows[1].stride).toBeLessThan(rows[0].stride);
  const r = (i: number, going?: 'good' | 'soft'): Ride => ({ ...ride, id: String(i), version: 1, start: i, ground: going && { going } }) as Ride, now = { ...r(99, 'soft'), start: 99 };
  const five = [...Array(6)].map((_, i) => r(i + 1, 'good')).concat([...Array(5)].map((_, i) => r(10 + i, 'soft')));
  expect(comparable(now, five).length).toBe(11);
  expect(comparable(now, [...five, r(20, 'soft')]).every((x) => x.ground?.going === 'soft')).toBe(true);
});

test('Tempo ist überall m/min, auch bei alten Trainings', () => {
  const m = toMetrics(a);
  expect(Math.abs(m['canter.speed'] - 396)).toBeLessThan(12);
  expect(Math.abs(m['walk.speed'] - 100)).toBeLessThan(12);
  expect(Math.abs(a.course!.canterSpeed! - 396)).toBeLessThan(12);
  const old = { phases: [{ speed: 6.6 }, { speed: 396 }, { speed: null }] } as Training;
  expect(inMinutes(old).phases.map((p) => p.speed)).toEqual([396, 396, null]);
});
