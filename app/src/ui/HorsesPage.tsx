import { useEffect, useState } from 'react';
import { addHorse, renameHorse, type State } from '../data/store.ts';
import type { Ride } from '../data/types.ts';
import { Back, clock, day, NameSheet, Pattern, time } from './parts.tsx';
import { horseTable } from '../analysis/export.ts';
import { shareFile } from '../data/share.ts';
import { fileName, stamp, useSending } from './ShareSheet.tsx';
import { go, useList } from './route.ts';
import { Trend } from './Trend.tsx';
import { hasPhone } from '../sensor/phone.ts';
import { PhoneSheet } from './PhoneSheet.tsx';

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
function RideRow({ r, s, slim, on, part = '' }: { r: Ride; s: State; slim?: boolean; on?: boolean; part?: string }) {
  const text = said(r, s.busy), odd = /üblich|Zum Ende/.test(text);
  return <a className="ride-row" href={`#/ritt/${r.id}${part && `/${part}`}`} aria-current={on ? 'page' : undefined}>
    <span className="row"><strong>{day(r.start)}</strong><span className="small muted">{SPORT[r.sport]}, {clock(r.seconds)} min</span></span>
    {r.pattern && !slim && <Pattern bars={r.pattern} height={24} />}
    <span className={odd ? 'small odd' : 'small muted'}>{text}</span>
  </a>;
}

const FEW = 6;
/** Filter und Länge der Liste je Pferd: Wer aus einem Ritt zurückkommt, findet sie wieder vor. */
const listed = new Map<string, { sport: number; many: number }>();
/** Auf dem Handy erst die neuesten, der Rest auf Wunsch: Sonst scrollt man nach einem Monat endlos. */
export function RideList({ s, rides, slim, open, part }: { s: State; rides: Ride[]; slim?: boolean; open?: string; part?: string }) {
  const key = rides[0]?.horse ?? '', was = listed.get(key), [sport, setSport] = useState(was?.sport ?? 0), [many, setMany] = useState(was?.many ?? 1), sports = [...new Set(rides.map((r) => r.sport))].sort(), own = rides.filter((r) => !sport || r.sport === sport), shown = slim ? own : own.slice(0, FEW * many), from = rides.find((r) => r.id === open)?.sport;
  useEffect(() => { listed.set(key, { sport, many }); }, [key, sport, many]);
  return <>
    <div className="row mid"><h2>Ritte</h2>{sports.length > 1 && <select aria-label="Ritte nach Sportart" className="mini" value={sport} onChange={(e) => { setSport(+e.target.value); setMany(1); }}><option value={0}>Alle Sportarten</option>{sports.map((x) => <option key={x} value={x}>{SPORT[x]}</option>)}</select>}</div>
    {shown.map((r) => <RideRow key={r.id} r={r} s={s} slim={slim} on={r.id === open} part={r.sport === from ? part : ''} />)}
    {shown.length < own.length && <button type="button" className="link" onClick={() => setMany(many + 1)}>Ältere Ritte zeigen ({own.length - shown.length})</button>}
  </>;
}

/** Links auf dem großen Tablet: Pferd wählen, Ritt wählen. Bleibt stehen, während rechts der Ritt wechselt. */
export function SidePane({ s, horse, ride, part }: { s: State; horse: string; ride?: string; part?: string }) {
  const [adding, setAdding] = useState(false), loose = newest(s.rides).filter((r) => !s.horses.some((h) => h.id === r.horse)), rides = horse === LOOSE ? loose : newest(s.rides.filter((r) => r.horse === horse));
  return <aside className="pane" aria-label="Pferd und Ritte">
    <select aria-label="Pferd" className="who" value={horse} onChange={(e) => (e.target.value === '+' ? setAdding(true) : go(`/pferd/${e.target.value}`))}>{s.horses.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}{(loose.length > 0 || horse === LOOSE) && <option value={LOOSE}>Noch ohne Pferd ({loose.length})</option>}<option value="+">Neues Pferd …</option></select>
    {horse !== LOOSE && <a className="overview" href={`#/pferd/${horse}`} aria-current={ride ? undefined : 'page'}>Entwicklung</a>}
    {rides.length ? <RideList key={horse} s={s} rides={rides} slim open={ride} part={part} /> : <p className="muted">Noch kein Ritt.</p>}
    {adding && <NameSheet title="Neues Pferd" action="Anlegen" onSave={(n) => go(`/pferd/${addHorse(n).id}`)} onClose={() => setAdding(false)} />}
  </aside>;
}
/** Steht in der Adresse für Ritte, die keinem Pferd zugeordnet sind */
export const LOOSE = '-';
/** Das Pferd, das zuletzt geritten wurde */
export const latest = (s: State) => newest(s.rides).find((r) => s.horses.some((h) => h.id === r.horse))?.horse ?? s.horses[0]?.id;

