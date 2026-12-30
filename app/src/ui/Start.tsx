import { useState, type ReactNode } from 'react';
import { lastServer, useStore, withoutAccount } from '../data/store.ts';
import { useRun } from '../training/session.ts';
import { Entry, type Way } from './AccountPage.tsx';

/**
 * Das Erste in der App: anmelden, registrieren oder bewusst ohne Konto weitermachen. Kommt nach dem
 * Abmelden und mit abgelaufener Anmeldung wieder, aber nie während einer Aufnahme oder eines Trainings.
 */
export function Start({ children }: { children: ReactNode }) {
  const s = useStore(), run = useRun(), [way, setWay] = useState<Way | null>(null), riding = !!(s.phone || s.live || run), ended = s.account?.ended ? s.account : null;
  if ((s.account && !ended) || s.alone || riding || (!s.loaded && s.error)) return children;
  // Noch steht nicht fest, ob jemand angemeldet ist: lieber kurz nichts als die falsche Seite.
  if (!s.loaded) return <main className="start" aria-busy="true" />;
  const form = way ?? (ended || lastServer() ? 'login' : null), alone = <button type="button" className={form ? 'link' : 'button plain'} onClick={() => { withoutAccount(); setWay(null); }}>Ohne Konto weiter</button>;
  return <main className="start">
    <header><img src="./symbol.png" alt="" width="64" height="64" /><h1>Bascule</h1></header>
    {form ? <><Entry key={form} ended={ended} first={form} />{alone}</>
      : <div className="stack">
        <p>Mit einem Konto hast du deine Pferde und Ritte auf allen deinen Geräten.</p>
        <button type="button" className="button" onClick={() => setWay('login')}>Anmelden</button>
        <button type="button" className="button plain" onClick={() => setWay('new')}>Registrieren</button>
        {alone}
      </div>}
    <p className="small muted">Ohne Konto bleibt alles nur auf diesem Gerät. Anmelden kannst du dich auch später unter Mehr.</p>
  </main>;
}
