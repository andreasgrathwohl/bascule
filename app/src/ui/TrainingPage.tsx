import { useState } from 'react';
import { GAIT_NAME, german } from '../analysis/insight.ts';
import { removePlan, savePlan, type State } from '../data/store.ts';
import { keptRounds, LIMITS, nextStep, phases, total, workSeconds, type Phase, type Plan } from '../training/plan.ts';
import { hasPhone } from '../sensor/phone.ts';
import { startRun, useRun } from '../training/session.ts';
import { Back, clock, day, Icon, NameSheet, Segments, Sheet } from './parts.tsx';
import { lastPlace, PLACES, setLastPlace, WHERE } from './PhoneSheet.tsx';
import { go, useTwo } from './route.ts';

const HEIGHT = { walk: 0.36, trot: 0.68, canter: 1 }, COLOR = { walk: 'var(--walk)', trot: 'var(--trot)', canter: 'var(--canter)' };
/** Der ganze Plan auf einen Blick: Breite ist Zeit, Höhe und Farbe sind die Gangart. */
export function PhaseBar({ list, height, at }: { list: Phase[]; height: number; at?: number }) {
  const all = Math.max(1, total(list));
  return <div className="phases" style={{ height }} role="img" aria-label={list.filter((p) => p.kind === 'work').length + ' Intervalle, zusammen ' + clock(all) + ' Minuten'}>
    {list.map((p, i) => <i key={i} style={{ flexGrow: p.seconds, height: `${HEIGHT[p.gait] * 100}%`, background: COLOR[p.gait] }} />)}
    {at !== undefined && <b style={{ left: `${Math.min(100, (at / all) * 100)}%` }} />}
  </div>;
}
const what = (p: Plan) => `${p.repeats} × ${clock(p.work.seconds)} ${GAIT_NAME[p.work.gait]}${p.work.pace ? `, ${p.work.pace} m/min` : ''}`;

export function TrainingPage({ s, id }: { s: State; id: string }) {
  const two = useTwo(), run = useRun(), plan = s.plans.find((p) => p.id === id) ?? (two ? s.plans[0] : undefined);
  const create = () => { const p: Plan = { ...(s.plans[0] ?? { warmWalk: 600, warmTrot: 300, repeats: 3, work: { gait: 'canter', seconds: 120, pace: 350 }, rest: { gait: 'walk', seconds: 180 }, cool: 600 }), id: crypto.randomUUID(), name: 'Eigener Plan' } as Plan; savePlan(p); go(`/training/${p.id}`); };
  const list = <section className="plans" aria-label="Pläne">
    {s.plans.map((p) => <a key={p.id} className="plan" href={`#/training/${p.id}`} aria-current={two && p.id === plan?.id ? 'page' : undefined}>
      <span className="row"><strong>{p.name}</strong><span className="small muted">{Math.round(total(phases(p)) / 60)} min</span></span>
      <PhaseBar list={phases(p)} height={30} /><span className="small muted">{what(p)}</span></a>)}
    <button type="button" className="link" onClick={create}>Neuer Plan</button>
  </section>;
  const running = run && <a className="dark row mid" style={{ margin: '0 20px 16px' }} href="#/training/lauf"><strong>Training läuft: {run.plan.name}</strong><span aria-hidden="true" style={{ fontSize: 24 }}>›</span></a>;
  if (!plan) return <main className="wide"><header className="section" style={{ paddingBottom: 14 }}><h1>Training</h1></header>{running}{list}</main>;
  return <main className="wide">
    {two ? <header className="section" style={{ paddingBottom: 14 }}><h1>Training</h1></header> : <div className="top"><Back to="#/training">Training</Back></div>}
    {running}
    <div className={two ? 'split' : undefined}>{two && list}<Detail key={plan.id} s={s} plan={plan} open={two} busy={!!run} /></div>
  </main>;
}

function Step({ label, value, unit, limits: [lo, hi, step], text, onSet }: { label: string; value: number; unit?: string; limits: readonly [number, number, number]; text?: (v: number) => string; onSet: (v: number) => void }) {
  const set = (v: number) => onSet(Math.max(lo, Math.min(hi, v)));
  return <div className="step" role="group" aria-label={label}><span>{label}</span>
    <button type="button" aria-label={`${label}: weniger`} disabled={value <= lo} onClick={() => set(value - step)}><Icon d="M5 12h14" size={20} /></button>
    <strong aria-live="polite">{text ? text(value) : value}{unit && <small> {unit}</small>}</strong>
    <button type="button" aria-label={`${label}: mehr`} disabled={value >= hi} onClick={() => set(value + step)}><Icon d="M5 12h14M12 5v14" size={20} /></button></div>;
}