export function HorsesPage({ s }: { s: State }) {
  const [adding, setAdding] = useState(false), [phone, setPhone] = useState(false);
  const loose = newest(s.rides).filter((r) => !r.horse || !s.horses.some((h) => h.id === r.horse));
  return <main className="wide">
    <header className="section"><h1>Deine Pferde</h1></header>
    <div className="pad" style={{ margin: '18px 0 20px' }}>
      {s.phone ? <a className="dark row mid" href="#/live"><span><strong style={{ fontSize: 18 }}>Aufnahme läuft</strong><br /><span className="muted">Mit dem iPhone, seit {time(s.phone.since)}</span></span><span aria-hidden="true" style={{ fontSize: 24 }}>›</span></a>
      : <a className="dark row mid" href="#/sensor"><span><strong style={{ fontSize: 18 }}>{s.sensor.phase === 'transfer' ? 'Ritte werden übertragen' : s.sensor.fresh.length ? `${s.sensor.fresh.length} ${s.sensor.fresh.length === 1 ? 'neuer Ritt' : 'neue Ritte'} auf dem Sensor` : 'Ritte vom Sensor holen'}</strong><br /><span className="muted">{s.sensor.phase === 'off' ? 'Verbinden, übertragen, auswerten' : s.sensor.name || 'Verbindet …'}</span></span><span aria-hidden="true" style={{ fontSize: 24 }}>›</span></a>}
      {!s.phone && s.sensor.phase === 'off' && hasPhone() && <button type="button" className="button plain" style={{ marginTop: 10 }} onClick={() => setPhone(true)}>Mit dem iPhone aufnehmen</button>}
    </div>
    {phone && <PhoneSheet s={s} onClose={() => setPhone(false)} />}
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
  const [renaming, setRenaming] = useState(false), { busy, error, send } = useSending();
  const list = useList();
  const horse = s.horses.find((h) => h.id === id), rides = newest(s.rides.filter((r) => r.horse === id));
  if (id === LOOSE) return <main className="wide"><h1 className="section">Noch ohne Pferd</h1><p className="section">Öffne links einen Ritt und tippe auf „Pferd wählen“. Danach wird er mit den anderen Ritten dieses Pferds verglichen.</p></main>;
  if (!horse) return <main><div className="top"><Back to="#/">Pferde</Back></div><p className="section">Dieses Pferd gibt es nicht mehr.</p></main>;
  return <main className="wide">
    <header className="ride-head"><div className="top"><Back to="#/">Pferde</Back><span className="end acts">{rides.some((r) => r.state === 'ready') && <button type="button" className="link" disabled={busy || s.backup.phase !== 'idle' || s.sensor.phase === 'transfer'} onClick={() => void send(() => shareFile(`${fileName(horse.name, 'Ritte', stamp(Date.now()))}.csv`, horseTable(rides.filter((r) => r.state === 'ready'))))}>Tabelle teilen</button>}<button type="button" className="link" onClick={() => setRenaming(true)}>Umbenennen</button></span></div>
      {error && <p className="notice" role="alert">{error}</p>}
      <h1 className="pad">{horse.name}</h1><p className="muted pad">{rides.length === 1 ? '1 Ritt' : `${rides.length} Ritte`} {rides.some((r) => r.example) && <span className="tag">{rides.every((r) => r.example) ? 'Beispiele, keine echten Ritte' : 'Enthält Beispielritte'}</span>}</p></header>
    <Trend horse={horse} rides={rides} />
    {rides.length > 0 && !list && <section className="paper rows" aria-label="Ritte"><RideList s={s} rides={rides} /></section>}
    {!rides.length && <div className="section" style={{ paddingTop: 0 }}><p style={{ marginBottom: 14 }}>Noch kein Ritt. Hol ihn vom Sensor und wähl dabei {horse.name} aus.</p><button type="button" className="button" onClick={() => go('/sensor')}>Zum Sensor</button></div>}
    {renaming && <NameSheet title="Umbenennen" initial={horse.name} action="Speichern" onSave={(n) => renameHorse(id, n)} onClose={() => setRenaming(false)} />}
  </main>;
}
