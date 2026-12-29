import type { Analysis, Jump } from 'bascule-auswertung';
import { Fragment, useEffect, useMemo, useRef } from 'react';
import { COMPARE, german, usual } from '../analysis/insight.ts';
import { byHand, describe, fading, jumpFindings, JUMP_METRICS, jumpRange, showJump } from '../analysis/jumps.ts';
import type { Ride } from '../data/types.ts';
import { Chart } from './chart.tsx';
import { clock } from './parts.tsx';
import { UsualRow } from './UsualRow.tsx';

const cm = (j: Jump) => (j.height === null ? '–' : german(j.height * 100, 0));
const ARC = 84;

/** Der Parcours als Bild: je Sprung ein Bogen, dazwischen die gezählten Galoppsprünge. */
export function Jumps({ a, at, setAt }: { a: Analysis; at: number; setAt: (s: number) => void }) {
  const best = useMemo(() => a.jumps.reduce((b, j, i) => ((j.height ?? 0) > (a.jumps[b].height ?? 0) ? i : b), 0), [a]);
  const near = a.jumps.findIndex((j) => Math.abs(j.takeoff - at) < 1.5), k = near < 0 ? best : near;
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => { const s = strip.current, b = s?.querySelector<HTMLElement>('[aria-pressed="true"]'); if (s && b) s.scrollTo({ left: b.offsetLeft - s.clientWidth / 2 + b.clientWidth / 2 }); }, [k]);
  if (!a.jumps.length) return <section className="section"><h2>Sprünge</h2><p style={{ marginTop: 8 }}>In diesem Ritt hat der Sensor keinen Sprung erkannt. Sehr niedrige Sprünge und Cavaletti gehen im Galopp unter.</p></section>;
  const top = Math.max(0.3, ...a.jumps.map((x) => x.height ?? 0)), long = Math.max(...a.jumps.map((x) => x.airTime));
  return <section className="section"><h2>Alle Sprünge</h2>
    <p className="small muted" style={{ marginTop: 2 }}>Höhe in cm, dazwischen die Galoppsprünge. Tippe einen Sprung an.</p>
    <div className="strip" ref={strip}>{a.jumps.map((x, i) => {
      const w = 26 + (x.airTime / long) * 34, h = x.height === null ? 10 : Math.max(6, (x.height / top) * ARC);
      return <Fragment key={x.takeoff}>
        {i > 0 && (x.stridesSinceLast === null ? <span className="gap wide" aria-hidden="true" /> : <span className="gap" aria-label={`${x.stridesSinceLast} Galoppsprünge`}><b>{x.stridesSinceLast}</b></span>)}
        <button type="button" aria-pressed={i === k} onClick={() => setAt(Math.round(x.takeoff))} aria-label={`Sprung ${i + 1}, ${cm(x)} Zentimeter, bei ${clock(x.takeoff)}`}>
          <strong>{cm(x)}</strong><svg width={w} height={h + 3} aria-hidden="true"><path d={`M2 ${h + 3}Q${w / 2} ${3 - h} ${w - 2} ${h + 3}`} strokeDasharray={x.height === null ? '4 4' : undefined} /></svg><span className="small">{i + 1}</span>
        </button>
      </Fragment>;
    })}</div>
    <Flight j={a.jumps[k]} all={a.jumps} k={k} />
  </section>;
}

