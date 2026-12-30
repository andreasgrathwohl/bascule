import { phone as feed, type ServerState } from '../sensor/phone.ts';
import { useEffect, useState } from 'react';
import type { LiveView } from 'bascule-auswertung/live';
import { command, connect, leaveLive, rejoin, startLive, stopPhone, type State } from '../data/store.ts';
import type { Sport } from '../sensor/protocol.ts';
import { Back, clock, Icon, Segments, Sheet } from './parts.tsx';
import { useAwake } from './awake.ts';
import { paceText } from './TrainingPage.tsx';
import { lastSport, setLastSport } from './SensorPage.tsx';

const NAME = { stand: 'Halt', walk: 'Schritt', trot: 'Trab', canter: 'Galopp' }, BEAT = { walk: 'Schritte', trot: 'Tritte', canter: 'Galoppsprünge' }, MOVING = ['walk', 'trot', 'canter'] as const;
const german = (n: number, d: number) => n.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const sum = (v: LiveView, side: 'left' | 'right') => MOVING.reduce((s, g) => s + v.table[g][side], 0);

/** Aus einigen Metern lesbar: Die Farbe ist die Gangart, groß steht nur, was sich gerade ändert. */
export function LivePage({ s }: { s: State }) {
  const { live, sensor, phone } = s, on = sensor.phase === 'on', recording = !!phone || !!sensor.status?.recording, speed = phone ? phone.speed : sensor.status?.speed ?? null;
  const [short, setShort] = useState(false), [server, setServer] = useState<ServerState | null>(null), id = phone?.id;
  useEffect(() => { if (!id) return; const look = () => void feed.server({}).then(setServer, () => {}); look(); const t = setInterval(look, 5000); return () => clearInterval(t); }, [id]);
  const [sport, setSport] = useState<Sport>(lastSport), [ending, setEnding] = useState(false), [working, setWorking] = useState(false);
  useEffect(() => { if (on) void startLive(); }, [on]);
  useEffect(() => () => leaveLive(), []);
  useEffect(() => { if (!live?.lost) return; const t = setInterval(() => void rejoin(), 8000); return () => clearInterval(t); }, [live?.lost]);
  useAwake();
  const run = async (f: () => Promise<unknown>) => { setWorking(true); await f(); setWorking(false); };

  if (!live) return <main className="wide"><header className="top"><Back to="#/sensor">Sensor</Back></header>
    <div className="section stack"><h1>Live</h1>
      {short && <p className="notice" role="status" style={{ margin: 0 }}>Die Aufnahme war kürzer als zehn Sekunden und wurde verworfen.</p>}
      {sensor.error && <p className="notice" role="alert" style={{ margin: 0 }}>{sensor.error}</p>}
      <p>{sensor.phase === 'transfer' ? 'Gerade werden Ritte übertragen. Danach geht das Livebild wieder.' : 'Zeigt Gangart, Hand und Sprünge, während geritten wird. Das Handy muss dafür in Funkweite bleiben, der Sensor nimmt auch ohne Handy auf.'}</p>
      {sensor.phase !== 'transfer' && <button type="button" className="button" disabled={sensor.phase !== 'off'} onClick={() => void connect('known')}>{sensor.phase === 'off' ? 'Verbinden' : 'Verbindet …'}</button>}
    </div></main>;

  const v = live.view, gait = live.lost ? null : v.gait, hand = live.lost ? null : v.hand, last = v.jumps.at(-1), recent = !!last && v.seconds - last.t < 8;
  const word = live.lost ? 'Keine Verbindung' : gait ? NAME[gait] : v.seconds < 5 ? 'Einen Moment …' : 'Kein Signal';
  return <main className="live" data-gait={gait ?? 'none'}>
    <section className="now">
      <header className="row mid"><Back to="#/sensor">Sensor</Back><span className="rec">{recording ? <><i />{phone ? `iPhone ${clock((Date.now() - phone.since) / 1000)}` : `Aufnahme ${clock(sensor.status!.seconds)}`}</> : 'Keine Aufnahme'}{live.example && ' (Beispiel)'}</span></header>
      <div className="gait-now">
        <h1 aria-live="polite" className={gait ? '' : 'calm'}>{word}</h1>
        <p className="hand-now">{live.lost ? 'Der Sensor nimmt weiter auf. Sobald er in der Nähe ist, geht es hier weiter.'
          : hand === 'left' ? <><Icon d="M20 19v-5a5 5 0 0 0-5-5H4M9 4L4 9l5 5" size={44} width={2.6} />linke Hand</>
          : hand === 'right' ? <><Icon d="M4 19v-5a5 5 0 0 1 5-5h11M15 4l5 5-5 5" size={44} width={2.6} />rechte Hand</> : hand === 'straight' ? 'geradeaus' : ' '}</p>
        <p className="beat">{v.perMinute && gait && gait !== 'stand' ? `${Math.round(v.perMinute)} ${BEAT[gait]} je Minute` : '\u00a0'}{!live.lost && speed !== null ? `, ${paceText(speed)} m/min` : ''}</p>
      </div>
    </section>
    <section className="tally">
      <Segments label="Ansicht" options={[[1, 'Dressur'], [2, 'Springen'], [3, 'Gelände']]} value={sport} onPick={(x) => { setSport(x); setLastSport(x); }} />
      {sport === 1 || phone?.source === 'rider' ? <Balance v={v} /> : <Jumps v={v} recent={recent} />}
      {sport !== 2 && <table className="times"><thead><tr><th scope="col">Zeit</th>{sport === 1 && <><th scope="col">links</th><th scope="col">rechts</th></>}<th scope="col">gesamt</th></tr></thead><tbody>
        {MOVING.map((g) => <tr key={g} aria-current={g === gait || undefined}><th scope="row">{NAME[g]}</th>{sport === 1 && <><td>{clock(v.table[g].left)}</td><td>{clock(v.table[g].right)}</td></>}<td>{clock(v.table[g].left + v.table[g].right + v.table[g].straight)}</td></tr>)}
      </tbody></table>}
      {sensor.error && <p className="small" role="alert">{sensor.error}</p>}
      <p className="small muted">Mitgezählt seit {clock(v.seconds)} min{v.missing >= 5 ? `, davon ${clock(v.missing)} ${phone ? 'bei gesperrtem Bildschirm' : 'ohne Funk'}` : ''}. Genauer wird es nach dem Ritt.{phone && !phone.place && ' Ohne Standort fehlen Tempo und Strecke, und die Aufnahme pausiert bei gesperrtem Bildschirm. Erlauben kannst du ihn in den iPhone-Einstellungen unter Bascule.'}{phone?.place && !phone.precise && ' Ohne „Genauer Standort“ fehlen Tempo und Strecke.'}</p>
      {phone && server?.address && <p className="small muted">{server.state === 'ok' ? 'Wird an deinen Server übertragen.' : server.state === 'error' ? `${server.reason} Die Aufnahme läuft weiter und wird nachgereicht.` : 'Verbindet mit deinem Server …'}</p>}
      {(on || phone) && (recording ? <button type="button" className="button danger" disabled={working} onClick={() => setEnding(true)}>Aufnahme beenden</button>
        : <button type="button" className="button" disabled={working} onClick={() => void run(async () => { await command('start', sport); await startLive(true); })}>Aufnahme starten</button>)}
    </section>
    {ending && <Sheet title="Aufnahme beenden?" onClose={() => setEnding(false)}>
      <p>{phone ? 'Der Ritt wird danach gleich ausgewertet.' : 'Der Ritt liegt danach auf dem Sensor und kann übertragen werden.'}</p>
      <button type="button" className="button danger" onClick={() => { setEnding(false); void run(async () => { if (phone) { const id = await stopPhone(); if (id) location.hash = `/ritt/${id}`; else setShort(true); return; } await command('stop'); location.hash = '/sensor'; }); }}>Beenden</button>
      <button type="button" className="button plain" onClick={() => setEnding(false)}>Weiter aufnehmen</button>
    </Sheet>}
  </main>;
}

