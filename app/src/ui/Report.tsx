import type { Analysis } from 'bascule-auswertung';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { crossFindings, crossRange, percent, showCross, tired } from '../analysis/cross.ts';
import { comparable, findings, GAIT_NAME, GAITS, handSums, show, showRange, type Moving } from '../analysis/insight.ts';
import { jumpFindings, jumpRange, showJump } from '../analysis/jumps.ts';
import { intervalsOf } from '../analysis/intervals.ts';
import type { Training } from '../training/plan.ts';
import { Intervals } from './IntervalReport.tsx';
import type { Ride } from '../data/types.ts';
import { Canter, Course, CrossJumps, Pace } from './CrossReport.tsx';
import { Jumps, JumpValues } from './JumpReport.tsx';
import { Beat, Hands, Values } from './MotionReport.tsx';
import { clock, Icon, Segments } from './parts.tsx';
import { useSwipeParts } from './gestures.ts';
import { swap, useTwo } from './route.ts';
import { Timeline } from './Timeline.tsx';

interface Part { id: string; label: string; view: ReactNode }

/**
 * Ein Ritt in kurzen Teilen. Auf dem Handy steht einer da, auf dem Tablet
 * stehen die zusammengehörigen zwei nebeneinander.
 */
export function Report({ a, ride, all, part, trainings }: { a: Analysis; ride: Ride; all: Ride[]; part: string; trainings: Training[] }) {
  const present = GAITS.filter((g) => a.rhythm[g]), before = useMemo(() => comparable(ride, all), [ride, all]), course = ride.sport === 3 ? a.course : null;
  const found = useMemo(() => findings(ride.metrics ?? {}, before), [ride, before]);
  const [gait, setGait] = useState<Moving>(() => found[0]?.gait ?? (ride.sport !== 1 && present.includes('canter') ? 'canter' : present.includes('trot') ? 'trot' : present[0] ?? 'trot'));
  // Beginnt mitten im längsten Stück der Gangart, um die es geht, beim Springen am höchsten Sprung.
  const [at, setAt] = useState(() => {
    if (ride.sport === 2 && a.jumps.length) return Math.round(a.jumps.reduce((b, j) => ((j.height ?? 0) > (b.height ?? 0) ? j : b)).takeoff);
    const g = a.gaits.filter((x) => x.value === gait).sort((x, y) => y.to - y.from - (x.to - x.from))[0];
    return Math.round(g ? (g.from + g.to) / 2 : a.duration / 3);
  });
  const [pulse, setPulse] = useState(0), two = useTwo(), tabs = useRef<HTMLDivElement>(null);
  const open = (id: string) => swap(`/ritt/${ride.id}/${id}`);
  const line = course ? 'strecke' : 'verlauf', showAt = (t: number) => { setAt(Math.round(t)); setPulse((n) => n + 1); open(line); };

  const noted = <Noted a={a} ride={ride} before={before} found={found} open={(g, id) => { if (g) setGait(g); open(id); }} />;
  const timeline = <Timeline a={a} at={at} setAt={setAt} pulse={pulse} />, choose = <div className="pad gait"><Segments label="Gangart" options={present.map((g) => [g, GAIT_NAME[g]])} value={gait} onPick={setGait} /></div>;
  const p = (id: string, label: string, view: ReactNode): Part => ({ id, label, view });
  const work = useMemo(() => intervalsOf(ride, a, trainings), [a, ride, trainings]), steps = work && p('intervalle', 'Intervalle', <Intervals d={work} show={showAt} />);
  const groups: Part[][] = [];
  const jumps = course && p('spruenge', 'Sprünge', <CrossJumps a={a} c={course} ride={ride} before={before} show={showAt} />);
  if (course && jumps) groups.push([p('strecke', 'Strecke', <Course a={a} c={course} at={at} setAt={setAt} pulse={pulse} />), p('tempo', 'Tempo', <Pace a={a} c={course} show={showAt} />)],
    [...(steps ? [steps] : []), p('galopp', 'Galopp', <Canter a={a} c={course} ride={ride} before={before} />), ...(a.jumps.length && !steps ? [jumps] : [])], ...(a.jumps.length && steps ? [[jumps]] : []));
  else if (steps) groups.push([steps]);
  if (ride.sport === 2 && ride.source !== 'rider') groups.push([p('spruenge', 'Sprünge', <Jumps a={a} at={at} setAt={setAt} />), ...(a.jumps.length ? [p('werte', 'Werte', <JumpValues a={a} ride={ride} before={before} />)] : [])]);
  if (!course) groups.push([p('verlauf', 'Verlauf', <>{ride.sport === 3 && <p className="pad small muted" style={{ marginBottom: 14 }}>Ohne GPS-Empfang gibt es keine Strecke, kein Tempo und keine Höhenmeter. Alles andere siehst du hier.</p>}{timeline}</>), p('hand', 'Hand', <Hands a={a} />)]);
  if (present.length) groups.push([p('takt', 'Takt', <Beat a={a} gait={gait} jump={showAt} rider={ride.source === 'rider'} />), p('bewegung', 'Bewegung', <Values ride={ride} gait={gait} before={before} />)]);

  const flat = groups.flat(), group = groups.find((g) => g.some((x) => x.id === part)) ?? groups[0], one = flat.find((x) => x.id === part) ?? flat[0];
  const shown = two ? group : [one], motion = shown.some((x) => x.id === 'takt' || x.id === 'bewegung');
  const pages = two ? groups.map((g) => g[0].id) : flat.map((x) => x.id), here = pages.indexOf(shown[0].id), body = useRef<HTMLDivElement>(null);
  useSwipeParts(body, { prev: here > 0 ? () => open(pages[here - 1]) : undefined, next: here < pages.length - 1 ? () => open(pages[here + 1]) : undefined });
  // Neuer Teil beginnt oben, die Leiste zeigt ihn an.
  const now = shown[0].id, first = useRef(true);
  useEffect(() => {
    const t = tabs.current, b = t?.querySelector<HTMLElement>('[aria-current]');
    if (t && b) t.scrollLeft = b.offsetLeft - t.clientWidth / 2 + b.clientWidth / 2;
    if (first.current) { first.current = false; return; }
    if (t && t.getBoundingClientRect().top < 1) scrollTo(0, t.parentElement!.offsetTop);
  }, [now]);
  return <div>
    <div className="tabs" ref={tabs} role="group" aria-label="Teile des Ritts">{(two ? groups : flat.map((x) => [x])).map((g) => <button type="button" key={g[0].id} aria-current={g.includes(shown[0]) ? 'true' : undefined} onClick={() => open(g[0].id)}>{g.map((x) => x.label).join(' und ')}</button>)}</div>
    <div ref={body} className="turn">
    {shown[0] === flat[0] && noted}
    {motion && choose}
    <div className={shown.length > 1 ? 'pair' : undefined}>{shown.map((x) => <div key={x.id} data-part={x.id}>{x.view}</div>)}</div>
    </div>
  </div>;
}

