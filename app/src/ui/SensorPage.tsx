import { useState } from 'react';
import { addHorse, command, connect, disconnect, isRecovered, pauseTransfer, transferAll, type State } from '../data/store.ts';
import { FAULT, type Sport } from '../sensor/protocol.ts';
import { hasPhone } from '../sensor/phone.ts';
import { PhoneSheet } from './PhoneSheet.tsx';
import { SPORT } from './HorsesPage.tsx';
import { clock, day, NameSheet, Segments, time } from './parts.tsx';

const LAST_HORSE = 'bascule.pferd', LAST_SPORT = 'bascule.sportart';
export const lastSport = () => (Number(localStorage.getItem(LAST_SPORT)) || 1) as Sport, setLastSport = (v: Sport) => localStorage.setItem(LAST_SPORT, String(v));

const FAULTS: [number, string][] = [
  [FAULT.motion, 'Der Bewegungsfühler antwortet nicht. Der Sensor kann gerade nicht aufnehmen und versucht es stündlich erneut.'],
  [FAULT.storage, 'Der Speicher antwortet nicht. Der Sensor kann nicht aufnehmen, Ritte darauf sind gerade nicht erreichbar.'],
];

export function SensorPage({ s }: { s: State }) {
  const { sensor } = s, { status, progress, fresh } = sensor;
  const [chosen, setChosen] = useState<Record<number, string>>({});
  const [adding, setAdding] = useState<number | null>(null);
  const [sport, setSport] = useState<Sport>(lastSport);
  const [working, setWorking] = useState(false), [phone, setPhone] = useState(false);
  const last = localStorage.getItem(LAST_HORSE), usual = s.horses.find((h) => h.id === last)?.id ?? (s.horses.length === 1 ? s.horses[0].id : '');
  const horseOf = (ride: number) => chosen[ride] ?? usual;
  const pick = (ride: number, horse: string) => { setChosen((c) => ({ ...c, [ride]: horse })); if (horse) localStorage.setItem(LAST_HORSE, horse); };
  const run = async (f: () => Promise<unknown>) => { setWorking(true); await f(); setWorking(false); };
  const moving = sensor.phase === 'transfer', [single, setSingle] = useState(false), [many, setMany] = useState(8);
  const newest = s.rides.filter((r) => !r.removed && r.state !== 'loading').sort((a, b) => b.start - a.start)[0];
  const chosenAll = fresh.every((r) => horseOf(r.id) === horseOf(fresh[0]?.id ?? 0)) ? horseOf(fresh[0]?.id ?? 0) : null;
  const pickAll = (horse: string) => { setChosen(Object.fromEntries(fresh.map((r) => [r.id, horse]))); if (horse) localStorage.setItem(LAST_HORSE, horse); };
  const options = <><option value="">Später zuordnen</option>{s.horses.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}<option value="+">Neues Pferd …</option></>;

  return <main className="wide sensor">
    <header className="section"><h1>Sensor</h1></header>
    {sensor.error && <p className="notice" role="alert">{sensor.error}</p>}

    {s.phone && <div className="section stack narrow"><p>Gerade nimmt das iPhone selbst auf. Danach kannst du einen Sensor verbinden.</p><a className="button" href="#/live">Zur Aufnahme</a></div>}
    {!s.phone && (sensor.phase === 'off' || sensor.phase === 'connecting') && <div className="halves"><div className="section stack">
      <p>Halte das Handy nah an den Sensor. Beim ersten Mal stecke ihn dafür ans USB-Kabel und verbinde innerhalb von zwei Minuten, danach geht es ohne.</p>
      <button type="button" className="button" disabled={sensor.phase === 'connecting'} onClick={() => void connect('known')}>{sensor.phase === 'connecting' ? 'Verbindet …' : 'Verbinden'}</button>
      {sensor.phase === 'off' && <>
        <button type="button" className="button plain" onClick={() => void connect('choose')}>Anderen Sensor wählen</button>
      </>}
      </div>
      {sensor.phase === 'off' && <div className="section stack">
        {hasPhone() && <><h2>Noch keinen Sensor?</h2><p className="muted">Bis er da ist, nimmt das iPhone selbst auf.</p><button type="button" className="button plain" onClick={() => setPhone(true)}>Mit dem iPhone aufnehmen</button></>}
        <p className="muted">{hasPhone() ? 'Oder nur ansehen: Der' : 'Noch keinen Sensor? Der'} Beispielsensor enthält je sieben oder acht künstliche Ritte in Dressur, Springen und Gelände. Sie bleiben als Beispiel gekennzeichnet.</p>
        <button type="button" className="button plain" onClick={() => void connect('example')}>Beispielsensor verbinden</button>
      </div>}
    </div>}

    {status && (sensor.phase === 'on' || moving) && <>
      {FAULTS.filter(([bit]) => status.faults & bit).map(([bit, text]) => <p key={bit} className="notice" role="alert">{text}</p>)}
      <div className="halves"><div><section className="dark" style={{ margin: '18px 20px 0' }}>
        <div className="row"><strong style={{ fontSize: 18 }} aria-live="polite">{moving && progress ? `Ritt ${progress.index + 1} von ${progress.count}` : fresh.length ? `${fresh.length} ${fresh.length === 1 ? 'neuer Ritt' : 'neue Ritte'}` : 'Alles übertragen'}</strong><span className="small muted">Akku {status.batteryPercent} %</span></div>
        <p className="muted" style={{ margin: '4px 0 14px' }} >{moving && progress ? `${Math.floor(progress.share * 100)} %. Handy in der Nähe lassen.` : `${sensor.name}, Speicher zu ${Math.round((1 - status.pagesFree / Math.max(1, status.pagesTotal)) * 100)} % belegt`}</p>
        {moving && progress && <div className="bar" style={{ marginBottom: 14 }}><i style={{ width: `${((progress.index + progress.share) / progress.count) * 100}%` }} /></div>}
         {!moving && !fresh.length && newest && <a className="button light" href={`#/ritt/${newest.id}`}>Letzten Ritt ansehen</a>}
        {moving ? <button type="button" className="button light" onClick={() => void pauseTransfer()}>Anhalten</button>
          : fresh.length > 0 && <button type="button" className="button light" onClick={() => void transferAll(Object.fromEntries(fresh.map((r) => [r.id, horseOf(r.id) || null])))}>Übertragen und auswerten</button>}
      </section>

      {!moving && <section className="section stack"><h2>Aufnahme</h2>
        {status.recording ? <><p>Läuft seit {clock(status.seconds)} min.</p><a className="button" href="#/live">Livebild ansehen</a><button type="button" className="button danger" disabled={working} onClick={() => void run(() => command('stop'))}>Aufnahme beenden</button></>
          : <><p className="muted">Startet nach etwa 14 Sekunden Bewegung von selbst. Hier stellst du die Sportart ein oder beginnst sofort. Am USB-Kabel nimmt der Sensor nicht auf.</p>
            <Segments label="Sportart" options={[[1, 'Dressur'], [2, 'Springen'], [3, 'Gelände']]} value={sport} onPick={(v) => { setSport(v); setLastSport(v); }} />
            <button type="button" className="button plain" disabled={working} onClick={() => void run(() => command('start', sport))}>Aufnahme starten</button><a className="button plain" href="#/live">Livebild ansehen</a></>}
      </section>}
      {!moving && <div className="section row mid"><span className="small muted">Firmware {status.firmware}</span><button type="button" className="link" onClick={() => void disconnect()}>Trennen</button></div>}
      </div>
      {!moving && fresh.length > 0 && <section className="section"><h2>Welches Pferd war es?</h2>
        {fresh.length > 1 && <div style={{ marginTop: 10 }}><select aria-label="Pferd für alle Ritte" value={chosenAll ?? '?'} onChange={(e) => (e.target.value === '+' ? setAdding(0) : pickAll(e.target.value))}>{chosenAll === null && <option value="?" disabled>Verschiedene</option>}{options}</select>
          <button type="button" className="link" aria-expanded={single} onClick={() => setSingle(!single)}>{single ? 'Einzelne Ritte ausblenden' : 'Einzelne Ritte anders zuordnen'}</button></div>}
        {(single || fresh.length === 1) && [...fresh].sort((a, b) => b.startUnix - a.startUnix).slice(0, many).map((r) => <div key={r.id} className="assign">
          <span><strong>{day(r.startUnix * 1000)} {time(r.startUnix * 1000)}</strong><br /><span className="small muted">{SPORT[r.sport]}, {clock(r.seconds)} min</span></span>
          <select aria-label={`Pferd für Ritt ${r.id}`} value={horseOf(r.id)} onChange={(e) => (e.target.value === '+' ? setAdding(r.id) : pick(r.id, e.target.value))}>{options}</select>
          {isRecovered(r) && <p className="small muted" style={{ marginTop: 6 }}>Der Strom fiel während der Aufnahme aus, das Ende kann fehlen.</p>}
        </div>)}
        {single && fresh.length > many && <button type="button" className="link" onClick={() => setMany(many + 8)}>Weitere zeigen ({fresh.length - many})</button>}
      </section>}
      </div>
    </>}
    {phone && <PhoneSheet s={s} onClose={() => setPhone(false)} />}
    {adding !== null && <NameSheet title="Neues Pferd" action="Anlegen" onSave={(n) => { const h = addHorse(n).id; if (adding) pick(adding, h); else pickAll(h); }} onClose={() => setAdding(null)} />}
  </main>;
}
