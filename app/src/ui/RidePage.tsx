import type { Analysis } from 'bascule-auswertung';
import { useEffect, useMemo, useRef, useState } from 'react';
import { comparable, COMPARE, findings, GAIT_NAME, GAITS, german, handSums, MARGIN, METRICS, show, showRange, steadyByHand, usual, type Finding, type Moving } from '../analysis/insight.ts';
import { jumpFindings, jumpRange, showJump } from '../analysis/jumps.ts';
import { changeRide, loadAnalysis, removeRide, retry, type State } from '../data/store.ts';
import type { Ride } from '../data/types.ts';
import type { Sport } from '../sensor/protocol.ts';
import { Chart } from './chart.tsx';
import { said, SPORT } from './HorsesPage.tsx';
import { Jumps, JumpValues } from './JumpReport.tsx';
import { Back, clock, day, GAIT_COLOR, Icon, Segments, Sheet, time } from './parts.tsx';
import { go } from './route.ts';
import { Timeline } from './Timeline.tsx';
import { UsualRow } from './UsualRow.tsx';

const color = (g: Moving) => GAIT_COLOR[GAITS.indexOf(g) + 1];

export function RidePage({ s, id }: { s: State; id: string }) {
  const ride = s.rides.find((r) => r.id === id && !r.removed), horse = s.horses.find((h) => h.id === ride?.horse);
  const [a, setA] = useState<Analysis | null>(null), [menu, setMenu] = useState(false), [missing, setMissing] = useState(false);
  const ready = ride?.state === 'ready', version = ride?.version;
  useEffect(() => { if (ready) void loadAnalysis(id).then((v) => { setA(v); setMissing(!v); }, () => setMissing(true)); }, [id, ready, version]);
  if (!ride) return <main><div className="top"><Back to="#/">Pferde</Back></div><h1 className="section">Diesen Ritt gibt es nicht mehr.</h1></main>;
  const lost = ride.headline === 'Die Aufzeichnung fehlt.';
  return <main className="wide">
    <div className="top"><Back to={horse ? `#/pferd/${horse.id}` : '#/'}>{horse?.name ?? 'Pferde'}</Back>
      <button type="button" className="link" onClick={() => setMenu(true)}>Ändern</button></div>
    <header className="pad ride-head">
      <p className="muted"><strong className="sport">{SPORT[ride.sport]}</strong> {day(ride.start)} {time(ride.start)}{ride.example && <span className="tag">Beispiel, kein echter Ritt</span>}</p>
      <h1>{said(ride, s.busy)}</h1>
    </header>
    {!horse && <div className="notice" style={{ margin: '0 20px 20px' }}><p>Noch keinem Pferd zugeordnet, deshalb ohne Vergleich.</p><button type="button" className="link" onClick={() => setMenu(true)}>Pferd wählen</button></div>}
    {(ride.state === 'failed' || missing) && <div className="pad stack narrow"><p>{lost ? 'Ohne Aufzeichnung lässt sich nichts auswerten. Liegt der Ritt noch auf dem Sensor, lösche ihn hier nicht, sondern hol ihn dort noch einmal.' : 'Die Aufzeichnung liegt noch auf diesem Gerät, es ist nichts verloren.'}</p><button type="button" className="button" onClick={() => { setMissing(false); void retry(id); }}>Noch einmal auswerten</button></div>}
    {ready && a && <Report key={ride.sport} a={a} ride={ride} all={s.rides} />}
    {menu && <EditSheet ride={ride} s={s} onClose={() => setMenu(false)} />}
  </main>;
}

