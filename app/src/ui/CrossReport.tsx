import type { Analysis, Course as CourseData } from 'bascule-auswertung';
import { useState, type PointerEvent } from 'react';
import { against, CROSS_METRICS, crossFindings, crossRange, km, pace, percent, perMin, showCross, TARGET, TIRING, type CrossMetric } from '../analysis/cross.ts';
import { COMPARE, GAIT_NAME, german, usual } from '../analysis/insight.ts';
import type { Ride } from '../data/types.ts';
import { byGround, GOING, sameGround } from '../analysis/ground.ts';
import { Chart } from './chart.tsx';
import { clock, Icon } from './parts.tsx';
import { UsualRow } from './UsualRow.tsx';

/** Stufen in m/min. Schneller ist dunkler und dicker, damit die Farbe nicht allein trägt. */
const STEPS: { to: number; label: string; color: string; width: number }[] = [
  { to: 150, label: 'bis 150', color: 'var(--walk)', width: 2.5 }, { to: 300, label: '300', color: 'var(--trot)', width: 3.5 }, { to: 400, label: '400', color: 'var(--pace)', width: 5 }, { to: Infinity, label: 'mehr', color: 'var(--canter)', width: 6.5 },
];
const step = (v: number) => STEPS.findIndex((s) => perMin(v) <= s.to);
const nth = (c: CourseData, t: number) => Math.max(0, Math.min(c.v.length - 1, Math.floor(t)));

export function Course({ a, c, at, setAt, pulse }: { a: Analysis; c: CourseData; at: number; setAt: (s: number) => void; pulse: number }) {
  const k = nth(c, at), v = c.v[k], g = c.grade[k], gait = a.gaits.find((x) => at >= x.from && at < x.to)?.value ?? 'stand', jump = a.jumps.findIndex((j) => Math.abs(j.takeoff - at) < 1.5);
  const slope = g === null || Math.abs(g) < 0.015 ? '' : `, ${Math.round(Math.abs(g) * 100)} % ${g > 0 ? 'bergauf' : 'bergab'}`;
  return <section className="paper flush timeline" aria-label="Strecke">
    <div className="row"><h2>{jump >= 0 ? `Sprung ${jump + 1}` : gait === 'stand' ? 'Stehen' : GAIT_NAME[gait]}{slope}</h2><strong>{v === null ? 'kein GPS' : pace(v)}</strong></div>
    <p className="small muted">nach {clock(at)} min und {km(c.distance * share(c, k))}</p>
    <Track a={a} c={c} at={at} setAt={setAt} pulse={pulse} />
    <div className="legend small"><span className="muted">m/min</span>{STEPS.map((s) => <span key={s.label}><i style={{ background: s.color, height: s.width + 1, width: 16 }} />{s.label}</span>)}</div>
    <Profile a={a} c={c} at={at} setAt={setAt} />
    {c.missing >= 3 && <p className="small muted" style={{ marginTop: 6 }}>{clock(c.missing)} min ohne GPS-Empfang. Dort fehlt die Strecke auch im Weg.</p>}
  </section>;
}

/** Anteil des Wegs bis zur Sekunde k */
function share(c: CourseData, k: number): number { let s = 0; for (let i = 0; i < k; i++) s += c.v[i] ?? 0; return s / Math.max(1, c.distance); }

