#!/usr/bin/env node
// Liest Ritte aus einem Speicherabbild oder einer .bsc-Datei (Seiten am Stück).
//   node tools/ritt.mjs speicher.bin [--schritt 4096] [--csv ordner]
// Gelesen wird mit demselben Code wie in der App.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { EVENTS, PAGE, rides, timeline } from '../auswertung/src/recording.ts';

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
    const three = (a, k, n) => [a[3 * k], a[3 * k + 1], a[3 * k + 2]].map((x) => x.toFixed(n));
    writeFileSync(`${dir}/ritt-${r.id}.csv`, 'probe,zeit_us,ax_g,ay_g,az_g,gx_dps,gy_dps,gz_dps\n' + Array.from(r.index, (i, k) => [i, t ? Math.round(t.at(i)) : '', ...three(r.acc, k, 4), ...three(r.gyro, k, 2)].join(',')).join('\n') + '\n');
  }
}
