import { ANALYSIS_VERSION, analyse } from 'bascule-auswertung';
import { decode, readPage, toRaw } from 'bascule-auswertung/recording';
import { expect, test } from 'vitest';
import { comparable, findings, headline, toMetrics, usual } from '../src/analysis/insight.ts';
import type { Ride } from '../src/data/types.ts';
import { jumpFindings, jumpHeadline, jumpMetrics, lastStride } from '../src/analysis/jumps.ts';
import { against, crossFindings, crossHeadline, crossMetrics } from '../src/analysis/cross.ts';
import { dressage, jumping, outside } from '../src/demo/rides.ts';

const ride = (n: number, metrics: Record<string, number>, x: Partial<Ride> = {}): Ride => ({ id: `r${n}`, number: n, pages: 1, start: n * 1000, seconds: 60, sport: 1, horse: 'a', state: 'ready', version: ANALYSIS_VERSION, metrics, ...x });

test('Üblich: erst ab sechs vergleichbaren Ritten, nur frühere, höchstens zwölf', () => {
  const all = Array.from({ length: 20 }, (_, i) => ride(i, { 'trot.cadence': i }));
  // Ritt 0 hat keine Uhrzeit und zählt deshalb nie.
  expect(usual('trot.cadence', comparable(all[6], all))).toBeNull();
  expect(usual('trot.cadence', comparable(all[7], all))).toEqual({ low: 1, high: 6, n: 6 });
  expect(usual('trot.cadence', comparable(all[19], all))).toEqual({ low: 8, high: 17, n: 12 });
});

test('anderes Pferd, andere Sportart, ältere Rechnung und Gelöschtes zählen nicht', () => {
  const me = ride(99, {});
  const others = [ride(1, {}, { horse: 'b' }), ride(2, {}, { sport: 2 }), ride(3, {}, { version: 1 }), ride(4, {}, { removed: true }), ride(5, {}, { state: 'raw' })];
  expect(comparable(me, others)).toEqual([]);
  expect(comparable({ ...me, horse: null }, [ride(1, {}, { horse: null })])).toEqual([]);
});

test('knapp daneben fällt nicht auf, deutlich daneben schon', () => {
  const before = Array.from({ length: 8 }, (_, i) => ride(i, { 'trot.rise': 0.08 + i * 0.001 }));
  expect(findings({ 'trot.rise': 0.09 }, before)).toEqual([]);
  expect(findings({ 'trot.rise': 0.1 }, before)[0]).toMatchObject({ gait: 'trot', direction: 'higher' });
});

test('Beispielritte: die ersten unauffällig, der letzte mit höherem Trab und mehr links', () => {
  const done: Ride[] = [];
  const said = dressage(1_798_000_000_000).map((d) => {
    const a = analyse(toRaw(decode(d.pages.map((p) => readPage(p)!)))), m = toMetrics(a), r = ride(d.id, m, { start: d.startUnix * 1000 });
    const h = headline(a, m, comparable(r, done));
    done.push(r);
    return h;
  });
  for (const h of said.slice(0, 7)) expect(h).not.toContain('üblich');
  expect(said[7]).toBe('Trab höher als üblich. Links mehr als doppelt so lange wie rechts.');
}, 40_000);

test('Springritte: acht Sprünge erkannt, der letzte Ritt fällt mit der Flugzeit auf', () => {
  const done: Ride[] = [];
  const out = jumping(1_798_000_000_000).map((d) => {
    const a = analyse(toRaw(decode(d.pages.map((p) => readPage(p)!)))), m = jumpMetrics(a), r = ride(d.id, m, { sport: 2, start: d.startUnix * 1000 });
    const before = comparable(r, done), v = { m, found: jumpFindings(m, before).map((f) => f.metric.key), said: jumpHeadline(a, m, before) };
    done.push(r);
    return v;
  });
  for (const v of out) { expect(v.m['jump.count']).toBe(8); expect(v.said).toMatch(/^8 Sprünge/); }
  for (const v of out.slice(0, 6)) expect(v.found).toEqual([]);
  expect(out[6].found).toContain('air');
}, 40_000);

test('Geländeritte: Strecke, Sprünge und Tempo stimmen, nur der letzte lässt nach', () => {
  const done: Ride[] = [];
  const out = outside(1_798_000_000_000).map((d) => {
    const a = analyse(toRaw(decode(d.pages.map((p) => readPage(p)!)))), m = crossMetrics(a), r = ride(d.id, m, { sport: 3, start: d.startUnix * 1000 });
    const before = comparable(r, done), v = { a, m, found: crossFindings(m, before).map((f) => f.metric.key), said: crossHeadline(a, m, before, () => 'kein GPS') };
    done.push(r);
    return v;
  });
  for (const { a, m } of out) {
    expect(a.jumps.length).toBe(5); expect(a.course!.stretches.length).toBe(2);
    expect(m['cross.pace']).toBeGreaterThan(370); expect(m['cross.pace']).toBeLessThan(430); expect(m['cross.lost']).toBeGreaterThan(0.3); expect(m['cross.lost']).toBeLessThan(1.1);
  }
  for (const v of out.slice(0, 6)) { expect(v.found).toEqual([]); expect(v.said).not.toContain('kürzere'); }
  expect(out[6].said).toContain('Zum Ende kürzere Galoppsprünge.');
  // Zieltempo: Wer genau so schnell war wie das Ziel, liegt auf der Idealzeit.
  const c = out[0].a.course!, s = c.stretches[0], own = (s.distance / (s.to - s.from)) * 60;
  expect(Math.abs(against(c, s, own).diff)).toBeLessThan(0.01);
  expect(against(c, s, own * 1.1).diff).toBeGreaterThan(5);
}, 60_000);

test('letzter Galoppsprung zählt gegen die davor, nie mit zu wenig Sprüngen', () => {
  const j = (approach: number[]) => ({ takeoff: 1, landing: 2, airTime: 1, height: 1, width: null, landingG: 2, approach, stridesSinceLast: null });
  expect(lastStride(j([0.6, 0.6, 0.54]))).toBeCloseTo(-0.1);
  expect(lastStride(j([0.6, 0.6]))).toBeNull();
});
