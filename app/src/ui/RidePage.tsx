import type { Analysis } from 'bascule-auswertung';
import { useEffect, useState } from 'react';
import { archiveRides, changeRide, loadAnalysis, removeRides, retry, type State } from '../data/store.ts';
import type { Ride } from '../data/types.ts';
import type { Sport } from '../sensor/protocol.ts';
import { LOOSE, said, SPORT } from './HorsesPage.tsx';
import { groundText } from '../analysis/ground.ts';
import { GroundSheet } from './GroundSheet.tsx';
import { Back, day, Segments, Sheet, time } from './parts.tsx';
import { partners } from './ComparePage.tsx';
import { Report } from './Report.tsx';
import { ShareSheet } from './ShareSheet.tsx';
import { go, swap } from './route.ts';

export function RidePage({ s, id, part }: { s: State; id: string; part: string }) {
  const ride = s.rides.find((r) => r.id === id && !r.removed), horse = s.horses.find((h) => h.id === ride?.horse);
  const [a, setA] = useState<Analysis | null>(null), [menu, setMenu] = useState(false), [missing, setMissing] = useState(false), [ground, setGround] = useState(false), [share, setShare] = useState(false);
  const ready = ride?.state === 'ready', version = ride?.version;
  useEffect(() => { if (ready) void loadAnalysis(id).then((v) => { setA(v); setMissing(!v); }, () => setMissing(true)); }, [id, ready, version]);
  if (!ride) return <main><div className="top"><Back to="#/">Pferde</Back></div><h1 className="section">Diesen Ritt gibt es nicht mehr.</h1></main>;
  const rider = s.account && s.account.members.length > 1 && s.account.members.find((m) => m.id === ride.rider)?.name;
  const lost = ride.headline === 'Die Aufzeichnung fehlt.';
  return <main className="wide">
    <header className="ride-head">
      <div className="top"><Back to={`#/pferd/${horse?.id ?? LOOSE}`}>{horse?.name ?? 'Ohne Pferd'}</Back>
        <p className="muted"><strong className="sport">{SPORT[ride.sport]}</strong> {day(ride.start)} {time(ride.start)}{rider && `, ${rider}`}</p>
        {ride.archived && <span className="tag">Archiv</span>}
        {ride.example && <span className="tag beside">Beispiel, kein echter Ritt</span>}
        <button type="button" className="link" onClick={() => setMenu(true)}>Ändern</button></div>
      <h1 className="pad">{said(ride, s.busy)}</h1>
      {ready && <div className="pad acts"><button type="button" className="link" onClick={() => setGround(true)}>{groundText(ride.ground) ? `Boden: ${groundText(ride.ground)}` : 'Boden eintragen'}</button>{partners(ride, s.rides).length > 0 && <a className="link" href={`#/vergleich/${ride.id}`}>Vergleichen</a>}{a && <button type="button" className="link" onClick={() => setShare(true)}>Teilen</button>}{ride.example && <span className="tag below">Beispiel</span>}</div>}
      {ride.source && <p className="pad small muted">{ride.source === 'rider' ? 'Mit dem iPhone am Reiter aufgenommen, deshalb ohne Sprünge und vertikale Bewegung.' : 'Mit dem iPhone am Sattel aufgenommen, gröber als mit dem Sensor.'}</p>}
    </header>
    {!horse && <div className="notice" style={{ margin: '0 20px 20px' }}><p>Noch keinem Pferd zugeordnet, deshalb ohne Vergleich.</p><button type="button" className="link" onClick={() => setMenu(true)}>Pferd wählen</button></div>}
    {(ride.state === 'failed' || missing) && <div className="pad stack narrow"><p>{lost ? 'Ohne Aufzeichnung lässt sich nichts auswerten. Liegt der Ritt noch auf dem Sensor, lösche ihn hier nicht, sondern hol ihn dort noch einmal.' : 'Die Aufzeichnung liegt noch auf diesem Gerät, es ist nichts verloren.'}</p><button type="button" className="button" onClick={() => { setMissing(false); void retry(id); }}>Noch einmal auswerten</button></div>}
    {ready && a && <Report key={ride.sport} a={a} ride={ride} all={s.rides} part={part} trainings={s.trainings} />}
    {ground && <GroundSheet ride={ride} a={a} onClose={() => setGround(false)} />}
    {share && a && <ShareSheet ride={ride} a={a} s={s} onClose={() => setShare(false)} />}
    {menu && <EditSheet ride={ride} s={s} onClose={() => setMenu(false)} />}
  </main>;
}

function EditSheet({ ride, s, onClose }: { ride: Ride; s: State; onClose: () => void }) {
  const [sure, setSure] = useState(false);
  return <Sheet title={`Ritt: ${day(ride.start)} ${time(ride.start)}`} onClose={onClose}>
    <label className="small">Pferd<select value={ride.horse ?? ''} onChange={(e) => void changeRide(ride.id, { horse: e.target.value || null })}><option value="">Keins</option>{s.horses.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
    {s.account && s.account.members.length > 1 && !ride.example && <label className="small">Geritten von<select value={ride.rider ?? ''} onChange={(e) => void changeRide(ride.id, { rider: e.target.value })}>{!s.account.members.some((m) => m.id === ride.rider) && <option value={ride.rider ?? ''}>Unbekannt</option>}{s.account.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
    <div><p className="small" style={{ marginBottom: 4 }}>Sportart</p><Segments label="Sportart" options={[[1, 'Dressur'], [2, 'Springen'], [3, 'Gelände']]} value={ride.sport} onPick={(v) => { swap(`/ritt/${ride.id}`); void changeRide(ride.id, { sport: v as Sport }); }} />
      <p className="small muted" style={{ marginTop: 6 }}>Verglichen wird der Ritt nur mit früheren Ritten derselben Sportart.</p></div>
    <button type="button" className="button" onClick={onClose}>Fertig</button>
    {sure ? <><p>Aufzeichnung und Auswertung werden {s.account && !ride.example ? 'auf dem Server und auf allen Geräten im Stall' : 'von diesem Gerät'} gelöscht. Das lässt sich nicht rückgängig machen.</p>
      <button type="button" className="button danger" onClick={() => { go(ride.horse ? `/pferd/${ride.horse}` : '/'); void removeRides([ride.id]); }}>Endgültig löschen</button></>
      : <div className="pair-buttons"><button type="button" className="button plain" onClick={() => { void archiveRides([ride.id], !ride.archived); onClose(); }}>{ride.archived ? 'Aus dem Archiv holen' : 'Archivieren'}</button><button type="button" className="button plain" onClick={() => setSure(true)}>Ritt löschen</button></div>}
  </Sheet>;
}

