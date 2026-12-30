import { useState, type FormEvent } from 'react';
import { hasApple } from '../data/apple.ts';
import { addHorse, type Leftover, invite, lastServer, login, logout, newPassword, register, syncNow, type Account, type State } from '../data/store.ts';
import type { Member } from '../sync/server.ts';
import { day, NameSheet, Segments, Sheet, time } from './parts.tsx';
import { MoreTabs } from './SettingsPage.tsx';

const said = (e: unknown) => (e instanceof Error ? e.message : String(e));
const plain = { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false } as const;

export function AccountPage({ s }: { s: State }) {
  return <main className="wide"><MoreTabs now="konto" /><h1 className="hidden">Konto</h1>{s.account && !s.account.ended ? <Signed a={s.account} s={s} /> : <Entry ended={s.account} />}</main>;
}

export type Way = 'login' | 'new' | 'code';
/** first: am Anfang der App, wo „Ohne Konto weiter“ darunter steht */
export function Entry({ ended, first }: { ended: Account | null; first?: Way }) {
  const [way, setWay] = useState<Way>(first ?? (ended || lastServer() ? 'login' : 'new')), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [left, setLeft] = useState<Leftover | null>(null);
  const run = async (f: () => Promise<Leftover | null | void>) => { setBusy(true); setError(null); try { setLeft((await f()) ?? null); } catch (e) { if (said(e) !== 'Abgebrochen.') setError(said(e)); } setBusy(false); };
  const pick = (w: Way) => { setWay(w); setError(null); };
  const send = (form: HTMLFormElement, apple: boolean) => {
    const f = new FormData(form), v = (k: string) => String(f.get(k) ?? ''), p = apple ? 'apple' as const : { email: v('email'), password: v('password') };
    void run(() => (way === 'login' ? login(v('server'), p) : way === 'new' ? register(v('invite'), v('name'), p) : newPassword(v('invite'), v('password'))));
  };
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); send(e.currentTarget, false); };
  return <section className="section stack entry" style={{ paddingTop: 6 }}>
    {ended && <p className="notice" role="alert">Deine Anmeldung ist abgelaufen. Auf diesem Gerät ist noch alles da.</p>}
    {way !== 'code' && <Segments label="Konto" options={[['new', 'Registrieren'], ['login', 'Anmelden']]} value={way} onPick={pick} />}
    <p className="muted">{way === 'new' ? 'Deine Pferde, Ritte und Trainings auf allen deinen Geräten. Sie liegen auf dem eigenen Server, und nur du siehst sie.' : way === 'login' ? 'Danach sind deine Pferde und Ritte auch auf diesem Gerät.' : 'Den Code für ein neues Passwort bekommst du von dem, der den Server verwaltet.'}</p>
    <form key={way} className="stack" onSubmit={submit}>
      {way === 'login' ? <label className="small">Server<input name="server" type="text" inputMode="url" {...plain} autoComplete="off" placeholder="mein.server.de" defaultValue={ended?.at.replace('https://', '') ?? lastServer()} required /></label>
        : <label className="small">{way === 'new' ? 'Einladung' : 'Code'}<input name="invite" type="text" {...plain} autoComplete="off" placeholder="mein.server.de/ABCDE-FGHJK" required /></label>}
      {way === 'new' && <label className="small">Dein Name<input name="name" type="text" maxLength={40} autoComplete="given-name" required /></label>}
      {way !== 'code' && hasApple() && <>
        <button type="button" className="button apple" disabled={busy} onClick={(e) => { const f = e.currentTarget.form!, open = [...f.querySelectorAll<HTMLInputElement>('[name=server], [name=invite], [name=name]')].find((i) => !i.value.trim()); if (open) open.reportValidity(); else send(f, true); }}><svg aria-hidden="true" width="17" height="20" viewBox="0 0 17 20" fill="currentColor"><path d="M13.9 10.6c0-2.2 1.8-3.3 1.9-3.4-1-1.5-2.6-1.7-3.2-1.7-1.4-.1-2.7.8-3.3.8-.7 0-1.8-.8-2.9-.8-1.5 0-2.9.9-3.7 2.2-1.6 2.7-.4 6.8 1.1 9 .8 1.1 1.7 2.3 2.8 2.3 1.1 0 1.6-.7 2.9-.7 1.4 0 1.8.7 3 .7 1.2 0 2-1.1 2.7-2.2.9-1.3 1.2-2.5 1.2-2.6-.1 0-2.5-1-2.5-3.6zM11.7 4c.6-.8 1-1.800.9-2.900-.9 0-2 .6-2.600 1.400-.6.7-1.100 1.700-1 2.800 1 .1 2.100-.5 2.700-1.300z" /></svg>{way === 'new' ? 'Mit Apple registrieren' : 'Mit Apple anmelden'}</button>
        <p className="small muted or">oder mit E-Mail-Adresse</p></>}
      {way !== 'code' && <label className="small">E-Mail-Adresse<input name="email" type="email" {...plain} autoComplete="username" required /></label>}
      <label className="small">{way === 'code' ? 'Neues Passwort' : 'Passwort'}<input name="password" type="password" minLength={way === 'login' ? undefined : 10} autoComplete={way === 'login' ? 'current-password' : 'new-password'} required /></label>
      {way !== 'login' && <p className="small muted">Mindestens zehn Zeichen.</p>}
      {error && <p className="notice" role="alert" style={{ margin: 0 }}>{error}</p>}
      <button className="button" disabled={busy}>{busy ? 'Einen Moment …' : way === 'new' ? 'Registrieren' : way === 'login' ? 'Anmelden' : 'Passwort speichern'}</button>
    </form>
    {way === 'login' && <button type="button" className="link" onClick={() => pick('code')}>Passwort vergessen</button>}
    {way === 'code' && <button type="button" className="link" onClick={() => pick('login')}>Zurück zum Anmelden</button>}
    {way === 'new' && !first && <p className="small muted">Ohne Konto funktioniert die App weiter, nur bleibt dann alles auf diesem Gerät.</p>}
    {left && <Sheet title="Daten eines anderen Kontos" onClose={() => { void left.stop(); setLeft(null); }}>
      <p>Auf diesem Gerät liegen noch Pferde und Ritte, die mit einem anderen Konto abgeglichen wurden.</p>
      <button type="button" className="button" disabled={busy} onClick={() => void run(() => left.go(false))}>Vom Gerät entfernen</button>
      <p className="small muted">Im anderen Konto bleiben sie. Was dort noch nicht abgeglichen war, geht verloren.</p>
      <button type="button" className="button plain" disabled={busy} onClick={() => void run(() => left.go(true))}>In dieses Konto übernehmen</button>
    </Sheet>}
  </section>;
}

