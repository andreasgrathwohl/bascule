import { useState } from 'react';
import type { MetricInfo, Usual } from '../analysis/insight.ts';
import { Chart } from './chart.tsx';
import { Sheet } from './parts.tsx';

/** Ein Wert neben seinem üblichen Bereich. Antippen erklärt ihn. margin: Ab diesem Abstand gilt er als auffällig. */
export function UsualRow({ info, text, value, usual: u, range, margin, note }: { info: MetricInfo; text: string; value: number; usual: Usual | null; range: string; margin: number; note?: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="metric" onClick={() => setOpen(true)} aria-label={`${info.label}: ${text}${note ? `, ${note}` : ''}${u ? `, üblich ${range}` : ''}. Erklären`}>
      <span className="what">{info.label}<small>{info.certainty}</small></span>
      {u ? <Scale value={value} u={u} margin={margin} flagged={!!note} /> : <span />}
      <span className="value"><strong>{text}</strong><small>{note ? <b>{note}</b> : u ? `üblich ${range}` : ''}</small></span>
    </button>
    {open && <Sheet title={info.label} onClose={() => setOpen(false)}>
      <p><strong className="big">{text}</strong>{u && <span className="muted"> üblich {range}</span>}</p>
      <div><h3>Was ist das?</h3><p>{info.what}</p></div>
      <div><h3>Was beeinflusst es?</h3><p>{info.affects}</p></div>
      <div><h3>Wie sicher ist es?</h3><p>{info.certainty === 'gemessen' ? `Der Wert folgt direkt aus ${info.source === 'gps' ? 'dem GPS' : 'der Bewegung am Gurt'}.` : `Ein Rechenmodell schätzt den Wert aus ${info.source === 'gps' ? 'GPS und Bewegung' : 'der Bewegung am Gurt'}.`} An einem echten Pferd ist er noch nicht geprüft. Vergleich ihn deshalb nur mit früheren Ritten desselben Pferds.</p></div>
      <button type="button" className="button" onClick={() => setOpen(false)}>Fertig</button>
    </Sheet>}
  </>;
}

/** Das Band reicht bis zur Auffälligkeit: Der Punkt verlässt es genau dann, wenn der Wert auffällt. */
function Scale({ value, u, margin, flagged }: { value: number; u: Usual; margin: number; flagged: boolean }) {
  return <Chart height={24} label="" className="scale">{(w) => {
    const low = u.low - margin, high = u.high + margin, a = w * 0.27, b = w * 0.73, raw = a + ((value - low) / (high - low)) * (b - a), x = Math.max(8, Math.min(w - 8, raw)), off = Math.abs(raw - x) > 0.5;
    const right = raw > x;
    return <><rect x="0" y="11" width={w} height="2" fill="var(--line)" /><rect x={a} y="5.5" width={b - a} height="13" rx="6.5" fill="var(--usual)" stroke="var(--usual-edge)" />
      {off ? <path d={right ? `M${w - 13} 4l11 8-11 8z` : 'M13 4l-11 8 11 8z'} style={{ fill: 'var(--mark)' }} /> : <circle cx={x} cy="12" r="6.5" strokeWidth="2" stroke="var(--paper)" style={{ fill: flagged ? 'var(--mark)' : 'var(--ink)' }} />}</>;
  }}</Chart>;
}
