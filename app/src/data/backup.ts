// Sicherung: eine Datei mit Pferden, Ritten, Aufzeichnungen und Auswertungen.
// Aufbau in docs/FORMAT.md. Das Verzeichnis steht am Ende: So lässt sich die Datei
// am Stück schreiben, und eine abgeschnittene fällt sofort auf.
import type { Analysis } from 'bascule-auswertung';
import { crc32 } from 'bascule-auswertung/recording';
import { goodPages } from '../sensor/transfer.ts';
import type { Files } from './files.ts';
import { inMinutes, LIMITS, type Plan as TrainingPlan, type Training } from '../training/plan.ts';
import type { EventKind, Going, Ground, Horse, HorseEvent, Library, Metrics, Ride } from './types.ts';

const START = 'BASCULE1', END = 'BASCEND1', FOOT = 16, PIECE = 1 << 20;
export const rawName = (id: string) => `${id}.bsc`, analysisName = (id: string) => `${id}.auswertung.json`;

interface Entry { ride: string; kind: 'raw' | 'analysis'; at: number; size: number; crc: number }
export interface Backup { made: number; horses: Horse[]; rides: Ride[]; plans: TrainingPlan[]; trainings: Training[]; entries: Entry[]; blob: Blob }
export type Sink = (piece: Uint8Array) => Promise<void>;

const text = (s: string) => new TextEncoder().encode(s);
/** Was in eine Sicherung gehört: alles, was ganz auf dem Gerät ist. Gelöschte bleiben als Merker. */
export const saveable = (rides: Ride[]) => rides.filter((r) => r.state !== 'loading');

export async function writeBackup(lib: Omit<Library, 'format'>, files: Files, sink: Sink, progress: (share: number) => void, now = Date.now()): Promise<void> {
  const rides = saveable(lib.rides), entries: Entry[] = [], total = rides.reduce((s, r) => s + (r.removed ? 0 : r.pages), 0) || 1;
  let at = 0, pages = 0;
  const write = async (b: Uint8Array) => { for (let o = 0; o < b.length; o += PIECE) await sink(b.subarray(o, o + PIECE)); at += b.length; };
  await write(text(START));
  for (const r of rides) {
    if (r.removed) continue;
    for (const kind of ['raw', 'analysis'] as const) {
      const b = await files.read(kind === 'raw' ? rawName(r.id) : analysisName(r.id));
      if (!b) continue;
      entries.push({ ride: r.id, kind, at, size: b.length, crc: crc32(b) });
      await write(b);
    }
    pages += r.pages;
    progress(pages / total);
  }
  const index = text(JSON.stringify({ format: 1, made: now, horses: lib.horses, rides, plans: lib.plans ?? [], trainings: lib.trainings ?? [], entries })), foot = new Uint8Array(FOOT), d = new DataView(foot.buffer);
  await write(index);
  d.setUint32(0, index.length, true); d.setUint32(4, crc32(index), true); foot.set(text(END), 8);
  await write(foot);
}

const BROKEN = 'Diese Sicherung ist beschädigt oder nicht vollständig. Es wurde nichts verändert.';
const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
// Die Datei kann von überall kommen: Kennungen werden zu Dateinamen, also nur Harmloses durchlassen.
const isId = (x: unknown): x is string => typeof x === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(x);
const isCount = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0;
const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x);

