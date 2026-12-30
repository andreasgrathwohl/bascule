import { useEffect, useState } from 'react';
import { buzz, buzzes, setBuzzes, setTalk, setVoice, speak, talk, voiceId, voices } from '../training/voice.ts';
import { choose, good, type Voice } from '../training/voices.ts';
import { watchStatus } from '../training/watch.ts';
import { Segments } from './parts.tsx';
import { LockSettings } from './Gate.tsx';
import { setTheme, theme } from './theme.ts';

/** Reiter unter „Mehr“ */
export const MoreTabs = ({ now }: { now: string }) => <nav className="tabs more" aria-label="Mehr">{[['konto', 'Konto'], ['sicherung', 'Sicherung'], ['einstellungen', 'Einstellungen']].map(([id, t]) => <a key={id} href={`#/${id}`} aria-current={id === now ? 'page' : undefined}>{t}</a>)}</nav>;

export function SettingsPage() {
  const [look, setLook] = useState(theme), [say, setSay] = useState(talk), [vibrate, setVibrate] = useState(buzzes), [silent, setSilent] = useState(false), [watch, setWatch] = useState<Awaited<ReturnType<typeof watchStatus>>>(null);
  const [all, setAll] = useState<Voice[] | null>(null), [picked, setPicked] = useState(voiceId);
  useEffect(() => { void watchStatus().then(setWatch); }, []);
  // Zurück aus den Einstellungen des iPhones: Eine neu geladene Stimme steht gleich da.
  useEffect(() => { const look = () => { if (!document.hidden) void voices().then(setAll); }; look(); document.addEventListener('visibilitychange', look); return () => document.removeEventListener('visibilitychange', look); }, []);
  return <main className="wide"><MoreTabs now="einstellungen" /><h1 className="hidden">Einstellungen</h1><div className="halves">
    <section className="section stack" style={{ paddingTop: 6 }}><h2>Aussehen</h2>
      <Segments label="Aussehen" options={[['auto', 'Wie das Gerät'], ['light', 'Hell'], ['dark', 'Dunkel']]} value={look} onPick={(v) => { setTheme(v); setLook(v); }} /><LockSettings /></section>
    <section className="section stack"><h2>Training</h2>
      <Segments label="Ansagen" options={[['all', 'Alle Ansagen'], ['changes', 'Nur Wechsel'], ['off', 'Stumm']]} value={say} onPick={(v) => { setTalk(v); setSay(v); }} />
      <label className="check"><input type="checkbox" checked={vibrate} onChange={(e) => { setBuzzes(e.target.checked); setVibrate(e.target.checked); }} />Vibrieren</label>
      {!!all?.length && say !== 'off' && <label className="small">Stimme<select value={choose(all, picked).id} onChange={(e) => { setVoice(e.target.value); setPicked(e.target.value); }}>{all.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>}
      {!!all?.length && say !== 'off' && !good(all) && <p className="small muted">Natürlicher klingt eine Premium-Stimme. Lade sie in den iPhone-Einstellungen: Bedienungshilfen, Gesprochene Inhalte, Stimmen, Deutsch. Die Siri-Stimme gibt Apple anderen Apps nicht frei.</p>}
      <button type="button" className="button plain" onClick={() => { buzz('change'); void speak('Galopp. Intervall 1 von 3, 4 Minuten, Tempo 400.').then((ok) => setSilent(!ok)); }}>Probehören</button>
      {silent && <p role="alert">Dieses Gerät hat keine deutsche Stimme. Lade sie in den Einstellungen des Geräts unter Sprachausgabe.</p>}
      <p className="small muted">Mit Kopfhörer im Ohr hörst du die Ansagen auch im Wind. Lass die App offen und sperre die Tasten: Bei gesperrtem Bildschirm kommen statt der Stimme nur Mitteilungen zu den Wechseln.</p>
      {watch && <p className="small muted">{!watch.paired ? 'Keine Apple Watch gekoppelt.' : watch.installed ? 'Bascule ist auf deiner Apple Watch.' : 'Bascule fehlt noch auf deiner Apple Watch. Installiere es in der Watch-App.'}</p>}</section>
  </div></main>;
}
