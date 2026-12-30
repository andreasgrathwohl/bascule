// Prüft einen echten Ritt: Was hat die Auswertung erkannt, und wie knapp war es?
//   node ritt.mjs <Datei aus „Ganzer Ritt“ oder .bsc> [von bis]   (Sekunden, dann jedes halbe Fenster einzeln)
import { readFileSync } from 'node:fs';
import { analyse } from './src/analyse.ts';
import { classify, GAIT_LIMITS, HOP, WINDOW } from './src/gait.ts';
import { EVENTS, rides, toRaw } from './src/recording.ts';
import { FS, power, prepare } from './src/signal.ts';

const [, , file, von, bis] = process.argv, buf = new Uint8Array(readFileSync(file)), word = (a, b) => new TextDecoder().decode(buf.subarray(a, b));
const parts = [];
if (word(0, 8) === 'BASCULE1') {
  if (word(buf.length - 8, buf.length) !== 'BASCEND1') throw new Error('Datei ist abgeschnitten, bitte noch einmal teilen.');
  const size = new DataView(buf.buffer, buf.byteOffset).getUint32(buf.length - 16, true), j = JSON.parse(word(buf.length - 16 - size, buf.length - 16));
  for (const e of j.entries.filter((x) => x.kind === 'raw')) parts.push(buf.slice(e.at, e.at + e.size));
} else parts.push(buf);

const t = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`, n = (x, d = 2) => (x ?? NaN).toFixed(d), NAME = { stand: 'Halt', walk: 'Schritt', trot: 'Trab', canter: 'Galopp', left: 'links', right: 'rechts', straight: 'gerade' };
const quant = (v, q) => { const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
for (const part of parts) for (const r of rides(part)) {
  const raw = toRaw(r), a = analyse(raw), s = prepare(raw);
  console.log(`\nRitt ${r.id}, ${raw.phone ? `iPhone (${raw.phone})` : 'Sensor'}, ${t(a.duration)} min, ${n(raw.rate, 1)} Hz, fehlt ${n(a.missing, 1)} s, fehlende Seiten ${r.missingPages}`);
  const ev = {}; for (const e of r.events ?? []) { const k = EVENTS[e.kind ?? e.code] ?? 'anderes'; ev[k] = (ev[k] ?? 0) + 1; } console.log('Vorkommnisse', ev);
  const track = raw.track ?? [];
  if (track.length) console.log(`GPS: ${track.length} Punkte, Tempofehler Mitte ${n(quant(track.map((p) => p.sAcc), 0.5))} m/s, 90 % ${n(quant(track.map((p) => p.sAcc), 0.9))}; Ort Mitte ${n(quant(track.map((p) => p.hAcc), 0.5), 1)} m`); else console.log('GPS: keins');
  console.log('Strecke', a.course ? `${n(a.course.distance, 0)} m` : 'keine', '| Sprünge', a.jumps.length, '| Handwechsel', a.handChanges ?? '');
  for (const [g, x] of Object.entries(a.rhythm)) if (x) console.log(`Takt ${NAME[g]}: ${n(x.perMinute, 0)}/min, ${n(100 * x.steady, 0)} % im Takt`);
  // Tempo aus dem GPS ist die Gegenprobe, die nicht aus der Bewegung kommt.
  const speed = (from, to) => { const p = track.filter((x) => x.t >= from && x.t < to && x.sAcc < 1.5); return p.length ? quant(p.map((x) => x.v), 0.5) : NaN; };
  console.log('\nvon    bis    Gangart  Tempo m/min');
  for (const g of a.gaits) console.log(`${t(g.from).padEnd(6)} ${t(g.to).padEnd(6)} ${NAME[g.value].padEnd(8)} ${n(speed(g.from, g.to), 0)}`);
  console.log('\nHand:', a.hands.map((h) => `${t(h.from)} ${NAME[h.value]}`).join(', '));
  const each = von !== undefined, lo = Number(von ?? 0), hi = Number(bis ?? a.duration), step = each ? HOP : 10 * FS, hist = {};
  console.log(`\nFenster (Grenze am Reiter ${GAIT_LIMITS.risingMaxHz} Hz): Zeit, Erkannt, Hz, Stärke g, halbe und doppelte Frequenz im Vergleich, Tempo`);
  for (let from = 0; from + WINDOW <= s.n; from += HOP) {
    const c = classify(s, from, raw.phone), at = from / FS;
    let sum = 0, sq = 0, k = 0, top = 1.1, best = 0; for (let i = from; i < from + WINDOW; i++) if (s.valid[i]) { sum += s.up[i]; sq += s.up[i] ** 2; k++; }
    for (let f = 1.1; f <= 3.6; f += 0.05) { const p = power(s.up, from, from + WINDOW, f); if (p > best) { best = p; top = f; } }
    const rms = Math.sqrt(Math.max(0, sq / k - (sum / k) ** 2));
    if (rms > GAIT_LIMITS.walkG) { const b = top.toFixed(1); hist[b] = (hist[b] ?? 0) + 1; }
    if (at < lo || at > hi || from % step) continue;
    console.log(`${t(at).padEnd(6)} ${(NAME[c.gait] ?? '?').padEnd(8)} ${n(top)} ${n(rms)} ${n(power(s.up, from, from + WINDOW, top / 2) / best)} ${n(power(s.up, from, from + WINDOW, top * 2) / best)} ${n(speed(at, at + 4), 0)}`);
  }
  console.log('\nFrequenzen in Trab und Galopp (Hz: halbe Sekunden):', Object.entries(hist).sort((x, y) => x[0] - y[0]).map(([k, v]) => `${k}: ${v}`).join('  '));
}
