import { LiveRide, type LiveView } from 'bascule-auswertung/live';
import { ANALYSIS_VERSION, LEVEL_S, type Analysis, type Place } from 'bascule-auswertung';
import { useSyncExternalStore } from 'react';
import { analyseFile, gpxOf, makeExamples } from '../analysis/client.ts';
import { intervalHeadline, intervalsOf, trainingOf } from '../analysis/intervals.ts';
import { comparable, headline, pattern, toMetrics } from '../analysis/insight.ts';
import { crossHeadline, crossMetrics } from '../analysis/cross.ts';
import { jumpHeadline, jumpMetrics } from '../analysis/jumps.ts';
import { DemoDevice } from '../demo/device.ts';
import { connectBluetooth } from '../sensor/bluetooth.ts';
import { hasPhone, phone, PHONE_RATE, startPhoneFile } from '../sensor/phone.ts';
import { FLAG, Sensor, type Sport, type Status, type StoredRide } from '../sensor/protocol.ts';
import { goodPages, transferRide } from '../sensor/transfer.ts';
import { analysisName, matchHorses, plan, rawName, readBackup, restoreRide, saveable, writeBackup, type Backup, type Plan } from './backup.ts';
import { openFiles, type Files } from './files.ts';
import { clearShared, shareFile, shareTarget } from './share.ts';
import { inMinutes, TEMPLATES, type Plan as TrainingPlan, type Training } from '../training/plan.ts';
import { invitation, address, Server, ServerError, type About, type AppleProof, type Login } from '../sync/server.ts';
import { recordings, records, type Host, type Shared } from '../sync/sync.ts';
import { appleProof } from './apple.ts';
import type { Ground, Horse, HorseEvent, Library, Ride } from './types.ts';

export interface SensorView {
  phase: 'off' | 'connecting' | 'on' | 'transfer';
  name: string;
  example: boolean;
  status: Status | null;
  /** Noch nicht vollständig auf diesem Handy, neueste zuerst */
  fresh: StoredRide[];
  progress: { ride: number; index: number; count: number; share: number } | null;
  error: string | null;
}
export interface State { loaded: boolean; error: string | null; horses: Horse[]; rides: Ride[]; plans: TrainingPlan[]; trainings: Training[]; busy: string | null; sensor: SensorView; live: LiveState | null; phone: PhoneRide | null; backup: BackupState; account: Account | null; /** bewusst ohne Konto */ alone: boolean }
/** Angemeldet am eigenen Server. ended: Die Anmeldung gilt nicht mehr */
export interface Account extends About { at: string; busy: boolean; /** Ritte, die noch übertragen werden */ left: number; last: number; error: string | null; ended: boolean }
/** Laufende Aufnahme mit dem iPhone. place: Standort erlaubt, sonst ohne Tempo und nur bei offener App */
export interface PhoneRide { id: string; since: number; speed: number | null; source: Place; place: boolean; precise: boolean }
export interface LiveState { since: number; view: LiveView; /** Verbindung weg, die Aufnahme im Sensor läuft weiter */ lost: boolean; example: boolean }
export interface BackupState { phase: 'idle' | 'save' | 'restore'; share: number; note: string | null; error: string | null }
const IDLE: BackupState = { phase: 'idle', share: 0, note: null, error: null };

const OFF: SensorView = { phase: 'off', name: '', example: false, status: null, fresh: [], progress: null, error: null };
let state: State = { loaded: false, error: null, horses: [], rides: [], plans: TEMPLATES, trainings: [], busy: null, sensor: OFF, live: null, phone: null, backup: IDLE, account: null, alone: globalThis.localStorage?.getItem('bascule.ohneKonto') === '1' };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((f) => f()); };
const setSensor = (patch: Partial<SensorView>) => set({ sensor: { ...state.sensor, ...patch } });
/** Stand außerhalb der Oberfläche, etwa für Prüfungen */
export const snapshot = () => state;
export const useStore = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => state);

const LIBRARY = 'bibliothek.json';
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
let files: Files, sensor: Sensor | null = null, stop = false, shared: Shared = { stable: '', since: 0, base: {} };

