// Ein Durchgang: Stand holen, zusammenführen, eigenes schicken, dann die Aufzeichnungen in beide Richtungen.
import { rawName } from '../data/backup.ts';
import type { Files } from '../data/files.ts';
import type { Ride } from '../data/types.ts';
import { goodPages } from '../sensor/transfer.ts';
import { changesOf, take, type Base, type Change, type Lib } from './merge.ts';
import { ServerError, type About, type Server } from './server.ts';

export interface Shared { stable: string; since: number; base: Base }
/** Die App, wie der Abgleich sie braucht. put übernimmt und speichert beides zusammen. */
export interface Host {
  files: Files;
  lib(): Lib;
  shared(): Shared;
  put(lib: Lib, shared: Shared): Promise<void>;
  /** Aufzeichnung ist da, oder steht es nicht gut um sie */
  arrived(id: string): Promise<void>;
  about(a: About): void;
  /** Noch zu übertragende Ritte */
  left(n: number): void;
  /** false: sofort aufhören, etwa weil abgemeldet wurde */
  going(): boolean;
}
const PAGE = 2048, UP = 512 * 1024, DOWN = 1 << 20, FEW = 500;
const stopped = () => new ServerError(-1, 'Abgebrochen');

export async function records(server: Server, host: Host) {
  let send: Change[] = [];
  for (let round = 0; round < 12; round++) {
    const { since, stable } = host.shared(), r = await server.ask<{ rev: number; changes: Change[] } & About>('/abgleich', { since, changes: send });
    if (!host.going()) throw stopped();
    host.about(r);
    // Neu aufgesetzter Server oder ein älterer Stand aus dessen Sicherung: von vorn vergleichen. Dabei geht nichts verloren.
    if (r.stable !== stable || r.rev < since) { await host.put(host.lib(), { stable: r.stable, since: 0, base: {} }); send = []; continue; }
    // Während der Antwort kann hier weitergearbeitet worden sein: mit dem Stand von jetzt zusammenführen.
    const next = take(host.lib(), host.shared().base, r.changes);
    if (r.changes.length || r.rev !== since) await host.put(next.lib, { stable, since: r.rev, base: next.base });
    const all = changesOf(host.lib(), host.shared().base);
    if (!all.length) return;
    send = all.slice(0, FEW);
  }
}

export async function recordings(server: Server, host: Host) {
  const there = new Map((await server.ask<{ id: string; size: number }[]>('/ritte')).map((r) => [r.id, r.size])), base = host.shared().base;
  const up: Ride[] = [], down: Ride[] = [];
  for (const r of host.lib().rides) {
    if (r.removed || r.example || !base[`ride/${r.id}`]) continue;
    const size = there.get(r.id) ?? 0, whole = r.pages * PAGE;
    if (r.remote) { if (size >= whole) down.push(r); } else if (r.state !== 'loading' && size < whole) up.push(r);
  }
  // Die neuesten zuerst, danach fragt man.
  const todo = [...down, ...up].sort((a, b) => b.start - a.start);
  let left = todo.length;
  host.left(left);
  try {
    for (const r of todo) { await (r.remote ? fetchRide(server, host, r) : sendRide(server, host, r, there.get(r.id) ?? 0)); host.left(--left); }
  } finally { host.left(0); }
}

async function sendRide(server: Server, host: Host, r: Ride, from: number) {
  const data = await host.files.read(rawName(r.id));
  if (!data) return;
  const end = Math.min(data.length, r.pages * PAGE);
  for (let at = from, turns = 0; at < end;) {
    if (!host.going()) throw stopped();
    const a = await server.raw(`/ritt/${r.id}?ab=${at}`, data.slice(at, Math.min(end, at + UP)));
    // 503: Das iPhone schickt denselben Ritt gerade selbst. Den Rest erledigt der nächste Durchgang.
    if ([410, 413, 503].includes(a.status)) return;
    // 409: Der Server steht woanders, etwa weil das iPhone schon beim Reiten schickte. Seine Größe gilt.
    if ((a.status !== 200 && a.status !== 409) || ++turns > 2000) throw new ServerError(a.status, a.status === 401 ? 'Melde dich neu an.' : 'Der Ritt ließ sich nicht übertragen.');
    at = ((await a.json()) as { size: number }).size;
  }
}

async function fetchRide(server: Server, host: Host, r: Ride) {
  const name = rawName(r.id), end = r.pages * PAGE;
  let at = await host.files.size(name);
  if (at > end || at % PAGE) { await host.files.remove(name); at = 0; }
  while (at < end) {
    const a = await server.raw(`/ritt/${r.id}?ab=${at}&bis=${Math.min(end, at + DOWN)}`);
    if (a.status === 404 || a.status === 204) return;
    if (!a.ok) throw new ServerError(a.status, a.status === 401 ? 'Melde dich neu an.' : 'Ein Ritt ließ sich nicht laden.');
    const b = new Uint8Array(await a.arrayBuffer().catch(() => { throw new ServerError(0, 'Der Server ist nicht erreichbar.'); })), whole = b.length - (b.length % PAGE);
    if (!host.going()) throw stopped();
    // Inzwischen gelöscht, oder der Ritt kam vom Sensor selbst
    if (!host.lib().rides.some((x) => x.id === r.id && x.remote && !x.removed)) return;
    if (!whole) return;
    await host.files.append(name, b.subarray(0, whole));
    at += whole;
  }
  const data = await host.files.read(name);
  if (!data || goodPages(data, r.number) !== r.pages) { await host.files.remove(name); throw new ServerError(0, 'Ein Ritt kam beschädigt an und wird noch einmal geholt.'); }
  await host.arrived(r.id);
}
