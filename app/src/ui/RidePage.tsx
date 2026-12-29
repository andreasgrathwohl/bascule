import { LEVEL_S, type Analysis } from 'bascule-auswertung';
import { useEffect, useMemo, useState } from 'react';
import { comparable, COMPARE, findings, GAIT_NAME, GAITS, handSums, METRICS, pattern, show, usual, type Moving } from '../analysis/insight.ts';
import { changeRide, loadAnalysis, removeRide, retry, type State } from '../data/store.ts';
import type { Ride } from '../data/types.ts';
import type { Sport } from '../sensor/protocol.ts';
import { said } from './HorsesPage.tsx';
import { Back, barHeight, clock, day, GAIT_COLOR, Segments, Sheet, time } from './parts.tsx';
import { go } from './route.ts';

const HAND = { left: 'linke Hand', right: 'rechte Hand', straight: 'gerade' };
const COLOR: Record<Moving, string> = { walk: 'var(--walk)', trot: 'var(--trot)', canter: 'var(--canter)' };

export function RidePage({ s, id }: { s: State; id: string }) {
  const ride = s.rides.find((r) => r.id === id && !r.removed), horse = s.horses.find((h) => h.id === ride?.horse);
  const [a, setA] = useState<Analysis | null>(null), [menu, setMenu] = useState(false), [missing, setMissing] = useState(false);
  const ready = ride?.state === 'ready', version = ride?.version;
  useEffect(() => { if (ready) void loadAnalysis(id).then((v) => { setA(v); setMissing(!v); }, () => setMissing(true)); }, [id, ready, version]);
  if (!ride) return <main><div className="top"><Back to="#/">Pferde</Back></div><p className="section">Diesen Ritt gibt es nicht mehr.</p></main>;
  return <main className="wide">
    <div className="top"><Back to={horse ? `#/pferd/${horse.id}` : '#/'}>{horse?.name ?? 'Pferde'}</Back>
      <span className="row mid small muted">{day(ride.start)} {time(ride.start)}<button type="button" className="link" onClick={() => setMenu(true)}>Ändern</button></span></div>
    <div className="pad" style={{ maxWidth: 560, marginTop: 8 }}><Segments label="Sportart" options={[[1, 'Dressur'], [2, 'Springen'], [3, 'Gelände']]} value={ride.sport} onPick={(v) => void changeRide(id, { sport: v as Sport })} /></div>
    <header className="pad" style={{ margin: '16px 0 22px', maxWidth: 760 }}>{ride.example && <span className="tag">Beispiel, kein echter Ritt</span>}<h1 style={{ marginTop: ride.example ? 8 : 0 }}>{said(ride, s.busy)}</h1></header>
    {!horse && <div className="notice" style={{ margin: '0 20px 20px' }}><p>Noch keinem Pferd zugeordnet, deshalb ohne Vergleich.</p><button type="button" className="link" onClick={() => setMenu(true)}>Pferd wählen</button></div>}
    {(ride.state === 'failed' || missing) && <div className="pad stack"><p>{ride.headline && ride.state === 'failed' ? ride.headline : 'Die Auswertung fehlt.'} Die Aufzeichnung liegt noch auf diesem Gerät.</p><button type="button" className="button" onClick={() => { setMissing(false); void retry(id); }}>Noch einmal auswerten</button></div>}
    {ready && a && <Report a={a} ride={ride} all={s.rides} />}
    {menu && <EditSheet ride={ride} s={s} onClose={() => setMenu(false)} />}
  </main>;
}

