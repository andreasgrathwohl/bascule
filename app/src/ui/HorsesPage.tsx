import { useEffect, useState } from 'react';
import { addHorse, archiveRides, assignRides, removeHorse, removeRides, renameHorse, type State } from '../data/store.ts';
import type { Horse, Ride } from '../data/types.ts';
import { Back, clock, day, NameSheet, Pattern, Sheet, time } from './parts.tsx';
import { horseTable } from '../analysis/export.ts';
import { shareFile } from '../data/share.ts';
import { fileName, stamp, useSending } from './ShareSheet.tsx';
import { go, useList } from './route.ts';
import { Trend } from './Trend.tsx';
import { hasPhone } from '../sensor/phone.ts';
import { PhoneSheet } from './PhoneSheet.tsx';

export const SPORT = ['ohne Sportart', 'Dressur', 'Springen', 'Gelände'];
/** Neueste zuerst, samt Archiv */
const everyRide = (rides: Ride[]) => rides.filter((r) => !r.removed && r.state !== 'loading').sort((a, b) => b.start - a.start || b.number - a.number);
const newest = (rides: Ride[]) => everyRide(rides).filter((r) => !r.archived);
const ownerless = (s: State) => everyRide(s.rides).filter((r) => !s.horses.some((h) => h.id === r.horse));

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

/** Kompakt für lange Listen. Betont ist nur, was vom Üblichen abweicht. picked: beim Auswählen, ob angekreuzt */
function RideRow({ r, s, slim, on, part = '', picked, onPick }: { r: Ride; s: State; slim?: boolean; on?: boolean; part?: string; picked?: boolean; onPick?: () => void }) {
  const text = said(r, s.busy), odd = /üblich|Zum Ende/.test(text), inside = <>
    <span className="row"><strong>{day(r.start)}</strong><span className="small muted">{SPORT[r.sport]}, {clock(r.seconds)} min</span></span>
    {r.pattern && !slim && !onPick && <Pattern bars={r.pattern} height={24} />}
    <span className={odd ? 'small odd' : 'small muted'}>{text}</span></>;
  if (onPick) return <label className="ride-row picking"><input type="checkbox" checked={picked} onChange={onPick} /><span>{inside}</span></label>;
  return <a className="ride-row" href={`#/ritt/${r.id}${part && `/${part}`}`} aria-current={on ? 'page' : undefined}>{inside}</a>;
}

