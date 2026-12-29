#!/usr/bin/env node
// Wertet einen ausgelesenen Ritt aus:  node tools/auswerten.mjs speicher.bin [--schritt 4096]
import { readFileSync } from 'node:fs';
import { analyse } from '../auswertung/src/analyse.ts';
import { rides, timeline } from './ritt.mjs';

const at = process.argv.indexOf('--schritt'), file = process.argv[2];
if (!file) { console.error('Aufruf: node tools/auswerten.mjs <datei> [--schritt 4096]'); process.exit(2); }
const NAME = { stand: 'Stehen', walk: 'Schritt', trot: 'Trab', canter: 'Galopp' };
const time = (s) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
// GPS-Tempo auf die Zeit der Proben bringen; ungenaue Punkte weglassen.
function speed(r) {
  const t = timeline(r);
  if (!t) return undefined;
  const start = t.at(r.index[0]);
  return r.gnss.filter((g) => g.fix >= 3 && g.sAcc < 1).map((g) => ({ t: (g.rxUs - start) / 1e6, v: Math.hypot(g.velN, g.velE) }));
}
const de = (v, n) => v.toFixed(n).replace('.', ',');
for (const r of rides(readFileSync(file), at > 0 ? Number(process.argv[at + 1]) : undefined)) {
  if (!r.meta || !r.index.length) continue;
  const a = analyse({ rate: timeline(r)?.rate ?? r.meta.odr, index: r.index, acc: r.acc, gyro: r.gyro, high: r.highG.map((h) => ({ index: h.index, g: h.g })), speed: speed(r) });
  console.log(`Ritt ${r.id}: ${time(a.duration)} min, ${a.handChanges} Handwechsel, ${a.missing.toFixed(1)} s ohne Daten`);
  console.log(`  ${'min:s'.padEnd(9)}${['links', 'rechts', 'gerade', 'je min', 'im Takt'].map((h) => h.padStart(9)).join('')}`);
  for (const g of ['walk', 'trot', 'canter']) {
    const t = a.table[g], q = a.rhythm[g];
    console.log(`  ${NAME[g].padEnd(9)}${[time(t.left), time(t.right), time(t.straight), q ? q.perMinute.toFixed(0) : '–', q ? `${(q.steady * 100).toFixed(0)} %` : '–'].map((v) => v.padStart(9)).join('')}`);
  }
  console.log(`  Verlauf: ${a.gaits.map((s) => `${NAME[s.value]} ab ${time(s.from)}`).join(', ')}`);
  for (const [g, m] of Object.entries(a.movement)) console.log(`  Bewegung im ${NAME[g]}: ${de(m.rise * 100, 1)} cm auf und ab, ${de(m.light, 2)} s fast schwerelos${m.symmetry === null ? '' : `, Gleichmaß ${(m.symmetry * 100).toFixed(0)} %`}${m.nod === null ? '' : `, Nicken ${de(m.nod, 1)}°`}`);
  if (a.leads.length) console.log(`  Galopp: ${a.leads.map((l) => `${l.value === 'left' ? 'links' : 'rechts'} ab ${time(l.from)}`).join(', ')}; Außengalopp ${time(a.counterCanter)}`);
  a.jumps.forEach((j, i) => console.log(`  Sprung ${i + 1} bei ${time(j.takeoff)}: Höhe ${j.height === null ? 'unklar' : `${de(j.height, 2)} m`}${j.width === null ? '' : `, Weite ${de(j.width, 1)} m`}, Landestoß ${de(j.landingG, 1)} g${j.stridesSinceLast === null ? '' : `, ${j.stridesSinceLast} Galoppsprünge seit dem letzten`}`));
  for (const [g, q] of Object.entries(a.rhythm)) if (q.losses.length) console.log(`  Takt verloren im ${NAME[g]}: ${q.losses.map(time).join(', ')}`);
}
