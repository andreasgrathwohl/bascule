import type { Analysis } from 'bascule-auswertung';
import { useEffect, useState } from 'react';
import { compare, type Group } from '../analysis/compare.ts';
import { km } from '../analysis/cross.ts';
import { groundText } from '../analysis/ground.ts';
import { shareFile } from '../data/share.ts';
import { loadAnalysis, type State } from '../data/store.ts';
import type { Ride } from '../data/types.ts';
import { Chart } from './chart.tsx';
import { said, SPORT } from './HorsesPage.tsx';
import { Back, clock, day, Pattern, Segments, time } from './parts.tsx';
import { draw } from './picture.ts';
import { swap, useTwo } from './route.ts';
import { fileName, fullDate, stamp, useSending } from './ShareSheet.tsx';

/** Womit ein Ritt verglichen werden kann: fertige Ritte desselben Pferds, der letzte davor in derselben Sportart zuerst */
export function partners(ride: Ride, all: Ride[]): Ride[] {
  const own = all.filter((r) => r.id !== ride.id && r.horse === ride.horse && r.horse && r.state === 'ready' && !r.removed && r.source === ride.source), rank = (r: Ride) => (r.sport === ride.sport ? 0 : 2) + (r.start <= ride.start ? 0 : 1);
  return own.sort((x, y) => rank(x) - rank(y) || Math.abs(x.start - ride.start) - Math.abs(y.start - ride.start));
}
const when = (r: Ride) => `${day(r.start)} ${time(r.start)}`;

export function ComparePage({ s, id, other }: { s: State; id: string; other: string }) {
  const ride = s.rides.find((r) => r.id === id && !r.removed && r.state === 'ready'), able = ride ? partners(ride, s.rides) : [], b = able.find((r) => r.id === other) ?? able[0];
  const [got, setGot] = useState<Record<string, Analysis | null>>({}), [picked, setPicked] = useState(''), two = useTwo(), { busy, error, send } = useSending(), bid = b?.id;
  useEffect(() => { for (const x of [id, bid]) if (x) void loadAnalysis(x).then((v) => setGot((g) => ({ ...g, [x]: v })), () => setGot((g) => ({ ...g, [x]: null }))); }, [id, bid]);
  const back = <div className="top"><Back to={`#/ritt/${id}`}>Ritt</Back></div>;
  if (!ride || !b) return <main>{back}<h1 className="section">{ride ? 'Zum Vergleichen fehlt ein zweiter Ritt dieses Pferds.' : 'Diesen Ritt gibt es nicht mehr.'}</h1></main>;
  const x = got[ride.id], y = got[b.id], groups = x && y ? compare({ sport: ride.sport, metrics: ride.metrics ?? {}, analysis: x }, { sport: b.sport, metrics: b.metrics ?? {}, analysis: y }) : [];
  const now = groups.find((g) => g.id === picked) ?? groups[0], long = Math.max(ride.seconds, b.seconds), horse = s.horses.find((h) => h.id === ride.horse), sports = [...new Set(able.map((r) => r.sport))];
  const strip = (r: Ride, mark: string) => <div className="strip-of" key={mark}><b className={`mark ${mark}`}>{mark}</b><div style={{ width: `${(r.seconds / long) * 100}%` }}>{r.pattern && <Pattern bars={r.pattern} height={38} />}</div></div>;
  const ground = [groundText(ride.ground), groundText(b.ground)];
  const share = () => send(async () => {
    const list = groups.flatMap((g) => g.rows.map((r) => ({ ...r, group: g.label }))), best = [...list.filter((r) => r.clear), ...list.filter((r) => !r.clear && r.diff && r.key !== 'all')].slice(0, 6);
    return shareFile(`${fileName(horse?.name ?? '', 'Vergleich', stamp(ride.start), stamp(b.start))}.png`, await draw({ over: 'Zwei Ritte im Vergleich', name: '', title: horse?.name ?? '', example: !!(ride.example || b.example),
      strips: [ride, b].map((r) => ({ bars: r.pattern ?? [], label: `${SPORT[r.sport]}, ${fullDate(r.start)}, ${clock(r.seconds)} min` })), values: best.map((r) => ({ label: `${['Zeiten', 'Gelände', 'Sprünge'].includes(r.group) ? '' : `${r.group}: `}${r.label}`, value: `${r.a}${r.unit === '°' ? '' : ' '}${r.unit}`, note: `statt ${r.b}` })) }));
  });
  return <main className="wide comparing">
    <header className="ride-head"><div className="top"><Back to={`#/ritt/${id}`}>Ritt</Back><p className="muted">{horse?.name}</p><button type="button" className="link" disabled={!now || busy} onClick={() => void share()}>Bild teilen</button></div><h1 className="hidden">Vergleich</h1></header>
    {error && <p className="notice" role="alert">{error}</p>}
    <section className="pad versus" aria-label="Die beiden Ritte">
      <div><b className="mark A">A</b><p><strong>{when(ride)}</strong><small className="muted">{SPORT[ride.sport]}{ground[0] && `, ${ground[0]}`}: {said(ride, null)}</small></p></div>
      <div><b className="mark B">B</b><p><select aria-label="Vergleichen mit" value={b.id} onChange={(e) => swap(`/vergleich/${id}/${e.target.value}`)}>{sports.map((sp) => <optgroup key={sp} label={SPORT[sp]}>{able.filter((r) => r.sport === sp).sort((p, q) => q.start - p.start).map((r) => <option key={r.id} value={r.id}>{when(r)}, {clock(r.seconds)} min</option>)}</optgroup>)}</select><small className="muted">{SPORT[b.sport]}{ground[1] && `, ${ground[1]}`}: {said(b, null)}</small></p></div>
    </section>
    {(x === null || y === null) && <p className="pad">Eine der beiden Auswertungen fehlt auf diesem Gerät. Öffne den Ritt und werte ihn noch einmal aus.</p>}
    {x && y && now && <div className={two ? 'pair' : undefined}>
      <div className="pad" style={{ marginBottom: 18 }}>{x.course && y.course && ride.sport === 3 && b.sport === 3 ? <Paces a={x.course} b={y.course} /> : <div role="img" aria-label="Gangarten beider Ritte im selben Zeitmaßstab">{strip(ride, 'A')}{strip(b, 'B')}</div>}</div>
      <section className="section" style={{ paddingTop: 0 }} aria-label="Werte im Vergleich">
        <Segments label="Bereich" options={groups.map((g) => [g.id, g.label])} value={now.id} onPick={setPicked} />
        <Table g={now} />
      </section>
    </div>}
  </main>;
}

