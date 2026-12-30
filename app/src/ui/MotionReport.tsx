import type { Analysis } from 'bascule-auswertung';
import { useMemo } from 'react';
import { COMPARE, findings, GAIT_NAME, GAITS, german, handSums, MARGIN, METRICS, show, showRange, steadyByHand, usual, type Moving } from '../analysis/insight.ts';
import type { Ride } from '../data/types.ts';
import { Chart } from './chart.tsx';
import { clock, GAIT_COLOR } from './parts.tsx';
import { UsualRow } from './UsualRow.tsx';

const color = (g: Moving) => GAIT_COLOR[GAITS.indexOf(g) + 1];

export function Hands({ a }: { a: Analysis }) {
  const max = Math.max(1, ...GAITS.flatMap((g) => [a.table[g].left, a.table[g].right])), straight = GAITS.reduce((s, g) => s + a.table[g].straight, 0), sum = handSums(a);
  const bar = (g: Moving, side: 'left' | 'right') => <i className={side} style={{ width: `${(a.table[g][side] / max) * 100}%`, background: color(g) }} />;
  return <section className="section"><h2>Gangart und Hand</h2>
    <p className="lead">{clock(sum.left)} links, {clock(sum.right)} rechts, {a.handChanges} × gewechselt.</p>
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
export function Beat({ a, gait, jump, rider }: { rider: boolean; a: Analysis; gait: Moving; jump: (s: number) => void }) {
  const r = a.rhythm[gait], own = useMemo(() => a.strides.filter((s) => s.gait === gait && s.deviation !== null), [a, gait]), sides = useMemo(() => steadyByHand(a, gait), [a, gait]);
  if (!r) return null;
  const y = (d: number) => 50 - Math.max(-CLIP, Math.min(CLIP, d)) * 250, name = gait === 'canter' ? 'Galoppsprüngen' : gait === 'trot' ? 'Tritten' : 'Schritten';
  return <section className="section"><h2>Takt</h2>
    <p className="lead">{Math.round(r.steady * 100)} von 100 {name} im Takt{sides.left !== null && sides.right !== null && Math.abs(sides.left - sides.right) >= 0.02 ? `, links ${german(sides.left * 100, 0)}, rechts ${german(sides.right * 100, 0)}` : sides.left !== null && sides.right !== null ? ', auf beiden Händen gleich' : ''}.</p>
    {rider && gait === 'walk' && <p className="small muted">Unsicher: Im Schritt überdecken deine eigenen Bewegungen den Takt des Pferds.</p>}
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

export function Values({ ride, gait, before }: { ride: Ride; gait: Moving; before: Ride[] }) {
  const m = ride.metrics ?? {}, found = findings(m, before).filter((f) => f.gait === gait);
  const rows = METRICS.filter((i) => m[`${gait}.${i.key}`] !== undefined), some = rows.some((i) => usual(`${gait}.${i.key}`, before)), left = COMPARE.least - before.length;
  return <section className="section"><h2>Bewegung im {GAIT_NAME[gait]}</h2>
    <p className="small muted" style={{ marginTop: 2 }}>Tippe auf einen Wert, um zu lesen, was er bedeutet.</p>
    {rows.map((i) => {
      const key = `${gait}.${i.key}`, v = m[key], u = usual(key, before), f = found.find((x) => x.metric.key === i.key);
      return <UsualRow key={i.key} info={i} text={show(i, v, gait)} value={v} usual={u} range={u ? showRange(i, u, gait).replace(/ \S+\/min$/, '') : ''} margin={MARGIN[i.key]} note={f && `${i[f.direction]} als üblich`} />;
    })}
    {ride.sport === 1 && <div className="metric quiet"><span className="what">Hinterhand<small>nicht messbar</small></span><p className="small muted">Untertritt und Last auf der Hinterhand spürt ein Sensor am Gurt nicht. Dafür bräuchte es Sensoren an den Hinterbeinen.</p></div>}
    {m[`${gait}.speed`] === undefined && <p className="small muted" style={{ marginTop: 10 }}>Tempo in m/min gibt es nur mit GPS, also draußen.</p>}
    <p className="small muted" style={{ marginTop: 10 }}>{some ? `Blaues Feld: üblicher Bereich aus den letzten ${Math.min(before.length, COMPARE.rides)} vergleichbaren Ritten.` : ride.horse && left > 0 ? `Noch ${left} ${left === 1 ? 'Ritt' : 'Ritte'} bis zum Vergleich mit dem Üblichen.` : 'Noch kein Vergleich mit dem Üblichen.'} {ride.source === 'rider' ? 'Gangart und Takt sind an einem echten Ritt abgeglichen, aber noch nicht mit Video.' : 'Die Rechnung ist noch an keinem echten Pferd geprüft.'}</p>
  </section>;
}