let saving: Promise<void> = Promise.resolve();
function save(): Promise<void> { syncSoon(); return write(); }
function write(): Promise<void> {
  saving = saving.catch(() => {}).then(() => {
    const lib: Library = { format: 1, horses: state.horses, rides: state.rides, plans: state.plans, trainings: state.trainings, shared };
    return files.writeText(LIBRARY, JSON.stringify(lib));
  });
  saving.catch((e) => set({ error: `Speichern hat nicht geklappt: ${message(e)}` }));
  return saving;
}
const patchRide = (id: string, patch: Partial<Ride>) => set({ rides: state.rides.map((r) => (r.id === id ? { ...r, ...patch } : r)) });

export async function load() {
  try {
    files = openFiles();
    const text = await files.readText(LIBRARY);
    if (text) { const lib = JSON.parse(text) as Library; set({ horses: lib.horses, rides: lib.rides, plans: lib.plans ?? TEMPLATES, trainings: (lib.trainings ?? []).map(inMinutes) }); if (lib.shared) shared = lib.shared; }
    await openAccount();
    set({ loaded: true });
    void clearShared();
    await recoverPhone();
    void analysePending();
    keepSyncing();
  } catch (e) { set({ error: `Die Ritte lassen sich nicht laden: ${message(e)}` }); }
}

/** Wertet aus, was fehlt oder mit älteren Rechenwegen entstand, älteste zuerst: Das Übliche braucht die Ritte davor. */
let running = false;
async function analysePending() {
  if (running) return;
  running = true;
  try {
    for (;;) {
      const ride = state.rides.filter((r) => !r.removed && (r.state === 'raw' || (r.state === 'ready' && r.version !== ANALYSIS_VERSION))).sort((a, b) => a.start - b.start)[0];
      if (!ride) break;
      set({ busy: ride.id });
      try {
        const data = await files.read(rawName(ride.id));
        if (!data) throw new Error('Die Aufzeichnung fehlt.');
        const horse = state.horses.find((h) => h.id === ride.horse);
        const { analysis, startMs } = await analyseFile(data, ride.source ? undefined : horse?.leadReference);
        await files.writeText(analysisName(ride.id), JSON.stringify(analysis));
        // Die Seite nur aus einem Ritt lernen, in dem beide Hände galoppiert wurden.
        const c = analysis.table.canter;
        if (horse && !ride.source && !horse.leadReference && analysis.leadReference && c.left > 20 && c.right > 20) set({ horses: state.horses.map((h) => (h.id === horse.id ? { ...h, leadReference: analysis.leadReference! } : h)) });
        const metrics = { ...toMetrics(analysis), ...jumpMetrics(analysis), ...crossMetrics(analysis) };
        patchRide(ride.id, { state: 'ready', version: ANALYSIS_VERSION, metrics, pattern: pattern(analysis, 48, LEVEL_S), seconds: Math.round(analysis.duration), start: ride.start || Math.round(startMs) });
        refreshHeadline(ride.id, analysis);
      } catch (e) { console.error(e); patchRide(ride.id, { state: 'failed', headline: message(e) }); }
      await save();
    }
  } finally { running = false; set({ busy: null }); }
}

function refreshHeadline(id: string, a: Analysis) {
  const ride = state.rides.find((r) => r.id === id);
  if (!ride?.metrics) return;
  const m = ride.metrics, before = comparable(ride, state.rides), general = () => headline(a, m, before, ride.source === 'rider');
  const work = intervalsOf(ride, a, state.trainings);
  patchRide(id, { headline: work ? intervalHeadline(work) : ride.sport === 2 && ride.source !== 'rider' ? jumpHeadline(a, m, before) : ride.sport === 3 ? crossHeadline(a, m, before, general) : general() });
}

export async function loadAnalysis(id: string): Promise<Analysis | null> {
  const t = await files.readText(analysisName(id));
  return t ? (JSON.parse(t) as Analysis) : null;
}

export function addHorse(name: string): Horse {
  const h = { id: crypto.randomUUID(), name: name.trim() };
  set({ horses: [...state.horses, h] });
  void save();
  return h;
}
export function renameHorse(id: string, name: string) { set({ horses: state.horses.map((h) => (h.id === id ? { ...h, name: name.trim() } : h)) }); void save(); }

export function saveEvent(horse: string, e: HorseEvent) { set({ horses: state.horses.map((h) => (h.id === horse ? { ...h, events: [...(h.events ?? []).filter((x) => x.id !== e.id), e].sort((a, b) => a.day - b.day) } : h)) }); void save(); }
export function removeEvent(horse: string, id: string) { set({ horses: state.horses.map((h) => (h.id === horse ? { ...h, events: h.events?.filter((x) => x.id !== id) } : h)) }); void save(); }