function EditSheet({ ride, s, onClose }: { ride: Ride; s: State; onClose: () => void }) {
  const [sure, setSure] = useState(false);
  return <Sheet title={`Ritt: ${day(ride.start)} ${time(ride.start)}`} onClose={onClose}>
    <label className="small">Pferd<select value={ride.horse ?? ''} onChange={(e) => void changeRide(ride.id, { horse: e.target.value || null })}><option value="">Keins</option>{s.horses.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
    <div><p className="small" style={{ marginBottom: 4 }}>Sportart</p><Segments label="Sportart" options={[[1, 'Dressur'], [2, 'Springen'], [3, 'Gelände']]} value={ride.sport} onPick={(v) => void changeRide(ride.id, { sport: v as Sport })} />
      <p className="small muted" style={{ marginTop: 6 }}>Verglichen wird der Ritt nur mit früheren Ritten derselben Sportart.</p></div>
    <button type="button" className="button" onClick={onClose}>Fertig</button>
    {sure ? <><p>Aufzeichnung und Auswertung werden von diesem Gerät gelöscht. Das lässt sich nicht rückgängig machen.</p>
      <button type="button" className="button danger" onClick={() => { go(ride.horse ? `/pferd/${ride.horse}` : '/'); void removeRide(ride.id); }}>Endgültig löschen</button></>
      : <button type="button" className="button plain" onClick={() => setSure(true)}>Ritt löschen</button>}
  </Sheet>;
}

const smooth = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth') as ScrollBehavior;
const reveal = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: smooth(), block: 'start' });

function Report({ a, ride, all }: { a: Analysis; ride: Ride; all: Ride[] }) {
  const present = GAITS.filter((g) => a.rhythm[g]), before = useMemo(() => comparable(ride, all), [ride, all]);
  const found = useMemo(() => findings(ride.metrics ?? {}, before), [ride, before]);
  const [gait, setGait] = useState<Moving>(() => found[0]?.gait ?? (ride.sport !== 1 && present.includes('canter') ? 'canter' : present.includes('trot') ? 'trot' : present[0] ?? 'trot'));
  // Beginnt mitten im längsten Stück der Gangart, um die es geht, beim Springen am höchsten Sprung.
  const [at, setAt] = useState(() => {
    if (ride.sport === 2 && a.jumps.length) return Math.round(a.jumps.reduce((b, j) => ((j.height ?? 0) > (b.height ?? 0) ? j : b)).takeoff);
    const g = a.gaits.filter((x) => x.value === gait).sort((x, y) => y.to - y.from - (x.to - x.from))[0];
    return Math.round(g ? (g.from + g.to) / 2 : a.duration / 3);
  });
  const [pulse, setPulse] = useState(0), line = useRef<HTMLElement>(null);
  const showAt = (t: number) => { setAt(Math.round(t)); setPulse((n) => n + 1); line.current?.scrollIntoView({ behavior: smooth(), block: 'nearest' }); };
  return <>
    <Noted a={a} ride={ride} before={before} found={found} open={(g, id) => { if (g) setGait(g); requestAnimationFrame(() => reveal(id)); }} />
    <div className="columns">
      <div>
        <Timeline a={a} at={at} setAt={setAt} pulse={pulse} anchor={line} />
        {ride.sport === 2 ? <Jumps a={a} at={at} setAt={setAt} /> : <Hands a={a} />}
        {ride.sport === 3 && <p className="section small muted">Hier steht, was alle Sportarten gemeinsam haben{a.jumps.length ? `, dazu ${a.jumps.length} erkannte ${a.jumps.length === 1 ? 'Sprung' : 'Sprünge'} im Verlauf` : ''}. Die eigene Auswertung für Gelände fehlt noch.</p>}
      </div>
      <div>
        {ride.sport === 2 && <><JumpValues a={a} ride={ride} before={before} /><Hands a={a} /></>}
        {present.length > 0 && <>
          <div className="section"><Segments label="Gangart" options={present.map((g) => [g, GAIT_NAME[g]])} value={gait} onPick={setGait} /></div>
          <Beat a={a} gait={gait} jump={showAt} />
          <Values ride={ride} gait={gait} before={before} />
        </>}
      </div>
    </div>
  </>;
}

