// Schreibt einen künstlichen Ritt so auf, wie es der Sensor tut (docs/FORMAT.md).
import { crc32, HEAD, PAGE } from 'bascule-auswertung/recording';
import type { RawRide } from 'bascule-auswertung';

const ACC = 0.000488, GYRO = 0.07, HIGH = 0.003904, TICK = 21.75, RATE = 480;

export function encode(ride: RawRide, session: number, sport: number, startUnix: number): Uint8Array[] {
  const pages: Uint8Array[] = [];
  let page = new Uint8Array(PAGE), used = 0, now = 5_000_000;
  const u64 = (d: DataView, o: number, v: number) => { d.setUint32(o, v % 2 ** 32, true); d.setUint32(o + 4, Math.floor(v / 2 ** 32), true); };
  const close = () => {
    if (!used) return;
    const d = new DataView(page.buffer);
    d.setUint32(0, 0x50435342, true); page[4] = 1; d.setUint16(6, used, true);
    d.setUint32(8, session, true); d.setUint32(12, pages.length, true); u64(d, 16, now);
    d.setUint32(28, crc32(page.subarray(0, HEAD + used)), true);
    pages.push(page);
    page = new Uint8Array(PAGE); used = 0;
  };
  const put = (type: number, len: number, fill: (d: DataView) => void) => {
    if (HEAD + used + 4 + len > PAGE) close();
    const at = HEAD + used;
    page[at] = type;
    new DataView(page.buffer).setUint16(at + 2, len, true);
    fill(new DataView(page.buffer, at + 4, len));
    used += 4 + len;
  };
  const time = (i: number) => 5_000_000 + (i / RATE) * 1e6;
  const clamp = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v)));
  put(1, 44, (d) => {
    d.setUint8(1, sport); d.setUint16(2, RATE, true); d.setFloat32(4, ACC, true); d.setFloat32(8, GYRO, true); d.setFloat32(12, HIGH, true); d.setFloat32(16, TICK, true);
    [...'Beispiel'].forEach((c, i) => d.setUint8(26 + i, c.charCodeAt(0)));
  });
  put(8, 16, (d) => { u64(d, 0, 5_000_000); u64(d, 8, startUnix * 1000); });
  // Irgendwo auf dem Meer: Ein künstlicher Ritt soll zu keinem echten Ort gehören.
  const LAT = 45, LON = -30, M = 111_195, fixes = ride.track ?? [];
  let f = 0;
  const gps = (until: number) => {
    for (; f < fixes.length && fixes[f].t <= until; f++) {
      const p = fixes[f], q = fixes[Math.min(fixes.length - 1, f + 1)], o = q === p ? fixes[f - 1] : p, e = q.east - o.east, w = q.north - o.north, l = Math.hypot(e, w) || 1;
      put(5, 64, (d) => {
        u64(d, 0, 5_000_000 + p.t * 1e6); d.setUint32(16, Math.round(p.t * 1000), true); d.setUint32(20, Math.floor(startUnix + p.t), true);
        d.setInt32(24, Math.round((LON + p.east / (M * Math.cos((LAT * Math.PI) / 180))) * 1e7), true); d.setInt32(28, Math.round((LAT + p.north / M) * 1e7), true); d.setInt32(32, Math.round(p.height * 1000), true);
        d.setUint32(36, Math.round(p.hAcc * 1000), true); d.setUint32(40, 2500, true);
        d.setInt32(44, Math.round(((p.v / 60) * w * 1000) / l), true); d.setInt32(48, Math.round(((p.v / 60) * e * 1000) / l), true); d.setInt32(52, Math.round(-p.up * 1000), true); d.setUint32(56, Math.round(p.sAcc * 1000), true);
        d.setUint8(60, 3); d.setUint8(61, 14);
      });
    }
  };
  const n = ride.index.length;
  for (let k = 0, nextClock = 0; k < n;) {
    const i = ride.index[k];
    now = time(i);
    gps(i / RATE);
    if (i >= nextClock) { put(4, 24, (d) => { const t = Math.round((now / TICK) % 2 ** 32); d.setUint32(0, i, true); d.setUint32(4, t, true); d.setUint32(8, t, true); u64(d, 16, now); }); nextClock = i + RATE; }
    let m = 1;
    while (m < 32 && k + m < n && ride.index[k + m] === i + m) m++;
    put(2, 8 + 12 * m, (d) => {
      d.setUint32(0, i, true); d.setUint16(4, m, true);
      for (let j = 0; j < m; j++) for (let c = 0; c < 3; c++) { d.setInt16(8 + 12 * j + 2 * c, clamp(ride.acc[3 * (k + j) + c] / ACC), true); d.setInt16(14 + 12 * j + 2 * c, clamp(ride.gyro[3 * (k + j) + c] / GYRO), true); }
    });
    k += m;
  }
  put(7, 20, (d) => { u64(d, 0, now); d.setUint16(8, 4, true); d.setUint32(12, 2, true); });
  close();
  return pages;
}
