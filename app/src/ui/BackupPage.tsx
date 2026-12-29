import { useRef, useState } from 'react';
import type { Backup, Plan } from '../data/backup.ts';
import { lastSaved, openBackup, restoreBackup, saveBackup, unsaved, type State } from '../data/store.ts';
import { MoreTabs } from './SettingsPage.tsx';
import { day, time } from './parts.tsx';

const rides = (n: number) => (n === 1 ? '1 Ritt' : `${n} Ritte`), size = (b: number) => (b < 1e6 ? 'unter 1 MB' : b < 1e9 ? `etwa ${Math.round(b / 1e6)} MB` : `etwa ${(b / 1e9).toLocaleString('de-DE', { maximumFractionDigits: 1 })} GB`);

export function BackupPage({ s }: { s: State }) {
  const { phase, share, note, error } = s.backup, [found, setFound] = useState<{ backup: Backup; plan: Plan } | null>(null), [deleted, setDeleted] = useState(false), input = useRef<HTMLInputElement>(null);
  const own = s.rides.filter((r) => !r.removed && r.state !== 'loading'), last = lastSaved(), open = unsaved(s.rides), busy = phase !== 'idle' || s.sensor.phase === 'transfer', p = found?.plan, count = p ? p.add.length + (deleted ? p.deleted.length : 0) : 0;
  const bar = <><div className="bar"><i style={{ width: `${share * 100}%` }} /></div><p className="small muted">{Math.floor(share * 100)} %. App so lange offen lassen.</p></>;
  return <main className="wide"><MoreTabs now="sicherung" />
    <h1 className="hidden">Sicherung</h1>
    {error && <p className="notice" role="alert">{error}</p>}
    {note && <p className="notice good" role="status">{note}</p>}
    <div className="halves first">
      <section className="section stack"><h2>Sichern</h2>
        <p>Alle Pferde, Ritte und Trainings in einer Datei. Lege sie dort ab, wo sie sicher ist, etwa in Dateien, iCloud oder auf dem Computer.</p>
        <p className="panel paper">{!own.length ? 'Noch kein Ritt auf diesem Gerät.' : <><strong>{rides(own.length)}, {size(own.reduce((a, r) => a + r.pages * 2048, 0))}</strong><br />{last ? `Zuletzt gesichert: ${day(last.at)}, ${time(last.at)}` : 'Noch nie gesichert'}{open > 0 && `. ${rides(open)} ${open === 1 ? 'fehlt' : 'fehlen'} in der letzten Sicherung.`}</>}</p>
        {phase === 'save' ? bar : <button type="button" className="button" disabled={busy || (!own.length && !s.horses.length)} onClick={() => void saveBackup()}>Sicherung erstellen</button>}
        <p className="small muted">Die Datei ist nicht verschlüsselt und enthält auch, wo im Gelände geritten wurde.</p>
      </section>
      <section className="section stack"><h2>Einspielen</h2>
        <p>Für ein neues Handy oder das Tablet: dort die Datei öffnen. Was schon da ist, bleibt unverändert.</p>
        <input ref={input} type="file" hidden aria-label="Sicherungsdatei" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; setDeleted(false); if (f) void openBackup(f).then(setFound); }} />
        {found && p && phase === 'idle' && <div className="panel paper stack">
          <p><strong>Sicherung: {day(found.backup.made)}, {time(found.backup.made)}</strong><br />{p.add.length ? `${rides(p.add.length)} neu` : 'Kein neuer Ritt'}{p.known > 0 && `, ${p.known} schon hier`}</p>
          {p.deleted.length > 0 && <label className="check"><input type="checkbox" checked={deleted} onChange={(e) => setDeleted(e.target.checked)} />{rides(p.deleted.length)} zurückholen, {p.deleted.length === 1 ? 'der' : 'die'} hier gelöscht {p.deleted.length === 1 ? 'wurde' : 'wurden'}</label>}
          <button type="button" className="button" disabled={busy} onClick={() => { void restoreBackup(found.backup, deleted); setFound(null); }}>{count ? `${rides(count)} einspielen` : 'Pferde abgleichen'}</button>
        </div>}
        {phase === 'restore' ? bar : <button type="button" className="button plain" disabled={busy} onClick={() => input.current?.click()}>{found ? 'Andere Datei wählen' : 'Datei wählen'}</button>}
        {s.sensor.phase === 'transfer' && <p className="small muted">Erst wenn die Übertragung vom Sensor fertig ist.</p>}
      </section>
    </div>
  </main>;
}
