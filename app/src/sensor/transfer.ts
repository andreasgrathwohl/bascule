import { HEAD, PAGE, readPage } from 'bascule-auswertung/recording';
import type { Files } from '../data/files.ts';
import { CANCELLED, CLOSED, NOT_FOUND, SensorError, UNREADABLE, type Chunk, type Sensor, type StoredRide } from './protocol.ts';

const BATCH = 32; // Seiten je Schreibvorgang, 64 KB
const TRIES = 5;

const GAP = 0x4c484546; // „FEHL“
const u32At = (b: Uint8Array, at: number) => new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(at, true);
/** Platzhalter für eine Seite, die der Sensor selbst nicht mehr lesen kann. Die Auswertung überspringt ihn und zählt die Seite als fehlend. */
function gapPage(ride: number, seq: number): Uint8Array {
  const p = new Uint8Array(PAGE), d = new DataView(p.buffer);
  d.setUint32(0, GAP, true); d.setUint32(8, ride, true); d.setUint32(12, seq, true);
  return p;
}
const isGap = (b: Uint8Array, at: number, ride: number, seq: number) => u32At(b, at) === GAP && u32At(b, at + 8) === ride && u32At(b, at + 12) === seq;

/** Setzt Seiten aus Stücken zusammen und lässt nur geprüfte, lückenlos folgende durch. */
class Assembler {
  next: number;
  broken = false;
  private page = new Uint8Array(PAGE);
  private filled = 0;
  private ride: number;
  private out: (page: Uint8Array) => void;
  constructor(ride: number, next: number, out: (page: Uint8Array) => void) { this.ride = ride; this.next = next; this.out = out; }

  add({ seq, offset, data }: Chunk) {
    if (this.broken) return;
    if (seq === this.next && offset === UNREADABLE && !data.length && !this.filled) { this.out(gapPage(this.ride, seq)); this.next++; return; }
    if (seq !== this.next || offset !== this.filled || offset + data.length > PAGE) { this.broken = true; return; }
    this.page.set(data, offset);
    this.filled += data.length;
    if (this.filled < HEAD) return;
    const need = HEAD + (this.page[6] | (this.page[7] << 8));
    if (this.filled < need) return;
    const p = readPage(this.page);
    if (this.filled > need || !p || p.session !== this.ride || p.seq !== seq) { this.broken = true; return; }
    this.out(this.page);
    this.page = new Uint8Array(PAGE);
    this.filled = 0;
    this.next++;
  }
}

/** Zahl der Seiten am Anfang der Datei, die heil oder als unlesbar vermerkt sind */
export function goodPages(data: Uint8Array, ride: number): number {
  const n = Math.floor(data.length / PAGE);
  for (let i = 0; i < n; i++) { if (isGap(data, i * PAGE, ride, i)) continue; const p = readPage(data, i * PAGE); if (!p || p.session !== ride || p.seq !== i) return i; }
  return n;
}

/**
 * Holt einen Ritt. Setzt nach Abbruch dort fort, wo die Datei endet. Erst wenn
 * die Datei vom Handy zurückgelesen und jede Seite geprüft ist, bekommt der
 * Sensor die Bestätigung: Danach darf er den Ritt überschreiben.
 */
export async function transferRide(sensor: Sensor, files: Files, name: string, ride: StoredRide, progress: (pages: number) => void): Promise<void> {
  const size = await files.size(name);
  // Halbe Seite am Ende (App beim Schreiben beendet) oder fremder Inhalt: neu beginnen.
  if (size % PAGE || size > ride.pages * PAGE) await files.remove(name);
  let have = Math.floor((await files.size(name)) / PAGE);
  progress(have);
  let failures = 0;
  while (have < ride.pages) {
    let queue: Uint8Array[] = [], saving: Promise<void> = Promise.resolve(), saved = have;
    const flush = () => {
      if (!queue.length) return;
      const data = new Uint8Array(queue.length * PAGE), n = queue.length;
      queue.forEach((p, i) => data.set(p, i * PAGE));
      queue = [];
      saving = saving.then(async () => { await files.append(name, data); saved += n; progress(saved); });
      saving.catch(() => {}); // wird unten gemeldet
    };
    const asm = new Assembler(ride.id, have, (p) => { queue.push(p); if (queue.length === BATCH) flush(); });
    let stopped: Promise<unknown> | null = null, error: unknown = null;
    try {
      await sensor.read(ride.id, have, ride.pages - have, (c) => { asm.add(c); if (asm.broken) stopped ??= sensor.cancel().catch(() => {}); });
    } catch (e) { error = e; }
    await stopped;
    flush();
    await saving; // Schreibfehler, etwa voller Speicher: abbrechen
    const gained = saved - have;
    have = saved;
    if (have >= ride.pages) break;
    if (error instanceof SensorError && !asm.broken && (error.code === CLOSED || error.code === CANCELLED || error.code === NOT_FOUND || sensor.closed)) throw error;
    failures = gained ? 0 : failures + 1;
    if (failures >= TRIES) throw error ?? new Error('Ein Teil des Ritts kommt nicht heil an.');
  }
  const data = await files.read(name);
  if (!data || goodPages(data, ride.id) !== ride.pages) {
    await files.remove(name);
    throw new Error('Der Ritt ist auf dem Handy beschädigt angekommen. Auf dem Sensor ist er noch da, bitte noch einmal übertragen.');
  }
  await sensor.confirm(ride.id, ride.pages);
}
