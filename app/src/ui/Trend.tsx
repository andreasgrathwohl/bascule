import { useMemo, useState } from 'react';
import { comparable, GAIT_NAME, METRICS, show, usual, type MetricInfo, type Moving } from '../analysis/insight.ts';
import { CROSS_METRICS, CROSS_TOTALS, showCross } from '../analysis/cross.ts';
import { JUMP_METRICS, showJump, type JumpMetric } from '../analysis/jumps.ts';
import { eventName, sinceEvent } from '../analysis/events.ts';
import type { Horse, HorseEvent, Ride } from '../data/types.ts';
import { Chart } from './chart.tsx';
import { EventSheet } from './EventSheet.tsx';
import { SPORT } from './HorsesPage.tsx';
import { day, Segments } from './parts.tsx';
import { go, useTwo } from './route.ts';

interface Choice { key: string; group: string; info: MetricInfo; text: (v: number) => string }
const CHOICES: Choice[] = [
  ...[...CROSS_METRICS, ...CROSS_TOTALS].map((i) => ({ key: `cross.${i.key}`, group: 'Gelände', info: i, text: (v: number) => showCross(i, v) })),
  ...JUMP_METRICS.map((i: JumpMetric) => ({ key: `jump.${i.key}`, group: 'Sprünge', info: i, text: (v: number) => showJump(i, v) })),
  ...(['trot', 'canter', 'walk'] as Moving[]).flatMap((g) => METRICS.map((i) => ({ key: `${g}.${i.key}`, group: GAIT_NAME[g], info: i, text: (v: number) => show(i, v, g) }))),
];

/** Auf dem Tablet stehen diese Werte gleich nebeneinander, auf dem Handy wählt man einen. */
const FIRST: Record<number, string[]> = {
  1: ['trot.rise', 'trot.steady', 'trot.symmetry', 'canter.rise', 'canter.steady', 'walk.cadence'],
  2: ['jump.landing', 'jump.height', 'jump.air', 'jump.last', 'canter.steady', 'canter.rise'],
  3: ['cross.stride', 'cross.pace', 'cross.canter', 'cross.distance', 'cross.lost', 'cross.climb'],
};

/** Werte über die letzten zwölf Ritte einer Sportart. */
export function Trend({ horse, rides }: { horse: Horse; rides: Ride[] }) {
  // iPhone und Sensor messen verschieden: je Sportart nur, womit zuletzt geritten wurde.
  const all = rides.filter((r) => r.state === 'ready' && r.start > 0), ready = all.filter((r) => r.source === all.find((x) => x.sport === r.sport)!.source), events = horse.events ?? [], [adding, setAdding] = useState(false), sports = ([1, 2, 3] as const).filter((x) => ready.filter((r) => r.sport === x).length >= 3), two = useTwo();
  const [picked, setPicked] = useState<Record<number, string>>({}), [sport, setSport] = useState<number>(() => ready.find((r) => sports.some((x) => x === r.sport))?.sport ?? 1);
  const now = sports.find((x) => x === sport) ?? sports[0];
  const own = useMemo(() => ready.filter((r) => r.sport === now).slice(0, 12).reverse(), [rides, now]);
  if (!now) return null;
  const options = CHOICES.filter((c) => own.filter((r) => r.metrics?.[c.key] !== undefined).length >= 3), groups = [...new Set(options.map((o) => o.group))];
  const c = options.find((o) => o.key === (picked[now] ?? FIRST[now][0])) ?? options[0], grid = [...FIRST[now].map((k) => options.find((o) => o.key === k)), ...options].filter((o, i, l): o is Choice => !!o && l.indexOf(o) === i).slice(0, 6);
  if (!c) return null;
  return <section className="trend" aria-label="Entwicklung">
    <div className="row mid"><h2>Entwicklung{sports.length === 1 && <span className="small muted"> {SPORT[now]}</span>}</h2><button type="button" className="link" onClick={() => setAdding(true)}>Ereignis eintragen</button></div>
    {sports.length > 1 && <Segments label="Sportart" options={sports.map((x) => [x as number, SPORT[x]])} value={now as number} onPick={setSport} />}
    {two ? <div className="trends">{grid.map((o) => <div className="paper panel" key={o.key}><h3>{o.group === 'Gelände' || o.group === 'Sprünge' ? o.info.label : `${o.group}: ${o.info.label}`}</h3><Line c={o} own={own} rides={rides} events={events} height={104} /></div>)}</div>
      : <div className="paper panel"><select aria-label="Wert" value={c.key} onChange={(e) => setPicked({ ...picked, [now]: e.target.value })}>{groups.map((g) => <optgroup key={g} label={g}>{options.filter((o) => o.group === g).map((o) => <option key={o.key} value={o.key}>{g}: {o.info.label}</option>)}</optgroup>)}</select><Line c={c} own={own} rides={rides} events={events} height={140} /></div>}
    <p className="small muted">Blaues Feld: üblich. Tippe auf einen Punkt für den Ritt.</p>
    {adding && <EventSheet horse={horse} onClose={() => setAdding(false)} />}
  </section>;
}

