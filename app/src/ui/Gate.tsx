import { useEffect, useRef, useState, type ReactNode } from 'react';
import { apple, hasApple } from '../data/apple.ts';
import { snapshot, useStore } from '../data/store.ts';
import { useRun } from '../training/session.ts';

const KEY = 'bascule.sperre', AWAY = 60_000;
const on = () => hasApple() && localStorage.getItem(KEY) === '1';

/** Sperre mit Face ID beim Öffnen und nach einer Minute im Hintergrund. Während einer Aufnahme oder eines Trainings nie: Da hat man Zügel in der Hand. */
export function Gate({ children }: { children: ReactNode }) {
  const [locked, setLocked] = useState(on), s = useStore(), run = useRun(), riding = !!(s.phone || s.live || run), asking = useRef(false), was = useRef(riding);
  was.current = riding;
  const ask = async () => { if (asking.current) return; asking.current = true; try { await apple.unlock(); setLocked(false); } catch { /* Knopf bleibt stehen */ } asking.current = false; };
  useEffect(() => {
    let since = 0;
    const look = () => { if (document.hidden) since = Date.now(); else if (since && Date.now() - since > AWAY && on() && !was.current) setLocked(true); };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);
  const shut = locked && !riding;
  // Erst wenn geladen ist, steht fest, ob gerade aufgenommen wird.
  useEffect(() => { if (shut && s.loaded && !snapshot().phone) void ask(); }, [shut, s.loaded]);
  if (!shut) return children;
  return <main className="gate"><h1>Bascule</h1>{s.loaded && <button type="button" className="button" onClick={() => void ask()}>Entsperren</button>}</main>;
}

export function LockSettings() {
  const [kind, setKind] = useState(''), [now, setNow] = useState(on);
  useEffect(() => { if (hasApple()) void apple.lockKind().then((r) => setKind(r.kind), () => {}); }, []);
  if (!kind) return null;
  // Auch das Ausschalten verlangt Face ID, sonst schützte die Sperre nichts.
  const change = (v: boolean) => void apple.unlock().then(() => { localStorage.setItem(KEY, v ? '1' : ''); setNow(v); }, () => {});
  return <><h2 style={{ marginTop: 14 }}>Sperre</h2><label className="check"><input type="checkbox" checked={now} onChange={(e) => change(e.target.checked)} />{kind === 'Code' ? 'Mit dem Code des Geräts öffnen' : `Mit ${kind} öffnen`}</label>
    <p className="small muted">Beim Öffnen und nach einer Minute im Hintergrund. Während einer Aufnahme bleibt die App offen.</p></>;
}
