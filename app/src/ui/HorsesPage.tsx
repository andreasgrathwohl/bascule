import { useState } from 'react';
import { addHorse, renameHorse, type State } from '../data/store.ts';
import type { Ride } from '../data/types.ts';
import { Back, clock, day, NameSheet, Pattern, time } from './parts.tsx';
import { go } from './route.ts';
import { Trend } from './Trend.tsx';

export const SPORT = ['ohne Sportart', 'Dressur', 'Springen', 'Gelände'];
const newest = (rides: Ride[]) => rides.filter((r) => !r.removed && r.state !== 'loading').sort((a, b) => b.start - a.start || b.number - a.number);

export function said(r: Ride, busy: string | null): string {
  if (r.state === 'raw') return busy === r.id ? 'Wird ausgewertet …' : 'Wartet auf die Auswertung';
  if (r.state === 'failed') return 'Auswertung nicht möglich';
  return r.headline ?? '';
}

const Example = ({ r }: { r: Ride }) => (r.example ? <span className="tag">Beispiel</span> : null);

function RideCard({ r, s, title }: { r: Ride; s: State; title: string }) {
  return <a className="card" href={`#/ritt/${r.id}`}>
    <div className="row"><strong>{title}</strong><span className="small muted">{SPORT[r.sport]}, {clock(r.seconds)} min</span></div>
    <p style={{ margin: '2px 0 10px' }}>{said(r, s.busy)} <Example r={r} /></p>
    {r.pattern && <Pattern bars={r.pattern} height={48} />}
  </a>;
}

/** Kompakt für lange Listen. Betont ist nur, was vom Üblichen abweicht. */
function RideRow({ r, s }: { r: Ride; s: State }) {
  const text = said(r, s.busy), odd = text.includes('üblich');
  return <a className="ride-row" href={`#/ritt/${r.id}`}>
    <span className="row"><strong>{day(r.start)}</strong><span className="small muted">{SPORT[r.sport]}, {clock(r.seconds)} min</span></span>
    {r.pattern && <Pattern bars={r.pattern} height={24} />}
    <span className={odd ? 'small odd' : 'small muted'}>{text}</span>
  </a>;
}

export function HorsesPage({ s }: { s: State }) {
  const [adding, setAdding] = useState(false);
  const loose = newest(s.rides).filter((r) => !r.horse || !s.horses.some((h) => h.id === r.horse));
  return <main className="wide">
    <header className="section"><h1>Deine Pferde</h1></header>
    <div className="pad" style={{ margin: '18px 0 20px' }}>
      <a className="dark row mid" href="#/sensor"><span><strong style={{ fontSize: 18 }}>{s.sensor.phase === 'transfer' ? 'Ritte werden übertragen' : s.sensor.fresh.length ? `${s.sensor.fresh.length} ${s.sensor.fresh.length === 1 ? 'neuer Ritt' : 'neue Ritte'} auf dem Sensor` : 'Ritte vom Sensor holen'}</strong><br /><span className="muted">{s.sensor.phase === 'off' ? 'Verbinden, übertragen, auswerten' : s.sensor.name || 'Verbindet …'}</span></span><span aria-hidden="true" style={{ fontSize: 24 }}>›</span></a>
    </div>
    {loose.length > 0 && <section style={{ marginBottom: 24 }}><h2 className="pad" style={{ marginBottom: 10 }}>Noch ohne Pferd</h2><div className="stack list">{loose.map((r) => <RideCard key={r.id} r={r} s={s} title={`${day(r.start)} ${time(r.start)}`} />)}</div></section>}
    <div className="stack list">
      {s.horses.map((h) => {
        const last = newest(s.rides.filter((r) => r.horse === h.id))[0];
        return <a key={h.id} className="card" href={`#/pferd/${h.id}`}>
          <div className="row"><strong className="name">{h.name}</strong>{last && <span className="small muted">{day(last.start)}, {clock(last.seconds)} min</span>}</div>
          <p style={{ margin: '2px 0 10px' }}>{last ? <>{SPORT[last.sport]}: {said(last, s.busy)} <Example r={last} /></> : <span className="muted">Noch kein Ritt</span>}</p>
          {last?.pattern && <Pattern bars={last.pattern} />}
        </a>;
      })}
    </div>
    <div className="section">
      {!s.horses.length && <p style={{ marginBottom: 14 }}>Leg zuerst ein Pferd an. Jeder Ritt wird später nur mit den Ritten desselben Pferds verglichen.</p>}
      <button type="button" className={s.horses.length ? 'button plain' : 'button'} onClick={() => setAdding(true)}>Pferd anlegen</button>
    </div>
    {adding && <NameSheet title="Neues Pferd" action="Anlegen" onSave={(n) => addHorse(n)} onClose={() => setAdding(false)} />}
  </main>;
}

export function HorsePage({ s, id }: { s: State; id: string }) {
  const [renaming, setRenaming] = useState(false);
  const horse = s.horses.find((h) => h.id === id), rides = newest(s.rides.filter((r) => r.horse === id));
  if (!horse) return <main><div className="top"><Back to="#/">Pferde</Back></div><p className="section">Dieses Pferd gibt es nicht mehr.</p></main>;
  return <main className="wide">
    <div className="top"><Back to="#/">Pferde</Back><button type="button" className="link" onClick={() => setRenaming(true)}>Umbenennen</button></div>
    <header className="pad" style={{ margin: '12px 0 18px' }}><h1>{horse.name}</h1><p className="muted">{rides.length === 1 ? '1 Ritt' : `${rides.length} Ritte`} {rides.some((r) => r.example) && <span className="tag">{rides.every((r) => r.example) ? 'Beispiele, keine echten Ritte' : 'Enthält Beispielritte'}</span>}</p></header>
    <div className="columns even"><Trend rides={rides} />
    {rides.length > 0 && <section className="paper rows" aria-label="Ritte">{rides.map((r) => <RideRow key={r.id} r={r} s={s} />)}</section>}</div>
    {!rides.length && <div className="section" style={{ paddingTop: 0 }}><p style={{ marginBottom: 14 }}>Noch kein Ritt. Hol ihn vom Sensor und wähl dabei {horse.name} aus.</p><button type="button" className="button" onClick={() => go('/sensor')}>Zum Sensor</button></div>}
    {renaming && <NameSheet title="Umbenennen" initial={horse.name} action="Speichern" onSave={(n) => renameHorse(id, n)} onClose={() => setRenaming(false)} />}
  </main>;
}