/** Die Spur, Norden oben. Ohne Kartenbild: Dafür müsste der Ort des Stalls ins Netz. */
function Track({ a, c, at, setAt, pulse }: { a: Analysis; c: CourseData; at: number; setAt: (s: number) => void; pulse: number }) {
  const H = 236, known = c.x.map((x, i) => ({ x, y: c.y[i], i })).filter((p): p is { x: number; y: number; i: number } => p.x !== null && p.y !== null);
  const x0 = Math.min(...known.map((p) => p.x)), x1 = Math.max(...known.map((p) => p.x)), y0 = Math.min(...known.map((p) => p.y)), y1 = Math.max(...known.map((p) => p.y));
  return <Chart height={H} className="track-map" label={`Spur über ${km(c.distance)}, gefärbt nach Tempo, mit ${a.jumps.length} Sprüngen`}>{(w) => {
    const s = Math.min((w - 40) / Math.max(20, x1 - x0), (H - 44) / Math.max(20, y1 - y0)), X = (x: number) => w / 2 + (x - (x0 + x1) / 2) * s, Y = (y: number) => H / 2 - 4 - (y - (y0 + y1) / 2) * s;
    const place = (t: number) => { const k = nth(c, t); return known.reduce((b, p) => (Math.abs(p.i - k) < Math.abs(b.i - k) ? p : b)); };
    const pick = (e: PointerEvent<SVGRectElement>) => { const r = e.currentTarget.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top; setAt(known.reduce((b, p) => (Math.hypot(X(p.x) - px, Y(p.y) - py) < Math.hypot(X(b.x) - px, Y(b.y) - py) ? p : b)).i); };
    // Gleiche Stufe hintereinander wird ein Strich.
    const runs: { k: number; d: string }[] = [];
    known.forEach((p, i) => { const q = known[i - 1]; if (!q) return; const gap = p.i - q.i > 1, n = gap ? -1 : step(c.v[p.i] ?? 0), last = runs.at(-1); if (last && last.k === n) last.d += `L${X(p.x)} ${Y(p.y)}`; else runs.push({ k: n, d: `M${X(q.x)} ${Y(q.y)}L${X(p.x)} ${Y(p.y)}` }); });
    const bar = [20, 50, 100, 200, 500, 1000, 2000].find((m) => m * s > 44) ?? 5000, me = place(at), start = known[0];
    // Bei Sprüngen dicht nebeneinander weicht die Zahl nach außen aus.
    const cx = w / 2, cy = H / 2;
    return <>
      {runs.map((r, i) => <path key={i} d={r.d} fill="none" strokeLinecap="round" strokeLinejoin="round" style={r.k < 0 ? { stroke: 'var(--muted)', strokeWidth: 1.5, strokeDasharray: '2 5' } : { stroke: STEPS[r.k].color, strokeWidth: STEPS[r.k].width }} />)}
      <circle cx={X(start.x)} cy={Y(start.y)} r="5" fill="var(--paper)" stroke="var(--ink)" strokeWidth="2.5" />
      <text x={X(start.x)} y={Y(start.y) + (Y(start.y) > cy ? 19 : -11)} textAnchor="middle" className="tick strong halo">Start</text>
      {a.jumps.map((j, i) => { const p = place(j.takeoff), px = X(p.x), py = Y(p.y), l = Math.hypot(px - cx, py - cy) || 1; return <g key={j.takeoff}><circle cx={px} cy={py} r="5" fill="var(--mark)" stroke="var(--paper)" strokeWidth="1.5" /><text x={px + ((px - cx) / l) * 14} y={py + ((py - cy) / l) * 14 + 4} textAnchor="middle" className="tick mark halo">{i + 1}</text></g>; })}
      <g key={pulse} className={pulse ? 'pulse' : undefined}><circle cx={X(me.x)} cy={Y(me.y)} r="8.5" fill="var(--ink)" stroke="var(--paper)" strokeWidth="3" /></g>
      <path d={`M1 ${H - 12}v5h${bar * s}v-5`} fill="none" stroke="var(--muted)" strokeWidth="1.5" /><text x={bar * s + 8} y={H - 6} className="tick">{bar} m</text>
      <path d={`M${w - 9} ${H - 6}v-20m-5 6l5-6 5 6`} fill="none" stroke="var(--muted)" strokeWidth="1.5" /><text x={w - 9} y={H - 31} textAnchor="middle" className="tick">N</text>
      <rect width={w} height={H} fill="transparent" onClick={pick} style={{ cursor: 'pointer' }} />
    </>;
  }}</Chart>;
}