const KINDS: EventKind[] = ['farrier', 'saddle', 'vet', 'break', 'other'];
function cleanEvent(e: Partial<HorseEvent>): HorseEvent[] {
  if (!isId(e?.id) || !num(e.day) || !KINDS.includes(e.kind!)) return [];
  return [{ id: e.id, kind: e.kind!, day: e.day!, ...(typeof e.note === 'string' && e.note.trim() ? { note: e.note.trim().slice(0, 60) } : {}) }];
}
function cleanHorse(h: Partial<Horse>): Horse[] {
  if (!isId(h?.id) || typeof h.name !== 'string' || !h.name.trim()) return [];
  const l = h.leadReference;
  return [{ id: h.id, name: h.name.trim().slice(0, 40), ...(l && num(l.re) && num(l.im) ? { leadReference: { re: l.re, im: l.im } } : {}), ...(Array.isArray(h.events) ? { events: h.events.flatMap(cleanEvent) } : {}) }];
}
function cleanRide(r: Partial<Ride>): Ride[] {
  if (!isId(r?.id) || !isCount(r.number) || !isCount(r.pages) || !num(r.start) || !num(r.seconds) || ![0, 1, 2, 3].includes(r.sport as number)) return [];
  const pattern = Array.isArray(r.pattern) && r.pattern.every((p) => Array.isArray(p) && [0, 1, 2, 3].includes(p[0]) && num(p[1])) ? r.pattern.map((p): [number, number] => [p[0], p[1]]) : undefined;
  const metrics: Metrics | undefined = r.metrics && typeof r.metrics === 'object' ? Object.fromEntries(Object.entries(r.metrics).filter(([, v]) => num(v))) : undefined;
  return [{ id: r.id, number: r.number, pages: r.pages, start: r.start!, seconds: r.seconds!, sport: r.sport!, horse: isId(r.horse) ? r.horse : null, state: r.state === 'ready' && metrics ? 'ready' : 'raw', ...(r.example ? { example: true } : {}), ...(r.source === 'saddle' || r.source === 'rider' ? { source: r.source } : {}), ...(isId(r.rider) ? { rider: r.rider } : {}), ...(r.archived ? { archived: true } : {}), ...(r.removed ? { removed: true } : {}), ...(isCount(r.version) ? { version: r.version } : {}), ...(metrics ? { metrics } : {}), ...(pattern ? { pattern } : {}), ...(typeof r.headline === 'string' ? { headline: r.headline.slice(0, 200) } : {}), ...cleanGround(r.ground) }];
}
const GOING = ['firm', 'good', 'soft'];
function cleanGround(g?: Ground): { ground?: Ground } {
  if (!g || typeof g !== 'object') return {};
  const at = Object.fromEntries(Object.entries(g.at ?? {}).filter(([k, v]) => /^\d+$/.test(k) && GOING.includes(v))) as Record<number, Going>;
  return { ground: { ...(['grass', 'sand', 'path'].includes(g.surface!) ? { surface: g.surface } : {}), ...(GOING.includes(g.going!) ? { going: g.going } : {}), ...(Object.keys(at).length ? { at } : {}) } };
}
function cleanPlan(p: TrainingPlan): TrainingPlan[] {
  const within = (v: unknown, [lo, hi]: readonly number[]) => num(v) && (v as number) >= lo && (v as number) <= hi;
  if (!isId(p?.id) || typeof p.name !== 'string' || !p.work || !p.rest || !['trot', 'canter'].includes(p.work.gait) || !['walk', 'trot'].includes(p.rest.gait)) return [];
  if (!within(p.repeats, LIMITS.repeats) || !within(p.work.seconds, LIMITS.work) || !within(p.rest.seconds, LIMITS.rest) || !(p.work.pace === null || within(p.work.pace, LIMITS.pace)) || !within(p.warmWalk, LIMITS.warmWalk) || !within(p.warmTrot, LIMITS.warmTrot) || !within(p.cool, LIMITS.cool)) return [];
  return [{ id: p.id, name: p.name.slice(0, 40), repeats: p.repeats, warmWalk: p.warmWalk, warmTrot: p.warmTrot, cool: p.cool, work: { gait: p.work.gait, seconds: p.work.seconds, pace: p.work.pace }, rest: { gait: p.rest.gait, seconds: p.rest.seconds } }];
}
function cleanTraining(t: Training): Training[] {
  const [plan] = cleanPlan(t?.plan), ok = (d: Training['phases'][number]) => ['warm', 'work', 'rest', 'cool'].includes(d?.kind) && ['walk', 'trot', 'canter'].includes(d.gait) && [d.seconds, d.from, d.to, d.round, d.rounds].every(num) && [d.inGait, d.speed, d.pace].every((x) => x === null || num(x));
  if (!plan || !isId(t.id) || !num(t.start) || !Array.isArray(t.phases) || !t.phases.every(ok)) return [];
  return [inMinutes({ id: t.id, plan, horse: isId(t.horse) ? t.horse : null, start: t.start, finished: !!t.finished, phases: t.phases.map(({ kind, gait, seconds, pace, round, rounds, from, to, inGait, speed }) => ({ kind, gait, seconds, pace, round, rounds, from, to, inGait, speed })) })];
}

