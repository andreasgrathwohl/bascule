import { ANALYSIS_VERSION, analyse } from 'bascule-auswertung';
import { decode, readPage, toRaw } from 'bascule-auswertung/recording';
import { expect, test } from 'vitest';
import { comparable, findings, headline, toMetrics, usual } from '../src/analysis/insight.ts';
import type { Ride } from '../src/data/types.ts';
import { exampleRides } from '../src/demo/rides.ts';

const ride = (n: number, metrics: Record<string, number>, x: Partial<Ride> = {}): Ride => ({ id: `r${n}`, number: n, pages: 1, start: n * 1000, seconds: 60, sport: 1, horse: 'a', state: 'ready', version: ANALYSIS_VERSION, metrics, ...x });

test('Üblich: erst ab sechs vergleichbaren Ritten, nur frühere, höchstens zwölf', () => {
  const all = Array.from({ length: 20 }, (_, i) => ride(i, { 'trot.tempo': i }));
  // Ritt 0 hat keine Uhrzeit und zählt deshalb nie.
  expect(usual('trot.tempo', comparable(all[6], all))).toBeNull();
  expect(usual('trot.tempo', comparable(all[7], all))).toEqual({ low: 1, high: 6, n: 6 });
  expect(usual('trot.tempo', comparable(all[19], all))).toEqual({ low: 8, high: 17, n: 12 });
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
  const said = exampleRides(1_798_000_000_000).map((d) => {
    const a = analyse(toRaw(decode(d.pages.map((p) => readPage(p)!)))), m = toMetrics(a), r = ride(d.id, m, { start: d.startUnix * 1000 });
    const h = headline(a, m, comparable(r, done));
    done.push(r);
    return h;
  });
  for (const h of said.slice(0, 7)) expect(h).not.toContain('üblich');
  expect(said[7]).toBe('Trab höher als üblich. Links mehr als doppelt so lange wie rechts.');
}, 40_000);