function Table({ g }: { g: Group }) {
  const some = g.rows.some((r) => r.clear);
  return <><table className="against"><thead><tr><th /><th scope="col"><b className="mark A">A</b></th><th scope="col"><b className="mark B">B</b></th><th scope="col">A zu B</th></tr></thead>
    <tbody>{g.rows.map((r) => <tr key={r.key}><th scope="row">{r.label}<small className="muted">{r.unit}</small></th><td>{r.a}</td><td className="muted">{r.b}</td><td className={r.clear ? 'clear' : 'muted'}>{r.diff}</td></tr>)}</tbody></table>
    <p className="small muted" style={{ marginTop: 10 }}>{some ? 'Fett: weicht deutlicher ab, als die Messung schwankt.' : 'Nichts davon weicht deutlich ab.'} Tempo, Boden und Sitz des Sensors verändern die Werte mit.</p></>;
}

/** Tempo über den Weg, beide Ritte übereinander */
function Paces({ a, b }: { a: NonNullable<Analysis['course']>; b: NonNullable<Analysis['course']> }) {
  const long = Math.max(a.distance, b.distance, 1), top = Math.ceil(Math.max(400, ...[a, b].flatMap((c) => c.v.map((v) => v ?? 0))) / 100) * 100;
  return <><div className="row"><h2>Tempo auf der Strecke</h2><span className="small muted">m/min</span></div><Chart height={190} label={`Tempo über den Weg: A ${km(a.distance)}, B ${km(b.distance)}`}>{(w) => {
    const X = (m: number) => (m / long) * w, Y = (v: number) => 166 - (v / top) * 150;
    const line = (c: typeof a) => { let m = 0, pen = false; return c.v.map((v) => { m += (v ?? 0) / 60; if (v === null) { pen = false; return ''; } const s = `${pen ? 'L' : 'M'}${X(m).toFixed(1)} ${Y(v).toFixed(1)}`; pen = true; return s; }).join(''); };
    return <>{[0, top / 2, top].map((q) => <g key={q}><line x1="0" x2={w} y1={Y(q)} y2={Y(q)} stroke="var(--line)" />{q > 0 && <text x="0" y={Y(q) - 3} className="tick halo">{q}</text>}</g>)}
      <path d={line(b)} fill="none" stroke="var(--mark)" strokeWidth="2" strokeDasharray="5 4" /><path d={line(a)} fill="none" stroke="var(--canter)" strokeWidth="2.6" strokeLinejoin="round" />
      {[0, 0.5, 1].map((q) => <text key={q} x={q * w} y="184" textAnchor={q === 0 ? 'start' : q === 1 ? 'end' : 'middle'} className="tick">{q ? km(q * long) : '0'}</text>)}</>;
  }}</Chart><p className="legend small"><span><i style={{ background: 'var(--canter)', width: 18, height: 4 }} />A</span><span><i className="dashed" />B</span></p></>;
}
