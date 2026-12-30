import { useEffect, useRef } from 'react';
import type { State } from '../data/store.ts';
import { useStore } from '../data/store.ts';
import { HorsePage, HorsesPage, latest, LOOSE, SidePane } from './HorsesPage.tsx';
import { AccountPage } from './AccountPage.tsx';
import { BackupPage } from './BackupPage.tsx';
import { LivePage } from './LivePage.tsx';
import { Icon } from './parts.tsx';
import { RidePage } from './RidePage.tsx';
import { useRun } from '../training/session.ts';
import { ComparePage } from './ComparePage.tsx';
import { useSwipeBack } from './gestures.ts';
import { parts, scrollOf, useList, useRoute } from './route.ts';
import { RunPage } from './RunPage.tsx';
import { SettingsPage } from './SettingsPage.tsx';
import { TrainingPage } from './TrainingPage.tsx';
import { SensorPage } from './SensorPage.tsx';

function Screen({ s, route: [page = '', id = '', part = ''] }: { s: State; route: string[] }) {
  if (!s.loaded) return <main>{s.error ? null : <p className="section muted">Lädt …</p>}</main>;
  if (page === 'sensor') return <SensorPage s={s} />;
  if (page === 'live') return <LivePage s={s} />;
  if (page === 'training') return id === 'lauf' ? <RunPage s={s} /> : <TrainingPage s={s} id={id} />;
  if (page === 'konto') return <AccountPage s={s} />;
  if (page === 'einstellungen') return <SettingsPage />;
  if (page === 'sicherung') return <BackupPage s={s} />;
  if (page === 'pferd') return <HorsePage key={id} s={s} id={id} />;
  if (page === 'ritt') return <RidePage key={id} s={s} id={id} part={part} />;
  if (page === 'vergleich') return <ComparePage key={id} s={s} id={id} other={part} />;
  return <HorsesPage s={s} />;
}

/** Eine Ebene höher, null = Hauptseite. Dorthin führen Pfeil, Wischen und die Zurück-Geste von Android. */
function above(page: string, id: string, horse: string | undefined, list: boolean): string | null {
  if (page === 'vergleich') return `/ritt/${id}`;
  if (page === 'live') return '/sensor';
  if (page === 'training') return id ? '/training' : null;
  if (list) return null; // Dort steht die Rittliste daneben
  if (page === 'ritt') return `/pferd/${horse ?? LOOSE}`;
  return page === 'pferd' ? '/' : null;
}

export function App() {
  const s = useStore(), [asked = '', wanted = '', part = ''] = useRoute(), list = useList();
  // Auf dem großen Tablet gibt es keine leere Startseite: Es beginnt beim zuletzt gerittenen Pferd.
  const start = list && !asked && s.horses.length > 0, page = start ? 'pferd' : asked, id = start ? latest(s) : wanted;
  const ride = page === 'ritt' || page === 'vergleich' ? s.rides.find((r) => r.id === id && !r.removed) : undefined, horse = page === 'pferd' ? id : ride && (s.horses.some((h) => h.id === ride.horse) ? ride.horse! : LOOSE);
  const up = above(page, id, horse, list), peek = useSwipeBack(`${page}/${id}`, up);
  // Das Vorlesen beginnt bei der Überschrift der neuen Seite.
  const first = useRef(true);
  useEffect(() => {
    const h = document.querySelector('h1');
    document.title = page === 'sensor' ? 'Sensor – Bascule' : page === 'live' ? 'Live – Bascule' : page && h ? `${h.textContent} – Bascule` : 'Bascule';
    if (first.current) { first.current = false; return; }
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  }, [page, id, s.loaded]);
  const run = useRun(), full = page === 'live' || (page === 'training' && id === 'lauf' && !!run);
  // Noch einmal auf den aktiven Bereich: nach oben, wie überall am iPhone.
  const tab = (to: string, label: string, on: boolean, d: string) => <a href={to} aria-current={on ? 'page' : undefined} onClick={() => { if (on) scrollTo({ top: 0, behavior: 'smooth' }); }}><Icon d={d} width={on ? 2.4 : 1.8} />{label}</a>;
  const pane = list && s.loaded && !!horse;
  return <div className={pane ? 'app with-pane' : full ? 'app on-live' : 'app'}>
    {s.error && <p className="notice" role="alert">{s.error}</p>}
    {pane && <SidePane s={s} horse={horse} ride={ride?.id} part={page === 'ritt' ? part : ''} />}
    <Screen s={s} route={[page, id, part]} />
    {peek && <div className="under" inert><div style={{ marginTop: -scrollOf(up!) }}><Screen s={s} route={parts(up!)} /></div></div>}
    <nav className="nav" aria-label="Hauptbereiche"><div>
      {tab('#/', 'Pferde', !['sensor', 'live', 'konto', 'sicherung', 'einstellungen', 'training'].includes(page), 'M4 20V9l8-5 8 5v11M9 20v-6h6v6')}
      {tab('#/training', 'Training', page === 'training', 'M12 8v5l3 2M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM9 2h6')}
      {tab('#/sensor', 'Sensor', page === 'sensor' || page === 'live', 'M12 12h.01M8 16a6 6 0 0 1 0-8M16 8a6 6 0 0 1 0 8M5 19a10 10 0 0 1 0-14M19 5a10 10 0 0 1 0 14')}
      {tab('#/konto', 'Mehr', page === 'konto' || page === 'sicherung' || page === 'einstellungen', 'M4 7h16M4 12h16M4 17h16')}
    </div></nav>
  </div>;
}
