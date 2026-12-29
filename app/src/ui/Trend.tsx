import { useMemo, useState } from 'react';
import { comparable, GAIT_NAME, METRICS, show, usual, type MetricInfo, type Moving } from '../analysis/insight.ts';
import { JUMP_METRICS, showJump, type JumpMetric } from '../analysis/jumps.ts';
import type { Ride } from '../data/types.ts';
import { Chart } from './chart.tsx';
import { SPORT } from './HorsesPage.tsx';
import { day } from './parts.tsx';
import { go } from './route.ts';

interface Choice { key: string; group: string; info: MetricInfo; text: (v: number) => string }
const CHOICES: Choice[] = [
  ...JUMP_METRICS.map((i: JumpMetric) => ({ key: `jump.${i.key}`, group: 'Sprünge', info: i, text: (v: number) => showJump(i, v) })),
  ...(['trot', 'canter', 'walk'] as Moving[]).flatMap((g) => METRICS.map((i) => ({ key: `${g}.${i.key}`, group: GAIT_NAME[g], info: i, text: (v: number) => show(i, v, g) }))),
];

/** Ein Wert über die letzten zwölf Ritte einer Sportart. */
export function Trend({ rides }: { rides: Ride[] }) {
  const ready = rides.filter((r) => r.state === 'ready' && r.start > 0), sports = [1, 2, 3].filter((x) => ready.filter((r) => r.sport === x).length >= 3);
  const [picked, setPicked] = useState<Record<number, string>>({}), [sport, setSport] = useState(() => ready.find((r) => sports.includes(r.sport))?.sport ?? 1);
  const now = sports.includes(sport) ? sport : sports[0];
  const own = useMemo(() => ready.filter((r) => r.sport === now).slice(0, 12).reverse(), [rides, now]);
  if (!sports.length) return null;
  const options = CHOICES.filter((c) => own.filter((r) => r.metrics?.[c.key] !== undefined).length >= 3), want = picked[now] ?? (now === 2 ? 'jump.landing' : 'trot.rise');
  const c = options.find((o) => o.key === want) ?? options[0];
  if (!c) return null;
  const points = own.filter((r) => r.metrics?.[c.key] !== undefined).map((r) => ({ r, v: r.metrics![c.key] })), last = points.at(-1)!, u = usual(c.key, comparable(last.r, rides));
  const all = [...points.map((p) => p.v), ...(u ? [u.low, u.high] : [])], lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo || Math.abs(hi) || 1) * 0.15;
  const groups = [...new Set(options.map((o) => o.group))];
  return <section className="paper trend" aria-label="Entwicklung">
    <div className="row mid"><h2>Entwicklung</h2>{sports.length > 1 ? <select aria-label="Sportart" className="mini" value={now} onChange={(e) => setSport(+e.target.value as Ride['sport'])}>{sports.map((x) => <option key={x} value={x}>{SPORT[x]}</option>)}</select> : <span className="small muted">{SPORT[now]}</span>}</div>
    <select aria-label="Wert" value={c.key} onChange={(e) => setPicked({ ...picked, [now]: e.target.value })} style={{ margin: '10px 0 4px' }}>{groups.map((g) => <optgroup key={g} label={g}>{options.filter((o) => o.group === g).map((o) => <option key={o.key} value={o.key}>{g}: {o.info.label}</option>)}</optgroup>)}</select>
    <Chart height={150} label={`${c.info.label}: zuletzt ${c.text(last.v)}`}>{(w) => {
      const x = (i: number) => 10 + (i / Math.max(1, points.length - 1)) * (w - 20), y = (v: number) => 118 - ((v - lo + pad) / (hi - lo + 2 * pad)) * 104;
      return <>
        {u && <rect x="0" y={y(u.high) - 2} width={w} height={y(u.low) - y(u.high) + 4} rx="4" fill="var(--usual)" stroke="var(--usual-edge)" />}
        <path d={points.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p.v)}`).join('')} fill="none" stroke="var(--trot)" strokeWidth="2.5" strokeLinejoin="round" />
        {points.map((p, i) => <circle key={p.r.id} cx={x(i)} cy={y(p.v)} r={i === points.length - 1 ? 7 : 4.5} style={{ fill: 'var(--ink)', cursor: 'pointer' }} stroke="var(--paper)" strokeWidth="2" onClick={() => go(`/ritt/${p.r.id}`)} />)}
        <text x="0" y="142" className="tick">{day(points[0].r.start)}</text><text x={w} y="142" textAnchor="end" className="tick">{day(last.r.start)}</text>
      </>;
    }}</Chart>
    <div className="row mid" style={{ marginTop: 6 }}><span><strong className="big">{c.text(last.v)}</strong> <span className="small muted">zuletzt</span></span><span className="small muted">{u ? `üblich ${c.text(u.low).replace(/ .*$/, '')} bis ${c.text(u.high)}` : 'Üblicher Bereich ab sieben Ritten'}</span></div>
  </section>;
}