/** Was auffällt, was es heißen kann, und der Weg zur Stelle. Höchstens drei, sonst liest es niemand. */
function Noted({ a, ride, before, found, open }: { a: Analysis; ride: Ride; before: Ride[]; found: Finding[]; open: (g: Moving | null, id: string) => void }) {
  const rows: { key: string; title: string; text: string; go: () => void }[] = [];
  const jumps = ride.sport === 2 ? jumpFindings(ride.metrics ?? {}, before) : [];
  // Höhe und Flugzeit hängen am selben Hindernis: nur einmal sagen.
  for (const f of jumps.filter((x) => x.metric.key !== 'air' || !jumps.some((y) => y.metric.key === 'height')).slice(0, 2)) rows.push({ key: f.metric.key, title: `${f.metric.label} ${showJump(f.metric, f.value)}, üblich ${jumpRange(f.metric, f.usual)}`, text: f.direction === 'higher' ? f.metric.ifHigher : f.metric.ifLower, go: () => open(null, 'spruenge-werte') });
  // Mehr Auf und Ab bringt fast immer mehr Schwebe mit sich: nur einmal sagen.
  const told = found.filter((f) => f.metric.key !== 'light' || !found.some((x) => x.metric.key === 'rise' && x.gait === f.gait && x.direction === f.direction));
  for (const f of told.slice(0, ride.sport === 2 ? 1 : 2)) rows.push({ key: `${f.gait}.${f.metric.key}`, title: `${GAIT_NAME[f.gait]}, ${f.metric.label}: ${show(f.metric, f.value, f.gait)}, üblich ${showRange(f.metric, f.usual, f.gait)}`, text: f.direction === 'higher' ? f.metric.ifHigher : f.metric.ifLower, go: () => open(f.gait, 'bewegung') });
  const { left, right } = handSums(a), more = Math.max(left, right), less = Math.min(left, right), short = left < right ? 'links' : 'rechts';
  if (more > 120 && more > 1.3 * less) rows.push({ key: 'hand', title: `${short === 'links' ? 'Links' : 'Rechts'} nur ${clock(less)} von ${clock(left + right)} min`, text: `Fang nächstes Mal ${short} herum an, dann gleicht es sich über die Woche aus.`, go: () => open(null, 'haende') });
  if (!rows.length) return null;
  return <section className="noted pad" aria-label="Was auffällt">{rows.map((r) => <button type="button" key={r.key} onClick={r.go}><i aria-hidden="true" /><span><strong>{r.title}</strong><br />{r.text}</span><Icon d="M9 5l7 7-7 7" size={18} width={2.4} /></button>)}</section>;
}

function Hands({ a }: { a: Analysis }) {
  const max = Math.max(1, ...GAITS.flatMap((g) => [a.table[g].left, a.table[g].right])), straight = GAITS.reduce((s, g) => s + a.table[g].straight, 0);
  const bar = (g: Moving, side: 'left' | 'right') => <i className={side} style={{ width: `${(a.table[g][side] / max) * 100}%`, background: color(g) }} />;
  return <section className="section" id="haende"><h2>Gangart und Hand</h2>
    <div className="hands small muted" style={{ minHeight: 24, marginTop: 6 }}><span>links</span><span /><span>rechts</span></div>
    {GAITS.map((g) => <div className="hands" key={g}>
      <span><strong>{clock(a.table[g].left)}</strong><span className="track">{bar(g, 'left')}</span></span>
      <span>{GAIT_NAME[g]}</span>
      <span><span className="track">{bar(g, 'right')}</span><strong>{clock(a.table[g].right)}</strong></span>
    </div>)}
    <p className="small muted" style={{ marginTop: 6 }}>Minuten und Sekunden.{straight >= 5 ? ` Dazu ${clock(straight)} auf langen Geraden, die zu keiner Hand zählen.` : ''}{a.counterCanter >= 5 ? ` Im Galopp ${clock(a.counterCanter)} auf dem anderen Fuß als die Hand (Außen- oder falscher Galopp).` : ''}</p>
  </section>;
}

