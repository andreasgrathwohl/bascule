// Konten: E-Mail mit Passwort oder Apple. Anlegen kann nur, wer einen Code hat; der Server steht im Internet
// und kennt Orte. Gespeichert werden nur Prüfwerte von Passwörtern, Codes und Anmeldungen.
import { createHash, createPublicKey, randomBytes, randomUUID, scrypt, timingSafeEqual, verify } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt), COST = { N: 1 << 15, r: 8, p: 1, maxmem: 1 << 26 }, DAY = 864e5;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const sha = (s) => createHash('sha256').update(s).digest('hex');
/** Zehn Zeichen ohne verwechselbare, 50 Bit */
export const newCode = () => { const c = [...randomBytes(10)].map((b) => LETTERS[b & 31]).join(''); return `${c.slice(0, 5)}-${c.slice(5)}`; };
const plainCode = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Fehler, deren Satz der Mensch in der App liest */
export class Refused extends Error { constructor(code, text) { super(text); this.code = code; } }

async function seal(password) { const salt = randomBytes(16); return `${salt.toString('hex')}.${(await derive(password.normalize('NFC'), salt, 32, COST)).toString('hex')}`; }
async function opens(password, sealed) { const [salt, hash] = sealed.split('.'); return timingSafeEqual(await derive(password.normalize('NFC'), Buffer.from(salt, 'hex'), 32, COST), Buffer.from(hash, 'hex')); }

