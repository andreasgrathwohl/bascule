import { fading, SHORTER, type Intervals as Data } from '../analysis/intervals.ts';
import { percent } from '../analysis/cross.ts';
import { german } from '../analysis/insight.ts';
import { clock } from './parts.tsx';
import { paceText } from './TrainingPage.tsx';

/** Erstes gegen letztes Intervall: Daran zeigt sich, ob die Kondition gereicht hat. */
export function Intervals({ d, show }: { d: Data; show: (t: number) => void }) {
  const { pieces, training } = d, f = fading(pieces), gait = pieces[0].gait, canter = gait === 'canter', top = Math.max(...pieces.map((p) => p.speed ?? 0)) || 1, change = (x: number, less: string, more: string) => `${percent(x)} ${x < 0 ? less : more}`;
  const say = !f ? null : f.speed === null ? null : Math.abs(f.speed) > 0.05 ? `Das letzte Intervall war ${change(f.speed, 'langsamer', 'schneller')} als das erste. Die Sprunglänge lässt sich deshalb nicht vergleichen.`
    : f.stride === null ? 'Tempo bis zum Schluss gehalten.' : f.stride <= -SHORTER ? `Tempo gehalten, aber die ${canter ? 'Galoppsprünge' : 'Tritte'} waren zuletzt ${change(f.stride, 'kürzer', 'länger')}. Kann Müdigkeit sein oder tieferer Boden.` : `Tempo und ${canter ? 'Galoppsprung' : 'Trabtritt'} bis zum Schluss gehalten.`;
  return <section className="section"><h2>Intervalle</h2>
    {say && <p style={{ marginBottom: 8 }}>{say}</p>}
    <div className="pieces small muted" aria-hidden="true"><span /><span>Zeit</span><span>m/min</span><span>{canter ? 'je Sprung' : 'je min'}</span></div>
    {pieces.map((p, i) => <button type="button" className="pieces" key={p.from} onClick={() => show((p.from + p.to) / 2)} aria-label={`Intervall ${i + 1} im Verlauf zeigen`}><b>{i + 1}</b><span>{clock(p.ridden)}{p.planned !== null && <small className="muted"> von {clock(p.planned)}</small>}</span>
      <span className="len"><i style={{ width: `${((p.speed ?? 0) / top) * 50}%` }} /><b>{paceText(p.speed)}</b></span><b>{canter ? (p.stride === null ? '–' : `${german(p.stride, 2)} m`) : p.perMinute === null ? '–' : german(p.perMinute * 2, 0)}</b></button>)}
    <p className="small muted" style={{ marginTop: 10 }}>{training ? `Training „${training.plan.name}“${pieces[0].pace ? `, Ziel ${pieces[0].pace} m/min` : ''}.` : 'An gleich langen Stücken mit Pausen erkannt, ohne gemerktes Training.'} Ob sich dein Pferd in den Pausen erholt, zeigt nur der Puls, und den misst der Sensor nicht.</p>
  </section>;
}
