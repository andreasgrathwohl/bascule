import type { Place } from 'bascule-auswertung';
import { useState } from 'react';
import { startPhone, type State } from '../data/store.ts';
import type { Sport } from '../sensor/protocol.ts';
import { Segments, Sheet } from './parts.tsx';
import { go } from './route.ts';
import { lastSport, setLastSport } from './SensorPage.tsx';

const PLACE = 'bascule.iphone', HORSE = 'bascule.pferd';
export const lastPlace = () => (localStorage.getItem(PLACE) === 'saddle' ? 'saddle' : 'rider') as Place, setLastPlace = (p: Place) => localStorage.setItem(PLACE, p);
export const PLACES: [Place, string][] = [['rider', 'Am Reiter'], ['saddle', 'Am Sattel']];
export const WHERE: Record<Place, string> = {
  rider: 'Eng am Körper, etwa in der Innentasche der Jacke. Misst Gangarten, Hand, Takt, Tempo und Strecke, aber keine Sprünge und keine vertikale Bewegung.',
  saddle: 'Fest in einer Tasche an Sattel oder Schabracke, es darf nicht schlackern. Misst auch Sprünge und vertikale Bewegung, gröber als der Sensor.',
};

/** Reiten ohne eigenen Sensor: drei Angaben, dann läuft es. */
export function PhoneSheet({ s, onClose }: { s: State; onClose: () => void }) {
  const last = localStorage.getItem(HORSE), [horse, setHorse] = useState(s.horses.find((h) => h.id === last)?.id ?? (s.horses.length === 1 ? s.horses[0].id : '')), [sport, setSport] = useState<Sport>(lastSport), [place, setPlace] = useState(lastPlace), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true); setError(null); setLastSport(sport); setLastPlace(place); if (horse) localStorage.setItem(HORSE, horse);
    try { await startPhone(sport, horse || null, place); onClose(); go('/live'); } catch (e) { setError(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };
  return <Sheet title="Mit dem iPhone aufnehmen" onClose={onClose}>
    {s.horses.length > 0 && <label className="small">Pferd<select value={horse} onChange={(e) => setHorse(e.target.value)}><option value="">Später zuordnen</option>{s.horses.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>}
    <Segments label="Sportart" options={[[1, 'Dressur'], [2, 'Springen'], [3, 'Gelände']]} value={sport} onPick={setSport} />
    <div><p className="small" style={{ marginBottom: 4 }}>Wo steckt das iPhone?</p><Segments label="Wo steckt das iPhone?" options={PLACES} value={place} onPick={setPlace} /><p className="small muted" style={{ marginTop: 6 }}>{WHERE[place]}</p></div>
    {error && <p role="alert">{error}</p>}
    <button type="button" className="button" disabled={busy} onClick={() => void start()}>Aufnahme starten</button>
    <p className="small muted">Läuft auch bei gesperrtem Bildschirm, wenn du den Standort erlaubst.</p>
  </Sheet>;
}
