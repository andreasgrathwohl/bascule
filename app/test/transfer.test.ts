import { analyse } from 'bascule-auswertung';
import { ride } from 'bascule-auswertung/horse';
import { decode, readPage, PAGE, toRaw } from 'bascule-auswertung/recording';
import { expect, test, vi } from 'vitest';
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

test('unlesbare Seite: der Rest kommt an, die Auswertung kennt die Lücke', async () => {
  const files = new MemoryFiles(), d = device(), gone = new Set([3, 4, PAGES.length - 1]);
  await run(d, files, { unreadable: (_, seq) => gone.has(seq) });
  const data = (await files.read('r'))!;
  expect(data.length).toBe(PAGES.length * PAGE);
  PAGES.forEach((p, i) => { if (gone.has(i)) expect(readPage(data, i * PAGE)).toBeNull(); else expect(data.subarray(i * PAGE, (i + 1) * PAGE)).toEqual(p); });
  expect(d.rides[0].flags & FLAG.transferred).toBeTruthy();
  const pages = PAGES.map((_, i) => readPage(data, i * PAGE)).filter((p) => p !== null), ridden = decode(pages);
  expect(ridden.missingPages).toBeGreaterThanOrEqual(2);
  expect(analyse(toRaw(ridden)).table.trot.left).toBeGreaterThan(20);
});

test('unlesbare Seite und Abriss: Fortsetzen bleibt möglich', async () => {
  const files = new MemoryFiles(), d = device(), unreadable = (_: number, seq: number) => seq === 5;
  await expect(run(d, files, { unreadable, cut: (n) => n === 400 })).rejects.toThrow();
  await run(d, files, { unreadable });
  expect((await files.size('r')) / PAGE).toBe(PAGES.length);
  expect(readPage((await files.read('r'))!, 5 * PAGE)).toBeNull();
});

test('ein fremder Platzhalter gilt nicht als vermerkt', async () => {
  const files = new MemoryFiles(), d = device();
  await run(d, files, { unreadable: (_, seq) => seq === 5 });
  const { goodPages } = await import('../src/sensor/transfer.ts'), data = (await files.read('r'))!;
  expect(goodPages(data, 7)).toBe(PAGES.length);
  data[5 * PAGE + 12] = 6;
  expect(goodPages(data, 7)).toBe(5);
  data.fill(0, 5 * PAGE, 6 * PAGE); // Loch nach einem Absturz des Handys
  expect(goodPages(data, 7)).toBe(5);
});

test('ein Ritt, der nicht ankommt, hält die übrigen nicht auf', async () => {
  const files = new MemoryFiles(), bad = encode(RAW, 8, 1, 1_798_000_100);
  bad[10] = bad[10].slice(); bad[10][500] ^= 1; // auf dem Sensor kaputt, Prüfsumme passt nie
  vi.resetModules();
  vi.doMock('../src/data/files.ts', () => ({ openFiles: () => files }));
  vi.doMock('../src/analysis/client.ts', () => ({
    analyseFile: () => Promise.reject(new Error('hier nicht geprüft')),
    makeExamples: async () => [[7, PAGES], [8, bad], [9, encode(RAW, 9, 1, 1_798_000_200)]].map(([id, pages]) => ({ id, pages, startUnix: 1_798_000_000, seconds: 40, sport: 1, flags: 0 })),
  }));
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const store = await import('../src/data/store.ts');
  await store.load();
  await store.connect('example');
  await store.transferAll({});
  const { sensor, rides } = store.snapshot();
  expect(sensor.phase).toBe('on');
  expect(sensor.error).toContain('Ritt 8');
  expect(sensor.fresh.map((r) => r.id)).toEqual([8]);
  expect(rides.filter((r) => r.state === 'loading').map((r) => r.number)).toEqual([8]);
  log.mockRestore();
  vi.doUnmock('../src/data/files.ts'); vi.doUnmock('../src/analysis/client.ts');
});
