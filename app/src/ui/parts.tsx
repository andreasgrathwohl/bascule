import { useEffect, useRef, type ReactNode } from 'react';
import type { Usual } from '../analysis/insight.ts';

export const GAIT_COLOR = ['#C3CDDD', 'var(--walk)', 'var(--trot)', 'var(--canter)'];

export const clock = (s: number) => { const t = Math.max(0, Math.round(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
export const minutes = (s: number) => `${Math.max(1, Math.round(s / 60))} min`;
export function day(ms: number): string {
  if (!ms) return 'Zeit unbekannt';
  const d = new Date(ms), today = new Date();
  const ago = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 864e5);
  if (ago === 0) return 'heute';
  if (ago === 1) return 'gestern';
  return d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }) });
}
export const time = (ms: number) => (ms ? new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '');

export function Icon({ d, size = 24, width = 2 }: { d: string; size?: number; width?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
}
export const Back = ({ to, children }: { to: string; children: ReactNode }) => <a className="back" href={to}><Icon d="M15 5l-7 7 7 7" size={20} width={2.4} />{children}</a>;

export function Segments<T extends string | number>({ label, options, value, onPick }: { label: string; options: [T, string][]; value: T; onPick: (v: T) => void }) {
  return <div className="segments" role="group" aria-label={label}>{options.map(([v, t]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onPick(v)}>{t}</button>)}</div>;
}

/** Höhe eines Balkens, 0 bis 1. Wurzel, damit Schritt neben Galopp sichtbar bleibt. */
export const barHeight = (level: number) => Math.min(1, 0.08 + Math.sqrt(level / 0.8) * 0.92);

export function Pattern({ bars, height = 62 }: { bars: [number, number][]; height?: number }) {
  const w = 350 / bars.length;
  return <svg aria-hidden="true" width="100%" height={height} viewBox={`0 0 350 ${height}`} preserveAspectRatio="none">
    {bars.map(([g, v], i) => { const h = barHeight(v) * height; return <rect key={i} x={i * w} y={(height - h) / 2} width={w - 1.6} height={h} rx="1.5" style={{ fill: GAIT_COLOR[g] }} />; })}
  </svg>;
}

/** Ein Wert neben seinem üblichen Bereich. Ohne Bereich steht nur der Wert. */
export function UsualRow({ label, text, value, usual, range, note }: { label: string; text: string; value: number; usual: Usual | null; range: (v: number) => string; note?: string }) {
  const u = usual, x = u ? Math.max(6, Math.min(110, u.high > u.low ? 33 + ((value - u.low) / (u.high - u.low)) * 50 : 58)) : 0;
  return <div className="metric"><span style={{ lineHeight: 1.2 }}>{label}</span>
    {u ? <svg role="img" aria-label={`Üblich ${range(u.low)} bis ${range(u.high)}`} width="100%" height="24" viewBox="0 0 116 24"><rect x="0" y="11" width="116" height="2" fill="#C3CDDD" /><rect x="33" y="6" width="50" height="12" rx="6" fill="var(--usual)" /><circle cx={x} cy="12" r="6.5" strokeWidth="2" stroke="var(--ground)" style={{ fill: note ? 'var(--mark)' : 'var(--ink)' }} /></svg> : <span />}
    <span><strong style={note ? { color: 'var(--mark-text)' } : undefined}>{text}</strong>{note && <small>{note}</small>}</span></div>;
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  return <dialog ref={ref} aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
    <div className="body"><h2>{title}</h2>{children}</div>
  </dialog>;
}

export function NameSheet({ title, initial = '', action, onSave, onClose }: { title: string; initial?: string; action: string; onSave: (name: string) => void; onClose: () => void }) {
  return <Sheet title={title} onClose={onClose}>
    <form style={{ padding: 0 }} onSubmit={(e) => { e.preventDefault(); const n = String(new FormData(e.currentTarget).get('name') ?? '').trim(); if (n) { onSave(n); onClose(); } }}>
      <label className="small">Name<input name="name" type="text" defaultValue={initial} maxLength={40} autoComplete="off" autoFocus required /></label>
      <button className="button">{action}</button>
    </form>
  </Sheet>;
}