/** Pferd, Sportart oder Boden ändern: Der Satz bezieht sich danach auf andere Vergleichsritte. */
export async function changeRide(id: string, patch: { horse?: string | null; sport?: Sport; ground?: Ground }) {
  patchRide(id, patch);
  if (state.rides.find((r) => r.id === id)?.state === 'ready') { const a = await loadAnalysis(id); if (a) refreshHeadline(id, a); }
  await save();
}
export async function retry(id: string) { patchRide(id, { state: 'raw' }); await analysePending(); }
const each = (ids: string[], f: (r: Ride) => Ride) => { const s = new Set(ids); set({ rides: state.rides.map((r) => (s.has(r.id) ? f(r) : r)) }); };
export async function removeRides(ids: string[]) {
  each(ids, (r) => ({ ...r, removed: true, state: 'failed', metrics: undefined, pattern: undefined, headline: undefined }));
  await save();
  for (const id of ids) { await files.remove(rawName(id)); await files.remove(analysisName(id)); }
}
export async function archiveRides(ids: string[], on: boolean) { each(ids, ({ archived: _, ...r }) => (on ? { ...r, archived: true } : r)); await save(); }
export async function assignRides(ids: string[], horse: string) {
  each(ids, (r) => ({ ...r, horse }));
  await save();
  for (const id of ids) { const a = state.rides.find((r) => r.id === id)?.state === 'ready' && (await loadAnalysis(id)); if (a) refreshHeadline(id, a); }
  await save();
}
/** Mit seinen Ereignissen. withRides: auch die Ritte löschen, sonst stehen sie danach unter „Noch ohne Pferd“. */
export async function removeHorse(id: string, withRides: boolean) {
  const own = state.rides.filter((r) => r.horse === id && !r.removed && r.id !== state.phone?.id).map((r) => r.id), loose = <T extends { horse: string | null }>(x: T): T => (x.horse === id ? { ...x, horse: null } : x);
  if (withRides) await removeRides(own);
  set({ horses: state.horses.filter((h) => h.id !== id), rides: state.rides.map(loose), trainings: state.trainings.map(loose) });
  await save();
}

// ---------- Training ----------

export function savePlan(p: TrainingPlan) { set({ plans: state.plans.some((x) => x.id === p.id) ? state.plans.map((x) => (x.id === p.id ? p : x)) : [...state.plans, p] }); void save(); }
export function removePlan(id: string) { set({ plans: state.plans.filter((p) => p.id !== id) }); void save(); }
export function addTraining(t: Training) { set({ trainings: [...state.trainings, t] }); void save(); }

// ---------- Sensor ----------

const rideId = (r: StoredRide, device: string) => `${device}-${r.id}`;
async function refresh() {
  if (!sensor) return;
  const status = await sensor.status(), list = await sensor.list();
  const known = new Set(state.rides.filter((r) => r.state !== 'loading').map((r) => r.id));
  setSensor({ status, fresh: list.filter((r) => !known.has(rideId(r, status.deviceId))).reverse() });
}

let demo: DemoDevice | null = null;
export async function connect(mode: 'known' | 'choose' | 'example') {
  if (state.sensor.phase !== 'off') return;
  if (state.phone) { setSensor({ error: 'Beende zuerst die Aufnahme mit dem iPhone.' }); return; }
  const example = mode === 'example';
  set({ sensor: { ...OFF, phase: 'connecting', example } });
  try {
    const link = example ? (demo ??= new DemoDevice(await makeExamples(), 220)).connect() : await connectBluetooth(mode === 'choose');
    const s = sensor = new Sensor(link);
    s.onClosed = () => { if (state.live) { clearInterval(ticking); set({ live: { ...state.live, lost: true } }); } if (sensor === s) { sensor = null; set({ sensor: { ...OFF, error: state.sensor.phase === 'transfer' ? state.sensor.error : null } }); } };
    await s.status();
    await s.setTime();
    await refresh();
    setSensor({ phase: 'on', name: link.name });
  } catch (e) {
    const s = sensor;
    sensor = null;
    await s?.close().catch(() => {});
    set({ sensor: { ...OFF, error: message(e) } });
  }
}
export async function disconnect() { endLive(); const s = sensor; sensor = null; set({ sensor: OFF }); await s?.close().catch(() => {}); }

