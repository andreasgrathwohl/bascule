// Übersetzt zwischen der Bibliothek auf dem Gerät und den einzelnen Einträgen auf dem Server, und führt zusammen.
import { TEMPLATES, type Plan, type Training } from '../training/plan.ts';
import type { Horse, HorseEvent, Library, Ride } from '../data/types.ts';

export type Kind = 'horse' | 'event' | 'ride' | 'plan' | 'training';
export type Data = Record<string, unknown>;
export interface Change { kind: Kind; id: string; rev: number; data: Data | null }
/** Zuletzt gemeinsamer Stand je Eintrag. data null = gelöscht */
export type Base = Record<string, { rev: number; data: Data | null }>;
export type Lib = Pick<Library, 'horses' | 'rides'> & { plans: Plan[]; trainings: Training[] };

const norm = (x: unknown): unknown => (Array.isArray(x) ? x.map(norm) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, norm(v)])) : x);
export const same = (a: unknown, b: unknown) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));
const clean = (x: object) => JSON.parse(JSON.stringify(x)) as Data;

/** Was alle Geräte gemeinsam haben. Beispiele bleiben hier; Auswertungen rechnet jedes Gerät selbst. */
export function toRecords(l: Lib): Map<string, Data> {
  const out = new Map<string, Data>(), put = (k: Kind, id: string, d: object) => out.set(`${k}/${id}`, clean(d));
  for (const { id, events, ...h } of l.horses) { put('horse', id, h); for (const { id: e, ...d } of events ?? []) put('event', e, { ...d, horse: id }); }
  for (const r of l.rides) if (!r.example && (r.state !== 'loading' || r.remote)) put('ride', r.id, { number: r.number, pages: r.pages, start: r.start, seconds: r.seconds, sport: r.sport, horse: r.horse, source: r.source, ground: r.ground, rider: r.rider, archived: r.archived, removed: r.removed });
  for (const { id, ...p } of l.plans) put('plan', id, p);
  for (const { id, ...t } of l.trainings) if (!t.example) put('training', id, t);
  return out;
}

/** Beide Seiten seit base zusammenführen, Feld für Feld. Hat jeder dasselbe Feld geändert, gilt der Server. */
export function merge(base: Data | null | undefined, local: Data | null | undefined, remote: Data | null): Data | null {
  if (local === undefined) return base === undefined ? remote : null; // hier gelöscht
  if (same(local, base) || base === undefined && remote === null) return remote;
  if (same(remote, base)) return local;
  if (!local || !remote) return null;
  const b = base ?? {}, out: Data = {};
  for (const k of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const mine = base ? !same(local[k], b[k]) : !(k in remote), theirs = base ? !same(remote[k], b[k]) : k in remote, v = mine && !theirs ? local[k] : remote[k];
    if (v !== undefined) out[k] = v;
  }
  if (local.removed || remote.removed) out.removed = true;
  return out;
}

/** Änderungen vom Server übernehmen. Gibt neue Bibliothek und neuen gemeinsamen Stand zurück. */
export function take(lib: Lib, base: Base, changes: Change[]): { lib: Lib; base: Base } {
  let l = lib;
  // Dasselbe Pferd auf zwei Geräten angelegt: Gleicher Name heißt dasselbe Pferd, solange keins davon schon gemeinsam ist.
  const key = (n: unknown) => String(n).trim().toLocaleLowerCase('de');
  for (const c of changes) if (c.kind === 'horse' && c.data && !base[`horse/${c.id}`] && !l.horses.some((h) => h.id === c.id)) {
    const twin = l.horses.find((h) => !base[`horse/${h.id}`] && key(h.name) === key(c.data!.name));
    if (twin) { const to = <T extends { horse: string | null }>(x: T): T => (x.horse === twin.id ? { ...x, horse: c.id } : x); l = { ...l, horses: l.horses.map((h) => (h === twin ? { ...h, id: c.id } : h)), rides: l.rides.map(to), trainings: l.trainings.map(to) }; }
  }
  const mine = toRecords(l), next: Base = { ...base }, now = new Map<string, Data | null>();
  for (const c of changes) {
    const k = `${c.kind}/${c.id}`, was = next[k], untouched = c.kind === 'plan' && !was && same(mine.get(k), toRecords({ ...l, horses: [], rides: [], trainings: [], plans: TEMPLATES }).get(k));
    now.set(k, untouched ? c.data : merge(was?.data, mine.get(k), c.data));
    next[k] = { rev: c.rev, data: c.data };
  }
  return { lib: patch(l, now), base: next };
}

function patch(l: Lib, now: Map<string, Data | null>): Lib {
  const of = (k: Kind) => [...now].filter(([x]) => x.startsWith(`${k}/`)).map(([x, d]) => [x.slice(k.length + 1), d] as const);
  const list = <T extends { id: string }>(old: T[], k: Kind, make: (id: string, d: Data, have?: T) => T): T[] => {
    const m = new Map(old.map((x) => [x.id, x]));
    for (const [id, d] of of(k)) { if (d) m.set(id, make(id, d, m.get(id))); else m.delete(id); }
    return [...m.values()];
  };
  let horses = list<Horse>(l.horses, 'horse', (id, d, h) => ({ ...d, id, ...(h?.events ? { events: h.events } : {}) }) as unknown as Horse);
  for (const [id, d] of of('event')) horses = horses.map((h) => {
    const rest = (h.events ?? []).filter((e) => e.id !== id);
    if (!d || d.horse !== h.id) return rest.length === (h.events?.length ?? 0) ? h : { ...h, events: rest };
    const { horse: _, ...e } = d;
    return { ...h, events: [...rest, { ...e, id } as unknown as HorseEvent].sort((a, b) => a.day - b.day) };
  });
  const rides = list<Ride>(l.rides, 'ride', (id, d, r) => {
    const { removed, archived, ground, source, rider, ...x } = d as unknown as Ride, optional = { ...(ground ? { ground } : {}), ...(source ? { source } : {}), ...(rider ? { rider } : {}), ...(archived ? { archived } : {}) };
    if (removed) return { ...x, ...optional, id, removed: true, state: 'failed' };
    if (!r) return { ...x, ...optional, id, state: 'loading', remote: true };
    const { ground: _g, source: _s, rider: _r, archived: _a, removed: _x, ...own } = r;
    return { ...own, ...x, ...optional, id };
  });
  return { horses, rides, plans: list(l.plans, 'plan', (id, d) => ({ ...d, id }) as unknown as Plan), trainings: list(l.trainings, 'training', (id, d) => ({ ...d, id }) as unknown as Training) };
}

/** Was der Server noch nicht hat */
export function changesOf(l: Lib, base: Base): Change[] {
  const mine = toRecords(l), out: Change[] = [], add = (k: string, rev: number, data: Data | null) => { const i = k.indexOf('/'); out.push({ kind: k.slice(0, i) as Kind, id: k.slice(i + 1), rev, data }); };
  for (const [k, d] of mine) if (!same(d, base[k]?.data)) add(k, base[k]?.rev ?? 0, d);
  // Verschwindet ein Ritt ohne Löschvermerk, ist das kein Wunsch zu löschen, sondern ein Fehler: nicht weitergeben.
  for (const [k, b] of Object.entries(base)) if (b.data && !mine.has(k) && !k.startsWith('ride/')) add(k, b.rev, null);
  return out;
}
