import { useState } from 'react';
import { EVENT, EVENTS, eventName } from '../analysis/events.ts';
import { removeEvent, saveEvent } from '../data/store.ts';
import type { EventKind, Horse } from '../data/types.ts';
import { day, Sheet } from './parts.tsx';

const p2 = (n: number) => String(n).padStart(2, '0'), iso = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

/** Zwei Angaben genügen. Die Linie erscheint danach in jedem Diagramm der Entwicklung. */
export function EventSheet({ horse, onClose }: { horse: Horse; onClose: () => void }) {
  const [kind, setKind] = useState<EventKind>('farrier'), [when, setWhen] = useState(() => iso(new Date())), [note, setNote] = useState(''), own = [...(horse.events ?? [])].reverse();
  const save = () => { const at = new Date(`${when}T12:00`).getTime(); if (!Number.isFinite(at)) return; saveEvent(horse.id, { id: crypto.randomUUID(), kind, day: at, ...(note.trim() ? { note: note.trim() } : {}) }); onClose(); };
  return <Sheet title="Ereignis eintragen" onClose={onClose}>
    <label className="small">Was<select value={kind} onChange={(e) => setKind(e.target.value as EventKind)}>{EVENTS.map((k) => <option key={k} value={k}>{EVENT[k]}</option>)}</select></label>
    <label className="small">Wann<input type="date" value={when} max={iso(new Date())} onChange={(e) => setWhen(e.target.value)} /></label>
    <label className="small">Notiz<input type="text" maxLength={60} autoComplete="off" value={note} placeholder="freiwillig" onChange={(e) => setNote(e.target.value)} /></label>
    <button type="button" className="button" disabled={!when} onClick={save}>Eintragen</button>
    {own.length > 0 && <div className="scroll">{own.map((e) => <div key={e.id} className="row mid"><span><strong>{eventName(e)}</strong> <span className="small muted">{day(e.day)}{e.note && e.kind !== 'other' ? `, ${e.note}` : ''}</span></span><button type="button" className="link" aria-label={`${eventName(e)}, ${day(e.day)} entfernen`} onClick={() => removeEvent(horse.id, e.id)}>Entfernen</button></div>)}</div>}
  </Sheet>;
}
