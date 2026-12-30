import { expect, test } from 'vitest';
import { sinceEvent } from '../src/analysis/events.ts';
import { matchHorses, readBackup, writeBackup } from '../src/data/backup.ts';
import { MemoryFiles } from '../src/data/files.ts';
import { comparable } from '../src/analysis/insight.ts';
import type { HorseEvent, Ride } from '../src/data/types.ts';

const e = (id: string, day: number, kind: HorseEvent['kind'] = 'farrier'): HorseEvent => ({ id, kind, day }), at = (v: number[]) => v.map((x, i) => ({ start: i + 1, v: x }));

test('vor und seit dem Ereignis zählt nur mit je drei Ritten, andere Ereignisse grenzen ab', () => {
  expect(sinceEvent(at([1, 2, 3, 7, 8, 9]), [e('a', 3.5)])).toMatchObject({ before: 2, after: 8 });
  expect(sinceEvent(at([1, 2, 7, 8, 9]), [e('a', 2.5)])).toBeNull();
  expect(sinceEvent(at([5, 5, 5, 1, 1, 1, 9, 9, 9]), [e('a', 3.5), e('b', 6.5)])).toMatchObject({ event: { id: 'b' }, before: 1, after: 9 });
  expect(sinceEvent(at([1, 1, 1, 9, 9, 9, 5]), [e('a', 3.5), e('b', 6.5)])).toMatchObject({ event: { id: 'a' }, before: 1, after: 9 });
});

test('Ereignisse überstehen die Sicherung, Unsinn fällt heraus, gleiche kommen nicht doppelt', async () => {
  const parts: Uint8Array[] = [], bad = { id: '../x', kind: 'farrier', day: 1 } as HorseEvent;
  await writeBackup({ horses: [{ id: 'h1', name: 'Luna', events: [e('a', 1), e('b', 2, 'saddle'), bad] }], rides: [] }, new MemoryFiles(), async (p) => { parts.push(p.slice()); }, () => {});
  const b = await readBackup(new Blob(parts as BlobPart[]));
  expect(b.horses[0].events).toEqual([e('a', 1), e('b', 2, 'saddle')]);
  expect(matchHorses(b, [{ id: 'z', name: 'Luna', events: [e('a', 1), e('c', 0)] }]).horses[0].events!.map((x) => x.id)).toEqual(['c', 'a', 'b']);
});

test('iPhone-Ritte werden nicht mit Sensor-Ritten verglichen', () => {
  const r = (id: string, start: number, source?: Ride['source']): Ride => ({ id, number: 1, pages: 1, start, seconds: 1, sport: 1, horse: 'h', state: 'ready', version: 6, ...(source ? { source } : {}) });
  const all = [r('a', 1), r('b', 2, 'rider'), r('c', 3, 'saddle'), r('d', 4, 'rider')];
  expect(comparable(all[3], all).map((x) => x.id)).toEqual(['b']);
  expect(comparable(r('e', 5), all).map((x) => x.id)).toEqual(['a']);
});
