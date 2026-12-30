import { useEffect, useRef, useState } from 'react';
import { GAIT_NAME } from '../analysis/insight.ts';
import { stopPhone, type State } from '../data/store.ts';
import { kept, keptRounds, total } from '../training/plan.ts';
import { control, endRun, lastTraining, useRun } from '../training/session.ts';
import { Back, clock, Icon, Sheet } from './parts.tsx';
import { go } from './route.ts';
import { paceText, PhaseBar } from './TrainingPage.tsx';
import { useAwake } from './awake.ts';

const TITLE = { warm: 'Aufwärmen', rest: 'Erholen', cool: 'Ausreiten' };
/** Ein Blick muss reichen: Farbe ist die geplante Gangart, groß steht die Zeit, die noch bleibt. */
export function RunPage({ s }: { s: State }) {
  const run = useRun(), [locked, setLocked] = useState(false), [ending, setEnding] = useState(false);
  useAwake();
  if (!run) return <Summary s={s} />;
  const { coach, sense } = run, now = Date.now(), p = coach.phase, next = coach.next, paused = coach.s.pausedAt !== null, before = coach.s.phases.slice(0, coach.s.index).reduce((t, x) => t + x.seconds, 0);
  const off = sense?.gait && sense.gait !== p.gait && !(p.gait === 'walk' && sense.gait === 'stand'), hint = run.hint && now - run.hint.at < 8000 ? run.hint.text : null;
  return <main className="live run" data-gait={paused ? 'stand' : p.gait}>
    <section className="now">
      <header className="row mid"><Back to="#/training">Pläne</Back><span className="rec">{s.phone || s.sensor.status?.recording ? <><i />Aufnahme läuft</> : s.sensor.phase === 'on' ? 'Keine Aufnahme' : 'Ohne Sensor'}</span></header>
      <div className="gait-now">
        <p className="stage">{paused ? 'Pause' : p.kind === 'work' ? `Intervall ${p.round} von ${p.rounds}` : TITLE[p.kind]}</p>
        <h1>{GAIT_NAME[p.gait]}</h1>
        <p className="left" role="timer">{clock(Math.ceil(coach.left(now)))}</p>
        <p className="beat">{hint ?? (s.live?.lost ? 'Sensor außer Reichweite, die Zeit läuft weiter' : off ? `Gerade ${GAIT_NAME[sense!.gait!]}` : p.pace ? `Ziel ${p.pace}${sense?.speed != null ? `, gerade ${paceText(sense.speed)}` : ''} m/min` : sense?.speed != null ? `${paceText(sense.speed)} m/min` : '\u00a0')}</p>
      </div>
    </section>
    <section className="tally">
      <PhaseBar list={coach.s.phases} height={48} at={before + Math.min(p.seconds, coach.elapsed(now))} />
      <p className="row"><span>{next ? <>Danach <strong>{GAIT_NAME[next.gait]}</strong>, {clock(next.seconds)}</> : 'Letzter Abschnitt'}</span><span className="muted">noch {clock(total(coach.s.phases) - before - coach.elapsed(now))}</span></p>
      {(run.problem ?? s.sensor.error) && <p className="small" role="alert">{run.problem ?? s.sensor.error}</p>}
      <div className="controls"><button type="button" className="button" onClick={() => control(paused ? 'resume' : 'pause')}>{paused ? 'Weiter' : 'Pause'}</button>
        <button type="button" className="button plain" onClick={() => control('skip')}>Überspringen</button></div>
      <div className="row mid"><button type="button" className="link" onClick={() => setLocked(true)}>Tasten sperren</button><button type="button" className="link" onClick={() => setEnding(true)}>Beenden</button></div>
    </section>
    {locked && <Lock onOpen={() => setLocked(false)} />}
    {ending && <Sheet title="Training beenden?" onClose={() => setEnding(false)}><p>Was ihr bis hierher geritten seid, bleibt gemerkt. {s.phone ? 'Die Aufnahme mit dem iPhone läuft weiter.' : 'Die Aufnahme im Sensor läuft weiter.'}</p>
      <button type="button" className="button danger" onClick={() => { setEnding(false); endRun(); }}>Beenden</button><button type="button" className="button plain" onClick={() => setEnding(false)}>Weiter trainieren</button></Sheet>}
  </main>;
}

/** Für die Jackentasche: Nur langes Halten öffnet wieder. */
function Lock({ onOpen }: { onOpen: () => void }) {
  const [held, setHeld] = useState(false), t = useRef<ReturnType<typeof setTimeout>>(undefined), stop = () => { clearTimeout(t.current); setHeld(false); };
  useEffect(() => () => clearTimeout(t.current), []);
  return <div className="lock"><button type="button" aria-label="Zum Entsperren eine Sekunde halten" className={held ? 'held' : ''} onContextMenu={(e) => e.preventDefault()} onPointerDown={() => { setHeld(true); t.current = setTimeout(onOpen, 1000); }} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(); }}><Icon d="M6 11h12v9H6zM9 11V7a3 3 0 0 1 6 0v4" size={28} />Zum Entsperren halten</button></div>;
}

function Summary({ s }: { s: State }) {
  const t = lastTraining();
  useEffect(() => { if (!t) go('/training'); }, [t]);
  if (!t) return null;
  const work = t.phases.filter((p) => p.kind === 'work'), recording = s.sensor.status?.recording, sensed = work.some((p) => p.inGait !== null);
  return <main><div className="top"><Back to="#/training">Training</Back></div>
    <div className="section stack" style={{ paddingTop: 8 }}><h1>{t.finished ? 'Geschafft' : 'Beendet'}</h1>
      <p>{t.plan.name}: {keptRounds(t)} von {t.plan.repeats} Intervallen ganz geritten.</p>
      {work.length > 0 && <table className="times"><thead><tr><th scope="col">Intervall</th><th scope="col">Zeit</th>{sensed && <th scope="col">im {GAIT_NAME[t.plan.work.gait]}</th>}{sensed && <th scope="col">m/min</th>}</tr></thead><tbody>
        {work.map((p) => <tr key={p.round}><th scope="row">{p.round}{kept(p) ? '' : ', nicht ganz'}</th><td>{clock(p.to - p.from)}</td>{sensed && <td>{p.inGait === null ? '–' : clock(p.inGait)}</td>}{sensed && <td>{paceText(p.speed)}</td>}</tr>)}</tbody></table>}
      <p className="muted">{s.phone ? 'Das iPhone nimmt noch auf. Beende die Aufnahme nach dem Absatteln, dann siehst du Tempo und Galoppsprung je Intervall.' : recording ? 'Der Sensor nimmt noch auf. Nach dem Absatteln überträgst du den Ritt, dann siehst du Tempo und Galoppsprung je Intervall.' : sensed ? 'Übertrage den Ritt vom Sensor, dann siehst du Tempo und Galoppsprung je Intervall.' : 'Mit Sensor siehst du nach dem Ritt auch Tempo und Galoppsprung je Intervall.'}</p>
      {s.phone ? <button type="button" className="button" onClick={() => void stopPhone().then((id) => go(id ? `/ritt/${id}` : '/training'))}>Aufnahme beenden und auswerten</button> : <a className="button" href={recording || sensed ? '#/sensor' : '#/training'}>{recording || sensed ? 'Zum Sensor' : 'Fertig'}</a>}
    </div></main>;
}
