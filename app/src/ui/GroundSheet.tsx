import type { Analysis } from 'bascule-auswertung';
import { km } from '../analysis/cross.ts';
import { GOING, GOINGS, SURFACE, SURFACES } from '../analysis/ground.ts';
import { changeRide } from '../data/store.ts';
import type { Going, Ground, Ride } from '../data/types.ts';
import { clock, Segments, Sheet } from './parts.tsx';

/** Zwei Tipps genügen. Im Gelände lässt sich jede Galoppstrecke einzeln ändern. */
export function GroundSheet({ ride, a, onClose }: { ride: Ride; a: Analysis | null; onClose: () => void }) {
  const g = ride.ground ?? {}, put = (patch: Partial<Ground>) => void changeRide(ride.id, { ground: { ...g, ...patch } }), stretches = ride.sport === 3 ? a?.course?.stretches ?? [] : [];
  const one = (from: number, v: string) => { const at = { ...g.at }; if (v) at[from] = v as Going; else delete at[from]; put({ at }); };
  return <Sheet title="Boden" onClose={onClose}>
    <Segments label="Belag" options={SURFACES.map((x) => [x, SURFACE[x]])} value={g.surface ?? ('' as never)} onPick={(surface) => put({ surface })} />
    <Segments label="Zustand" options={GOINGS.map((x) => [x, GOING[x]])} value={g.going ?? ('' as never)} onPick={(going) => put({ going })} />
    {stretches.length > 1 && <div className="scroll">{stretches.map((s, i) => { const from = Math.round(s.from); return <label key={from} className="assign"><span><strong>Galopp {i + 1}</strong><br /><span className="small muted">nach {clock(s.from)} min, {km(s.distance)}</span></span>
      <select value={g.at?.[from] ?? ''} onChange={(e) => one(from, e.target.value)}><option value="">{g.going ? 'wie oben' : 'offen'}</option>{GOINGS.map((x) => <option key={x} value={x}>{GOING[x]}</option>)}</select></label>; })}</div>}
    <p className="small muted">Ab sechs Ritten auf gleichem Boden vergleicht die App nur noch mit diesen.</p>
    <button type="button" className="button" onClick={onClose}>Fertig</button>
    {ride.ground && <button type="button" className="link" onClick={() => { void changeRide(ride.id, { ground: undefined }); onClose(); }}>Eintrag entfernen</button>}
  </Sheet>;
}
