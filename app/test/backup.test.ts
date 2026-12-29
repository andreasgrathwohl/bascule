import { ride as horse } from 'bascule-auswertung/horse';
import { expect, test } from 'vitest';
import { matchHorses, plan, rawName, readBackup, restoreRide, writeBackup } from '../src/data/backup.ts';
import { MemoryFiles } from '../src/data/files.ts';
import type { Ride } from '../src/data/types.ts';
import { TEMPLATES, type Training } from '../src/training/plan.ts';
import { encode } from '../src/demo/encode.ts';

const PAGES = encode(horse([{ gait: 'trot', s: 8, hand: 'left' }]), 3, 1, 1_798_000_000), RAW = new Uint8Array(PAGES.flatMap((p) => [...p]));
const ride = (id: string, x: Partial<Ride> = {}): Ride => ({ id, number: 3, pages: PAGES.length, start: 1, seconds: 8, sport: 1, horse: 'h1', state: 'ready', metrics: { 'trot.rise': 0.04 }, version: 5, ...x });
async function made(rides: Ride[], horses = [{ id: 'h1', name: 'Luna' }]) {
  const files = new MemoryFiles(), parts: Uint8Array[] = [];
  for (const r of rides) if (!r.removed) { await files.append(rawName(r.id), RAW); await files.writeText(`${r.id}.auswertung.json`, '{"duration":8}'); }
  await writeBackup({ horses, rides }, files, async (p) => { parts.push(p.slice()); }, () => {});
  return new Blob(parts as BlobPart[]);
}

test('hin und zurück: Aufzeichnung und Auswertung sind gleich, Halbfertiges fehlt', async () => {
  const b = await readBackup(await made([ride('a-3'), ride('a-4', { state: 'loading' }), ride('a-5', { removed: true })])), files = new MemoryFiles();
  expect(b.rides.map((r) => r.id)).toEqual(['a-3', 'a-5']);
  const p = plan(b, []);
  expect(p.add.map((r) => r.id)).toEqual(['a-3']);
  expect(await restoreRide(b, p.add[0], files)).toMatchObject({ id: 'a-3', state: 'ready', metrics: { 'trot.rise': 0.04 } });
  expect(await files.read(rawName('a-3'))).toEqual(RAW);
  expect(await files.readText('a-3.auswertung.json')).toBe('{"duration":8}');
});

test('Vorhandenes bleibt, hier Gelöschtes kommt nur auf Wunsch, Angefangenes wird ersetzt', async () => {
  const b = await readBackup(await made([ride('a-1'), ride('a-2'), ride('a-3')]));
  const p = plan(b, [ride('a-1', { horse: 'x' }), ride('a-2', { removed: true, state: 'failed' }), ride('a-3', { state: 'loading' })]);
  expect([p.known, p.deleted.map((r) => r.id), p.add.map((r) => r.id)]).toEqual([1, ['a-2'], ['a-3']]);
});

test('gleiches Pferd auf zwei Geräten wird eins', async () => {
  const b = await readBackup(await made([ride('a-1')], [{ id: 'h1', name: 'Luna' }, { id: 'h2', name: 'Momo' }])), m = matchHorses(b, [{ id: 'z9', name: 'luna ' }]);
  expect(m.horses.map((h) => h.id)).toEqual(['z9', 'h2']);
  expect(m.to.get('h1')).toBe('z9');
});

test('abgeschnitten, verfälscht, fremd: nichts wird übernommen', async () => {
  const whole = await made([ride('a-1')]), data = new Uint8Array(await whole.arrayBuffer());
  await expect(readBackup(whole.slice(0, -5000))).rejects.toThrow('nicht vollständig');
  await expect(readBackup(new Blob(['irgendein Text, lang genug für alles']))).rejects.toThrow('keine Sicherung');
  data[5000] ^= 1; // mitten in der Aufzeichnung
  const b = await readBackup(new Blob([data])), files = new MemoryFiles();
  expect(await restoreRide(b, b.rides[0], files)).toBeNull();
  expect(await files.size(rawName('a-1'))).toBe(0);
  data[data.length - 40] ^= 1; // im Verzeichnis
  await expect(readBackup(new Blob([data]))).rejects.toThrow('beschädigt');
});

test('Kennungen, die als Dateiname gefährlich wären, fallen weg', async () => {
  const b = await readBackup(await made([ride('../bibliothek'), ride('a-1')]));
  expect(b.rides.map((r) => r.id)).toEqual(['a-1']);
  expect(b.entries.every((e) => e.ride === 'a-1')).toBe(true);
});

test('Boden, Pläne und Trainings kommen mit, Unfug darin nicht', async () => {
  const good = TEMPLATES[2], t: Training = { id: 't-1', plan: good, horse: 'h1', start: 5, finished: true, phases: [{ kind: 'work', gait: 'canter', seconds: 240, pace: 400, round: 1, rounds: 3, from: 0, to: 240, inGait: 230, speed: 6.6 }] };
  const files = new MemoryFiles(), parts: Uint8Array[] = [];
  await files.append(rawName('a-1'), RAW); await files.writeText('a-1.auswertung.json', '{"duration":8}');
  await writeBackup({ horses: [{ id: 'h1', name: 'Luna' }], rides: [ride('a-1', { ground: { surface: 'grass', going: 'soft', at: { 60: 'firm', 90: 'lava' as never } } })], plans: [good, { ...good, id: 'zu-viel', repeats: 9999 }], trainings: [t, { ...t, id: 't-2', phases: [{ ...t.phases[0], to: 'x' as never }] }] }, files, async (p) => { parts.push(p.slice()); }, () => {});
  const b = await readBackup(new Blob(parts as BlobPart[]));
  expect(b.rides[0].ground).toEqual({ surface: 'grass', going: 'soft', at: { 60: 'firm' } });
  expect(b.plans).toEqual([good]);
  expect(b.trainings).toEqual([t]);
});
