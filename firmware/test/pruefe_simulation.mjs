// Vergleicht den ausgelesenen Ritt mit dem, was source_sim.c erzeugt hat.
import { readFileSync } from 'node:fs';
import { rides, timeline } from '../../auswertung/src/recording.ts';
const [r] = rides(readFileSync(process.argv[2]), 4096);
const t = timeline(r);
let bad = 0;
const check = (name, ok, got) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${name}: ${got}`); if (!ok) bad++; };
check('keine Seite fehlt', r.missingPages === 0, r.missingPages);
check('Abtastrate 480 Hz', Math.abs(t.rate - 480) < 0.1, t.rate.toFixed(3));
const holes = Array.from(r.index).flatMap((i, k) => (k && i !== r.index[k - 1] + 1 ? [[r.index[k - 1] + 1, i - r.index[k - 1] - 1]] : []));
const lost = r.events.filter((e) => e.code === 1).reduce((s, e) => s + e.value, 0);
check('eingebaute Lücke gefunden', holes.reduce((s, h) => s + h[1], 0) === 37 && lost === 37, JSON.stringify(holes));
// Nach der Lücke muss die Zeit wieder stimmen: Phase der Sinuskurve nachrechnen.
let worst = 0;
r.index.forEach((i, k) => { const s = i / 480; if (s > 28 && s < 39.9) worst = Math.max(worst, Math.abs(r.acc[3 * k + 2] - (1 + 0.7 * Math.sin(2 * Math.PI * s * 2.8)))); });
check('Werte und Zeit nach der Lücke', worst > 0 && worst < 0.002, `${worst.toFixed(5)} g Abweichung`);
const peak = Math.max(...r.highG.map((h) => h.g[2]));
check('Stoß über 16 g aus dem ±80-g-Kanal', Math.abs(peak - 24) < 0.05, `${peak.toFixed(2)} g`);
const secs = (r.index.at(-1) - r.index[0]) / 480;
check('GPS mit 10 Hz', Math.abs(r.gnss.length / secs - 10) < 0.7, (r.gnss.length / secs).toFixed(2));
check('Ende durch App-Befehl', r.events.at(-1)?.code === 4 && r.events.at(-1).value === 2, r.events.at(-1)?.value);
process.exit(bad ? 1 : 0);