/** Was auffällt, was es heißen kann, und der Weg zur Stelle. Höchstens drei, sonst liest es niemand. */
function Noted({ a, ride, before, found, open }: { a: Analysis; ride: Ride; before: Ride[]; found: ReturnType<typeof findings>; open: (g: Moving | null, id: string) => void }) {
  const rows: { key: string; title: string; text: string; go: () => void }[] = [], m = ride.metrics ?? {}, cross = ride.sport === 3 && !!a.course;
  if (cross) {
    const t = tired(a);
    if (t) rows.push({ key: 'tiring', title: `Zum Ende ${percent(t.change)} ${t.change < 0 ? 'kürzere' : 'längere'} Galoppsprünge`, text: t.change < 0 ? 'Bei gleichem Tempo und gleicher Steigung. Kann Müdigkeit sein oder tieferer Boden.' : 'Bei gleichem Tempo und gleicher Steigung. Oft lässt das Pferd nach dem Aufwärmen mehr los.', go: () => open(null, 'galopp') });
    for (const f of crossFindings(m, before).slice(0, 2)) rows.push({ key: f.metric.key, title: `${f.metric.label} ${showCross(f.metric, f.value)}, üblich ${crossRange(f.metric, f.usual)}`, text: f.direction === 'higher' ? f.metric.ifHigher : f.metric.ifLower, go: () => open(null, f.metric.key === 'lost' ? 'spruenge' : 'galopp') });
  }
  const jumps = ride.sport === 2 ? jumpFindings(m, before) : [];
  // Höhe und Flugzeit hängen am selben Hindernis: nur einmal sagen.
  for (const f of jumps.filter((x) => x.metric.key !== 'air' || !jumps.some((y) => y.metric.key === 'height')).slice(0, 2)) rows.push({ key: f.metric.key, title: `${f.metric.label} ${showJump(f.metric, f.value)}, üblich ${jumpRange(f.metric, f.usual)}`, text: f.direction === 'higher' ? f.metric.ifHigher : f.metric.ifLower, go: () => open(null, 'werte') });
  // Mehr vertikale Bewegung bringt fast immer mehr Schwebe mit sich: nur einmal sagen.
  const told = found.filter((f) => f.metric.key !== 'light' || !found.some((x) => x.metric.key === 'rise' && x.gait === f.gait && x.direction === f.direction));
  for (const f of told.slice(0, ride.sport === 1 ? 2 : 1)) rows.push({ key: `${f.gait}.${f.metric.key}`, title: `${GAIT_NAME[f.gait]}, ${f.metric.label}: ${show(f.metric, f.value, f.gait)}, üblich ${showRange(f.metric, f.usual, f.gait)}`, text: f.direction === 'higher' ? f.metric.ifHigher : f.metric.ifLower, go: () => open(f.gait, 'bewegung') });
  const { left, right } = handSums(a), more = Math.max(left, right), less = Math.min(left, right), short = left < right ? 'links' : 'rechts';
  if (!cross && more > 120 && more > 1.3 * less) rows.push({ key: 'hand', title: `${short === 'links' ? 'Links' : 'Rechts'} nur ${clock(less)} von ${clock(left + right)} min`, text: `Fang nächstes Mal ${short} herum an, dann gleicht es sich über die Woche aus.`, go: () => open(null, 'hand') });
  if (!rows.length) return null;
  return <section className="noted pad" aria-label="Was auffällt">{rows.slice(0, 3).map((r) => <button type="button" key={r.key} onClick={r.go}><i aria-hidden="true" /><span><strong>{r.title}</strong><br />{r.text}</span><Icon d="M9 5l7 7-7 7" size={18} width={2.4} /></button>)}</section>;
}
