// Liest die Seiten des Sensors. Format: docs/FORMAT.md. Läuft in der App und am PC.
import type { Place, RawRide } from './types.ts';

export const PAGE = 2048, HEAD = 32;
const MAGIC = 0x50435342;
export const EVENTS: Record<number, string> = { 1: 'Proben fehlen', 2: 'Puffer übergelaufen', 3: 'Seiten verworfen', 4: 'Ende', 5: 'Markierung', 6: 'Bewegungssensor neu gestartet', 7: 'App im Hintergrund', 8: 'App wieder offen' };

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
export function crc32(data: Uint8Array, crc = 0): number {
  let c = ~crc;
  for (let i = 0; i < data.length; i++) c = TABLE[(c ^ data[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}

/** Messstellen in den Grunddaten, die ein Handy bezeichnen */
export const PHONE_ROLE: Record<Place, number> = { saddle: 16, rider: 17 };
export const placeOf = (role?: number): Place | undefined => (role === 16 ? 'saddle' : role === 17 ? 'rider' : undefined);

export interface Page { session: number; seq: number; tUs: number; body: Uint8Array }

const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const u64 = (d: DataView, o: number) => d.getUint32(o, true) + d.getUint32(o + 4, true) * 2 ** 32;

/** null = keine oder beschädigte Seite */
export function readPage(buf: Uint8Array, at = 0): Page | null {
  const p = buf.subarray(at, at + PAGE);
  if (p.length < HEAD) return null;
  const d = view(p);
  if (d.getUint32(0, true) !== MAGIC || p[4] !== 1) return null;
  const used = d.getUint16(6, true);
  if (HEAD + used > p.length) return null;
  const head = Uint8Array.from(p.subarray(0, HEAD)); // slice() kopiert bei Buffer nicht
  head.fill(0, 28);
  if (crc32(p.subarray(HEAD, HEAD + used), crc32(head)) !== d.getUint32(28, true)) return null;
  return { session: d.getUint32(8, true), seq: d.getUint32(12, true), tUs: u64(d, 16), body: p.subarray(HEAD, HEAD + used) };
}

export interface Fix { rxUs: number; ppsUs: number; itowMs: number; unix: number; lon: number; lat: number; height: number; hAcc: number; velN: number; velE: number; velD: number; sAcc: number; fix: number; satellites: number }
export interface Recording {
  meta: { role: number; sport: number; odr: number; acc: number; gyro: number; high: number; tickUs: number; firmware: string } | null;
  index: Uint32Array;
  /** g und Grad/s, x y z hintereinander */
  acc: Float32Array;
  gyro: Float32Array;
  highG: { index: number; g: number[] }[];
  clock: { index: number; indexTicks: number; nowTicks: number; nowUs: number }[];
  gnss: Fix[];
  power: { tUs: number; mv: number; temp: number }[];
  events: { tUs: number; code: number; value: number; index: number }[];
  phone: { tUs: number; unixMs: number }[];
  missingPages: number;
}

function* records(body: Uint8Array): Generator<[number, DataView]> {
  const b = view(body);
  for (let o = 0; o + 4 <= body.length;) {
    const len = b.getUint16(o + 2, true);
    if (o + 4 + len > body.length) return;
    yield [body[o], view(body.subarray(o + 4, o + 4 + len))];
    o += 4 + len;
  }
}

export function decode(pages: Page[]): Recording {
  const sorted = [...pages].sort((a, b) => a.seq - b.seq);
  let total = 0;
  for (const p of sorted) for (const [type, d] of records(p.body)) if (type === 2) total += d.getUint16(4, true);
  const r: Recording = { meta: null, index: new Uint32Array(total), acc: new Float32Array(3 * total), gyro: new Float32Array(3 * total), highG: [], clock: [], gnss: [], power: [], events: [], phone: [], missingPages: 0 };
  let expect = 0, k = 0;
  for (const { seq, body } of sorted) {
    r.missingPages += seq - expect;
    expect = seq + 1;
    for (const [type, d] of records(body)) {
      const u32 = (o: number) => d.getUint32(o, true), i32 = (o: number) => d.getInt32(o, true), i16 = (o: number) => d.getInt16(o, true), f32 = (o: number) => d.getFloat32(o, true);
      if (type === 1) {
        let firmware = '';
        for (let o = 26; o < 44 && d.getUint8(o); o++) firmware += String.fromCharCode(d.getUint8(o));
        r.meta = { role: d.getUint8(0), sport: d.getUint8(1), odr: d.getUint16(2, true), acc: f32(4), gyro: f32(8), high: f32(12), tickUs: f32(16), firmware };
      } else if (type === 2 && r.meta) {
        const first = u32(0), n = d.getUint16(4, true);
        for (let j = 0; j < n; j++, k++) {
          const o = 8 + j * 12;
          r.index[k] = first + j;
          for (let c = 0; c < 3; c++) { r.acc[3 * k + c] = i16(o + 2 * c) * r.meta.acc; r.gyro[3 * k + c] = i16(o + 6 + 2 * c) * r.meta.gyro; }
        }
      } else if (type === 3 && r.meta) {
        const first = u32(0), n = d.getUint16(4, true), s = r.meta.high;
        for (let j = 0; j < n; j++) { const o = 8 + j * 6; r.highG.push({ index: first + j, g: [i16(o) * s, i16(o + 2) * s, i16(o + 4) * s] }); }
      } else if (type === 4) r.clock.push({ index: u32(0), indexTicks: u32(4), nowTicks: u32(8), nowUs: u64(d, 16) });
      else if (type === 5) r.gnss.push({ rxUs: u64(d, 0), ppsUs: u64(d, 8), itowMs: u32(16), unix: u32(20), lon: i32(24) / 1e7, lat: i32(28) / 1e7, height: i32(32) / 1e3, hAcc: u32(36) / 1e3, velN: i32(44) / 1e3, velE: i32(48) / 1e3, velD: i32(52) / 1e3, sAcc: u32(56) / 1e3, fix: d.getUint8(60), satellites: d.getUint8(61) });
      else if (type === 6) r.power.push({ tUs: u64(d, 0), mv: d.getUint16(8, true), temp: i16(10) / 10 });
      else if (type === 7) r.events.push({ tUs: u64(d, 0), code: d.getUint16(8, true), value: u32(12), index: u32(16) });
      else if (type === 8) r.phone.push({ tUs: u64(d, 0), unixMs: u64(d, 8) });
      // Unbekannte Einträge überspringen: neue Firmware, alte App.
    }
  }
  // Fehlt die Seite mit den Grunddaten, sind die Proben ohne Maßstab wertlos.
  return k === total ? r : { ...r, index: r.index.slice(0, k), acc: r.acc.slice(0, 3 * k), gyro: r.gyro.slice(0, 3 * k) };
}

/** Gerätezeit je Probennummer: Ausgleichsgerade durch alle Uhr-Einträge. */
export function timeline(ride: Recording) {
  if (!ride.meta || ride.clock.length < 2) return null;
  const tick = ride.meta.tickUs;
  const pts = ride.clock.map((c) => [c.index, c.nowUs - ((c.nowTicks - c.indexTicks) >>> 0) * tick]);
  const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length, my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const slope = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
  const at = (i: number) => my + (i - mx) * slope;
  return { at, rate: 1e6 / slope, worstUs: pts.reduce((w, p) => Math.max(w, Math.abs(p[1] - at(p[0]))), 0) };
}

/** Alle Ritte eines Speicherabbilds */
export function rides(buf: Uint8Array, step = PAGE) {
  const by = new Map<number, Page[]>();
  for (let at = 0; at + HEAD <= buf.length; at += step) {
    const p = readPage(buf, at);
    if (!p) continue;
    const list = by.get(p.session);
    if (list) list.push(p); else by.set(p.session, [p]);
  }
  return [...by].sort((a, b) => a[0] - b[0]).map(([id, pages]) => ({ id, pages: pages.length, ...decode(pages) }));
}

/** Für die Auswertung. Ab hier ist Tempo immer m/min; das GPS liefert m/s. GPS-Tempo und Spur kommen auf die Zeit der Proben, ungenaue Punkte fallen weg. */
export function toRaw(ride: Recording): RawRide {
  const t = timeline(ride), raw: RawRide = { rate: t?.rate ?? ride.meta?.odr ?? 480, index: ride.index, acc: ride.acc, gyro: ride.gyro, high: ride.highG }, place = placeOf(ride.meta?.role);
  if (place) raw.phone = place;
  if (place && ride.index.length) {
    const end = ride.index[ride.index.length - 1], away: [number, number][] = [];
    let from: number | null = null;
    for (const e of ride.events) { if (e.code === 7) from ??= e.index; else if (e.code === 8 && from !== null) { away.push([from, e.index]); from = null; } }
    if (from !== null) away.push([from, end]);
    raw.away = away.map(([a, b]) => [(a - ride.index[0]) / raw.rate, (b - ride.index[0]) / raw.rate]);
  }
  if (t && ride.index.length) {
    const start = t.at(ride.index[0]);
    raw.speed = ride.gnss.filter((g) => g.fix >= 3 && g.sAcc < (place ? 1.5 : 1)).map((g) => ({ t: (g.rxUs - start) / 1e6, v: Math.hypot(g.velN, g.velE) * 60 }));
    const good = ride.gnss.filter((g) => g.fix >= 3), zero = good.find((g) => g.hAcc < 5) ?? good[0];
    const M = 111_195, side = zero ? Math.cos((zero.lat * Math.PI) / 180) * M : 0;
    raw.track = good.map((g) => ({ t: (g.rxUs - start) / 1e6, east: (g.lon - zero.lon) * side, north: (g.lat - zero.lat) * M, height: g.height, v: Math.hypot(g.velN, g.velE) * 60, up: -g.velD, hAcc: g.hAcc, sAcc: g.sAcc }));
  }
  return raw;
}