export async function command(what: 'start' | 'stop', sport?: Sport) {
  if (!sensor) return;
  try {
    if (sport) await sensor.setSport(sport);
    await (what === 'start' ? sensor.start() : sensor.stop());
    await new Promise((r) => setTimeout(r, 1200)); // der Sensor wechselt im Sekundentakt
    await refresh();
    setSensor({ error: null });
  } catch (e) { setSensor({ error: message(e) }); }
}

/** Alle neuen Ritte holen. horses: Rittnummer → Pferd. */
export async function transferAll(horses: Record<number, string | null>) {
  const s = sensor, view = state.sensor;
  if (!s || !view.status || view.phase !== 'on') return;
  await stopLive();
  const device = view.status.deviceId, todo = [...view.fresh].reverse();
  stop = false;
  setSensor({ phase: 'transfer', error: null });
  let error: string | null = null;
  const lock = await navigator.wakeLock?.request('screen').catch(() => null);
  try {
    for (const [index, r] of todo.entries()) {
      if (stop) break;
      const id = rideId(r, device), horse = horses[r.id] ?? null;
      if (!state.rides.some((x) => x.id === id)) set({ rides: [...state.rides, { id, number: r.id, pages: r.pages, start: r.startUnix * 1000, seconds: r.seconds, sport: r.sport, horse, state: 'loading', ...(view.example ? { example: true } : {}) }] });
      else patchRide(id, { horse, remote: undefined });
      await save();
      setSensor({ progress: { ride: r.id, index, count: todo.length, share: 0 } });
      try {
        await transferRide(s, files, rawName(id), r, (n) => setSensor({ progress: { ride: r.id, index, count: todo.length, share: n / r.pages } }));
      } catch (e) {
        if (stop || s.closed) throw e;
        error ??= `Ritt ${r.id}: ${message(e)}`; // Ein Ritt, der nicht ankommt, hält die übrigen nicht auf.
        continue;
      }
      patchRide(id, { state: 'raw' });
      await save();
      void analysePending();
    }
  } catch (e) { error = stop ? null : message(e); }
  if (error) setSensor({ error });
  await lock?.release().catch(() => {});
  if (sensor === s) { setSensor({ phase: 'on', progress: null }); await refresh().catch((e) => setSensor({ error: message(e) })); }
}
export async function pauseTransfer() { stop = true; await sensor?.cancel().catch(() => {}); }
export const isRecovered = (r: StoredRide) => (r.flags & FLAG.recovered) > 0;

// ---------- Live ----------

let counting: LiveRide | null = null, ticking: ReturnType<typeof setInterval> | undefined, watching = false, ticks = 0;
const showLive = () => { if (counting && state.live) set({ live: { ...state.live, view: counting.view() } }); };

/** Zählt weiter, wenn schon gezählt wurde; fresh fängt von vorn an. */
export async function startLive(fresh = false) {
  watching = true;
  const s = sensor;
  if (!s || state.sensor.phase !== 'on') return;
  if (fresh || !counting) { counting = new LiveRide(); set({ live: null }); }
  const ride = counting;
  s.onLive = (first, step, values) => { if (counting === ride) ride.add(first, step, values); };
  set({ live: { since: state.live?.since ?? Date.now(), view: ride.view(), lost: false, example: state.sensor.example } });
  clearInterval(ticking);
  ticking = setInterval(() => {
    showLive();
    if (++ticks % 2 === 0) void s.status().then((status) => { if (sensor === s) setSensor({ status }); }, () => {});
  }, 1000);
  try { await s.setLive(true); } catch (e) { if (!s.closed) setSensor({ error: message(e) }); }
}
/** Seite verlassen: Läuft die Aufnahme, zählt es im Hintergrund weiter, sonst darf der Sensor schlafen. */
/** Solange ein Training läuft, zählt es auch ohne offene Live-Seite weiter. */
let training = false;
export const holdLive = (on: boolean) => { training = on; };
export function leaveLive() { if (training || state.phone) return; watching = false; if (!state.sensor.status?.recording || !sensor) void stopLive(); }
async function stopLive() { if (!counting) return; endLive(); await sensor?.setLive(false).catch(() => {}); }
function endLive() { clearInterval(ticking); counting = null; if (state.live) set({ live: null }); }