const CLIP = 0.14, LIMIT = 0.06;
function Beat({ a, gait, jump }: { a: Analysis; gait: Moving; jump: (s: number) => void }) {
  const r = a.rhythm[gait], own = useMemo(() => a.strides.filter((s) => s.gait === gait && s.deviation !== null), [a, gait]), sides = useMemo(() => steadyByHand(a, gait), [a, gait]);
  if (!r) return null;
  const y = (d: number) => 50 - Math.max(-CLIP, Math.min(CLIP, d)) * 250, name = gait === 'canter' ? 'Galoppsprüngen' : gait === 'trot' ? 'Tritten' : 'Schritten';
  return <section className="section"><h2>Takt</h2>
    <p className="lead">{Math.round(r.steady * 100)} von 100 {name} im Takt{sides.left !== null && sides.right !== null && Math.abs(sides.left - sides.right) >= 0.02 ? `, links ${german(sides.left * 100, 0)}, rechts ${german(sides.right * 100, 0)}` : sides.left !== null && sides.right !== null ? ', auf beiden Händen gleich' : ''}.</p>
    <Chart height={116} label="Abweichung jedes Tritts vom eigenen Takt über die Zeit">{(w) => {
      const x = (t: number) => 4 + (t / a.duration) * (w - 8), gap = (w - 8) / 110;
      let last = -Infinity;
      return <>
        <rect x="0" y={y(LIMIT)} width={w} height={y(-LIMIT) - y(LIMIT)} rx="4" fill="var(--usual)" stroke="var(--usual-edge)" />
        <text x="0" y="11" className="tick">langsamer</text><text x="0" y="97" className="tick">schneller</text><text x={w} y={y(LIMIT) - 5} textAnchor="end" className="tick">6 %</text>
        {own.map((s) => { const d = s.deviation!, off = Math.abs(d) > LIMIT, X = x(s.t); if (!off && X - last < gap) return null; if (!off) last = X;
          return Math.abs(d) > CLIP ? <path key={s.t} d={d > 0 ? `M${X - 5} ${y(CLIP) + 5}l5-9 5 9z` : `M${X - 5} ${y(-CLIP) - 5}l5 9 5-9z`} fill="var(--mark)" /> : <circle key={s.t} cx={X} cy={y(d)} r={off ? 4 : 2.4} style={{ fill: off ? 'var(--mark)' : 'var(--ink)' }} />; })}
        {[0, 0.5, 1].map((p) => <text key={p} x={p * w} y="113" textAnchor={p === 0 ? 'start' : p === 1 ? 'end' : 'middle'} className="tick">{clock(p * a.duration)}</text>)}
      </>;
    }}</Chart>
    {r.losses.length > 0 && <div className="losses"><span>Aus dem Takt bei</span>{r.losses.slice(0, 8).map((t) => <button key={t} type="button" onClick={() => jump(t)} aria-label={`Im Verlauf zeigen: ${clock(t)} Minuten`}>{clock(t)}</button>)}{r.losses.length > 8 && <span className="muted">und {r.losses.length - 8} weiteren Stellen</span>}</div>}
  </section>;
}

function Values({ ride, gait, before }: { ride: Ride; gait: Moving; before: Ride[] }) {
  const m = ride.metrics ?? {}, found = findings(m, before).filter((f) => f.gait === gait);
  const rows = METRICS.filter((i) => m[`${gait}.${i.key}`] !== undefined), some = rows.some((i) => usual(`${gait}.${i.key}`, before)), left = COMPARE.least - before.length;
  return <section className="section" id="bewegung"><h2>Bewegung im {GAIT_NAME[gait]}</h2>
    <p className="small muted" style={{ marginTop: 2 }}>Tippe auf einen Wert, um zu lesen, was er bedeutet.</p>
    {rows.map((i) => {
      const key = `${gait}.${i.key}`, v = m[key], u = usual(key, before), f = found.find((x) => x.metric.key === i.key);
      return <UsualRow key={i.key} info={i} text={show(i, v, gait)} value={v} usual={u} range={u ? showRange(i, u, gait).replace(/ \S+\/min$/, '') : ''} margin={MARGIN[i.key]} note={f && `${i[f.direction]} als üblich`} />;
    })}
    {ride.sport === 1 && <div className="metric quiet"><span className="what">Hinterhand<small>nicht messbar</small></span><p className="small muted">Untertritt und Last auf der Hinterhand spürt ein Sensor am Gurt nicht. Dafür bräuchte es Sensoren an den Hinterbeinen.</p></div>}
    <p className="small muted" style={{ marginTop: 10 }}>{some ? `Blaues Feld: üblicher Bereich aus den letzten ${Math.min(before.length, COMPARE.rides)} vergleichbaren Ritten.` : ride.horse && left > 0 ? `Noch ${left} ${left === 1 ? 'Ritt' : 'Ritte'} bis zum Vergleich mit dem Üblichen.` : 'Noch kein Vergleich mit dem Üblichen.'} Die Rechnung ist noch an keinem echten Pferd geprüft.</p>
  </section>;
}