function state(a: Account): string {
  const last = a.last ? `Zuletzt abgeglichen: ${day(a.last)}, ${time(a.last)}.` : 'Noch nicht abgeglichen.';
  if (a.left) return `${a.left === 1 ? '1 Ritt wird' : `${a.left} Ritte werden`} noch übertragen.`;
  if (a.busy && !a.last) return 'Wird abgeglichen …';
  return a.error ? `${a.error} ${last} Hier geht nichts verloren, es wird später nachgeholt.` : last;
}

function Signed({ a, s }: { a: Account; s: State }) {
  const [open, setOpen] = useState<'' | 'invite' | 'manage' | 'horse'>(''), [member, setMember] = useState<Member | null>(null);
  return <div className="halves">
    <section className="section stack" style={{ paddingTop: 6 }}><h2>{a.me.name}</h2>
      <p className="muted" style={{ overflowWrap: 'anywhere' }}>{a.me.apple ? 'Angemeldet mit Apple' : a.me.email}<br />{a.at.replace('https://', '')}</p>
      <p className="panel paper" role="status">{state(a)}</p>
      <button type="button" className="button plain" disabled={a.busy} onClick={() => void syncNow()}>Jetzt abgleichen</button>
      <button type="button" className="link" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen('manage')}>Abmelden oder Konto löschen</button>
    </section>
    <section className="section stack"><h2>Deine Pferde</h2>
      {s.horses.length > 0 ? <div>{s.horses.map((h) => <a key={h.id} className="row mid member" href={`#/pferd/${h.id}`}><strong>{h.name}</strong><span aria-hidden="true">›</span></a>)}</div> : <p className="muted">Noch kein Pferd angelegt.</p>}
      <button type="button" className="button" onClick={() => setOpen('horse')}>Pferd anlegen</button>
    </section>
    {a.me.admin && <section className="section stack"><h2>Andere Konten</h2>
      <p className="muted">Du verwaltest den Server. Jedes Konto hat eigene Pferde und Ritte, die nur dort zu sehen sind.</p>
      {a.others.length > 0 && <div>{a.others.map((m) => <div key={m.id} className="row mid member"><strong>{m.name}</strong><button type="button" className="link" aria-label={`Neues Passwort für ${m.name}`} onClick={() => { setMember(m); setOpen('invite'); }}>Neues Passwort</button></div>)}</div>}
      <button type="button" className="button plain" onClick={() => { setMember(null); setOpen('invite'); }}>Jemanden einladen</button>
    </section>}
    {open === 'invite' && <InviteSheet member={member} onClose={() => setOpen('')} />}
    {open === 'horse' && <NameSheet title="Neues Pferd" action="Anlegen" onSave={(n) => addHorse(n)} onClose={() => setOpen('')} />}
    {open === 'manage' && <ManageSheet onClose={() => setOpen('')} />}
  </div>;
}

