import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { crc32 } from 'bascule-auswertung/recording';
import { afterAll, beforeAll, expect, test } from 'vitest';
// @ts-expect-error reines JavaScript
import { keysIn, receiver } from '../../server/server.mjs';
import { rawName } from '../src/data/backup.ts';
import { MemoryFiles } from '../src/data/files.ts';
import type { Ride } from '../src/data/types.ts';
import { changesOf, merge, take, toRecords, type Lib } from '../src/sync/merge.ts';
import { address, invitation, Server, type Login } from '../src/sync/server.ts';
import { recordings, records, type Host, type Shared } from '../src/sync/sync.ts';
import { TEMPLATES } from '../src/training/plan.ts';

const PASS = 'ein langes Passwort', empty = (): Lib => ({ horses: [], rides: [], plans: TEMPLATES, trainings: [] });
let http: ReturnType<typeof receiver>, at = '', keys: { einrichten: string };
beforeAll(async () => { const folder = mkdtempSync(`${tmpdir()}/bascule-`); keys = keysIn(folder); http = receiver(folder, keys).listen(0, '127.0.0.1'); await new Promise<void>((ok) => http.once('listening', () => ok())); at = `http://127.0.0.1:${(http.address() as AddressInfo).port}`; });
afterAll(() => { http.close(); http.closeAllConnections(); });

function page(ride: number, seq: number) { const p = new Uint8Array(2048), d = new DataView(p.buffer); d.setUint32(0, 0x50435342, true); d.setUint8(4, 1); d.setUint16(6, 8, true); d.setUint32(8, ride, true); d.setUint32(12, seq, true); p.fill(seq % 251, 32, 40); d.setUint32(28, crc32(p.subarray(0, 40)), true); return p; }
const ride = (id: string, number: number, pages: number, more: Partial<Ride> = {}): Ride => ({ id, number, pages, start: number * 1000, seconds: 60, sport: 1, horse: null, state: 'ready', metrics: { a: 1 }, ...more });

class Phone implements Host {
  files = new MemoryFiles(); l = empty(); s: Shared = { stable: '', since: 0, base: {} }; came: string[] = []; server: Server;
  constructor(token: string) { this.server = new Server(at, token); }
  lib() { return this.l; } shared() { return this.s; } about() {} left() {} going() { return true; }
  async put(l: Lib, s: Shared) { this.l = l; this.s = JSON.parse(JSON.stringify(s)) as Shared; }
  async arrived(id: string) { this.came.push(id); this.l = { ...this.l, rides: this.l.rides.map(({ remote: _, ...r }) => (r.id === id ? { ...r, state: 'raw' as const } : { ...r, ...(_ ? { remote: _ } : {}) })) }; }
  async sync() { await records(this.server, this); await recordings(this.server, this); }
}

