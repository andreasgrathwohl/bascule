// Gespräch mit dem Sensor. Beschreibung: docs/FORMAT.md, Abschnitt Bluetooth.

/** Verbindung ohne Wissen über den Inhalt: Bluetooth oder Beispielsensor. */
export interface Link {
  id: string;
  name: string;
  write(command: Uint8Array): Promise<void>;
  onControl: (b: Uint8Array) => void;
  onData: (b: Uint8Array) => void;
  onLive: (b: Uint8Array) => void;
  onClosed: () => void;
  close(): Promise<void>;
}

export type Sport = 0 | 1 | 2 | 3;

export interface Status {
  recording: boolean;
  batteryPercent: number;
  gpsFix: number;
  satellites: number;
  seconds: number;
  pagesFree: number;
  pagesTotal: number;
  deviceId: string;
  firmware: string;
  /** Gestörte Bauteile, siehe FAULT */
  faults: number;
  /** m/min vom GPS des Sensors, null = unbekannt oder ältere Firmware */
  speed: number | null;
}
export const FAULT = { storage: 1, motion: 2, radio: 4 };

export interface StoredRide { id: number; pages: number; startUnix: number; seconds: number; flags: number; sport: Sport; role: number }
export const FLAG = { open: 1, transferred: 2, free: 4, recovered: 8 };

export class SensorError extends Error {
  code: number;
  constructor(code: number, message: string) { super(message); this.code = code; }
}
export const CLOSED = -1, TIMEOUT = -2, CANCELLED = -3, NOT_FOUND = 3, BUSY = 4;
const RESULT = ['', 'Der Sensor versteht die Anfrage nicht.', 'Der Sensor kennt diesen Befehl nicht. Firmware und App passen nicht zusammen.', 'Der Ritt ist nicht mehr auf dem Sensor.', 'Der Sensor ist gerade beschäftigt.', 'Der Sensor kann seinen Speicher nicht lesen.',
  'Am USB-Kabel nimmt der Sensor nicht auf. Bitte erst abstecken.', 'Der Speicher des Sensors ist voll. Bitte erst die Ritte übertragen.', 'Im Sensor ist ein Bauteil gestört, er kann nicht aufnehmen.',
  'Der Akku ist zu leer für eine Aufnahme. Bitte erst laden.', 'Das geht nur, solange der Sensor am USB-Kabel steckt.'];
/** Versatz eines Stücks ohne Daten: Diese Seite gibt der Speicher des Sensors nicht mehr her. */
export const UNREADABLE = 0xffff;

const OP = { status: 1, time: 2, sport: 3, list: 5, read: 6, confirm: 7, start: 8, stop: 9, live: 10, cancel: 12, rideSport: 13 };

interface Pending { op: number; resolve: (b: Uint8Array) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }
export interface Chunk { seq: number; offset: number; data: Uint8Array }
interface Reading { tag: number; onChunk: (c: Chunk) => void; resolve: () => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> | null }

const dv = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
export const u32 = (...v: number[]) => { const b = new Uint8Array(4 * v.length), d = dv(b); v.forEach((x, i) => d.setUint32(4 * i, x, true)); return b; };

export class Sensor {
  link: Link;
  closed = false;
  onClosed = () => {};
  /** Livebild: erste Probennummer, Proben je Mittelwert, Mittelwerte in g und Grad/s */
  onLive = (_first: number, _step: number, _values: number[][]) => {};
  private tag = 0;
  private pending = new Map<number, Pending>();
  private reading: Reading | null = null;
  private timeoutMs: number;

  constructor(link: Link, timeoutMs = 5000) {
    this.link = link;
    this.timeoutMs = timeoutMs;
    link.onControl = (b) => this.control(b);
    link.onData = (b) => this.data(b);
    link.onLive = (b) => this.live(b);
    link.onClosed = () => this.fail(new SensorError(CLOSED, 'Die Verbindung zum Sensor ist abgebrochen.'));
  }

