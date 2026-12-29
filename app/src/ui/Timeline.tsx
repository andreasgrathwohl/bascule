import { LEVEL_S, type Analysis } from 'bascule-auswertung';
import { useMemo, useRef, useState, type PointerEvent, type Ref } from 'react';
import { GAIT_NAME, GAITS, handSums, pattern } from '../analysis/insight.ts';
import { Chart } from './chart.tsx';
import { barHeight, clock, GAIT_COLOR } from './parts.tsx';

const HAND = { left: 'linke Hand', right: 'rechte Hand', straight: 'gerade' };
const TOP = 22, MID = 84, FOOT = 152, REACH = 56;

/** pulse zählt hoch, wenn eine Stelle von anderswo gezeigt wird: Der Strich blinkt dann einmal. */
export function Timeline({ a, at, setAt, pulse, anchor }: { a: Analysis; at: number; setAt: (s: number) => void; pulse: number; anchor: Ref<HTMLElement> }) {
  const [width, setWidth] = useState(350), N = Math.min(150, Math.round(width / 4.2)), bars = useMemo(() => pattern(a, N, LEVEL_S), [a, N]), box = useRef<HTMLDivElement>(null);
  const hand = (t: number) => a.hands.find((h) => t >= h.from && t < h.to)?.value ?? 'straight';
  const g = a.gaits.find((x) => at >= x.from && at < x.to)?.value ?? 'stand', sum = handSums(a), jump = a.jumps.findIndex((j) => Math.abs(j.takeoff - at) < 1.5), lead = a.leads.find((l) => at >= l.from && at < l.to)?.value;
  const losses = GAITS.flatMap((x) => a.rhythm[x]?.losses ?? []);
  const drag = (e: PointerEvent) => { if (e.type === 'pointermove' && !(e.buttons & 1)) return; const r = box.current!.getBoundingClientRect(); setAt(Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * a.duration)); };
  return <section ref={anchor} className="paper flush timeline" aria-label="Verlauf nach Hand">
    <div className="row"><h2>{jump >= 0 ? `Sprung ${jump + 1}` : g === 'stand' ? 'Stehen' : `${g === 'canter' && lead ? (lead === 'left' ? 'Linksgalopp' : 'Rechtsgalopp') : GAIT_NAME[g]}, ${HAND[hand(at)]}`}</h2><span className="muted">{clock(at)} min</span></div>
    <div className="scrub" ref={box} onPointerDown={drag} onPointerMove={drag}>
      <input type="range" min={0} max={Math.floor(a.duration)} value={at} onChange={(e) => setAt(+e.target.value)} aria-label="Zeitpunkt im Ritt" aria-valuetext={`${clock(at)} Minuten, ${GAIT_NAME[g]}, ${HAND[hand(at)]}`} />
      <Chart height={186} label="Nach oben linke Hand, nach unten rechte Hand, gefärbt nach Gangart">{(w) => {
        if (w !== width) queueMicrotask(() => setWidth(w));
        const s = w / N, x = (t: number) => (t / a.duration) * w, c = Math.max(1, Math.min(w - 1, x(at)));
        return <>
          {bars.map(([k, v], i) => {
            const side = k === 0 ? 'straight' : hand(((i + 0.5) / N) * a.duration), h = side === 'straight' ? 8 : barHeight(v) * REACH;
            return k === 0 ? <rect key={i} x={i * s + 0.5} y={MID - 3} width={Math.max(1, s - 2)} height="6" rx="1" fill="none" stroke="var(--muted)" /> : <rect key={i} x={i * s} y={side === 'straight' ? MID - 4 : side === 'left' ? MID - 1 - h : MID + 1} width={s - 1} height={h} rx="1.2" style={{ fill: GAIT_COLOR[k] }} />;
          })}
          {a.leads.filter((l) => x(l.to - l.from) > 14).map((l) => <text key={l.from} x={x((l.from + l.to) / 2)} y={FOOT + 11} textAnchor="middle" className="tick strong">{l.value === 'left' ? 'L' : 'R'}</text>)}
          {losses.map((t) => { const y = hand(t) === 'right' ? FOOT - 4 : TOP - 6; return <path key={t} d={`M${x(t)} ${y - 5}l5 5-5 5-5-5z`} fill="var(--paper)" stroke="var(--mark)" strokeWidth="2" />; })}
          {a.jumps.map((j) => <circle key={j.takeoff} cx={x(j.takeoff)} cy={hand(j.takeoff) === 'right' ? FOOT - 4 : TOP - 6} r="3.6" fill="var(--mark)" />)}
          {[0, 0.25, 0.5, 0.75, 1].map((p) => <g key={p}><line x1={Math.min(w - 0.5, Math.max(0.5, p * w))} x2={Math.min(w - 0.5, Math.max(0.5, p * w))} y1={FOOT + 14} y2={FOOT + 19} stroke="var(--muted)" /><text x={p * w} y={FOOT + 32} textAnchor={p === 0 ? 'start' : p === 1 ? 'end' : 'middle'} className="tick">{clock(p * a.duration)}</text></g>)}
          <text x="0" y="12" className="tick strong">linke Hand</text><text x="0" y={FOOT - 1} className="tick strong">rechte Hand</text>
          <g key={pulse} className={pulse ? 'cursor pulse' : 'cursor'}><line x1={c} x2={c} y1="2" y2={FOOT} stroke="var(--paper)" strokeWidth="7" /><line x1={c} x2={c} y1="2" y2={FOOT} stroke="var(--ink)" strokeWidth="2.5" /><circle cx={c} cy={MID} r="7" fill="var(--ink)" stroke="var(--paper)" strokeWidth="2.5" /></g>
        </>;
      }}</Chart>
    </div>
    <div className="legend">
      {GAITS.filter((k) => a.rhythm[k]).map((k) => <span key={k}><i style={{ background: GAIT_COLOR[GAITS.indexOf(k) + 1] }} />{GAIT_NAME[k]}</span>)}
      {losses.length > 0 && <span><svg width="12" height="12" aria-hidden="true"><path d="M6 1l5 5-5 5-5-5z" fill="var(--paper)" stroke="var(--mark)" strokeWidth="2" /></svg>aus dem Takt</span>}
      {a.jumps.length > 0 && <span><i style={{ background: 'var(--mark)', borderRadius: 9 }} />Sprung</span>}
    </div>
    <p className="small muted">Höhere Balken: stärkere Bewegung.{a.leads.length ? ' L und R: Links- und Rechtsgalopp.' : ''}</p>
    <div className="sums" style={{ marginTop: 16 }}>
      <div><strong className="big">{clock(sum.left)}</strong><br /><span className="small muted">linke Hand</span></div>
      <div><strong className="big">{clock(sum.right)}</strong><br /><span className="small muted">rechte Hand</span></div>
      <div><strong className="big">{a.handChanges} ×</strong><br /><span className="small muted">gewechselt</span></div>
    </div>
    {a.missing >= 1 && <p className="small muted" style={{ marginTop: 10 }}>{Math.round(a.missing)} Sekunden ohne Daten.</p>}
  </section>;
}