/** Prüft, dass Apple diese Anmeldung für diese App und diesen Augenblick ausgestellt hat. */
export function appleCheck({ audience = 'app.bascule.pferd', keys = async () => (await (await fetch('https://appleid.apple.com/auth/keys', { signal: AbortSignal.timeout(8000) })).json()).keys } = {}) {
  let known = [];
  return async (token, nonce) => {
    const wrong = new Refused(401, 'Die Anmeldung bei Apple hat nicht geklappt. Versuch es noch einmal.');
    const [h, p, s] = String(token ?? '').split('.');
    if (!s) throw wrong;
    let head, claims;
    try { head = JSON.parse(Buffer.from(h, 'base64url')); claims = JSON.parse(Buffer.from(p, 'base64url')); } catch { throw wrong; }
    if (head.alg !== 'RS256') throw wrong;
    if (!known.some((k) => k.kid === head.kid)) try { known = await keys(); } catch { throw new Refused(503, 'Der Server erreicht Apple gerade nicht.'); }
    const jwk = known.find((k) => k.kid === head.kid);
    if (!jwk || !verify('RSA-SHA256', Buffer.from(`${h}.${p}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(s, 'base64url'))) throw wrong;
    if (claims.iss !== 'https://appleid.apple.com' || claims.aud !== audience || !(claims.exp * 1000 > Date.now()) || claims.nonce !== sha(nonce) || typeof claims.sub !== 'string') throw wrong;
    return { sub: claims.sub, email: typeof claims.email === 'string' ? claims.email : null };
  };
}

export class Accounts {
  constructor(db, { setup, apple = appleCheck() }) {
    this.db = db; this.setup = setup; this.apple = apple; this.nonces = new Map(); this.failed = new Map();
    db.exec(`CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE, password TEXT, apple TEXT UNIQUE, made INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS logins (hash TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, made INTEGER NOT NULL, used INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS codes (hash TEXT PRIMARY KEY, account TEXT REFERENCES accounts(id) ON DELETE CASCADE, until INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS stable (id TEXT PRIMARY KEY) STRICT;`);
    /** Jedes Konto hat seinen eigenen Stand. Ein neu aufgesetzter Server hat eine andere Kennung: Dann gleicht jedes Gerät von vorn ab. */
    this.stable = db.prepare('SELECT id FROM stable').get()?.id ?? randomUUID();
    db.prepare('INSERT OR IGNORE INTO stable VALUES (?)').run(this.stable);
  }
  get empty() { return this.db.prepare('SELECT count(*) n FROM accounts').get().n === 0; }
  members() { return this.db.prepare('SELECT id, name FROM accounts ORDER BY made').all(); }

  /** Bremst Raten: je Absender 10 und insgesamt 60 Fehlversuche in 15 Minuten. */
  brake(from) {
    const now = Date.now();
    for (const [k, v] of this.failed) { const left = v.filter((t) => now - t < 9e5); if (left.length) this.failed.set(k, left); else this.failed.delete(k); }
    const own = this.failed.get(from)?.length ?? 0, sum = [...this.failed.values()].reduce((a, v) => a + v.length, 0);
    if (own >= 10 || sum >= 60) throw new Refused(429, 'Zu viele Versuche. Warte eine Viertelstunde.');
  }
  async guarded(from, f) {
    this.brake(from);
    // Vorher zählen: Sonst liefen viele gleichzeitige Versuche an der Bremse vorbei.
    const mark = Date.now() + Math.random();
    this.failed.set(from, [...(this.failed.get(from) ?? []), mark]);
    const forget = () => this.failed.set(from, (this.failed.get(from) ?? []).filter((t) => t !== mark));
    try { const out = await f(); forget(); return out; } catch (e) { if (!(e instanceof Refused) || ![401, 403].includes(e.code)) forget(); throw e; }
  }

  nonce() { const n = randomBytes(24).toString('base64url'), now = Date.now(); for (const [k, t] of this.nonces) if (now - t > 6e5) this.nonces.delete(k); if (this.nonces.size > 500) throw new Refused(429, 'Gerade ist zu viel los.'); this.nonces.set(n, now); return n; }
  async fromApple({ token, nonce } = {}) { if (!this.nonces.delete(nonce)) throw new Refused(401, 'Das hat zu lange gedauert. Versuch es noch einmal.'); return this.apple(token, nonce); }

  byEmail(e) { return this.db.prepare('SELECT id FROM accounts WHERE email = ?').get(String(e).trim().toLowerCase())?.id; }
  login(id) { const token = randomBytes(32).toString('base64url'), now = Date.now(); this.db.prepare('INSERT INTO logins VALUES (?, ?, ?, ?)').run(sha(token), id, now, now); return { token, ...this.about(id) }; }
  /** Das älteste Konto verwaltet den Server: Nur es lädt ein und hilft bei vergessenen Passwörtern. */
  runs(id) { return this.members()[0]?.id === id; }
  about(id) { const a = this.db.prepare('SELECT id, name, email, apple FROM accounts WHERE id = ?').get(id), admin = this.runs(id); return { me: { id: a.id, name: a.name, email: a.email, apple: !!a.apple, admin }, others: admin ? this.members().filter((m) => m.id !== id) : [], stable: `${this.stable}.${id}` }; }
  /** Wer meldet sich mit dieser Kopfzeile? Nach einem Jahr ohne Nutzung erlischt die Anmeldung. */
  who(header) {
    const token = /^Bearer ([\w-]{43})$/.exec(header ?? '')?.[1], now = Date.now(), row = token && this.db.prepare('SELECT account, used FROM logins WHERE hash = ?').get(sha(token));
    if (!row || now - row.used > 365 * DAY) return null;
    if (now - row.used > DAY) this.db.prepare('UPDATE logins SET used = ? WHERE hash = ?').run(now, sha(token));
    return { id: row.account, hash: sha(token) };
  }

  /** Einladung für jemand Neuen, oder mit account ein neues Passwort für ein bestehendes Konto */
  code(account = null) {
    const a = account && this.db.prepare('SELECT email FROM accounts WHERE id = ?').get(account);
    if (account && !a) throw new Refused(404, 'Dieses Konto gibt es nicht.');
    if (a && !a.email) throw new Refused(400, 'Dieses Konto meldet sich mit Apple an und braucht kein Passwort.');
    const c = newCode();
    this.db.prepare('DELETE FROM codes WHERE until < ?').run(Date.now());
    this.db.prepare('INSERT INTO codes VALUES (?, ?, ?)').run(sha(plainCode(c)), account, Date.now() + 7 * DAY);
    return c;
  }
  codeRow(code) {
    const c = plainCode(code);
    if (c && this.empty && c === plainCode(this.setup)) return { account: null };
    return this.db.prepare('SELECT hash, account FROM codes WHERE hash = ? AND until > ?').get(sha(c), Date.now());
  }

  static email(x) { const e = String(x ?? '').trim().toLowerCase(); if (e.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Refused(400, 'Diese E-Mail-Adresse stimmt nicht.'); return e; }
  static password(x) { const p = String(x ?? ''); if (p.length < 10 || p.length > 200) throw new Refused(400, 'Das Passwort braucht mindestens zehn Zeichen.'); return p; }

  async create({ code, name, email, password, apple }) {
    const invite = this.codeRow(code);
    if (!invite || invite.account) throw new Refused(403, 'Die Einladung stimmt nicht oder ist abgelaufen.');
    const called = String(name ?? '').trim().slice(0, 40);
    if (!called) throw new Refused(400, 'Wie heißt du? Der Name fehlt noch.');
    const id = randomUUID(), from = apple ? await this.fromApple(apple) : null, mail = from ? null : Accounts.email(email), sealed = from ? null : await seal(Accounts.password(password));
    if (from && this.db.prepare('SELECT 1 FROM accounts WHERE apple = ?').get(from.sub)) throw new Refused(409, 'Mit dieser Apple-ID gibt es schon ein Konto. Melde dich damit an.');
    if (mail && this.db.prepare('SELECT 1 FROM accounts WHERE email = ?').get(mail)) throw new Refused(409, 'Mit dieser Adresse gibt es schon ein Konto. Melde dich damit an.');
    // Ab hier ohne Warten: Jede Einladung gilt genau einmal, auch bei zwei gleichzeitigen Versuchen.
    const now = this.codeRow(code);
    if (!now || now.account || (now.hash && !this.db.prepare('DELETE FROM codes WHERE hash = ?').run(now.hash).changes)) throw new Refused(403, 'Die Einladung ist schon benutzt.');
    this.db.prepare('INSERT INTO accounts VALUES (?, ?, ?, ?, ?, ?)').run(id, called, mail ?? (this.db.prepare('SELECT 1 FROM accounts WHERE email = ?').get(from.email?.toLowerCase() ?? '') ? null : from.email?.toLowerCase() ?? null), sealed, from?.sub ?? null, Date.now());
    return this.login(id);
  }

  async enter({ email, password, apple }) {
    if (apple) {
      const from = await this.fromApple(apple), a = this.db.prepare('SELECT id FROM accounts WHERE apple = ?').get(from.sub);
      if (!a) throw new Refused(404, 'Mit dieser Apple-ID gibt es hier noch kein Konto. Registriere dich mit einer Einladung.');
      return this.login(a.id);
    }
    const a = this.db.prepare('SELECT id, password FROM accounts WHERE email = ?').get(String(email ?? '').trim().toLowerCase());
    // Auch ohne Konto rechnen, sonst verriete die Dauer, welche Adressen es gibt.
    const ok = await opens(String(password ?? '').slice(0, 200), a?.password ?? `${'0'.repeat(32)}.${'0'.repeat(64)}`);
    if (!ok || !a?.password) throw new Refused(401, 'E-Mail-Adresse oder Passwort stimmt nicht.');
    return this.login(a.id);
  }

  async renew({ code, password }) {
    const row = this.codeRow(code);
    if (!row?.account) throw new Refused(403, 'Der Code stimmt nicht oder ist abgelaufen.');
    const a = this.db.prepare('SELECT email FROM accounts WHERE id = ?').get(row.account);
    if (!a.email) throw new Refused(400, 'Dieses Konto meldet sich mit Apple an und braucht kein Passwort.');
    const sealed = await seal(Accounts.password(password));
    if (!this.db.prepare('DELETE FROM codes WHERE hash = ?').run(row.hash).changes) throw new Refused(403, 'Der Code ist schon benutzt.');
    this.db.prepare('UPDATE accounts SET password = ? WHERE id = ?').run(sealed, row.account);
    this.db.prepare('DELETE FROM logins WHERE account = ?').run(row.account);
    return this.login(row.account);
  }
  leave(hash) { this.db.prepare('DELETE FROM logins WHERE hash = ?').run(hash); }
  remove(id) { this.db.prepare('DELETE FROM accounts WHERE id = ?').run(id); }
}