function InviteSheet({ member, onClose }: { member: Member | null; onClose: () => void }) {
  const [text, setText] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  const make = async () => { setBusy(true); setNote(''); try { setText(await invite(member?.id)); } catch (e) { setNote(said(e)); } setBusy(false); };
  const give = async () => {
    const m = member ? `Neues Passwort für Bascule: in der App Anmelden wählen, dann „Passwort vergessen“, und eintragen: ${text}` : `Einladung zu Bascule: in der App Registrieren wählen und eintragen: ${text}`;
    try { if (navigator.share) await navigator.share({ text: m }); else { await navigator.clipboard.writeText(text); setNote('Kopiert.'); } } catch (e) { if ((e as Error).name !== 'AbortError') setNote('Das Teilen ging nicht. Schreib den Code ab.'); }
  };
  return <Sheet title={member ? `Neues Passwort für ${member.name}` : 'Jemanden einladen'} onClose={onClose}>
    <p>{member ? `Mit dem Code legt ${member.name} ein neues Passwort fest. Alle bisherigen Anmeldungen dieses Kontos enden dann.` : 'Wer die Einladung hat, kann ein eigenes Konto auf deinem Server anlegen, mit eigenen Pferden und Ritten. Deine sieht dort niemand.'}</p>
    {text ? <><p className="panel paper code">{text.replace('https://', '')}</p><p className="small muted">Gilt einmal und sieben Tage lang.</p><button type="button" className="button" onClick={() => void give()}>Weitergeben</button></>
      : <button type="button" className="button" disabled={busy} onClick={() => void make()}>{member ? 'Code erzeugen' : 'Einladung erzeugen'}</button>}
    {note && <p role="status">{note}</p>}
  </Sheet>;
}

function ManageSheet({ onClose }: { onClose: () => void }) {
  const [sure, setSure] = useState(false), [error, setError] = useState('');
  const out = (how: 'leave' | 'delete') => void logout(how).catch((e) => setError(said(e)));
  return <Sheet title="Abmelden" onClose={onClose}>
    <p>Was auf diesem Gerät ist, bleibt hier. Es wird nur nicht mehr abgeglichen.</p>
    <button type="button" className="button" onClick={() => out('leave')}>Abmelden</button>
    {sure ? <><p>Dein Konto und alle deine Pferde und Ritte auf dem Server werden gelöscht. Was auf diesem Gerät ist, bleibt. Zurück kommst du nur mit einer neuen Einladung.</p><button type="button" className="button danger" onClick={() => out('delete')}>Konto endgültig löschen</button></>
      : <button type="button" className="button plain" onClick={() => setSure(true)}>Konto löschen</button>}
    {error && <p role="alert">{error}</p>}
  </Sheet>;
}