function Line({ c, own, rides, events, height }: { c: Choice; own: Ride[]; rides: Ride[]; events: HorseEvent[]; height: number }) {
  const points = own.filter((r) => r.metrics?.[c.key] !== undefined).map((r) => ({ r, v: r.metrics![c.key] })), last = points.at(-1)!, u = usual(c.key, comparable(last.r, rides));
  const all = [...points.map((p) => p.v), ...(u ? [u.low, u.high] : [])], lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo || Math.abs(hi) || 1) * 0.15, base = height - 32, [from, to] = u ? [u.low, u.high].map((v) => c.text(v).replace(/ \S+\/min$/, '')) : ['', ''];
  const since = sinceEvent(points.map((p) => ({ start: p.r.start, v: p.v })), events), marks = events.flatMap((e) => { const i = points.findIndex((p) => p.r.start >= e.day); return i > 0 ? [{ e, i: i - 0.5 }] : []; }), named = marks.filter((m, k) => marks[k + 1]?.i !== m.i);
  return <>
    <Chart height={height} label={`${c.info.label}: zuletzt ${c.text(last.v)}`}>{(w) => {
      const x = (i: number) => 10 + (i / Math.max(1, points.length - 1)) * (w - 20), y = (v: number) => base - ((v - lo + pad) / (hi - lo + 2 * pad)) * (base - 14), slot = w / points.length;
      return <>
        {u && <rect x="0" y={y(u.high) - 2} width={w} height={y(u.low) - y(u.high) + 4} rx="4" fill="var(--usual)" stroke="var(--usual-edge)" />}
        {named.map(({ e, i }) => <g key={e.id}><line x1={x(i)} x2={x(i)} y1={14} y2={base} stroke="var(--muted)" strokeWidth="1.5" strokeDasharray="3 4" /><text x={x(i)} y={10} textAnchor={x(i) < 50 ? 'start' : x(i) > w - 50 ? 'end' : 'middle'} className="tick">{eventName(e).slice(0, 14)}</text></g>)}
        <path d={points.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p.v)}`).join('')} fill="none" stroke="var(--trot)" strokeWidth="2.5" strokeLinejoin="round" />
        {points.map((p, i) => <circle key={p.r.id} cx={x(i)} cy={y(p.v)} r={i === points.length - 1 ? 7 : 4.5} style={{ fill: 'var(--ink)' }} stroke="var(--paper)" strokeWidth="2" />)}
        {points.map((p, i) => <rect key={p.r.id} x={Math.min(w - slot, Math.max(0, x(i) - slot / 2))} width={slot} height={height - 18} fill="transparent" style={{ cursor: 'pointer' }} onClick={() => go(`/ritt/${p.r.id}`)} />)}
        <text x="0" y={height - 8} className="tick">{day(points[0].r.start)}</text><text x={w} y={height - 8} textAnchor="end" className="tick">{day(last.r.start)}</text>
      </>;
    }}</Chart>
    <div className="row mid"><strong className="big">{c.text(last.v)}</strong><span className="small muted">{u ? `üblich ${from === to ? to : `${from.replace(/ .*$/, '')} bis ${to}`}` : 'Üblich ab sieben Ritten'}</span></div>
    {since && <p className="small">Seit {eventName(since.event)}: {c.text(since.after)}, davor {c.text(since.before)}</p>}
  </>;
}