  private fail(e: Error) {
    if (this.closed) return;
    this.closed = true;
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(e); }
    this.pending.clear();
    this.endRead(e);
    this.onClosed();
  }

  private endRead(e?: Error) {
    const r = this.reading;
    if (!r) return;
    this.reading = null;
    if (r.timer) clearTimeout(r.timer);
    if (e) r.reject(e); else r.resolve();
  }

  private watch() {
    const r = this.reading;
    if (!r) return;
    if (r.timer) clearTimeout(r.timer);
    r.timer = setTimeout(() => this.endRead(new SensorError(TIMEOUT, 'Der Sensor antwortet nicht mehr.')), this.timeoutMs);
  }

  private control(b: Uint8Array) {
    if (b.length < 3) return;
    const op = b[0] & 0x7f, tag = b[1], result = b[2], p = this.pending.get(tag);
    if (p && p.op === op) {
      this.pending.delete(tag);
      clearTimeout(p.timer);
      if (result) p.reject(new SensorError(result, RESULT[result] ?? `Unbekannter Fehler ${result}`));
      else p.resolve(b.slice(3));
      return;
    }
    // Zweite Antwort auf „lesen“: fertig.
    if (op === OP.read && this.reading?.tag === tag) this.endRead(result ? new SensorError(result, RESULT[result] ?? '') : undefined);
  }

  private data(b: Uint8Array) {
    if (!this.reading || b.length < 6) return;
    this.watch();
    const d = dv(b);
    this.reading.onChunk({ seq: d.getUint32(0, true), offset: d.getUint16(4, true), data: b.subarray(6) });
  }

  private live(b: Uint8Array) {
    if (b.length < 6 || !b[4] || b.length < 6 + 12 * b[5]) return;
    const d = dv(b);
    this.onLive(d.getUint32(0, true), b[4], Array.from({ length: b[5] }, (_, k) => Array.from({ length: 6 }, (_, c) => d.getInt16(6 + 12 * k + 2 * c, true) * (c < 3 ? LIVE_ACC : LIVE_GYRO))));
  }

  private nextTag() {
    do this.tag = (this.tag + 1) & 255; while (this.pending.has(this.tag));
    return this.tag;
  }

  private request(op: number, args = new Uint8Array(0), tag = this.nextTag()): Promise<Uint8Array> {
    if (this.closed) return Promise.reject(new SensorError(CLOSED, 'Keine Verbindung zum Sensor.'));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(tag); reject(new SensorError(TIMEOUT, 'Der Sensor antwortet nicht.')); }, this.timeoutMs);
      this.pending.set(tag, { op, resolve, reject, timer });
      this.link.write(new Uint8Array([op, tag, ...args])).catch((e: unknown) => {
        if (!this.pending.delete(tag)) return;
        clearTimeout(timer);
        reject(e instanceof Error ? e : new Error(String(e)));
      });
    });
  }

  async status(): Promise<Status> {
    const b = await this.request(OP.status), d = dv(b), u = (o: number) => d.getUint32(o, true);
    return {
      recording: b[1] === RECORDING, batteryPercent: b[2], gpsFix: b[6], satellites: b[7], seconds: u(12), pagesFree: u(24), pagesTotal: u(28),
      deviceId: [...b.subarray(32, 38)].map((x) => x.toString(16).padStart(2, '0')).join(''),
      firmware: new TextDecoder().decode(b.subarray(38, 56)).replace(/\0.*$/s, ''), faults: b[56] ?? 0, speed: b.length >= 59 && d.getUint16(57, true) !== 0xffff ? d.getUint16(57, true) / 10 : null,
    };
  }

  async setTime(ms = Date.now()) { await this.request(OP.time, u32(ms % 2 ** 32, Math.floor(ms / 2 ** 32))); }
  async setSport(sport: Sport) { await this.request(OP.sport, new Uint8Array([sport])); }
  async setLive(on: boolean) { await this.request(OP.live, new Uint8Array([on ? 1 : 0])); }
  async start() { await this.request(OP.start); }
  async stop() { await this.request(OP.stop); }
  async confirm(ride: number, pages: number) { await this.request(OP.confirm, u32(ride, pages)); }

  /** Fertige Ritte auf dem Sensor, älteste zuerst */
  async list(): Promise<StoredRide[]> {
    const out: StoredRide[] = [];
    for (let after = 0; ;) {
      let b: Uint8Array;
      try { b = await this.request(OP.list, u32(after)); } catch (e) { if (e instanceof SensorError && e.code === NOT_FOUND) return out; throw e; }
      const d = dv(b), r: StoredRide = { id: d.getUint32(4, true), pages: d.getUint32(12, true), startUnix: d.getUint32(16, true), seconds: d.getUint32(20, true), flags: b[24], sport: b[25] as Sport, role: b[26] };
      if (r.id <= after) return out; // sonst liefe es ewig
      after = r.id;
      if (!(r.flags & (FLAG.open | FLAG.free)) && r.pages) out.push(r);
    }
  }

  /** Liest Seiten am Stück. Endet, wenn alle da sind; Abbruch über cancel(). */
  async read(ride: number, from: number, count: number, onChunk: (c: Chunk) => void): Promise<void> {
    if (this.reading) throw new SensorError(BUSY, RESULT[BUSY]);
    const tag = this.nextTag();
    let resolve = () => {}, reject = (_: Error) => {};
    const done = new Promise<void>((a, b) => { resolve = a; reject = b; });
    done.catch(() => {}); // wird unten abgewartet
    this.reading = { tag, onChunk, resolve, reject, timer: null };
    try { await this.request(OP.read, u32(ride, from, count), tag); } catch (e) { this.endRead(); throw e; }
    this.watch();
    return done;
  }

  async cancel() { this.endRead(new SensorError(CANCELLED, 'Angehalten.')); if (!this.closed) await this.request(OP.cancel); }
  async close() { await this.link.close(); this.fail(new SensorError(CLOSED, 'Verbindung beendet.')); }
}

/** Maßstab des Livebilds, fest wie in firmware/main/recorder.c */
const LIVE_ACC = 0.000488, LIVE_GYRO = 0.07;
/** bsc_state_t aus bsc_ride_state.h */
export const RECORDING = 2;