function Detail({ s, plan, open, busy }: { s: State; plan: Plan; open: boolean; busy: boolean }) {
  const [renaming, setRenaming] = useState(false), [removing, setRemoving] = useState(false), [horse, setHorse] = useState(() => localStorage.getItem('bascule.pferd') ?? s.horses[0]?.id ?? ''), [place, setPlace] = useState<'none' | 'rider' | 'saddle'>(() => (hasPhone() ? (localStorage.getItem('bascule.training.iphone') === 'aus' ? 'none' : lastPlace()) : 'none'));
  const phone = hasPhone() && s.sensor.phase === 'off' && !s.phone;
  const own = s.trainings.filter((t) => t.plan.id === plan.id && (!horse || t.horse === horse)).sort((a, b) => b.start - a.start), last = own[0], next = nextStep(plan, own), list = phases(plan), on = s.sensor.phase === 'on';
  const work = (x: Partial<Plan['work']>) => savePlan({ ...plan, work: { ...plan.work, ...x } }), rest = (x: Partial<Plan['rest']>) => savePlan({ ...plan, rest: { ...plan.rest, ...x } });
  const min = { text: clock, unit: 'min' };
  return <section className="plan-detail">
    <div className="row mid"><h2>{plan.name}</h2><button type="button" className="link" onClick={() => setRenaming(true)}>Umbenennen</button></div>
    <PhaseBar list={list} height={56} />
    <p style={{ margin: '8px 0 6px' }}><strong>{Math.round(total(list) / 60)} min</strong>, davon {clock(workSeconds(plan))} {GAIT_NAME[plan.work.gait]}</p>
    {last && <p className="small muted">Zuletzt {day(last.start)}: {keptRounds(last)} von {last.plan.repeats} Intervallen ganz geschafft.</p>}
    {next && <div className="panel paper stack" style={{ margin: '8px 0' }}><p><strong>Zweimal ganz geschafft.</strong> Nächster Schritt: {next.text}. Ob dein Pferd so weit ist, siehst du besser als die App.</p><button type="button" className="button plain" onClick={() => savePlan(next.plan)}>Plan steigern</button></div>}
    <Segments label="Gangart im Intervall" options={[['trot', 'Trab'], ['canter', 'Galopp']]} value={plan.work.gait} onPick={(gait) => work({ gait, pace: gait === 'trot' ? null : plan.work.pace ?? 350 })} />
    <Step label="Intervalle" value={plan.repeats} limits={LIMITS.repeats} onSet={(repeats) => savePlan({ ...plan, repeats })} />
    <Step label="Dauer" value={plan.work.seconds} limits={LIMITS.work} {...min} onSet={(seconds) => work({ seconds })} />
    {plan.work.pace !== null && <Step label="Tempo" value={plan.work.pace} unit="m/min" limits={LIMITS.pace} onSet={(pace) => work({ pace })} />}
    <Step label={`Pause im ${GAIT_NAME[plan.rest.gait]}`} value={plan.rest.seconds} limits={LIMITS.rest} {...min} onSet={(seconds) => rest({ seconds })} />
    <details open={open}><summary>Davor und danach: {clock(plan.warmWalk + plan.warmTrot)} und {clock(plan.cool)} min</summary>
      <Step label="Schritt davor" value={plan.warmWalk} limits={LIMITS.warmWalk} {...min} onSet={(warmWalk) => savePlan({ ...plan, warmWalk })} />
      <Step label="Trab davor" value={plan.warmTrot} limits={LIMITS.warmTrot} {...min} onSet={(warmTrot) => savePlan({ ...plan, warmTrot })} />
      <Step label="Schritt danach" value={plan.cool} limits={LIMITS.cool} {...min} onSet={(cool) => savePlan({ ...plan, cool })} />
      <div className="row mid"><button type="button" className="link" onClick={() => rest({ gait: plan.rest.gait === 'walk' ? 'trot' : 'walk' })}>Pause im {plan.rest.gait === 'walk' ? 'Trab' : 'Schritt'} reiten</button>{s.plans.length > 1 && <button type="button" className="link" style={{ color: 'var(--mark-text)' }} onClick={() => setRemoving(true)}>Plan löschen</button>}</div>
    </details>
    {phone && <div style={{ margin: '14px 0 0' }}><p className="small" style={{ marginBottom: 4 }}>Mit dem iPhone aufnehmen</p><Segments label="Mit dem iPhone aufnehmen" options={[['none', 'Nein'], ...PLACES]} value={place} onPick={(p) => { setPlace(p); localStorage.setItem('bascule.training.iphone', p === 'none' ? 'aus' : 'an'); if (p !== 'none') setLastPlace(p); }} /></div>}
    <div className="begin">
      {s.horses.length > 0 && <select aria-label="Pferd" value={horse} onChange={(e) => setHorse(e.target.value)}>{s.horses.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}<option value="">Ohne Pferd</option></select>}
      <button type="button" className="button" disabled={busy} onClick={() => { if (horse) localStorage.setItem('bascule.pferd', horse); void startRun(plan, horse || null, phone && place !== 'none' ? place : null); go('/training/lauf'); }}>Training starten</button>
    </div>
    <p className="small muted">{phone && place !== 'none' ? WHERE[place] : on ? `Sensor verbunden: Die Aufnahme startet mit${plan.work.pace ? ', und die Stimme achtet auf Gangart und Tempo' : ', und die Stimme achtet auf die Gangart'}.` : <>Ohne Sensor sagt die Stimme nur die Zeiten an. <a className="inline" href="#/sensor">Sensor verbinden</a></>}</p>
    {removing && <Sheet title={`${plan.name} löschen?`} onClose={() => setRemoving(false)}><p>Schon gerittene Trainings bleiben erhalten.</p><button type="button" className="button danger" onClick={() => { removePlan(plan.id); go('/training'); }}>Löschen</button><button type="button" className="button plain" onClick={() => setRemoving(false)}>Behalten</button></Sheet>}
    {renaming && <NameSheet title="Plan umbenennen" initial={plan.name} action="Speichern" onSave={(name) => savePlan({ ...plan, name })} onClose={() => setRenaming(false)} />}
  </section>;
}

export const paceText = (v: number | null) => (v === null ? '–' : german(v, 0));