/** Nach einem Funkloch von selbst zurück, solange jemand zusieht. */
export async function rejoin() {
  const phase = () => state.sensor.phase;
  if (!state.live?.lost || !watching || phase() !== 'off') return;
  await connect(state.live.example ? 'example' : 'known');
  if (phase() !== 'on') return;
  if (watching) await startLive(); else await stopLive();
}

// ---------- Sicherung ----------

const SAVED = 'bascule.gesichert';
export interface LastSaved { at: number; ids: string[] }
export const lastSaved = (): LastSaved | null => { try { return JSON.parse(localStorage.getItem(SAVED) ?? 'null') as LastSaved | null; } catch { return null; } };
/** Echte Ritte, die in keiner Sicherung stehen */
export const unsaved = (rides: Ride[]) => { const known = new Set(lastSaved()?.ids); return rides.filter((r) => !r.removed && !r.example && r.state !== 'loading' && !known.has(r.id)).length; };
const setBackup = (patch: Partial<BackupState>) => set({ backup: { ...state.backup, ...patch } });

export async function saveBackup() {
  if (state.backup.phase !== 'idle' || state.sensor.phase === 'transfer') return;
  set({ backup: { ...IDLE, phase: 'save' } });
  const lock = await navigator.wakeLock?.request('screen').catch(() => null);
  try {
    const now = new Date(), p = (n: number) => String(n).padStart(2, '0'), rides = state.rides, target = await shareTarget(`Bascule-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}.bascule`);
    await writeBackup({ horses: state.horses, rides, plans: state.plans, trainings: state.trainings }, files, target.write, (share) => setBackup({ share }), now.getTime());
    if (await target.finish()) {
      localStorage.setItem(SAVED, JSON.stringify({ at: now.getTime(), ids: saveable(rides).filter((r) => !r.removed).map((r) => r.id) } satisfies LastSaved));
      set({ backup: { ...IDLE, note: 'Sicherung erstellt. Sieh nach, ob die Datei dort liegt, wo du sie haben willst.' } });
    } else set({ backup: { ...IDLE, note: 'Abgebrochen, es wurde nichts gesichert.' } });
  } catch (e) { console.error(e); set({ backup: { ...IDLE, error: `Die Sicherung hat nicht geklappt: ${message(e)}` } }); }
  await lock?.release().catch(() => {});
}

/** Ein Ritt samt Pferd als kleine Sicherung: Auf dem anderen Gerät unter „Einspielen“ öffnen. false = abgebrochen */
export async function shareRide(id: string, name: string): Promise<boolean> {
  const ride = state.rides.find((r) => r.id === id)!, training = trainingOf(ride, state.trainings), target = await shareTarget(`${name}.bascule`);
  await writeBackup({ horses: state.horses.filter((h) => h.id === ride.horse), rides: [ride], plans: [], trainings: training ? [training] : [] }, files, target.write, () => {});
  return target.finish();
}
export async function shareGpx(id: string, name: string): Promise<boolean> {
  const data = await files.read(rawName(id));
  if (!data) throw new Error('Die Aufzeichnung fehlt.');
  return shareFile(`${name}.gpx`, await gpxOf(data, name));
}

export async function openBackup(file: Blob): Promise<{ backup: Backup; plan: Plan } | null> {
  set({ backup: IDLE });
  try { const backup = await readBackup(file); return { backup, plan: plan(backup, state.rides) }; } catch (e) { setBackup({ error: message(e) }); return null; }
}