function Balance({ v }: { v: LiveView }) {
  const l = sum(v, 'left'), r = sum(v, 'right'), all = l + r, off = Math.abs(l - r);
  return <div>
    <div className="row"><span><span className="big">{clock(l)}</span> links</span><span>rechts <span className="big">{clock(r)}</span></span></div>
    <div className="balance"><i style={{ flexGrow: all ? l : 1 }} /><i style={{ flexGrow: all ? r : 1 }} /></div>
    <p>{all < 60 ? 'Zeit je Hand' : off < 30 ? 'Beide Hände etwa gleich lang' : `${clock(off)} mehr ${l > r ? 'links' : 'rechts'}`}, {v.handChanges} × gewechselt</p>
  </div>;
}

function Jumps({ v, recent }: { v: LiveView; recent: boolean }) {
  const last = v.jumps.at(-1);
  return <div className={recent ? 'jumped' : ''}>
    <p className="row"><span><span className="huge">{v.jumps.length}</span> {v.jumps.length === 1 ? 'Sprung' : 'Sprünge'}</span>{last && last.height !== null && <span>zuletzt etwa <span className="big">{german(last.height, 1)} m</span></span>}</p>
    <p className="muted">{last ? 'Höhe, um die sich der Rumpf hebt, nicht die des Hindernisses.' : 'Ein Sprung erscheint gut eine Sekunde nach der Landung.'}</p>
  </div>;
}
