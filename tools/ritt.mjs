#!/usr/bin/env node
// Liest Ritte aus einem Speicherabbild oder einer .bsc-Datei (Seiten am Stück).
//   node tools/ritt.mjs speicher.bin [--schritt 4096] [--csv ordner]
// Dieselbe Logik zieht später in die App um; hier dient sie dem Prüfen.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import { pathToFileURL } from 'node:url';

export const PAGE = 2048, HEAD = 32, MAGIC = 0x50435342;
export const EVENTS = { 1: 'Proben fehlen', 2: 'Puffer übergelaufen', 3: 'Seiten verworfen', 4: 'Ende', 5: 'Markierung' };

export function readPage(buf, at = 0) {
  const p = buf.subarray(at, at + PAGE);
  if (p.length < HEAD || p.readUInt32LE(0) !== MAGIC || p[4] !== 1) return null;
  const used = p.readUInt16LE(6);
  if (HEAD + used > p.length) return null;
  const crc = p.readUInt32LE(28);
  const head = Buffer.from(p.subarray(0, HEAD));
  head.writeUInt32LE(0, 28);
  if (crc32(p.subarray(HEAD, HEAD + used), crc32(head)) !== crc) return null;
  return { session: p.readUInt32LE(8), seq: p.readUInt32LE(12), tUs: Number(p.readBigUInt64LE(16)), body: p.subarray(HEAD, HEAD + used) };
}

export function decode(pages) {
  const ride = { meta: null, acc: [], gyro: [], index: [], highG: [], clock: [], gnss: [], power: [], events: [], phone: [], missingPages: 0 };
  pages.sort((a, b) => a.seq - b.seq);
  let expect = 0;
  for (const { seq, body: b } of pages) {
    ride.missingPages += seq - expect;
    expect = seq + 1;
    for (let o = 0; o + 4 <= b.length;) {
      const type = b[o], len = b.readUInt16LE(o + 2), d = b.subarray(o + 4, o + 4 + len);
      o += 4 + len;
      const u64 = (i) => Number(d.readBigUInt64LE(i));
      if (type === 1) ride.meta = { role: d[0], sport: d[1], odr: d.readUInt16LE(2), acc: d.readFloatLE(4), gyro: d.readFloatLE(8), high: d.readFloatLE(12), tickUs: d.readFloatLE(16), firmware: d.toString('utf8', 26, 44).replace(/\0.*$/s, '') };
      else if (type === 2 || type === 3) {
        const first = d.readUInt32LE(0), n = d.readUInt16LE(4), v = (i) => d.readInt16LE(i);
        for (let k = 0; k < n; k++) {
          if (type === 3) { const q = 8 + k * 6; ride.highG.push({ index: first + k, g: [v(q), v(q + 2), v(q + 4)].map((x) => x * ride.meta.high) }); continue; }
          const q = 8 + k * 12;
          ride.index.push(first + k);
          ride.acc.push([v(q), v(q + 2), v(q + 4)].map((x) => x * ride.meta.acc));
          ride.gyro.push([v(q + 6), v(q + 8), v(q + 10)].map((x) => x * ride.meta.gyro));
        }
      } else if (type === 4) ride.clock.push({ index: d.readUInt32LE(0), indexTicks: d.readUInt32LE(4), nowTicks: d.readUInt32LE(8), nowUs: u64(16) });
      else if (type === 5) ride.gnss.push({ rxUs: u64(0), ppsUs: u64(8), itowMs: d.readUInt32LE(16), unix: d.readUInt32LE(20), lon: d.readInt32LE(24) / 1e7, lat: d.readInt32LE(28) / 1e7, height: d.readInt32LE(32) / 1e3, hAcc: d.readUInt32LE(36) / 1e3, velN: d.readInt32LE(44) / 1e3, velE: d.readInt32LE(48) / 1e3, velD: d.readInt32LE(52) / 1e3, sAcc: d.readUInt32LE(56) / 1e3, fix: d[60], satellites: d[61] });
      else if (type === 6) ride.power.push({ tUs: u64(0), mv: d.readUInt16LE(8), temp: d.readInt16LE(10) / 10 });
      else if (type === 7) ride.events.push({ tUs: u64(0), code: d.readUInt16LE(8), value: d.readUInt32LE(12), index: d.readUInt32LE(16) });
      else if (type === 8) ride.phone.push({ tUs: u64(0), unixMs: u64(8) });
      // Unbekannte Einträge überspringen: neue Firmware, alte App.
    }
  }
  return ride;
}

// Gerätezeit je Probennummer: Ausgleichsgerade durch alle Uhr-Einträge.
export function timeline(ride) {
  const pts = ride.clock.map((c) => [c.index, c.nowUs - ((c.nowTicks - c.indexTicks) >>> 0) * ride.meta.tickUs]);
  if (pts.length < 2) return null;
  const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length, my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const slope = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
  const at = (i) => my + (i - mx) * slope;
  return { at, rate: 1e6 / slope, worstUs: Math.max(...pts.map((p) => Math.abs(p[1] - at(p[0])))) };
}

export function rides(buf, step = PAGE) {
  const by = new Map();
  for (let at = 0; at + HEAD <= buf.length; at += step) {
    const p = readPage(buf, at);
    if (p) (by.get(p.session) ?? by.set(p.session, []).get(p.session)).push(p);
  }
  return [...by].sort((a, b) => a[0] - b[0]).map(([id, pages]) => ({ id, pages: pages.length, ...decode(pages) }));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const opt = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
  const file = process.argv[2];
  if (!file) { console.error('Aufruf: node tools/ritt.mjs <datei> [--schritt 4096] [--csv ordner]'); process.exit(2); }
  const list = rides(readFileSync(file), Number(opt('--schritt') ?? PAGE));
  if (!list.length) { console.error('Keine gültigen Seiten gefunden.'); process.exit(1); }
  for (const r of list) {
    const t = timeline(r);
    console.log(`Ritt ${r.id}: ${r.pages} Seiten, ${r.missingPages} fehlen, Firmware ${r.meta?.firmware}`);
    console.log(`  ${r.index.length} Proben${t ? `, ${t.rate.toFixed(2)} Hz, Zeitfehler höchstens ${(t.worstUs / 1000).toFixed(2)} ms` : ''}, ${r.highG.length} Proben im ±80-g-Kanal, ${r.gnss.length} GPS-Punkte`);
    for (const e of r.events) console.log(`  ${EVENTS[e.code] ?? e.code}: ${e.value} (Probe ${e.index})`);
    const dir = opt('--csv');
    if (dir) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(`${dir}/ritt-${r.id}.csv`, 'probe,zeit_us,ax_g,ay_g,az_g,gx_dps,gy_dps,gz_dps\n' + r.index.map((i, k) => [i, t ? Math.round(t.at(i)) : '', ...r.acc[k].map((x) => x.toFixed(4)), ...r.gyro[k].map((x) => x.toFixed(2))].join(',')).join('\n') + '\n');
    }
  }
}