export async function readBackup(blob: Blob): Promise<Backup> {
  const foot = await bytes(blob.slice(-FOOT));
  if (blob.size < START.length + FOOT || new TextDecoder().decode(await bytes(blob.slice(0, START.length))) !== START) throw new Error('Das ist keine Sicherung von Bascule.');
  if (new TextDecoder().decode(foot.subarray(8)) !== END) throw new Error(BROKEN);
  const d = new DataView(foot.buffer), size = d.getUint32(0, true), end = blob.size - FOOT;
  if (size > end - START.length) throw new Error(BROKEN);
  const index = await bytes(blob.slice(end - size, end));
  if (crc32(index) !== d.getUint32(4, true)) throw new Error(BROKEN);
  const j = JSON.parse(new TextDecoder().decode(index)) as { format: number; made: number; horses: Horse[]; rides: Ride[]; plans?: TrainingPlan[]; trainings?: Training[]; entries: Entry[] };
  if (j.format !== 1) throw new Error('Diese Sicherung stammt von einer neueren App. Aktualisiere zuerst die App auf diesem Gerät.');
  if (![j.horses, j.rides, j.entries].every(Array.isArray)) throw new Error(BROKEN);
  const entries = j.entries.filter((e) => isId(e?.ride) && (e.kind === 'raw' || e.kind === 'analysis') && isCount(e.at) && isCount(e.size) && isCount(e.crc) && e.at + e.size <= end - size);
  return { made: num(j.made) ? j.made : 0, horses: j.horses.flatMap(cleanHorse), rides: j.rides.flatMap(cleanRide), plans: (j.plans ?? []).flatMap(cleanPlan), trainings: (j.trainings ?? []).flatMap(cleanTraining), entries, blob };
}

export interface Plan { add: Ride[]; known: number; /** Hier gelöscht, in der Sicherung noch da */ deleted: Ride[] }
/** Ein Ritt, der schon hier ist, bleibt, wie er ist: Einspielen überschreibt nie etwas. */
export function plan(b: Backup, rides: Ride[]): Plan {
  const own = new Map(rides.map((r) => [r.id, r])), out: Plan = { add: [], known: 0, deleted: [] };
  for (const r of b.rides) {
    const have = own.get(r.id);
    if (r.removed) continue;
    if (!have || have.state === 'loading') out.add.push(r);
    else if (have.removed) out.deleted.push(r);
    else out.known++;
  }
  return out;
}

/** Pferde der Sicherung → Pferde hier. Gleicher Name ist dasselbe Pferd, auch wenn es auf jedem Gerät eigens angelegt wurde. */
export function matchHorses(b: Backup, own: Horse[]): { horses: Horse[]; to: Map<string, string> } {
  const horses = [...own], to = new Map<string, string>(), key = (n: string) => n.trim().toLocaleLowerCase('de');
  for (const h of b.horses) {
    let found = horses.find((x) => x.id === h.id) ?? horses.find((x) => key(x.name) === key(h.name));
    if (!found) { found = h; horses.push(h); }
    else {
      const have = new Set(found.events?.map((e) => e.id)), more = (h.events ?? []).filter((e) => !have.has(e.id)), lead = found.leadReference ?? h.leadReference;
      if (more.length || lead !== found.leadReference) { const next = { ...found, ...(lead ? { leadReference: lead } : {}), ...(more.length ? { events: [...(found.events ?? []), ...more].sort((a, b) => a.day - b.day) } : {}) }; horses[horses.indexOf(found)] = next; found = next; }
    }
    to.set(h.id, found.id);
  }
  return { horses, to };
}

/** Holt die Dateien eines Ritts. null = beschädigt, dann liegt danach nichts herum. */
export async function restoreRide(b: Backup, r: Ride, files: Files): Promise<Ride | null> {
  const get = async (kind: Entry['kind']) => { const e = b.entries.find((x) => x.ride === r.id && x.kind === kind); if (!e) return null; const data = await bytes(b.blob.slice(e.at, e.at + e.size)); return data.length === e.size && crc32(data) === e.crc ? data : null; };
  const raw = await get('raw');
  if (!raw || goodPages(raw, r.number) !== r.pages) return null;
  await files.remove(rawName(r.id));
  for (let o = 0; o < raw.length; o += PIECE) await files.append(rawName(r.id), raw.subarray(o, o + PIECE));
  if ((await files.size(rawName(r.id))) !== raw.length) { await files.remove(rawName(r.id)); throw new Error('Das Gerät hat nicht alles gespeichert. Ist der Speicher voll?'); }
  let state: Ride['state'] = 'raw';
  const data = r.state === 'ready' ? await get('analysis') : null;
  if (data) try { const t = new TextDecoder().decode(data); if ((JSON.parse(t) as Analysis).duration >= 0) { await files.writeText(analysisName(r.id), t); state = 'ready'; } } catch { /* dann rechnet die App neu */ }
  return { ...r, state };
}