/** Tempo oben, Gelände darunter, beides über den Weg. */
function Profile({ a, c, at, setAt }: { a: Analysis; c: CourseData; at: number; setAt: (s: number) => void }) {
  const n = c.v.length, way: number[] = [0];
  for (const v of c.v) way.push(way.at(-1)! + (v ?? 0));
  const total = Math.max(1, way[n]), zs = c.z.filter((z): z is number => z !== null), lo = Math.min(...zs), hi = Math.max(...zs), fast = Math.max(400, ...c.v.map((v) => perMin(v ?? 0))), top = Math.ceil(fast / 100) * 100;
  const drag = (e: PointerEvent<HTMLDivElement>) => { if (e.type === 'pointermove' && !(e.buttons & 1)) return; const r = e.currentTarget.getBoundingClientRect(), d = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * total, i = way.findIndex((x) => x >= d); setAt(Math.max(0, Math.min(n - 1, i))); };
  return <div className="scrub" onPointerDown={drag} onPointerMove={drag}>
    <input type="range" min={0} max={n - 1} value={nth(c, at)} onChange={(e) => setAt(+e.target.value)} aria-label="Zeitpunkt im Ritt" aria-valuetext={`${clock(at)} Minuten, ${c.v[nth(c, at)] === null ? 'kein GPS' : pace(c.v[nth(c, at)]!)}`} />
    <Chart height={158} label={`Tempo über dem Höhenprofil, ${german(c.up, 0)} Meter bergauf, ${german(c.down, 0)} Meter bergab`}>{(w) => {
      const X = (i: number) => (way[i] / total) * w, V = (v: number) => 80 - (perMin(v) / top) * 66, Z = (z: number) => 134 - ((z - lo) / Math.max(10, hi - lo)) * 34, mx = Math.max(1, Math.min(w - 1, X(nth(c, at))));
      const line = (list: (number | null)[], Y: (v: number) => number) => { let pen = false; return list.map((v, i) => { if (v === null) { pen = false; return ''; } const s = `${pen ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`; pen = true; return s; }).join(''); };
      const filled = c.z.map((z, i) => ({ z, i })).filter((q): q is { z: number; i: number } => q.z !== null);
      return <>
        {[0, top / 2, top].map((q) => <g key={q}><line x1="0" x2={w} y1={V(q / 60)} y2={V(q / 60)} stroke="var(--line)" />{q > 0 && <text x="0" y={V(q / 60) - 3} className="tick halo">{q}</text>}</g>)}
        <path d={`M${X(filled[0].i)} 140${filled.map((q) => `L${X(q.i).toFixed(1)} ${Z(q.z).toFixed(1)}`).join('')}L${X(filled.at(-1)!.i)} 140z`} fill="var(--usual)" stroke="none" /><path d={line(c.z, Z)} fill="none" stroke="var(--usual-edge)" strokeWidth="1.5" />
        <path d={line(c.v, V)} fill="none" stroke="var(--canter)" strokeWidth="2" strokeLinejoin="round" />
        {a.jumps.map((j) => <circle key={j.takeoff} cx={X(nth(c, j.takeoff))} cy="86" r="3.6" fill="var(--mark)" />)}
        <text x={w} y="11" textAnchor="end" className="tick halo">Tempo, m/min</text><text x={w} y="137" textAnchor="end" className="tick halo">{german(c.up, 0)} m bergauf</text>
        {[0, 0.5, 1].map((q) => <text key={q} x={q * w} y="155" textAnchor={q === 0 ? 'start' : q === 1 ? 'end' : 'middle'} className="tick">{q ? km(q * total) : '0'}</text>)}
        <line x1={mx} x2={mx} y1="8" y2="140" stroke="var(--paper)" strokeWidth="6" /><line x1={mx} x2={mx} y1="8" y2="140" stroke="var(--ink)" strokeWidth="2.5" />
      </>;
    }}</Chart>
  </div>;
}