function EditSheet({ ride, s, onClose }: { ride: Ride; s: State; onClose: () => void }) {
  const [sure, setSure] = useState(false);
  return <Sheet title={`Ritt: ${day(ride.start)} ${time(ride.start)}`} onClose={onClose}>
    <label className="small">Pferd<select value={ride.horse ?? ''} onChange={(e) => void changeRide(ride.id, { horse: e.target.value || null })}><option value="">Keins</option>{s.horses.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
    <button type="button" className="button" onClick={onClose}>Fertig</button>
    {sure ? <><p>Aufzeichnung und Auswertung werden von diesem Gerät gelöscht. Das lässt sich nicht rückgängig machen.</p>
      <button type="button" className="button danger" onClick={() => { go(ride.horse ? `/pferd/${ride.horse}` : '/'); void removeRide(ride.id); }}>Endgültig löschen</button></>
      : <button type="button" className="button plain" onClick={() => setSure(true)}>Ritt löschen</button>}
  </Sheet>;
}

function Report({ a, ride, all }: { a: Analysis; ride: Ride; all: Ride[] }) {
  const [at, setAt] = useState(() => Math.round(a.duration / 3));
  const present = GAITS.filter((g) => a.rhythm[g]);
  const before = useMemo(() => comparable(ride, all), [ride, all]);
  const [gait, setGait] = useState<Moving>(() => findings(ride.metrics ?? {}, comparable(ride, all))[0]?.gait ?? (present.includes('trot') ? 'trot' : present[0] ?? 'trot'));
  return <div className="columns">
    <div>
      <Timeline a={a} at={at} setAt={setAt} />
      <Hands a={a} />
      {ride.sport !== 1 && <p className="section small muted">Hier steht, was alle Sportarten gemeinsam haben{a.jumps.length ? `, dazu ${a.jumps.length} erkannte ${a.jumps.length === 1 ? 'Sprung' : 'Sprünge'} im Verlauf` : ''}. Die eigene Auswertung für {ride.sport === 2 ? 'Springen' : 'Gelände'} fehlt noch.</p>}
    </div>
    {present.length > 0 && <div>
      <div className="section wide-top"><Segments label="Gangart" options={present.map((g) => [g, GAIT_NAME[g]])} value={gait} onPick={setGait} /></div>
      <Beat a={a} gait={gait} jump={setAt} />
      <Values ride={ride} gait={gait} before={before} />
    </div>}
  </div>;
}

function Timeline({ a, at, setAt }: { a: Analysis; at: number; setAt: (s: number) => void }) {
  const N = 86, W = 350, MID = 86, bars = useMemo(() => pattern(a, N, LEVEL_S), [a]);
  const hand = (t: number) => a.hands.find((h) => t >= h.from && t < h.to)?.value ?? 'straight';
  const g = a.gaits.find((x) => at >= x.from && at < x.to)?.value ?? 'stand', sum = handSums(a), w = W / N, x = (at / a.duration) * W;
  const jump = a.jumps.find((j) => Math.abs(j.takeoff - at) < 1.5);
  return <section className="paper flush" aria-label="Verlauf nach Hand" style={{ padding: '16px 20px' }}>
    <div className="row"><h2>{jump ? 'Sprung' : g === 'stand' ? 'Stehen' : `${GAIT_NAME[g]}, ${HAND[hand(at)]}`}</h2><span className="muted">{clock(at)} min</span></div>
    <p className="side" style={{ marginTop: 8 }}>linke Hand</p>
    <svg role="img" aria-label="Nach oben linke Hand, nach unten rechte Hand, gefärbt nach Gangart" width="100%" viewBox={`0 17 ${W} 140`}>
      {bars.map(([c, v], i) => {
        const side = c === 0 ? 'straight' : hand(((i + 0.5) / N) * a.duration), h = side === 'straight' ? 8 : barHeight(v) * 64;
        return <rect key={i} x={i * w} y={side === 'straight' ? MID - 4 : side === 'left' ? MID - 1 - h : MID + 1} width={w - 1} height={h} rx="1.2" style={{ fill: GAIT_COLOR[c] }} />;
      })}
      {a.jumps.map((j) => <circle key={j.takeoff} cx={(j.takeoff / a.duration) * W} cy={hand(j.takeoff) === 'right' ? 150 : 22} r="3.6" fill="var(--mark)" />)}
      <line x1={x} x2={x} y1="18" y2="156" stroke="var(--ink)" strokeWidth="2" />
    </svg>
    <p className="side">rechte Hand</p>
    <input type="range" min={0} max={Math.floor(a.duration)} value={at} onChange={(e) => setAt(+e.target.value)} aria-label="Zeitpunkt im Ritt" aria-valuetext={`${clock(at)} Minuten, ${GAIT_NAME[g]}`} />
    <div className="sums">
      <div><strong className="big">{clock(sum.left)}</strong><br /><span className="small muted">linke Hand</span></div>
      <div><strong className="big">{clock(sum.right)}</strong><br /><span className="small muted">rechte Hand</span></div>
      <div><strong className="big">{a.handChanges} ×</strong><br /><span className="small muted">gewechselt</span></div>
    </div>
    {a.missing >= 1 && <p className="small muted" style={{ marginTop: 10 }}>{Math.round(a.missing)} Sekunden ohne Daten.</p>}
  </section>;
}

function Hands({ a }: { a: Analysis }) {
  const max = Math.max(1, ...GAITS.flatMap((g) => [a.table[g].left, a.table[g].right])), straight = GAITS.reduce((s, g) => s + a.table[g].straight, 0);
  return <section className="section"><h2>Gangart und Hand</h2>
    <div className="hands small muted" style={{ minHeight: 24, marginTop: 6 }}><span>links</span><span /><span>rechts</span></div>
    {GAITS.map((g) => <div className="hands" key={g}>
      <span><strong>{clock(a.table[g].left)}</strong><i style={{ width: `${(a.table[g].left / max) * 92}px`, borderRadius: '4px 0 0 4px', background: COLOR[g] }} /></span>
      <span>{GAIT_NAME[g]}</span>
      <span><i style={{ width: `${(a.table[g].right / max) * 92}px`, borderRadius: '0 4px 4px 0', background: COLOR[g] }} /><strong>{clock(a.table[g].right)}</strong></span>
    </div>)}
    <p className="small muted" style={{ marginTop: 6 }}>Minuten und Sekunden.{straight >= 5 ? ` Dazu ${clock(straight)} auf langen Geraden, die zu keiner Hand zählen.` : ''}{a.counterCanter >= 5 ? ` Im Galopp ${clock(a.counterCanter)} auf dem anderen Fuß als die Hand (Außen- oder falscher Galopp).` : ''}</p>
  </section>;
}

function Beat({ a, gait, jump }: { a: Analysis; gait: Moving; jump: (s: number) => void }) {
  const r = a.rhythm[gait];
  const dots = useMemo(() => {
    const own = a.strides.filter((s) => s.gait === gait && s.deviation !== null), step = Math.max(1, Math.ceil(own.length / 90));
    return own.map((s, i) => ({ x: 4 + (i / Math.max(1, own.length - 1)) * 342, d: s.deviation!, keep: i % step === 0 || Math.abs(s.deviation!) > 0.06 })).filter((p) => p.keep);
  }, [a, gait]);
  if (!r) return null;
  const y = (d: number) => 46 - Math.max(-0.14, Math.min(0.14, d)) * 233;
  return <section className="section"><h2>Takt</h2>
    <p style={{ fontSize: 18, fontWeight: 600, marginTop: 8 }}>{Math.round(r.steady * 100)} von 100 {gait === 'canter' ? 'Sprüngen' : gait === 'trot' ? 'Tritten' : 'Schritten'} im Takt.</p>
    <p className="side muted" style={{ marginTop: 8 }}>zu langsam</p>
    <svg role="img" aria-label="Dauer jedes Tritts gegenüber dem eigenen Takt" width="100%" viewBox="0 8 350 76">
      <rect x="0" y={y(0.06)} width="350" height={y(-0.06) - y(0.06)} rx="4" fill="#D3DFF4" />
      {dots.map((p, i) => { const off = Math.abs(p.d) > 0.06; return <circle key={i} cx={p.x} cy={y(p.d)} r={off ? 4 : 2.6} style={{ fill: off ? 'var(--mark)' : gait === 'walk' ? 'var(--muted)' : COLOR[gait] }} />; })}
    </svg>
    <p className="side muted">zu schnell</p>
    {r.losses.length > 0 && <div className="row mid" style={{ justifyContent: 'flex-start', flexWrap: 'wrap', gap: '0 18px' }}><span>Aus dem Takt bei</span>{r.losses.slice(0, 8).map((t) => <button key={t} type="button" className="link" onClick={() => jump(Math.round(t))} aria-label={`Im Verlauf zeigen: ${clock(t)} Minuten`}>{clock(t)}</button>)}{r.losses.length > 8 && <span className="muted">und {r.losses.length - 8} weiteren Stellen</span>}</div>}
  </section>;
}

function Values({ ride, gait, before }: { ride: Ride; gait: Moving; before: Ride[] }) {
  const m = ride.metrics ?? {}, found = findings(m, before).filter((f) => f.gait === gait);
  const rows = METRICS.filter((i) => m[`${gait}.${i.key}`] !== undefined), some = rows.some((i) => usual(`${gait}.${i.key}`, before)), left = COMPARE.least - before.length;
  return <section className="section"><h2>Bewegung im {GAIT_NAME[gait]}</h2>
    <div style={{ marginTop: 4 }}>{rows.map((i) => {
      const v = m[`${gait}.${i.key}`], u = usual(`${gait}.${i.key}`, before), f = found.find((x) => x.metric.key === i.key);
      const x = u ? Math.max(6, Math.min(110, u.high > u.low ? 33 + ((v - u.low) / (u.high - u.low)) * 50 : 58)) : 0;
      return <div className="metric" key={i.key}><span style={{ lineHeight: 1.2 }}>{i.label}</span>
        {u ? <svg role="img" aria-label={`Üblich ${show(i, u.low)} bis ${show(i, u.high)}`} width="100%" height="24" viewBox="0 0 116 24"><rect x="0" y="11" width="116" height="2" fill="#C3CDDD" /><rect x="33" y="6" width="50" height="12" rx="6" fill="var(--usual)" /><circle cx={x} cy="12" r="6.5" strokeWidth="2" stroke="var(--ground)" style={{ fill: f ? 'var(--mark)' : 'var(--ink)' }} /></svg> : <span />}
        <span><strong style={f ? { color: 'var(--mark-text)' } : undefined}>{show(i, v)}</strong>{f && <small>{i[f.direction]} als üblich</small>}</span></div>;
    })}</div>
    <p className="small muted" style={{ marginTop: 10 }}>{some ? `Blaues Feld: üblicher Bereich aus den letzten ${Math.min(before.length, COMPARE.rides)} vergleichbaren Ritten.` : ride.horse && left > 0 ? `Noch ${left} ${left === 1 ? 'Ritt' : 'Ritte'} bis zum Vergleich mit dem Üblichen.` : 'Noch kein Vergleich mit dem Üblichen.'} Die Rechnung ist noch an keinem echten Pferd geprüft.</p>
  </section>;
}