const FEW = 6, ARCHIVE = -1;
/** Filter und Länge der Liste je Pferd: Wer aus einem Ritt zurückkommt, findet sie wieder vor. */
const listed = new Map<string, { sport: number; many: number }>();
/** Auf dem Handy erst die neuesten, der Rest auf Wunsch: Sonst scrollt man nach einem Monat endlos. rides mit Archiv. */
export function RideList({ s, rides: all, slim, open, part }: { s: State; rides: Ride[]; slim?: boolean; open?: string; part?: string }) {
  const key = all[0]?.horse ?? '', was = listed.get(key), [sport, setSport] = useState(was?.sport ?? 0), [many, setMany] = useState(was?.many ?? 1), [picked, setPicked] = useState<Set<string> | null>(null);
  const stored = all.filter((r) => r.archived), rides = all.filter((r) => !r.archived), sports = [...new Set(rides.map((r) => r.sport))].sort(), show = sport === ARCHIVE ? (stored.length ? ARCHIVE : 0) : sports.includes(sport as Ride['sport']) ? sport : 0;
  const own = show === ARCHIVE ? stored : rides.filter((r) => !show || r.sport === show), shown = slim ? own : own.slice(0, FEW * many), from = all.find((r) => r.id === open)?.sport, chosen = own.filter((r) => picked?.has(r.id)).map((r) => r.id);
  useEffect(() => { listed.set(key, { sport, many }); }, [key, sport, many]);
  const filter = sports.length > 1 || stored.length > 0;
  const pick = (id: string) => { const n = new Set(picked); if (!n.delete(id)) n.add(id); setPicked(n); };
  return <>
    <div className="row mid list-head"><h2 className={slim && filter && !picked ? 'hidden' : undefined}>{picked ? `${chosen.length} ausgewählt` : show === ARCHIVE ? 'Archiv' : 'Ritte'}</h2>
      {filter && !picked && <select aria-label="Ritte nach Sportart" className="mini" value={show} onChange={(e) => { setSport(+e.target.value); setMany(1); }}><option value={0}>Alle Ritte</option>{sports.length > 1 && sports.map((x) => <option key={x} value={x}>{SPORT[x]}</option>)}{stored.length > 0 && <option value={ARCHIVE}>Archiv ({stored.length})</option>}</select>}
      {own.length > 0 && !picked && <button type="button" className="link" onClick={() => setPicked(new Set())}>Auswählen</button>}
      {picked && <><button type="button" className="link" onClick={() => setPicked(new Set(chosen.length === own.length ? [] : own.map((r) => r.id)))}>{chosen.length === own.length ? 'Keine' : `Alle ${own.length}`}</button><button type="button" className="link" onClick={() => setPicked(null)}>Fertig</button></>}</div>
    {shown.map((r) => <RideRow key={r.id} r={r} s={s} slim={slim} on={r.id === open} part={r.sport === from ? part : ''} {...(picked ? { picked: picked.has(r.id), onPick: () => pick(r.id) } : {})} />)}
    {!own.length && stored.length > 0 && <p className="muted" style={{ marginTop: 14 }}>Alle Ritte sind im Archiv.</p>}
    {shown.length < own.length && <button type="button" className="link" onClick={() => setMany(many + 1)}>Ältere Ritte zeigen ({own.length - shown.length})</button>}
    {picked && <PickBar s={s} ids={chosen} archive={show === ARCHIVE} onDone={() => setPicked(null)} />}
  </>;
}
const count = (n: number) => (n === 1 ? '1 Ritt' : `${n} Ritte`);
/** Auf dem Handy anstelle der Hauptbereiche, solange ausgewählt wird; auf dem Tablet unten in der Liste */
function PickBar({ s, ids, archive, onDone }: { s: State; ids: string[]; archive: boolean; onDone: () => void }) {
  const [ask, setAsk] = useState<'' | 'horse' | 'remove'>(''), none = !ids.length, close = () => setAsk('');
  return <div className="pick-bar" role="group" aria-label="Ausgewählte Ritte">
    <button type="button" className="link" disabled={none} onClick={() => { void archiveRides(ids, !archive); onDone(); }}>{archive ? 'Zurückholen' : 'Archivieren'}</button>
    <button type="button" className="link" disabled={none || !s.horses.length} onClick={() => setAsk('horse')}>Zuordnen</button>
    <button type="button" className="link risky" disabled={none} onClick={() => setAsk('remove')}>Löschen</button>
    {ask === 'horse' && <Sheet title={`${count(ids.length)} zuordnen`} onClose={close}><div className="choices">{s.horses.map((h) => <button key={h.id} type="button" className="button plain" onClick={() => { void assignRides(ids, h.id); onDone(); }}>{h.name}</button>)}</div></Sheet>}
    {ask === 'remove' && <Sheet title={`${count(ids.length)} löschen?`} onClose={close}><p>{lostWords(s)}</p><button type="button" className="button danger" onClick={() => { void removeRides(ids); onDone(); }}>Endgültig löschen</button><button type="button" className="button plain" onClick={close}>Behalten</button></Sheet>}
  </div>;
}
const lostWords = (s: State) => `Aufzeichnung und Auswertung werden ${s.account ? 'auf dem Server und auf allen deinen Geräten' : 'von diesem Gerät'} gelöscht. Das lässt sich nicht rückgängig machen.${s.account ? '' : ' Nur eine Sicherung hilft dann noch.'}`;

function HorseSheet({ s, horse, onClose }: { s: State; horse: Horse; onClose: () => void }) {
  const [name, setName] = useState(horse.name), [sure, setSure] = useState(false), n = everyRide(s.rides.filter((r) => r.horse === horse.id)).length;
  const remove = (rides: boolean) => { go('/'); void removeHorse(horse.id, rides); };
  return <Sheet title={horse.name} onClose={onClose}>
    {!sure ? <form className="stack" style={{ padding: 0 }} onSubmit={(e) => { e.preventDefault(); if (name.trim()) { renameHorse(horse.id, name); onClose(); } }}>
      <label className="small">Name<input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="off" required /></label>
      <button className="button">Speichern</button>
      <button type="button" className="button plain" onClick={() => setSure(true)}>Pferd löschen</button>
    </form> : <>
      <p>{horse.name} und die Ereignisse werden {s.account ? 'auf allen deinen Geräten ' : ''}gelöscht.{n > 0 && ` Was soll mit ${n === 1 ? 'dem Ritt' : `den ${n} Ritten`} geschehen?`}</p>
      {n > 0 && <button type="button" className="button danger" onClick={() => remove(true)}>{count(n)} mitlöschen</button>}
      <button type="button" className={n ? 'button plain' : 'button danger'} onClick={() => remove(false)}>{n ? `${count(n)} ohne Pferd behalten` : 'Endgültig löschen'}</button>
      <button type="button" className="link" onClick={() => setSure(false)}>Abbrechen</button>
      {n > 0 && <p className="small muted">Mitgelöschte Ritte lassen sich nicht zurückholen.</p>}</>}
  </Sheet>;
}