const KEEP = 'bascule.zieltempo';
export function Pace({ a, c, show }: { a: Analysis; c: CourseData; show: (t: number) => void }) {
  const [target, setTarget] = useState(() => Number(localStorage.getItem(KEEP)) || TARGET.first), set = (v: number) => { const x = Math.max(TARGET.low, Math.min(TARGET.high, v)); setTarget(x); localStorage.setItem(KEEP, String(x)); };
  const last = c.stretches.at(-1), rest = last && a.gaits.find((g) => g.value === 'walk' && g.from >= last.to - 2 && g.to - g.from >= 15);
  return <section className="section"><h2>Tempo gegen dein Ziel</h2>
    <div className="stepper" role="group" aria-label="Zieltempo"><button type="button" aria-label="Langsamer" disabled={target <= TARGET.low} onClick={() => set(target - TARGET.step)}><Icon d="M5 12h14" /></button>
      <span aria-live="polite"><strong className="big">{target}</strong> m/min<br /><small className="muted">{german((target * 60) / 1000, 0)} km/h</small></span>
      <button type="button" aria-label="Schneller" disabled={target >= TARGET.high} onClick={() => set(target + TARGET.step)}><Icon d="M5 12h14M12 5v14" /></button></div>
    {!c.stretches.length && <p>Keine Galoppstrecke über 100 m, deshalb nichts zu vergleichen.</p>}
    {c.stretches.map((s, i) => {
      const r = against(c, s, target), d = Math.round(r.diff), parts = [['slow', r.slow, 'langsamer'], ['near', r.near, 'im Ziel'], ['fast', r.fast, 'schneller']] as const;
      return <button type="button" key={s.from} className="stretch" onClick={() => show((s.from + s.to) / 2)} aria-label={`Galopp ${i + 1} auf der Strecke zeigen`}>
        <span className="row"><strong>Galopp {i + 1}: {km(s.distance)}</strong><strong>{pace(s.distance / Math.max(1, s.to - s.from - s.missing))}</strong></span>
        <span className="row small muted"><span>{clock(s.to - s.from)} min, Idealzeit {clock(r.ideal)}</span><span>{d === 0 ? 'genau im Ziel' : `${Math.abs(d)} s ${d > 0 ? 'langsamer' : 'schneller'}`}</span></span>
        <span className="shares" aria-hidden="true">{parts.map(([k, x]) => <i key={k} className={k} style={{ flexGrow: x }} />)}</span>
        <span className="small">{parts.filter(([, x]) => x >= 0.01).map(([, x, t]) => `${percent(x)} ${t}`).join(', ')}</span>
      </button>;
    })}
    <p className="small muted" style={{ marginTop: 10 }}>Im Ziel heißt: höchstens {percent(TARGET.near)} daneben. Tippe eine Strecke an, um sie auf der Spur zu sehen.</p>
    {last && rest && <p style={{ marginTop: 14 }}><strong>{rest.from - last.to < 3 ? 'Nach dem letzten Galopp ging es gleich in den Schritt.' : `${clock(rest.from - last.to)} min vom letzten Galopp bis zum Schritt.`}</strong> <span className="muted">Wie gut sich dein Pferd erholt, zeigt nur der Puls, und den misst der Sensor nicht.</span></p>}
  </section>;
}

function Rows({ keys, ride, before }: { keys: string[]; ride: Ride; before: Ride[] }) {
  const m = ride.metrics ?? {}, found = crossFindings(m, before);
  return CROSS_METRICS.filter((i: CrossMetric) => keys.includes(i.key) && m[`cross.${i.key}`] !== undefined).map((i) => { const v = m[`cross.${i.key}`], u = usual(`cross.${i.key}`, before), f = found.find((q) => q.metric.key === i.key); return <UsualRow key={i.key} info={i} text={showCross(i, v)} value={v} usual={u} range={u ? crossRange(i, u) : ''} margin={i.margin} note={f && `${i[f.direction]} als üblich`} />; });
}

