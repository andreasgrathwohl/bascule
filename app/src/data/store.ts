import { ANALYSIS_VERSION, LEVEL_S, type Analysis } from 'bascule-auswertung';
import { useSyncExternalStore } from 'react';
import { analyseFile, makeExamples } from '../analysis/client.ts';
import { comparable, headline, pattern, toMetrics } from '../analysis/insight.ts';
import { crossHeadline, crossMetrics } from '../analysis/cross.ts';
import { jumpHeadline, jumpMetrics } from '../analysis/jumps.ts';
import { DemoDevice } from '../demo/device.ts';
import { connectBluetooth } from '../sensor/bluetooth.ts';
import { FLAG, Sensor, type Sport, type Status, type StoredRide } from '../sensor/protocol.ts';
import { transferRide } from '../sensor/transfer.ts';
import { openFiles, type Files } from './files.ts';
import type { Horse, Library, Ride } from './types.ts';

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
export interface State { loaded: boolean; error: string | null; horses: Horse[]; rides: Ride[]; busy: string | null; sensor: SensorView }

const OFF: SensorView = { phase: 'off', name: '', example: false, status: null, fresh: [], progress: null, error: null };
let state: State = { loaded: false, error: null, horses: [], rides: [], busy: null, sensor: OFF };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((f) => f()); };
const setSensor = (patch: Partial<SensorView>) => set({ sensor: { ...state.sensor, ...patch } });
/** Stand außerhalb der Oberfläche, etwa für Prüfungen */
export const snapshot = () => state;
export const useStore = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => state);

const LIBRARY = 'bibliothek.json';
const rawName = (id: string) => `${id}.bsc`, analysisName = (id: string) => `${id}.auswertung.json`;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
let files: Files, sensor: Sensor | null = null, stop = false;

let saving: Promise<void> = Promise.resolve();
function save(): Promise<void> {
  saving = saving.catch(() => {}).then(() => {
    const lib: Library = { format: 1, horses: state.horses, rides: state.rides };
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
    if (text) { const lib = JSON.parse(text) as Library; set({ horses: lib.horses, rides: lib.rides }); }
    set({ loaded: true });
    void analysePending();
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
        const { analysis, startMs } = await analyseFile(data, horse?.leadReference);
        await files.writeText(analysisName(ride.id), JSON.stringify(analysis));
        // Die Seite nur aus einem Ritt lernen, in dem beide Hände galoppiert wurden.
        const c = analysis.table.canter;
        if (horse && !horse.leadReference && analysis.leadReference && c.left > 20 && c.right > 20) set({ horses: state.horses.map((h) => (h.id === horse.id ? { ...h, leadReference: analysis.leadReference! } : h)) });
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
  const m = ride.metrics, before = comparable(ride, state.rides), general = () => headline(a, m, before);
  patchRide(id, { headline: ride.sport === 2 ? jumpHeadline(a, m, before) : ride.sport === 3 ? crossHeadline(a, m, before, general) : general() });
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

/** Pferd oder Sportart ändern: Der Satz bezieht sich danach auf andere Vergleichsritte. */
export async function changeRide(id: string, patch: { horse?: string | null; sport?: Sport }) {
  patchRide(id, patch);
  if (state.rides.find((r) => r.id === id)?.state === 'ready') { const a = await loadAnalysis(id); if (a) refreshHeadline(id, a); }
  await save();
}
export async function retry(id: string) { patchRide(id, { state: 'raw' }); await analysePending(); }
export async function removeRide(id: string) {
  patchRide(id, { removed: true, state: 'failed', metrics: undefined, pattern: undefined, headline: undefined });
  await save();
  await files.remove(rawName(id));
  await files.remove(analysisName(id));
}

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
  const example = mode === 'example';
  set({ sensor: { ...OFF, phase: 'connecting', example } });
  try {
    const link = example ? (demo ??= new DemoDevice(await makeExamples(), 220)).connect() : await connectBluetooth(mode === 'choose');
    const s = sensor = new Sensor(link);
    s.onClosed = () => { if (sensor === s) { sensor = null; set({ sensor: { ...OFF, error: state.sensor.phase === 'transfer' ? state.sensor.error : null } }); } };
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
export async function disconnect() { const s = sensor; sensor = null; set({ sensor: OFF }); await s?.close().catch(() => {}); }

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
      else patchRide(id, { horse });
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