/** Fügt hinzu, überschreibt nichts. Nach jedem Ritt ist gespeichert: Ein Abbruch verliert nur den Rest. */
export async function restoreBackup(b: Backup, withDeleted: boolean) {
  if (state.backup.phase !== 'idle' || state.sensor.phase === 'transfer') return;
  set({ backup: { ...IDLE, phase: 'restore' } });
  const lock = await navigator.wakeLock?.request('screen').catch(() => null), p = plan(b, state.rides), todo = [...p.add, ...(withDeleted ? p.deleted : [])].sort((x, y) => x.start - y.start);
  let good = 0, bad = 0;
  try {
    const { horses, to } = matchHorses(b, state.horses);
    const own = new Set([...state.plans, ...state.trainings].map((x) => x.id));
    set({ horses, plans: [...state.plans, ...b.plans.filter((x) => !own.has(x.id))], trainings: [...state.trainings, ...b.trainings.filter((x) => !own.has(x.id)).map((x) => ({ ...x, horse: x.horse ? to.get(x.horse) ?? null : null }))] });
    for (const [i, r] of todo.entries()) {
      const done = await restoreRide(b, r, files);
      if (done) { good++; set({ rides: [...state.rides.filter((x) => x.id !== r.id), { ...done, horse: r.horse ? to.get(r.horse) ?? null : null }] }); await save(); } else bad++;
      setBackup({ share: (i + 1) / todo.length });
    }
    // Merker für Gelöschtes: Sonst böte der Sensor den Ritt auf dem neuen Gerät wieder an.
    const have = new Set(state.rides.map((r) => r.id));
    set({ rides: [...state.rides, ...b.rides.filter((r) => r.removed && !have.has(r.id)).map((r): Ride => ({ ...r, state: 'failed' }))] });
    await save();
    set({ backup: { ...IDLE, note: `${good === 1 ? '1 Ritt' : `${good} Ritte`} eingespielt.`, error: bad ? `${bad === 1 ? 'Ein Ritt war' : `${bad} Ritte waren`} in der Sicherung beschädigt und fehlen.` : null } });
  } catch (e) { console.error(e); set({ backup: { ...IDLE, error: `Nach ${good} von ${todo.length} Ritten abgebrochen: ${message(e)} Was schon da ist, bleibt.` } }); }
  await lock?.release().catch(() => {});
  void analysePending();
}

// ---------- iPhone als Sensor ----------

let phoneTick: ReturnType<typeof setInterval> | undefined, listening = false;
function listen() {
  if (listening) return;
  listening = true;
  void phone.addListener('live', (e) => { if (!state.phone) return; counting?.add(e.first, e.step, e.values); set({ phone: { ...state.phone, speed: e.speed } }); });
  void phone.addListener('ended', (e) => { if (state.phone) void stopPhone().then(() => set({ error: e.error })); });
}
function follow(ride: PhoneRide) {
  counting = new LiveRide(PHONE_RATE, ride.source);
  set({ phone: ride, live: { since: ride.since, view: counting.view(), lost: false, example: false } });
  clearInterval(phoneTick);
  phoneTick = setInterval(showLive, 1000);
}

/** Beginnt sofort. Wirft mit einem Satz, den man versteht. */
export async function startPhone(sport: Sport, horse: string | null, source: Place) {
  if (state.phone) return;
  if (state.sensor.phase !== 'off') throw new Error('Ein Sensor ist verbunden. Nimm mit ihm auf oder trenne ihn zuerst.');
  const may = await phone.prepare();
  if (!may.motion) throw new Error('Dieses Gerät hat keinen Bewegungssensor.');
  listen();
  const since = Date.now(), taken = new Set(state.rides.map((r) => r.id));
  const number = Math.floor(since / 1000);
  // Zwei Handys können in derselben Sekunde beginnen.
  let id = '';
  do id = `iphone-${number}-${crypto.randomUUID().slice(0, 4)}`; while (taken.has(id));
  // Erst merken, dann aufnehmen: Bricht die App ab, findet sie die Datei beim nächsten Start.
  set({ rides: [...state.rides, { id, number, pages: 0, start: since, seconds: 0, sport, horse, state: 'loading', source }] });
  await save();
  try { await startPhoneFile(rawName(id), number, sport, source); } catch (e) { set({ rides: state.rides.filter((r) => r.id !== id) }); await save(); throw e; }
  follow({ id, since, speed: null, source, place: may.place, precise: may.precise });
}

/** Ergibt die Kennung des Ritts, null = zu kurz und verworfen */
export async function stopPhone(): Promise<string | null> {
  const ride = state.phone;
  if (!ride) return null;
  const done = await phone.stop();
  clearInterval(phoneTick);
  counting = null;
  set({ phone: null, live: null });
  if (done.error) set({ error: done.error });
  const kept = await keepPhone(ride.id);
  void analysePending();
  return kept ? ride.id : null;
}

/** Übernimmt, was heil in der Datei steht. Kürzer als zehn Sekunden war ein Versehen. */
async function keepPhone(id: string): Promise<boolean> {
  const ride = state.rides.find((r) => r.id === id), data = await files.read(rawName(id)), pages = ride && data ? goodPages(data, ride.number) : 0;
  if (!ride || pages < 15) { set({ rides: state.rides.filter((r) => r.id !== id) }); await save(); await files.remove(rawName(id)); return false; }
  patchRide(id, { state: 'raw', pages });
  await save();
  return true;
}

