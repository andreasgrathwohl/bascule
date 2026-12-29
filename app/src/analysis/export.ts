// Dateien zum Weitergeben: Tabellen für Excel und Numbers, die Spur als GPX.
import type { Analysis } from 'bascule-auswertung';
import type { Recording } from 'bascule-auswertung/recording';
import type { Ride } from '../data/types.ts';
import { CROSS_METRICS, CROSS_TOTALS } from './cross.ts';
import { groundText } from './ground.ts';
import { GAIT_NAME, GAITS, METRICS, type MetricInfo } from './insight.ts';
import { JUMP_METRICS } from './jumps.ts';

const SPORT = ['ohne Sportart', 'Dressur', 'Springen', 'Gelände'], HAND = { left: 'links', right: 'rechts', straight: 'gerade' };
/** Alles, was je Ritt gemerkt ist, mit Schlüssel und Name. Reihenfolge der Spalten */
export const COLUMNS: { key: string; name: string; info: MetricInfo; double: boolean }[] = [
  ...GAITS.flatMap((g) => METRICS.map((i) => ({ key: `${g}.${i.key}`, name: `${GAIT_NAME[g]}: ${i.label}`, info: i, double: i.key === 'cadence' && g !== 'canter' }))),
  ...JUMP_METRICS.map((i) => ({ key: `jump.${i.key}`, name: `Sprünge: ${i.label}`, info: i, double: false })),
  ...[...CROSS_METRICS, ...CROSS_TOTALS].map((i) => ({ key: `cross.${i.key}`, name: `Gelände: ${i.label}`, info: i, double: false })),
];

type Cell = string | number | null | undefined;
// Ein Text, der mit = + - @ beginnt, wäre in Excel eine Formel.
const cell = (v: Cell) => (v === null || v === undefined ? '' : typeof v === 'number' ? String(v).replace('.', ',') : `"${(/^[=+\-@\t]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`);
/** Semikolon, Komma und BOM: So öffnet ein deutsches Excel die Datei ohne Nachfragen. */
export const csv = (rows: Cell[][]) => `\ufeff${rows.map((r) => r.map(cell).join(';')).join('\r\n')}\r\n`;
const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
const p2 = (n: number) => String(n).padStart(2, '0'), date = (ms: number) => { const d = new Date(ms); return ms ? `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}` : ''; };

/** Ein Ritt, eine Zeile je Sekunde */
export function rideTable(a: Analysis): string {
  const at = <T,>(l: { from: number; to: number; value: T }[], t: number) => l.find((x) => t >= x.from && t < x.to)?.value, c = a.course;
  const rows: Cell[][] = [['Sekunde', 'Gangart', 'Hand', 'Sprung', ...(c ? ['Tempo (m/min)', 'Höhe (m)', 'Steigung (%)', 'Ost (m)', 'Nord (m)'] : [])]];
  for (let k = 0; k < Math.ceil(a.duration); k++) {
    const g = at(a.gaits, k + 0.5), h = at(a.hands, k + 0.5), j = a.jumps.findIndex((x) => Math.floor(x.takeoff) === k), grade = c?.grade[k];
    rows.push([k, g && GAIT_NAME[g], g && g !== 'stand' && h ? HAND[h] : '', j < 0 ? '' : j + 1, ...(c ? [c.v[k], c.z[k], grade == null ? null : round(grade * 100, 1), c.x[k], c.y[k]] : [])]);
  }
  return csv(rows);
}

/** Alle Ritte eines Pferds, eine Zeile je Ritt. Spalten ohne jeden Wert fallen weg. */
export function horseTable(rides: Ride[]): string {
  const own = [...rides].sort((a, b) => a.start - b.start), used = COLUMNS.filter((c) => own.some((r) => r.metrics?.[c.key] !== undefined));
  return csv([['Beginn', 'Sportart', 'Dauer (min)', 'Boden', 'Beispiel', 'Ergebnis', ...used.map((c) => `${c.name} (${c.info.unit === '/min' ? 'je min' : c.info.unit})`)],
    ...own.map((r) => [date(r.start), SPORT[r.sport], round(r.seconds / 60, 1), groundText(r.ground), r.example ? 'ja' : '', r.headline, ...used.map((c) => { const v = r.metrics?.[c.key]; return v === undefined ? null : round(v * c.info.scale * (c.double ? 2 : 1), c.info.digits + 1); })])]);
}

const xml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Spur mit echten Orten, ein Punkt je Sekunde. Wirft, wenn es keinen brauchbaren Punkt gibt. */
export function gpx(r: Recording, startMs: number, name: string): string {
  const t0 = r.clock[0]?.nowUs ?? 0, points: string[] = [];
  let last = -Infinity;
  for (const g of r.gnss) {
    if (g.fix < 3 || g.hAcc > 15 || g.rxUs - last < 950_000) continue;
    last = g.rxUs;
    points.push(`<trkpt lat="${g.lat.toFixed(7)}" lon="${g.lon.toFixed(7)}"><ele>${g.height.toFixed(1)}</ele>${startMs ? `<time>${new Date(startMs + (g.rxUs - t0) / 1000).toISOString()}</time>` : ''}</trkpt>`);
  }
  if (!points.length) throw new Error('Dieser Ritt hat keinen GPS-Empfang.');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Bascule" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${xml(name)}</name><trkseg>\n${points.join('\n')}\n</trkseg></trk></gpx>\n`;
}
