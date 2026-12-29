// Beispielsensor: spricht dasselbe Protokoll wie die Firmware. Für den Browser
// und zum Prüfen der Übertragung mit eingebauten Störungen.
import { decode, HEAD, readPage } from 'bascule-auswertung/recording';
import { FLAG, UNREADABLE, type Link, type Sport } from '../sensor/protocol.ts';

export interface DemoRide { id: number; pages: Uint8Array[]; startUnix: number; seconds: number; sport: Sport; flags: number }
export interface Faults {
  /** Stück mit dieser laufenden Nummer verschwindet */
  drop?: (n: number) => boolean;
  corrupt?: (n: number) => boolean;
  /** Verbindung reißt vor diesem Stück */
  cut?: (n: number) => boolean;
  /** Diese Seite kann der Sensor selbst nicht lesen */
  unreadable?: (ride: number, seq: number) => boolean;
}

export class DemoDevice {
  rides: DemoRide[];
  recording = false;
  private since = 0;
  private speed: number | null = null;
  private sport: Sport = 1;
  chunks = 0;
  /** Pause nach so vielen Stücken, damit man die Übertragung sieht; 0 = so schnell es geht */
  pace: number;
  constructor(rides: DemoRide[], pace = 0) { this.rides = rides; this.pace = pace; }

  connect(faults: Faults = {}): Link {
    let open = true, job = 0, live: ReturnType<typeof setInterval> | undefined;
    const link: Link = { id: 'beispiel', name: 'Beispielsensor', onControl: () => {}, onData: () => {}, onLive: () => {}, onClosed: () => {}, write: async (b) => { if (!open) throw new Error('getrennt'); queueMicrotask(() => handle(b.slice())); }, close: async () => { cut(); } };
    const cut = () => { if (!open) return; open = false; clearInterval(live); link.onClosed(); };
    const reply = (op: number, tag: number, result: number, data: Uint8Array = new Uint8Array(0)) => { if (open) link.onControl(new Uint8Array([op | 0x80, tag, result, ...data])); };
    const send = async (tag: number, ride: DemoRide, from: number, end: number) => {
      const mine = ++job, size = 238;
      for (let seq = from; seq < end; seq++) {
        if (faults.unreadable?.(ride.id, seq)) {
          if (!open || job !== mine) return;
          const c = new Uint8Array(6), d = new DataView(c.buffer);
          d.setUint32(0, seq, true); d.setUint16(4, UNREADABLE, true);
          link.onData(c);
          continue;
        }
        const p = ride.pages[seq], len = HEAD + (p[6] | (p[7] << 8));
        for (let o = 0; o < len; o += size) {
          if (this.chunks % (this.pace || 256) === 0) await new Promise((r) => setTimeout(r, this.pace ? 16 : 0));
          if (!open || job !== mine) return;
          const n = this.chunks++;
          if (faults.cut?.(n)) { cut(); return; }
          if (faults.drop?.(n)) continue;
          const c = new Uint8Array(6 + Math.min(size, len - o)), d = new DataView(c.buffer);
          d.setUint32(0, seq, true); d.setUint16(4, o, true); c.set(p.subarray(o, o + size > len ? len : o + size), 6);
          if (faults.corrupt?.(n)) c[6] ^= 0x40;
          link.onData(c);
        }
      }
      job++;
      const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, end, true);
      reply(6, tag, 0, b);
    };
    // Spielt einen Beispielritt der gewählten Sportart in echter Geschwindigkeit ab, danach von vorn.
    const play = (on: boolean) => {
      clearInterval(live);
      if (!on) return;
      const r = decode((this.rides.find((x) => x.sport === this.sport) ?? this.rides[0]).pages.map((p) => readPage(p)!)), packets = Math.floor(r.index.length / 48), begun = Date.now(), t0 = r.clock[0]?.nowUs ?? 0;
      let sent = 0;
      live = setInterval(() => {
        const g = r.gnss.findLast((x) => (x.rxUs - t0) / 1e6 <= ((Date.now() - begun) / 1000) % (packets / 10));
        this.speed = g ? Math.hypot(g.velN, g.velE) * 60 : null;
        for (const due = Math.floor((Date.now() - begun) / 100); sent < due; sent++) {
          const at = (sent % packets) * 48, c = new Uint8Array(78), d = new DataView(c.buffer);
          d.setUint32(0, sent * 48, true); c[4] = 8; c[5] = 6;
          for (let j = 0; j < 6; j++) for (let k = 0; k < 6; k++) { let s = 0; for (let i = 0; i < 8; i++) s += (k < 3 ? r.acc : r.gyro)[3 * (at + 8 * j + i) + (k % 3)] / (k < 3 ? 0.000488 : 0.07); d.setInt16(6 + 12 * j + 2 * k, s / 8, true); }
          if (open) link.onLive(c);
        }
      }, 100);
    };
    const handle = (b: Uint8Array) => {
      const [op, tag] = b, d = new DataView(b.buffer), a = (i: number) => d.getUint32(2 + 4 * i, true), find = () => this.rides.find((r) => r.id === a(0) && !(r.flags & FLAG.free));
      if (op === 1) {
        const s = new Uint8Array(59), v = new DataView(s.buffer);
        v.setUint16(57, this.speed === null ? 0xffff : Math.round(this.speed * 10), true);
        s[0] = 1; s[1] = this.recording ? 2 : 3; s[2] = 82; if (this.recording) v.setUint32(12, (Date.now() - this.since) / 1000, true); v.setUint32(24, 200000, true); v.setUint32(28, 260000, true); s.set([0xde, 0x30, 0, 0, 0, 1], 32);
        s.set(new TextEncoder().encode('Beispiel'), 38);
        reply(op, tag, 0, s);
      } else if (op === 5) {
        const r = this.rides.find((x) => x.id > a(0));
        if (!r) return reply(op, tag, 3);
        const s = new Uint8Array(32), v = new DataView(s.buffer);
        v.setUint32(4, r.id, true); v.setUint32(12, r.pages.length, true); v.setUint32(16, r.startUnix, true); v.setUint32(20, r.seconds, true); s[24] = r.flags; s[25] = r.sport;
        reply(op, tag, 0, s);
      } else if (op === 6) {
        const r = find();
        if (!r || a(1) >= r.pages.length) return reply(op, tag, 3);
        reply(op, tag, 0);
        void send(tag, r, a(1), Math.min(r.pages.length, a(1) + a(2)));
      } else if (op === 7) {
        const r = find();
        if (!r || r.pages.length !== a(1)) return reply(op, tag, 3);
        r.flags |= FLAG.transferred;
        reply(op, tag, 0);
      } else if (op === 12) { job++; reply(op, tag, 0); }
      else { if (op === 3) this.sport = b[2] as Sport; if (op === 8 && !this.recording) { this.recording = true; this.since = Date.now(); } if (op === 9) this.recording = false; if (op === 10) play(b[2] === 1); reply(op, tag, [2, 3, 4, 8, 9, 10, 11, 13].includes(op) ? 0 : 2); }
    };
    return link;
  }
}
