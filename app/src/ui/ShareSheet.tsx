import type { Analysis } from 'bascule-auswertung';
import { useEffect, useState } from 'react';
import { CROSS_METRICS, CROSS_TOTALS, showCross } from '../analysis/cross.ts';
import { rideTable } from '../analysis/export.ts';
import { handSums, METRICS, show } from '../analysis/insight.ts';
import { JUMP_METRICS, showJump } from '../analysis/jumps.ts';
import { shareGpx, shareRide, type State } from '../data/store.ts';
import { shareFile } from '../data/share.ts';
import type { Ride } from '../data/types.ts';
import { said, SPORT } from './HorsesPage.tsx';
import { clock, Icon, Sheet } from './parts.tsx';
import { draw, type Picture } from './picture.ts';

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const fileName = (...x: string[]) => ['Bascule', ...x.map(plain)].filter(Boolean).join('-').slice(0, 80);
export const stamp = (ms: number) => { const d = new Date(ms || Date.now()); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Festes Datum für alles, was verschickt wird: „gestern“ stimmt morgen nicht mehr. */
export const fullDate = (ms: number) => (ms ? new Date(ms).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Zeit unbekannt');

/** Die sechs Werte, die zur Sportart gehören */
function valuesOf(ride: Ride, a: Analysis): Picture['values'] {
  const m = ride.metrics ?? {}, out: Picture['values'] = [], add = (label: string, value: string | undefined) => { if (value !== undefined && out.length < 6) out.push({ label, value }); };
  const from = (area: string, list: typeof METRICS, key: string, text: (i: (typeof METRICS)[number], v: number) => string, label?: string) => { const i = list.find((x) => x.key === key)!, v = m[`${area}.${key}`]; add(label ?? i.label, v === undefined ? undefined : text(i, v)); };
  if (ride.sport === 3 && a.course) {
    from('cross', CROSS_TOTALS, 'distance', showCross); from('cross', CROSS_METRICS, 'pace', showCross); from('cross', CROSS_TOTALS, 'climb', showCross); from('cross', CROSS_METRICS, 'stride', showCross); from('cross', CROSS_TOTALS, 'canter', showCross);
    if (a.jumps.length) add('Sprünge', String(a.jumps.length));
  }
  if (ride.sport === 2 && a.jumps.length) { add('Sprünge', String(a.jumps.length)); for (const k of ['height', 'air', 'landing', 'last']) from('jump', JUMP_METRICS, k, (i, v) => showJump(i as (typeof JUMP_METRICS)[number], v)); }
  const h = handSums(a);
  add('Dauer', `${clock(a.duration)} min`);
  if (ride.sport !== 3) { add('Linke Hand', `${clock(h.left)} min`); add('Rechte Hand', `${clock(h.right)} min`); }
  from('trot', METRICS, 'rise', (i, v) => show(i, v, 'trot'), 'Vertikale Bewegung, Trab'); from('trot', METRICS, 'steady', (i, v) => show(i, v, 'trot'), 'Taktreinheit im Trab'); from('canter', METRICS, 'steady', (i, v) => show(i, v, 'canter'), 'Taktreinheit im Galopp');
  return out;
}

/** Datei übergeben, mit Rückmeldung statt stillem Scheitern */
export function useSending() {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  return { busy, error, send: async (f: () => Promise<boolean>) => { setBusy(true); setError(null); try { await f(); } catch (e) { console.warn(e); setError(e instanceof Error ? e.message : String(e)); } setBusy(false); } };
}

export function ShareSheet({ ride, a, s, onClose }: { ride: Ride; a: Analysis; s: State; onClose: () => void }) {
  const horse = s.horses.find((h) => h.id === ride.horse), name = fileName(horse?.name ?? '', SPORT[ride.sport], stamp(ride.start)), { busy, error, send } = useSending(), stop = busy || s.backup.phase !== 'idle' || s.sensor.phase === 'transfer';
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null);
  useEffect(() => {
    let url = '', gone = false;
    void draw({ over: `${SPORT[ride.sport]}, ${fullDate(ride.start)}`, name: horse?.name ?? '', title: said(ride, null), example: !!ride.example, strips: [{ bars: ride.pattern ?? [] }], course: ride.sport === 3 ? a.course : null, values: valuesOf(ride, a) })
      .then((blob) => { if (!gone) { url = URL.createObjectURL(blob); setImage({ blob, url }); } }, (e) => console.warn(e));
    return () => { gone = true; URL.revokeObjectURL(url); };
  }, [ride, a, horse]);
  const line = (title: string, text: string, f: () => Promise<boolean>) => <button type="button" className="choice" disabled={stop} onClick={() => void send(f)}><span><strong>{title}</strong><small className="muted">{text}</small></span><Icon d="M9 5l7 7-7 7" size={18} /></button>;
  return <Sheet title="Ritt teilen" onClose={onClose}>
    {error && <p className="notice" role="alert" style={{ margin: 0 }}>{error}</p>}
    <div className="send">{image ? <img src={image.url} alt="Vorschau: Bild mit den wichtigsten Werten des Ritts" /> : <span className="blank" />}
      <button type="button" className="button" disabled={stop || !image} onClick={() => void send(() => shareFile(`${name}.png`, image!.blob))}>Bild teilen</button></div>
    <div>
      {line('Tabelle', 'Jede Sekunde eine Zeile, für Excel oder Numbers', () => shareFile(`${name}.csv`, rideTable(a)))}
      {a.course && line('GPS-Spur', 'GPX-Datei. Sie verrät, wo ihr geritten seid', () => shareGpx(ride.id, name))}
      {line('Ganzer Ritt', 'Für Bascule auf einem anderen Gerät: dort unter Mehr einspielen', () => shareRide(ride.id, name))}
    </div>
    {s.sensor.phase === 'transfer' && <p className="small muted">Erst wenn die Übertragung vom Sensor fertig ist.</p>}
  </Sheet>;
}