/** Links auf dem großen Tablet: Pferd wählen, Ritt wählen. Bleibt stehen, während rechts der Ritt wechselt. */
export function SidePane({ s, horse, ride, part }: { s: State; horse: string; ride?: string; part?: string }) {
  const [adding, setAdding] = useState(false), loose = ownerless(s), rides = horse === LOOSE ? loose : everyRide(s.rides.filter((r) => r.horse === horse));
  return <aside className="pane" aria-label="Pferd und Ritte">
    <select aria-label="Pferd" className="who" value={horse} onChange={(e) => (e.target.value === '+' ? setAdding(true) : go(`/pferd/${e.target.value}`))}>{s.horses.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}{(loose.length > 0 || horse === LOOSE) && <option value={LOOSE}>Ohne Pferd ({loose.length})</option>}<option value="+">Neues Pferd …</option></select>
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
  const every = ownerless(s), loose = every.filter((r) => !r.archived);
  return <main className="wide">
    <header className="section"><h1>Deine Pferde</h1></header>
    <div className="pad" style={{ margin: '18px 0 20px' }}>
      {s.phone ? <a className="dark row mid" href="#/live"><span><strong style={{ fontSize: 18 }}>Aufnahme läuft</strong><br /><span className="muted">Mit dem iPhone, seit {time(s.phone.since)}</span></span><span aria-hidden="true" style={{ fontSize: 24 }}>›</span></a>
      : <a className="dark row mid" href="#/sensor"><span><strong style={{ fontSize: 18 }}>{s.sensor.phase === 'transfer' ? 'Ritte werden übertragen' : s.sensor.fresh.length ? `${s.sensor.fresh.length} ${s.sensor.fresh.length === 1 ? 'neuer Ritt' : 'neue Ritte'} auf dem Sensor` : 'Ritte vom Sensor holen'}</strong><br /><span className="muted">{s.sensor.phase === 'off' ? 'Verbinden, übertragen, auswerten' : s.sensor.name || 'Verbindet …'}</span></span><span aria-hidden="true" style={{ fontSize: 24 }}>›</span></a>}
      {!s.phone && s.sensor.phase === 'off' && hasPhone() && <button type="button" className="button plain" style={{ marginTop: 10 }} onClick={() => setPhone(true)}>Mit dem iPhone aufnehmen</button>}
    </div>
    {phone && <PhoneSheet s={s} onClose={() => setPhone(false)} />}
    {loose.length > 0 && <section style={{ marginBottom: 24 }}><h2 className="pad" style={{ marginBottom: 10 }}>Noch ohne Pferd</h2><div className="stack list">{loose.length === 1 ? <RideCard r={loose[0]} s={s} title={`${day(loose[0].start)} ${time(loose[0].start)}`} /> : <a className="card row mid" href={`#/pferd/${LOOSE}`}><span><strong>{loose.length} Ritte</strong><br /><span className="small muted">Einem Pferd zuordnen oder aufräumen</span></span><span aria-hidden="true" style={{ fontSize: 24 }}>›</span></a>}</div></section>}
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
  const horse = s.horses.find((h) => h.id === id), every = everyRide(s.rides.filter((r) => r.horse === id)), rides = every.filter((r) => !r.archived);
  if (id === LOOSE) { const loose = ownerless(s); return <main className="wide"><div className="top"><Back to="#/">Pferde</Back></div><h1 className="pad">Noch ohne Pferd</h1><p className="section" style={{ paddingTop: 8, paddingBottom: 16 }}>{loose.length ? `Tippe ${list ? 'links ' : ''}auf „Auswählen“, um Ritte einem Pferd zuzuordnen. Danach werden sie mit dessen anderen Ritten verglichen.` : 'Alle Ritte sind einem Pferd zugeordnet.'}</p>{!list && loose.length > 0 && <section className="paper rows" aria-label="Ritte"><RideList s={s} rides={loose} /></section>}</main>; }
  if (!horse) return <main><div className="top"><Back to="#/">Pferde</Back></div><p className="section">Dieses Pferd gibt es nicht mehr.</p></main>;
  return <main className="wide">
    <header className="ride-head"><div className="top"><Back to="#/">Pferde</Back><span className="end acts">{rides.some((r) => r.state === 'ready') && <button type="button" className="link" disabled={busy || s.backup.phase !== 'idle' || s.sensor.phase === 'transfer'} onClick={() => void send(() => shareFile(`${fileName(horse.name, 'Ritte', stamp(Date.now()))}.csv`, horseTable(rides.filter((r) => r.state === 'ready'))))}>Tabelle teilen</button>}<button type="button" className="link" onClick={() => setRenaming(true)}>Verwalten</button></span></div>
      {error && <p className="notice" role="alert">{error}</p>}
      <h1 className="pad">{horse.name}</h1><p className="muted pad">{count(rides.length)}{every.length > rides.length && `, ${every.length - rides.length} im Archiv`} {rides.some((r) => r.example) && <span className="tag">{rides.every((r) => r.example) ? 'Beispiele, keine echten Ritte' : 'Enthält Beispielritte'}</span>}</p></header>
    <Trend horse={horse} rides={every} />
    {every.length > 0 && !list && <section className="paper rows" aria-label="Ritte"><RideList s={s} rides={every} /></section>}
    {!every.length && <div className="section" style={{ paddingTop: 0 }}><p style={{ marginBottom: 14 }}>Noch kein Ritt. Hol ihn vom Sensor und wähl dabei {horse.name} aus.</p><button type="button" className="button" onClick={() => go('/sensor')}>Zum Sensor</button></div>}
    {renaming && <HorseSheet s={s} horse={horse} onClose={() => setRenaming(false)} />}
  </main>;
}