function Flight({ j, all, k }: { j: Jump; all: Jump[]; k: number }) {
  const BASE = 124, total = (x: Jump) => x.approach.reduce((s, y) => s + y, 0), before = total(j), longest = Math.max(...all.map((x) => x.airTime)), top = Math.max(0.3, ...all.map((x) => x.height ?? 0));
  return <div className="paper panel" aria-live="polite">
    <div className="row"><h3>Sprung {k + 1}</h3><span className="small muted">{clock(j.takeoff)} min</span></div>
    <Chart height={146} label={`Sprung ${k + 1}: ${cm(j)} Zentimeter hoch, ${german(j.airTime, 2)} Sekunden in der Luft`}>{(W) => {
      const sx = (W - 12) / (Math.max(...all.map(total)) + longest + 0.05), sy = 104 / top, zero = W - 6 - longest * sx;
      // Quadratische Kurve: Ihr Kontrollpunkt liegt doppelt so hoch wie ihr Scheitel.
      const arc = (x: Jump) => `M${zero} ${BASE}Q${zero + (x.airTime * sx) / 2} ${BASE - 2 * (x.height ?? 0) * sy} ${zero + x.airTime * sx} ${BASE}`;
      let t = -before;
      return <>
        <line x1="0" x2={W} y1={BASE + 0.5} y2={BASE + 0.5} stroke="var(--line)" />
        {all.map((x) => x !== j && x.height !== null && <path key={x.takeoff} d={arc(x)} fill="none" stroke="var(--usual-edge)" strokeWidth="1" />)}
        {j.approach.map((d, i) => { const x0 = zero + t * sx, w = d * sx; t += d; return <g key={i}><path d={`M${x0 + 2} ${BASE}q${w / 2 - 2} -44 ${w - 4} 0z`} style={{ fill: 'var(--canter)' }} /><text x={x0 + w / 2} y={BASE + 17} textAnchor="middle" className="tick">{german(d, 2)}</text></g>; })}
        {j.height !== null && <path d={arc(j)} fill="none" stroke="var(--mark)" strokeWidth="4" strokeLinecap="round" />}
        <text x={zero + (j.airTime * sx) / 2} y={BASE + 17} textAnchor="middle" className="tick mark">{german(j.airTime, 2)} s</text>
      </>;
    }}</Chart>
    <p className="small muted">Links die letzten Galoppsprünge in Sekunden, rechts der Flug, gezeichnet aus Höhe und Flugzeit. Dünn: die anderen Sprünge.</p>
    <div className="sums" style={{ margin: '14px 0' }}>
      <div><strong className="big">{j.height === null ? '–' : `${cm(j)} cm`}</strong><br /><span className="small muted">{j.height === null ? 'Höhe nicht bestimmbar' : 'hoch, geschätzt'}</span></div>
      <div><strong className="big">{german(j.landingG, 1)} g</strong><br /><span className="small muted">Landestoß am Gurt</span></div>
      {j.width !== null && <div><strong className="big">{german(j.width, 1)} m</strong><br /><span className="small muted">weit, geschätzt</span></div>}
    </div>
    <ul className="plain">{describe(j, all).map((x) => <li key={x}>{x}</li>)}</ul>
  </div>;
}

export function JumpValues({ a, ride, before }: { a: Analysis; ride: Ride; before: Ride[] }) {
  const m = ride.metrics ?? {}, found = jumpFindings(m, before), rows = JUMP_METRICS.filter((i) => m[`jump.${i.key}`] !== undefined), some = rows.some((i) => usual(`jump.${i.key}`, before)), left = COMPARE.least - before.length, x = fading(a.jumps), sides = byHand(a);
  if (!rows.length) return null;
  const change = x ? x.last / x.first - 1 : 0;
  return <section className="section" id="spruenge-werte"><h2>Im Mittel</h2>
    <p className="small muted" style={{ marginTop: 2 }}>Mittlerer Wert aus {a.jumps.length === 1 ? 'einem Sprung' : `${a.jumps.length} Sprüngen`}. Tippe auf einen, um zu lesen, was er bedeutet.</p>
    {rows.map((i) => { const v = m[`jump.${i.key}`], u = usual(`jump.${i.key}`, before), f = found.find((q) => q.metric.key === i.key); return <UsualRow key={i.key} info={i} text={showJump(i, v)} value={v} usual={u} range={u ? jumpRange(i, u) : ''} margin={i.margin} note={f && `${i[f.direction]} als üblich`} />; })}
    <ul className="plain" style={{ marginTop: 14 }}>
      {x && <li>{Math.abs(change) < 0.2 ? 'Am Ende landete das Pferd wie am Anfang.' : `Zum Ende landete das Pferd ${change > 0 ? 'härter' : 'weicher'}: ${Math.round(Math.abs(change) * 100)} % gegenüber den ersten Sprüngen, auf gleiche Flugzeit gerechnet.`}</li>}
      {sides && <li>Landestoß linke Hand {german(sides.left.landing, 1)} g ({sides.left.n} Sprünge), rechte Hand {german(sides.right.landing, 1)} g ({sides.right.n} Sprünge).</li>}
    </ul>
    <p className="small muted" style={{ marginTop: 10 }}>{some ? `Blaues Feld: üblicher Bereich aus den letzten ${Math.min(before.length, COMPARE.rides)} Springritten.` : ride.horse && left > 0 ? `Noch ${left} ${left === 1 ? 'Springritt' : 'Springritte'} bis zum Vergleich mit dem Üblichen.` : 'Noch kein Vergleich mit dem Üblichen.'} Noch an keinem echten Pferd geprüft.</p>
  </section>;
}
