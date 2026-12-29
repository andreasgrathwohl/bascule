import { useEffect, useRef } from 'react';
import { useStore } from '../data/store.ts';
import { HorsePage, HorsesPage, latest, LOOSE, SidePane } from './HorsesPage.tsx';
import { BackupPage } from './BackupPage.tsx';
import { LivePage } from './LivePage.tsx';
import { Icon } from './parts.tsx';
import { RidePage } from './RidePage.tsx';
import { useList, useRoute } from './route.ts';
import { SensorPage } from './SensorPage.tsx';

export function App() {
  const s = useStore(), [asked = '', wanted = '', part = ''] = useRoute(), list = useList();
  // Auf dem großen Tablet gibt es keine leere Startseite: Es beginnt beim zuletzt gerittenen Pferd.
  const start = list && !asked && s.horses.length > 0, page = start ? 'pferd' : asked, id = start ? latest(s) : wanted;
  const ride = page === 'ritt' ? s.rides.find((r) => r.id === id && !r.removed) : undefined, horse = page === 'pferd' ? id : ride && (s.horses.some((h) => h.id === ride.horse) ? ride.horse! : LOOSE);
  // Nach dem Wechsel steht die neue Seite oben, und das Vorlesen beginnt bei ihrer Überschrift.
  const first = useRef(true);
  useEffect(() => {
    const h = document.querySelector('h1');
    document.title = page === 'sensor' ? 'Sensor – Bascule' : page === 'live' ? 'Live – Bascule' : page && h ? `${h.textContent} – Bascule` : 'Bascule';
    if (first.current) { first.current = false; return; }
    scrollTo(0, 0);
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  }, [page, id, s.loaded]);
  let view;
  if (!s.loaded) view = <main>{s.error ? null : <p className="section muted">Lädt …</p>}</main>;
  else if (page === 'sensor') view = <SensorPage s={s} />;
  else if (page === 'live') view = <LivePage s={s} />;
  else if (page === 'sicherung') view = <BackupPage s={s} />;
  else if (page === 'pferd') view = <HorsePage key={id} s={s} id={id} />;
  else if (page === 'ritt') view = <RidePage key={id} s={s} id={id} part={part} />;
  else view = <HorsesPage s={s} />;
  const tab = (to: string, label: string, on: boolean, d: string) => <a href={to} aria-current={on ? 'page' : undefined}><Icon d={d} width={on ? 2.4 : 1.8} />{label}</a>;
  const pane = list && s.loaded && !!horse;
  return <div className={pane ? 'app with-pane' : page === 'live' ? 'app on-live' : 'app'}>
    {s.error && <p className="notice" role="alert">{s.error}</p>}
    {pane && <SidePane s={s} horse={horse} ride={ride?.id} part={part} />}
    {view}
    <nav className="nav" aria-label="Hauptbereiche"><div>
      {tab('#/', 'Pferde', !['sensor', 'live', 'sicherung'].includes(page), 'M4 20V9l8-5 8 5v11M9 20v-6h6v6')}
      {tab('#/sensor', 'Sensor', page === 'sensor' || page === 'live', 'M12 12h.01M8 16a6 6 0 0 1 0-8M16 8a6 6 0 0 1 0 8M5 19a10 10 0 0 1 0-14M19 5a10 10 0 0 1 0 14')}
      {tab('#/sicherung', 'Sicherung', page === 'sicherung', 'M12 3v11M8 10l4 4 4-4M4 15v5h16v-5')}
    </div></nav>
  </div>;
}
