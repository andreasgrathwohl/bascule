import type { Analysis, Jump } from 'bascule-auswertung';
import { useEffect, useMemo, useRef } from 'react';
import { COMPARE, german, show, usual } from '../analysis/insight.ts';
import { describe, fading, jumpFindings, JUMP_METRICS } from '../analysis/jumps.ts';
import type { Ride } from '../data/types.ts';
import { clock, UsualRow } from './parts.tsx';

const cm = (j: Jump) => (j.height === null ? '–' : german(j.height * 100, 0));

export function Jumps({ a, at, setAt }: { a: Analysis; at: number; setAt: (s: number) => void }) {
  const best = useMemo(() => a.jumps.reduce((b, j, i) => ((j.height ?? 0) > (a.jumps[b].height ?? 0) ? i : b), 0), [a]);
  const near = a.jumps.findIndex((j) => Math.abs(j.takeoff - at) < 1.5), k = near < 0 ? best : near;
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => { const s = strip.current, b = s?.children[k] as HTMLElement | undefined; if (s && b) s.scrollTo({ left: b.offsetLeft - s.clientWidth / 2 + b.clientWidth / 2 }); }, [k]);
  if (!a.jumps.length) return <section className="section"><h2>Sprünge</h2><p style={{ marginTop: 8 }}>In diesem Ritt hat der Sensor keinen Sprung erkannt. Sehr niedrige Sprünge und Cavaletti gehen im Galopp unter.</p></section>;
  const j = a.jumps[k], top = Math.max(0.3, ...a.jumps.map((x) => x.height ?? 0));
  return <section className="section"><h2>Alle Sprünge</h2>
    <p className="small muted" style={{ marginTop: 2 }}>Höhe in cm, der Reihe nach. Tippe einen an.</p>
    <div className="strip" ref={strip}>{a.jumps.map((x, i) => <button key={x.takeoff} type="button" aria-pressed={i === k} onClick={() => setAt(Math.round(x.takeoff))} aria-label={`Sprung ${i + 1}, ${cm(x)} Zentimeter, bei ${clock(x.takeoff)}`}>
      <span className="num">{cm(x)}</span><i style={{ height: `${Math.max(4, ((x.height ?? 0) / top) * 84)}px` }} /><span className="small">{i + 1}</span>
    </button>)}</div>
    <Flight j={j} all={a.jumps} k={k} />
  </section>;
}

