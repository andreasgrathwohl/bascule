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
  const n = ride.index.length;
  for (let k = 0, nextClock = 0; k < n;) {
    const i = ride.index[k];
    now = time(i);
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