const WAY = { up: 'bergauf', flat: 'eben', down: 'bergab' };
export function Canter({ a, c, ride, before }: { a: Analysis; c: CourseData; ride: Ride; before: Ride[] }) {
  const t = c.tiring, left = COMPARE.least - before.length, slopes = (['up', 'flat', 'down'] as const).filter((w) => c.slopes[w]), long = Math.max(1, ...slopes.map((w) => c.slopes[w]!.stride)), lead = (v: string) => a.leads.filter((l) => l.value === v).reduce((s, l) => s + l.to - l.from, 0);
  const grounds = byGround(a, ride.ground);
  return <section className="section"><h2>Galopp</h2>
    <Rows keys={['pace', 'stride']} ride={ride} before={before} />
    <h3 style={{ marginTop: 20 }}>Nach Steigung</h3>
    {slopes.length ? <><table className="slopes"><thead><tr><th /><th>Länge je Sprung</th><th>je min</th><th>m/min</th></tr></thead><tbody>{slopes.map((w) => { const s = c.slopes[w]!; return <tr key={w}><th scope="row">{WAY[w]}</th><td><span className="len"><i style={{ width: `${(s.stride / long) * 100}%` }} /><b>{german(s.stride, 2)} m</b></span></td><td>{german(s.perMinute, 0)}</td><td>{german(perMin(s.speed), 0)}</td></tr>; })}</tbody></table>
      <p className="small muted" style={{ marginTop: 6 }}>Bergauf und bergab ab 3 %, geschätzt aus GPS und Bewegung.</p></> : <p className="muted">Zu wenig Galopp für einen Vergleich.</p>}
    {grounds.length > 0 && <><h3 style={{ marginTop: 20 }}>Nach Boden</h3><table className="slopes"><thead><tr><th /><th>Länge je Sprung</th><th>je min</th><th>m/min</th></tr></thead><tbody>{grounds.map((r) => <tr key={r.going}><th scope="row">{GOING[r.going]}</th><td><b>{german(r.stride, 2)} m</b></td><td>{german(r.perMinute, 0)}</td><td>{german(perMin(r.speed), 0)}</td></tr>)}</tbody></table></>}
    <h3 style={{ marginTop: 20 }}>Früh gegen spät</h3>
    <p>{!t ? 'Nicht vergleichbar: Am Anfang und am Ende gab es zu wenig Galopp mit gleichem Tempo und gleicher Steigung.' : Math.abs(t.change) < TIRING ? 'Zum Ende sind die Galoppsprünge so lang wie am Anfang.' : `Zum Ende sind die Galoppsprünge ${percent(t.change)} ${t.change < 0 ? 'kürzer' : 'länger'}.`}{t && <span className="muted"> Verglichen nur bei gleichem Tempo und gleicher Steigung.</span>}</p>
    {a.leads.length > 0 && <p style={{ marginTop: 10 }}>Linksgalopp {clock(lead('left'))}, Rechtsgalopp {clock(lead('right'))} min.</p>}
    <p className="small muted" style={{ marginTop: 10 }}>{ride.horse && left > 0 ? `Noch ${left} ${left === 1 ? 'Geländeritt' : 'Geländeritte'} bis zum Vergleich mit dem Üblichen. ` : sameGround(ride, before) ? 'Verglichen nur mit Ritten auf gleichem Boden. ' : ''}Noch an keinem echten Pferd geprüft.</p>
  </section>;
}

const FEW = 8;
export function CrossJumps({ a, c, ride, before, show }: { a: Analysis; c: CourseData; ride: Ride; before: Ride[]; show: (t: number) => void }) {
  const [all, setAll] = useState(false), most = Math.max(1, ...c.jumps.map((j) => j.lost ?? 0)), some = c.jumps.some((j) => j.lost !== null);
  return <section className="section"><h2>Sprünge</h2>
    <Rows keys={['lost']} ride={ride} before={before} />
    <div className="cross-jumps small muted" aria-hidden="true"><span /><span>Höhe</span><span>Anritt</span><span>kostet Zeit</span></div>
    {a.jumps.slice(0, all ? undefined : FEW).map((j, i) => { const q = c.jumps[i]; return <button type="button" className="cross-jumps" key={j.takeoff} onClick={() => show(j.takeoff)} aria-label={`Sprung ${i + 1} auf der Strecke zeigen`}>
      <b>{i + 1}</b><span>{j.height === null ? '–' : `${german(j.height * 100, 0)} cm`}</span><span>{q.before === null ? '–' : pace(q.before)}</span><span className="len">{q.lost === null ? <small className="muted">nicht bestimmbar</small> : <><i style={{ width: `${(Math.max(0, q.lost) / most) * 55}%` }} /><b>{german(Math.max(0, q.lost), 1)} s</b></>}</span></button>; })}
    {a.jumps.length > FEW && <button type="button" className="link" onClick={() => setAll(!all)}>{all ? 'Weniger zeigen' : `Alle ${a.jumps.length} Sprünge zeigen`}</button>}
    <p className="small muted" style={{ marginTop: 10 }}>Höhe und Zeit geschätzt.{some ? ' Die Zeit zählt gegen gleichmäßiges Tempo.' : ''} In einer Folge oder kurz nach einem Übergang lässt sie sich nicht bestimmen. Auf schrägem Boden stimmt die Höhe schlechter.</p>
  </section>;
}
