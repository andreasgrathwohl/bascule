import { analyse } from 'bascule-auswertung';
import { decode, PAGE, readPage, toRaw } from 'bascule-auswertung/recording';
import { expect, test } from 'vitest';
import { compare } from '../src/analysis/compare.ts';
import { crossMetrics } from '../src/analysis/cross.ts';
import { csv, gpx, horseTable, rideTable } from '../src/analysis/export.ts';
import { toMetrics } from '../src/analysis/insight.ts';
import type { Ride } from '../src/data/types.ts';
import { exampleRides } from '../src/demo/rides.ts';

const all = exampleRides(1.8e12), open = (id: number) => { const p = all.find((r) => r.id === id)!.pages; return decode(p.flatMap((b) => Array.from({ length: b.length / PAGE }, (_, i) => readPage(b, i * PAGE)!))); };
const rec = open(23), other = open(22), a = analyse(toRaw(rec)), b = analyse(toRaw(other)), m = (x: typeof a) => ({ ...toMetrics(x), ...crossMetrics(x) });

test('Tabelle je Sekunde: Weg aus dem Tempo passt zur Strecke', () => {
  const rows = rideTable(a).trim().split('\r\n').map((r) => r.split(';')), v = rows.slice(1).map((r) => Number(r[4].replace(',', '.')));
  expect(rows.length - 1).toBe(Math.ceil(a.duration));
  expect(Math.abs(v.reduce((s, x) => s + x, 0) / 60 - a.course!.distance)).toBeLessThan(5);
});
test('Text wird in Excel nie zur Formel', () => { expect(csv([['=1+1', 'a"b', 1.5, null]])).toBe('\ufeff"\'=1+1";"a""b";1,5;\r\n'); });
test('GPX hat einen Punkt je Sekunde und echte Orte', () => {
  const x = gpx(rec, 1.8e12, 'A & <B>'), lat = [...x.matchAll(/lat="([\d.-]+)"/g)].map((q) => +q[1]);
  expect(Math.abs(lat.length - a.duration)).toBeLessThan(25);
  expect(lat.every((q) => q > 40 && q < 60)).toBe(true);
  expect(x).toContain('A &#38; &#60;B&#62;');
  expect(() => gpx({ ...rec, gnss: [] }, 0, '')).toThrow('GPS');
});
test('Vergleich: gleich mit sich selbst, sonst mit Vorzeichen', () => {
  const x = { sport: 3, metrics: m(a), analysis: a }, y = { sport: 3, metrics: m(b), analysis: b };
  expect(compare(x, x).flatMap((g) => g.rows).every((r) => r.diff === 'gleich' && !r.clear)).toBe(true);
  const there = compare(x, y).flatMap((g) => g.rows), back = compare(y, x).flatMap((g) => g.rows), flip = (s: string) => s.replace(/[+−]/, (c) => (c === '+' ? '−' : '+'));
  expect(there.map((r) => r.diff)).toEqual(back.map((r) => flip(r.diff)));
  expect(compare(x, { ...y, sport: 1 })[0].id).toBe('time');
  expect(compare(x, y)[0].rows.find((r) => r.key === 'pace')!.unit).toBe('m/min');
});
test('Tabelle aller Ritte: älteste zuerst, leere Spalten fehlen', () => {
  const r = (n: number, metrics: Record<string, number>): Ride => ({ id: `r${n}`, number: n, pages: 1, start: n * 1e11, seconds: 90, sport: 1, horse: 'h', state: 'ready', metrics });
  const rows = horseTable([r(2, { 'trot.cadence': 78 }), r(1, { 'trot.cadence': 79 })]).trim().split('\r\n');
  expect(rows[0]).toContain('Trab: Frequenz (je min)'); expect(rows[0]).not.toContain('Galopp');
  expect(rows[1].endsWith(';158')).toBe(true);
});
