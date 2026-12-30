import { useEffect, useState } from 'react';
import { hasPhone, phone, type ServerState } from '../sensor/phone.ts';
import { Sheet } from './parts.tsx';

const host = (a: string) => { try { return new URL(a).host; } catch { return a; } };

/** Ritte vom iPhone während der Aufnahme an den eigenen Server schicken. Aus, bis jemand eine Adresse einträgt. */
export function ServerSettings() {
  const [now, setNow] = useState<ServerState | null>(null), [open, setOpen] = useState(false), [address, setAddress] = useState(''), [key, setKey] = useState(''), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { if (!hasPhone()) return; const look = () => void phone.server({}).then(setNow, () => {}); look(); const t = setInterval(look, 5000); return () => clearInterval(t); }, []);
  if (!now) return null;
  const save = async (a: string, k: string) => {
    setBusy(true); setError(null);
    try { setNow(await phone.server({ address: a, key: k })); setOpen(false); setKey(''); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };
  // „mein.server.de“ genügt; einen Schrägstrich am Ende nimmt niemand wichtig.
  const full = address.trim().replace(/\/+$/, '').replace(/^(?!https?:\/\/)(?=.)/i, 'https://');
  return <section className="section stack"><h2>Eigener Server</h2>
    <p className="small muted">{now.address ? `Aufnahmen mit dem iPhone gehen schon beim Reiten an ${host(now.address)}, samt Ort. ${now.state === 'error' ? `${now.reason} Es geht später weiter, auf dem iPhone fehlt nichts.` : now.pending ? 'Gerade wird übertragen.' : 'Alles übertragen.'}` : 'Aufnahmen mit dem iPhone schon beim Reiten an deinen eigenen Server schicken.'}</p>
    <button type="button" className="button plain" onClick={() => { setAddress(now.address); setError(null); setOpen(true); }}>{now.address ? 'Server ändern' : 'Server eintragen'}</button>
    {open && <Sheet title="Eigener Server" onClose={() => setOpen(false)}>
      <label className="small">Adresse<input type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} placeholder="bascule.example.de" value={address} onChange={(e) => setAddress(e.target.value)} /></label>
      <label className="small">Schlüssel zum Senden<input type="text" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} /></label>
      {error && <p role="alert">{error}</p>}
      <button type="button" className="button" disabled={busy || !address.trim() || !key.trim()} onClick={() => void save(full, key.trim())}>{busy ? 'Prüft …' : 'Prüfen und speichern'}</button>
      {now.address && <button type="button" className="button plain" disabled={busy} onClick={() => void save('', '')}>Nicht mehr senden</button>}
      <p className="small muted">Übertragen werden Bewegung und Ort der Ritte, etwa 12 MB je Stunde.</p>
    </Sheet>}
  </section>;
}