test('zwei Geräte eines Kontos: Pferd zusammengeführt, Ritt übertragen, beide Änderungen bleiben, Gelöschtes verschwindet', async () => {
  const s = new Server(at), anna = await s.ask<Login>('/konto/anlegen', { code: keys.einrichten, name: 'Anna', email: 'a@example.de', password: PASS }), a = new Phone(anna.token);
  const again = await s.ask<Login>('/konto/anmelden', { email: 'a@example.de', password: PASS }), b = new Phone(again.token);
  a.l.horses = [{ id: 'ha', name: 'Luna', events: [{ id: 'e1', kind: 'farrier', day: 5 }] }];
  a.l.rides = [ride('r1', 7, 700, { horse: 'ha' }), ride('beispiel', 8, 1, { example: true }), ride('halb', 9, 1, { state: 'loading' })];
  for (let i = 0; i < 700; i++) await a.files.append(rawName('r1'), page(7, i));
  await a.sync();
  b.l.horses = [{ id: 'hb', name: 'luna ' }]; b.l.rides = [ride('r2', 3, 2, { horse: 'hb', source: 'rider' })];
  for (let i = 0; i < 2; i++) await b.files.append(rawName('r2'), page(3, i));
  await b.sync(); await a.sync();
  expect(b.l.horses.map((h) => [h.id, h.events?.length])).toEqual([['ha', 1]]);
  expect(b.l.rides.map((r) => [r.id, r.horse, r.state]).sort()).toEqual([['r1', 'ha', 'raw'], ['r2', 'ha', 'ready']]);
  expect(await b.files.read(rawName('r1'))).toEqual(await a.files.read(rawName('r1')));
  expect(a.l.rides.find((r) => r.id === 'r2')).toMatchObject({ source: 'rider', state: 'raw' });
  // Beide ändern ohne Netz dasselbe Pferd und denselben Ritt an verschiedenen Stellen
  a.l = { ...a.l, horses: a.l.horses.map((h) => ({ ...h, name: 'Luna B' })), rides: a.l.rides.map((r) => (r.id === 'r1' ? { ...r, sport: 3 as const } : r)) };
  b.l = { ...b.l, horses: b.l.horses.map((h) => ({ ...h, events: [...h.events!, { id: 'e2', kind: 'saddle' as const, day: 6 }] })), rides: b.l.rides.map((r) => (r.id === 'r1' ? { ...r, ground: { going: 'soft' as const } } : r)), plans: b.l.plans.slice(1) };
  await a.sync(); await b.sync(); await a.sync();
  for (const x of [a, b]) {
    expect(x.l.horses[0]).toMatchObject({ name: 'Luna B', events: [{ id: 'e1' }, { id: 'e2' }] });
    expect(x.l.rides.find((r) => r.id === 'r1')).toMatchObject({ sport: 3, ground: { going: 'soft' } });
    expect(x.l.plans.length).toBe(TEMPLATES.length - 1); expect(changesOf(x.l, x.s.base)).toEqual([]);
  }
  expect(a.l.rides.find((r) => r.id === 'r1')!.metrics).toEqual({ a: 1 });
  // Der Server meldet sich mit anderer Kennung: von vorn, ohne Verlust und ohne Doppeltes
  b.s = { ...b.s, stable: 'anderer' }; await b.sync(); expect(b.l.horses.length).toBe(1); expect(b.l.rides.length).toBe(2); expect(b.l.plans.length).toBe(TEMPLATES.length - 1);
  b.l = { ...b.l, rides: b.l.rides.map((r) => (r.id === 'r2' ? { ...r, removed: true, state: 'failed' as const } : r)) };
  await b.sync(); await a.sync();
  expect(a.l.rides.find((r) => r.id === 'r2')).toMatchObject({ removed: true });
  expect((await a.server.ask<{ id: string }[]>('/ritte')).map((r) => r.id)).toEqual(['r1']);
  // Ein anderes Konto fängt leer an
  const { code } = await a.server.ask<{ code: string }>('/konto/einladen', {}), c = new Phone((await s.ask<Login>('/konto/anlegen', { code, name: 'Ben', email: 'b@example.de', password: PASS })).token);
  await c.sync(); expect([c.l.horses, c.l.rides, await c.server.ask('/ritte')]).toEqual([[], [], []]);
});

test('zusammenführen: Feld für Feld, Löschen gewinnt, im Streit gilt der Server', () => {
  expect(merge({ a: 1, b: 1 }, { a: 2, b: 1 }, { a: 1, b: 3 })).toEqual({ a: 2, b: 3 });
  expect(merge({ a: 1 }, { a: 2 }, { a: 3 })).toEqual({ a: 3 });
  expect(merge({ a: 1 }, { a: 1, c: 5 }, { a: 1 })).toEqual({ a: 1, c: 5 });
  expect(merge({ a: 1, c: 5 }, { a: 1 }, { a: 2, c: 5 })).toEqual({ a: 2 });
  expect(merge({ a: 1 }, undefined, { a: 2 })).toBeNull(); expect(merge({ a: 1 }, { a: 2 }, null)).toBeNull();
  expect(merge(undefined, { a: 1, x: 1 }, { a: 2 })).toEqual({ a: 2, x: 1 });
  expect(merge({ n: 1 }, { n: 1, removed: true }, { n: 1, sport: 2 })).toEqual({ n: 1, sport: 2, removed: true });
});

test('ein fehlender Ritt wird nie als Löschung weitergegeben, Beispiele bleiben hier', () => {
  const l = { ...empty(), rides: [ride('r', 1, 1), ride('x', 2, 1, { example: true })] }, base = Object.fromEntries([...toRecords(l)].map(([k, d], i) => [k, { rev: i + 1, data: d }]));
  expect(toRecords(l).has('ride/x')).toBe(false); expect(changesOf({ ...l, rides: [] }, base)).toEqual([]);
});

test('eine unveränderte Vorlage weicht der geänderten vom Server', () => {
  const { id, ...p } = TEMPLATES[0];
  expect(take(empty(), {}, [{ kind: 'plan', id, rev: 1, data: { ...p, repeats: 9 } }]).lib.plans.find((x) => x.id === id)!.repeats).toBe(9);
  expect(take(empty(), {}, [{ kind: 'plan', id, rev: 1, data: null }]).lib.plans.some((x) => x.id === id)).toBe(false);
});

test('Adresse und Einladung', () => {
  expect(address(' stall.example.de/ ')).toBe('https://stall.example.de'); expect(() => address('http://stall.example.de')).toThrow('https://');
  expect(invitation('Komm dazu: https://stall.example.de/abcde-fghjk bis bald')).toEqual({ server: 'https://stall.example.de', code: 'ABCDE-FGHJK' });
  expect(() => invitation('ABCDE-FGHJK')).toThrow('keine Einladung');
});