function Flight({ j, all, k }: { j: Jump; all: Jump[]; k: number }) {
  const W = 350, BASE = 124, before = j.approach.reduce((s, x) => s + x, 0), longest = Math.max(...all.map((x) => x.airTime)), top = Math.max(0.3, ...all.map((x) => x.height ?? 0));
  const sx = (W - 8) / (Math.max(...all.map((x) => x.approach.reduce((s, y) => s + y, 0))) + longest + 0.35), sy = 96 / top, zero = W - 4 - (longest + 0.35) * sx;
  // Quadratische Kurve: Ihr Kontrollpunkt liegt doppelt so hoch wie ihr Scheitel.
  const arc = (x: Jump) => `M${zero} ${BASE}Q${zero + (x.airTime * sx) / 2} ${BASE - 2 * (x.height ?? 0) * sy} ${zero + x.airTime * sx} ${BASE}`;
  let t = -before;
  return <div className="paper panel" aria-live="polite">
    <div className="row"><h3>Sprung {k + 1}</h3><span className="small muted">{clock(j.takeoff)} min</span></div>
    <svg role="img" aria-label={`Sprung ${k + 1}: ${cm(j)} Zentimeter hoch, ${german(j.airTime, 2)} Sekunden in der Luft`} width="100%" viewBox={`0 8 ${W} 142`}>
      <line x1="0" x2={W} y1={BASE + 0.5} y2={BASE + 0.5} stroke="var(--line)" />
      {all.map((x) => x !== j && x.height !== null && <path key={x.takeoff} d={arc(x)} fill="none" stroke="var(--usual)" strokeWidth="1.5" />)}
      {j.approach.map((d, i) => { const x0 = zero + t * sx, w = d * sx; t += d; return <g key={i}><path d={`M${x0 + 2} ${BASE}q${w / 2 - 2} -28 ${w - 4} 0z`} style={{ fill: 'var(--canter)' }} /><text x={x0 + w / 2} y={BASE + 17} textAnchor="middle" className="tick">{german(d, 2)}</text></g>; })}
      {j.height !== null && <path d={arc(j)} fill="none" stroke="var(--mark)" strokeWidth="4" strokeLinecap="round" />}
      <text x={zero + (j.airTime * sx) / 2} y={BASE + 17} textAnchor="middle" className="tick mark">{german(j.airTime, 2)} s</text>
    </svg>
    <p className="small muted">Links die letzten Galoppsprünge in Sekunden, rechts der Flug. Hell: die anderen Sprünge.</p>
    <div className="sums" style={{ margin: '14px 0' }}>
      <div><strong className="big">{cm(j)} cm</strong><br /><span className="small muted">hoch</span></div>
      <div><strong className="big">{german(j.landingG, 1)} g</strong><br /><span className="small muted">Landestoß</span></div>
      {j.width !== null && <div><strong className="big">{german(j.width, 1)} m</strong><br /><span className="small muted">weit</span></div>}
    </div>
    <ul className="plain">{describe(j, all).map((x) => <li key={x}>{x}</li>)}</ul>
  </div>;
}

export function JumpValues({ a, ride, before }: { a: Analysis; ride: Ride; before: Ride[] }) {
  const m = ride.metrics ?? {}, found = jumpFindings(m, before), rows = JUMP_METRICS.filter((i) => m[`jump.${i.key}`] !== undefined), some = rows.some((i) => usual(`jump.${i.key}`, before)), left = COMPARE.least - before.length, x = fading(a.jumps);
  if (!rows.length) return null;
  const change = x ? x.last / x.first - 1 : 0;
  return <section className="section"><h2>Alle zusammen</h2>
    <p className="small muted" style={{ marginTop: 2 }}>Mittlerer Wert aus {a.jumps.length === 1 ? 'einem Sprung' : `${a.jumps.length} Sprüngen`}</p>
    {rows.map((i) => { const v = m[`jump.${i.key}`], f = found.find((q) => q.metric.key === i.key); return <UsualRow key={i.key} label={i.label} text={i.key === 'last' ? `${v > 0 ? '+' : v < 0 ? '−' : ''}${german(Math.abs(v * 100), 0)} %` : show(i, v)} value={v} usual={usual(`jump.${i.key}`, before)} range={(q) => show(i, q)} note={f && `${i[f.direction]} als üblich`} />; })}
    {x && <p style={{ marginTop: 14 }}>{Math.abs(change) < 0.2 ? 'Am Ende landete das Pferd wie am Anfang.' : `Zum Ende landete das Pferd ${change > 0 ? 'härter' : 'weicher'}: ${Math.round(Math.abs(change) * 100)} % gegenüber den ersten Sprüngen, auf gleiche Flugzeit gerechnet.`}</p>}
    <p className="small muted" style={{ marginTop: 10 }}>{some ? `Blaues Feld: üblicher Bereich aus den letzten ${Math.min(before.length, COMPARE.rides)} Springritten.` : ride.horse && left > 0 ? `Noch ${left} ${left === 1 ? 'Springritt' : 'Springritte'} bis zum Vergleich mit dem Üblichen.` : 'Noch kein Vergleich mit dem Üblichen.'} Die Höhe ist der Weg des Sensors am Gurt über dem Galopp, nicht die Höhe des Hindernisses. Noch an keinem echten Pferd geprüft.</p>
  </section>;
}
