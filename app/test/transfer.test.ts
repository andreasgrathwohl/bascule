import { analyse } from 'bascule-auswertung';
import { ride } from 'bascule-auswertung/horse';
import { decode, readPage, PAGE, toRaw } from 'bascule-auswertung/recording';
import { expect, test } from 'vitest';
import { MemoryFiles } from '../src/data/files.ts';
import { DemoDevice, type Faults } from '../src/demo/device.ts';
import { encode } from '../src/demo/encode.ts';
import { FLAG, Sensor } from '../src/sensor/protocol.ts';
import { transferRide } from '../src/sensor/transfer.ts';

const RAW = ride([{ gait: 'trot', s: 40, hand: 'left' }], { gaps: [[20, 20.5]] });
const PAGES = encode(RAW, 7, 1, 1_798_000_000);
const device = () => new DemoDevice([{ id: 7, pages: PAGES, startUnix: 1_798_000_000, seconds: 40, sport: 1, flags: 0 }]);
const ALL = PAGES.reduce((n, p) => n + Math.ceil((32 + p[6] + 256 * p[7]) / 238), 0);
async function run(d: DemoDevice, files: MemoryFiles, faults: Faults = {}) {
  const s = new Sensor(d.connect(faults), 300);
  const [r] = await s.list();
  await transferRide(s, files, 'r', r, () => {});
}
async function intact(files: MemoryFiles) {
  const b = (await files.read('r'))!;
  expect(b.length).toBe(PAGES.length * PAGE);
  PAGES.forEach((p, i) => expect(b.subarray(i * PAGE, (i + 1) * PAGE)).toEqual(p));
}

test('Zustand, Liste und Übertragung; danach ist der Ritt bestätigt', async () => {
  const d = device(), files = new MemoryFiles(), s = new Sensor(d.connect());
  expect(await s.status()).toMatchObject({ batteryPercent: 82, deviceId: 'de3000000001', firmware: 'Beispiel', recording: false });
  await s.setTime();
  await run(d, files);
  await intact(files);
  expect(d.rides[0].flags & FLAG.transferred).toBeTruthy();
});

test('verlorene und verfälschte Stücke werden neu geholt', async () => {
  const d = device(), files = new MemoryFiles();
  await run(d, files, { drop: (n) => n === 5 || n === 100, corrupt: (n) => n === 40 || n === 300 });
  await intact(files);
  expect(d.chunks).toBeGreaterThan(ALL);
});

test('letztes Stück fehlt', async () => {
  const d = device(), files = new MemoryFiles();
  await run(d, files, { drop: (n) => n === ALL - 1 });
  await intact(files);
});

test('Abriss: nicht bestätigt, geht beim nächsten Mal an derselben Stelle weiter', async () => {
  const d = device(), files = new MemoryFiles();
  await expect(run(d, files, { cut: (n) => n === 400 })).rejects.toThrow('abgebrochen');
  expect(d.rides[0].flags & FLAG.transferred).toBe(0);
  const had = await files.size('r');
  expect(had).toBeGreaterThan(0);
  expect(had % PAGE).toBe(0);
  const before = d.chunks;
  await run(d, files);
  await intact(files);
  expect(d.chunks - before).toBeLessThan(ALL - 350);
});

test('Anhalten hält an und verliert nichts', async () => {
  const d = device(), files = new MemoryFiles(), s = new Sensor(d.connect(), 300), [r] = await s.list();
  d.pace = 50;
  const t = transferRide(s, files, 'r', r, () => {});
  setTimeout(() => void s.cancel(), 80);
  await expect(t).rejects.toThrow('Angehalten');
  expect(d.rides[0].flags).toBe(0);
  d.pace = 0;
  await transferRide(s, files, 'r', r, () => {});
  await intact(files);
});

test('beschädigte Datei am Handy: Sensor behält den Ritt', async () => {
  const d = device(), files = new MemoryFiles();
  await files.append('r', new Uint8Array(PAGE).fill(1));
  await expect(run(d, files)).rejects.toThrow('beschädigt');
  expect(d.rides[0].flags & FLAG.transferred).toBe(0);
  await run(d, files);
  await intact(files);
});

test('dauerhafte Störung endet mit Fehler statt endlos', async () => {
  await expect(run(device(), new MemoryFiles(), { corrupt: () => true })).rejects.toThrow();
});

test('voller Handyspeicher: Fehler, nichts bestätigt', async () => {
  const d = device(), files = new MemoryFiles();
  files.append = async () => { throw new Error('voll'); };
  await expect(run(d, files)).rejects.toThrow('voll');
  expect(d.rides[0].flags).toBe(0);
});

test('Aufschreiben und Lesen verändern die Auswertung nicht', () => {
  const back = decode(PAGES.map((p) => readPage(p)!)), a = analyse(RAW), b = analyse(toRaw(back));
  expect(back.missingPages).toBe(0);
  expect([...back.index]).toEqual(Array.from(RAW.index));
  expect(b.handChanges).toBe(a.handChanges);
  expect(b.rhythm.trot!.perMinute).toBeCloseTo(a.rhythm.trot!.perMinute, 1);
  expect(b.movement.trot!.rise).toBeCloseTo(a.movement.trot!.rise, 3);
});