/** Nach einem Neustart: Läuft die Aufnahme noch, geht es weiter; sonst wird gerettet, was da ist. */
async function recoverPhone() {
  const open = state.rides.filter((r) => r.source && r.state === 'loading' && !r.remote && !r.removed);
  if (!open.length) return;
  const now = hasPhone() ? await phone.status().catch(() => null) : null;
  for (const r of open) {
    if (now?.recording && now.name === rawName(r.id)) { listen(); follow({ id: r.id, since: r.start, speed: null, source: r.source!, place: now.place, precise: now.precise }); }
    else await keepPhone(r.id);
  }
}

// ---------- Konto und Abgleich ----------

const ACCOUNT = 'konto.json', SERVER = 'bascule.server';
let server: Server | null = null;
/** Zuletzt benutzter Server, zum Vorbelegen */
export const lastServer = () => localStorage.getItem(SERVER)?.replace('https://', '') ?? '';
const setAccount = (patch: Partial<Account>) => { if (state.account) set({ account: { ...state.account, ...patch } }); };

async function openAccount() {
  const t = await files.readText(ACCOUNT);
  if (!t) return;
  const { at, token, last, me, others, stable } = JSON.parse(t) as Login & { at: string; last?: number };
  server = new Server(at, token);
  set({ account: { at, me, others, stable, busy: false, left: 0, last: last ?? 0, error: null, ended: false } });
}
/** Auf dem Gerät liegt noch, was zu einem anderen Konto gehört. Die Oberfläche fragt, was damit geschehen soll. */
export interface Leftover { go: (keep: boolean) => Promise<void>; /** nichts ändern, wieder abmelden */ stop: () => Promise<void> }
async function keepAccount(at: string, l: Login): Promise<Leftover | null> {
  const enter = async (keep: boolean) => { if (!keep) await clearDevice(); await openLogin(at, l); };
  if (!shared.stable || shared.stable === l.stable || !(state.horses.length || state.rides.length)) { await openLogin(at, l); return null; }
  return { go: enter, stop: async () => { await new Server(at, l.token).ask('/konto/abmelden', {}).catch(() => {}); } };
}
async function clearDevice() {
  if (state.phone || state.sensor.phase === 'transfer') throw new Error('Beende zuerst die Aufnahme oder Übertragung.');
  const ids = state.rides.map((r) => r.id);
  server = null; shared = { stable: '', since: 0, base: {} };
  set({ account: null, horses: [], rides: [], plans: TEMPLATES, trainings: [] });
  await write();
  for (const id of ids) { await files.remove(rawName(id)); await files.remove(analysisName(id)); }
}
async function openLogin(at: string, l: Login) {
  await files.writeText(ACCOUNT, JSON.stringify({ at, ...l, last: 0 }));
  localStorage.setItem(SERVER, at);
  withoutAccount(false);
  server = new Server(at, l.token);
  set({ account: { at, me: l.me, others: l.others, stable: l.stable, busy: false, left: 0, last: 0, error: null, ended: false } });
  // Damit Aufnahmen schon beim Reiten ankommen. Klappt es nicht, holt der Abgleich sie später nach.
  if (hasPhone()) await phone.server({ address: at, key: l.token }).catch(console.error);
  void syncNow();
}

/** Beim ersten Öffnen gewählt; gilt, bis sich jemand anmeldet. */
export function withoutAccount(yes = true) { if (yes) localStorage.setItem('bascule.ohneKonto', '1'); else localStorage.removeItem('bascule.ohneKonto'); set({ alone: yes }); }

export type Proof = { email: string; password: string } | 'apple';
const proofFor = async (s: Server, p: Proof): Promise<{ body: { email: string; password: string } | { apple: AppleProof }; name: string }> => {
  if (p !== 'apple') return { body: p, name: '' };
  const { nonce } = await s.ask<{ nonce: string }>('/konto/nonce', {}), a = await appleProof(nonce);
  return { body: { apple: { token: a.token, nonce } }, name: a.name };
};
export async function register(invite: string, name: string, p: Proof) {
  const { server: at, code } = invitation(invite), s = new Server(at), x = await proofFor(s, p);
  return keepAccount(at, await s.ask<Login>('/konto/anlegen', { code, name: name.trim() || x.name, ...x.body }));
}
export async function login(where: string, p: Proof) {
  const at = address(where), s = new Server(at), x = await proofFor(s, p);
  return keepAccount(at, await s.ask<Login>('/konto/anmelden', x.body));
}
export async function newPassword(invite: string, password: string) {
  const { server: at, code } = invitation(invite);
  return keepAccount(at, await new Server(at).ask<Login>('/konto/passwort', { code, password }));
}
/** Einladung für ein eigenes Konto, oder ein neues Passwort für jemanden, der seins vergessen hat */
export async function invite(member?: string): Promise<string> { const { code } = await server!.ask<{ code: string }>('/konto/einladen', member ? { account: member } : {}); return `${state.account!.at}/${code}`; }

