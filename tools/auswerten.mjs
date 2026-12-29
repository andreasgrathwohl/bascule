#!/usr/bin/env node
// Wertet einen ausgelesenen Ritt aus:  node tools/auswerten.mjs speicher.bin [--schritt 4096]
import { readFileSync } from 'node:fs';
import { analyse } from '../auswertung/src/analyse.ts';
import { rides, timeline } from './ritt.mjs';

const at = process.argv.indexOf('--schritt'), file = process.argv[2];
if (!file) { console.error('Aufruf: node tools/auswerten.mjs <datei> [--schritt 4096]'); process.exit(2); }
const NAME = { stand: 'Stehen', walk: 'Schritt', trot: 'Trab', canter: 'Galopp' };
const time = (s) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
for (const r of rides(readFileSync(file), at > 0 ? Number(process.argv[at + 1]) : undefined)) {
  if (!r.meta || !r.index.length) continue;
  const a = analyse({ rate: timeline(r)?.rate ?? r.meta.odr, index: r.index, acc: r.acc, gyro: r.gyro });
  console.log(`Ritt ${r.id}: ${time(a.duration)} min, ${a.handChanges} Handwechsel, ${a.missing.toFixed(1)} s ohne Daten`);
  console.log(`  ${'min:s'.padEnd(9)}${['links', 'rechts', 'gerade', 'je min', 'im Takt'].map((h) => h.padStart(9)).join('')}`);
  for (const g of ['walk', 'trot', 'canter']) {
    const t = a.table[g], q = a.rhythm[g];
    console.log(`  ${NAME[g].padEnd(9)}${[time(t.left), time(t.right), time(t.straight), q ? q.perMinute.toFixed(0) : '–', q ? `${(q.steady * 100).toFixed(0)} %` : '–'].map((v) => v.padStart(9)).join('')}`);
  }
  console.log(`  Verlauf: ${a.gaits.map((s) => `${NAME[s.value]} ab ${time(s.from)}`).join(', ')}`);
  for (const [g, q] of Object.entries(a.rhythm)) if (q.losses.length) console.log(`  Takt verloren im ${NAME[g]}: ${q.losses.map(time).join(', ')}`);
}