/** Was auf dem Gerät ist, bleibt. */
export async function logout(how: 'leave' | 'delete' = 'leave') {
  const s = server!;
  if (how === 'delete') await s.ask('/konto/loeschen', {}); else await s.ask('/konto/abmelden', {}).catch(() => {});
  server = null;
  set({ account: null });
  await files.remove(ACCOUNT);
  if (hasPhone()) await phone.server({ address: '', key: '' }).catch(console.error);
}

/** Übernimmt den Stand vom Server. Erst alles im Speicher, dann auf die Platte: Dazwischen kann nichts verlorengehen. */
async function adopt(lib: Pick<State, 'horses' | 'rides' | 'plans' | 'trainings'>, next: Shared) {
  const before = new Map(state.rides.map((r) => [r.id, r])), gone = lib.rides.filter((r) => r.removed && before.has(r.id) && !before.get(r.id)!.removed);
  const other = lib.rides.filter((r) => { const o = before.get(r.id); return r.state === 'ready' && o && (o.horse !== r.horse || o.sport !== r.sport || o.ground !== r.ground && JSON.stringify(o.ground) !== JSON.stringify(r.ground)); });
  shared = next;
  set({ horses: lib.horses, rides: lib.rides, plans: lib.plans, trainings: lib.trainings });
  await write();
  for (const r of gone) { await files.remove(rawName(r.id)); await files.remove(analysisName(r.id)); }
  for (const r of other) { const a = await loadAnalysis(r.id); if (a) refreshHeadline(r.id, a); }
  if (other.length) await write();
}

let syncing = false, again = false, soon: ReturnType<typeof setTimeout> | undefined;
function syncSoon() { if (!server) return; if (syncing) { again = true; return; } clearTimeout(soon); soon = setTimeout(() => void syncNow(), 2000); }
export async function syncNow() {
  const s = server;
  if (!s || !state.account || state.account.ended) return;
  if (syncing) { again = true; return; }
  syncing = true; again = false;
  clearTimeout(soon);
  setAccount({ busy: true });
  const host: Host = {
    files, lib: () => state, shared: () => shared, put: adopt, going: () => server === s,
    about: ({ me, others, stable }) => setAccount({ me, others, stable }),
    left: (left) => setAccount({ left }),
    arrived: async (id) => { patchRide(id, { state: 'raw', remote: undefined }); await write(); void analysePending(); },
  };
  try {
    await records(s, host);
    // Eine Übertragung vom Sensor blieb liegen, der Ritt kam aber über ein anderes Gerät: von dort holen.
    if (state.sensor.phase !== 'transfer') set({ rides: state.rides.map((r) => (r.state === 'loading' && !r.remote && !r.removed && r.id !== state.phone?.id && shared.base[`ride/${r.id}`]?.data ? { ...r, remote: true } : r)) });
    await recordings(s, host);
    if (server === s) {
      const last = Date.now();
      setAccount({ last, error: null });
      const t = await files.readText(ACCOUNT);
      if (t && server === s) await files.writeText(ACCOUNT, JSON.stringify({ ...JSON.parse(t), me: state.account!.me, others: state.account!.others, stable: state.account!.stable, last }));
    }
  } catch (e) {
    if (!(e instanceof ServerError)) console.error(e);
    if (server === s) setAccount({ error: message(e), ended: e instanceof ServerError && e.code === 401 });
  }
  syncing = false;
  if (server === s) setAccount({ busy: false });
  if (again || server !== s) syncSoon();
}
/** Solange die App offen ist, jede Minute und sobald sie wieder nach vorn kommt */
function keepSyncing() {
  void syncNow();
  setInterval(() => { if (!document.hidden) void syncNow(); }, 60_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void syncNow(); });
  addEventListener('online', () => void syncNow());
}
