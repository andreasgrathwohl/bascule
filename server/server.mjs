// Konten, Abgleich und Aufzeichnungen für Bascule (docs/SERVER.md). Ohne fremde Pakete.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdir, open, readdir, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { Accounts, newCode, Refused } from './accounts.mjs';
import { Records } from './records.mjs';

const PIECE = 1 << 20, TALK = 16 << 20, RIDE = 400 << 20, ID = /^[A-Za-z0-9-]{1,64}$/;
// So heißen die Seiten in der App auf iPhone und Android. Anderen Webseiten antwortet der Browser nicht weiter.
const ORIGINS = ['capacitor://localhost', 'https://localhost'];

/** Beim ersten Start erzeugt und behalten. senden und lesen sind für Aufnahmen ohne Konto und zum Prüfen von Ritten. */
export function keysIn(folder) {
  mkdirSync(folder, { recursive: true });
  const file = `${folder}/schluessel.json`, have = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}, key = () => randomBytes(18).toString('base64url');
  const keys = { senden: have.senden ?? key(), lesen: have.lesen ?? key(), einrichten: have.einrichten ?? newCode() };
  if (Object.keys(keys).some((k) => !have[k])) writeFileSync(file, JSON.stringify(keys), { mode: 0o600 });
  return keys;
}

export function receiver(folder, keys, { apple, origins = [] } = {}) {
  const db = new DatabaseSync(`${folder}/bascule.db`);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA synchronous = FULL;');
  const accounts = new Accounts(db, { setup: keys.einrichten, ...(apple ? { apple } : {}) }), path = (account, id) => `${folder}/${account ? `${account}/` : ''}${id}.bsc`, records = new Records(db, (account, id) => void rm(path(account, id), { force: true }).catch((e) => console.error(e.message)));
  const busy = new Set(), sizeOf = (f) => stat(f).then((s) => s.size, () => 0);
  const has = (req, key) => { const a = Buffer.from(req.headers.authorization ?? ''), b = Buffer.from(`Bearer ${key}`); return a.length === b.length && timingSafeEqual(a, b); };
  async function body(req, most) {
    const parts = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > most) throw new Refused(413, 'Zu groß'); parts.push(c); }
    return Buffer.concat(parts);
  }
  const json = async (req, most = 1 << 16) => { try { const x = JSON.parse((await body(req, most)).toString('utf8') || '{}'); if (x && typeof x === 'object') return x; } catch (e) { if (e instanceof Refused) throw e; } throw new Refused(400, 'Unverständlich'); };

  const server = createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin && (ORIGINS.includes(origin) || origins.includes(origin))) for (const [k, v] of [['access-control-allow-origin', origin], ['vary', 'origin'], ['access-control-allow-headers', 'authorization, content-type'], ['access-control-allow-methods', 'GET, POST'], ['access-control-max-age', '86400']]) res.setHeader(k, v);
    const say = (code, x) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(x)); };
    try {
      if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
      const url = new URL(req.url, 'http://x'), at = `${req.method} ${url.pathname}`;
      // Den Kopf setzt Cloudflare. Ohne Tunnel davor zählt die Verbindung.
      const from = String(req.headers['cf-connecting-ip'] ?? req.socket.remoteAddress);
      if (at === 'GET /health') return say(200, { ok: true });
      if (at === 'POST /konto/nonce') return say(200, { nonce: accounts.nonce() });
      if (at === 'POST /konto/anlegen') { const b = await json(req); return say(200, await accounts.guarded(from, () => accounts.create(b))); }
      if (at === 'POST /konto/anmelden') { const b = await json(req); return say(200, await accounts.guarded(from, () => accounts.enter(b))); }
      if (at === 'POST /konto/passwort') { const b = await json(req); return say(200, await accounts.guarded(from, () => accounts.renew(b))); }

      const who = accounts.who(req.headers.authorization), no = () => say(401, { error: 'Melde dich neu an.' });
      if (at === 'POST /probe') return who || has(req, keys.senden) ? say(200, { ok: true }) : no();
      const id = url.pathname.match(/^\/ritt\/([^/]+)$/)?.[1];
      if (!who && !(req.method === 'POST' ? id && has(req, keys.senden) : has(req, keys.lesen))) return no();
      if (at === 'GET /ritte') {
        // Mit Konto nur das eigene. Der Schlüssel zum Prüfen sieht alles und nennt das Konto dazu.
        const of = async (konto) => { const names = (await readdir(konto ? `${folder}/${konto}` : folder).catch(() => [])).filter((n) => n.endsWith('.bsc')); return (await Promise.all(names.map(async (n) => { const s = await stat(path(konto, n.slice(0, -4))).catch(() => null); return s && { id: n.slice(0, -4), size: s.size, changed: s.mtime.toISOString(), ...(who || !konto ? {} : { konto }) }; }))).filter(Boolean); };
        return say(200, (await Promise.all((who ? [who.id] : ['', ...accounts.members().map((m) => m.id)]).map(of))).flat());
      }
      if (id) {
        const konto = who ? who.id : url.searchParams.get('konto') ?? '';
        if (!ID.test(id) || (konto && !ID.test(konto))) return say(404, { error: 'Unbekannt' });
        return await piece(req, res, say, url, konto, id);
      }
      if (!who) return no();
      if (at === 'GET /konto') return say(200, accounts.about(who.id));
      if (at === 'POST /abgleich') return say(200, { ...records.exchange(who.id, await json(req, TALK)), ...accounts.about(who.id) });
      if (at === 'POST /konto/einladen') return !accounts.runs(who.id) ? say(403, { error: 'Einladen kann nur, wer den Server verwaltet.' }) : say(200, { code: accounts.code((await json(req)).account ?? null) });
      if (at === 'POST /konto/abmelden') { accounts.leave(who.hash); return say(200, { ok: true }); }
      if (at === 'POST /konto/loeschen') { accounts.remove(who.id); await rm(`${folder}/${who.id}`, { recursive: true, force: true }); return say(200, { ok: true }); }
      return say(404, { error: 'Unbekannt' });
    } catch (e) {
      if (res.headersSent) return res.destroy();
      if (e instanceof Refused) return say(e.code, { error: e.message });
      console.error(e.message); say(500, { error: 'Fehler im Server' });
    }
  });

  /** Aufzeichnungen wachsen nur am Ende: POST hängt ab ?ab=<Byte> an, GET liefert von ?ab= bis ?bis=. */
  async function piece(req, res, say, url, konto, id) {
    const from = Number(url.searchParams.get('ab') ?? 0), file = path(konto, id);
    if (!Number.isSafeInteger(from) || from < 0) return say(404, { error: 'Unbekannt' });
    if (req.method === 'GET') {
      const size = await sizeOf(file), end = Math.min(size, Number(url.searchParams.get('bis')) || size);
      if (!size) return say(404, { error: 'Unbekannt' });
      if (from >= end) { res.writeHead(204); return res.end(); }
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': end - from, 'cache-control': 'no-store' });
      return createReadStream(file, { start: from, end: end - 1 }).on('error', () => res.destroy()).pipe(res);
    }
    if (req.method !== 'POST') return say(405, { error: 'Geht nicht' });
    const data = await body(req, PIECE);
    if (records.removed(konto, id)) return say(410, { error: 'Dieser Ritt ist gelöscht.' });
    if (busy.has(file)) return say(503, { error: 'Gleich noch einmal' });
    busy.add(file);
    try {
      // Passt der Anschluss nicht, sagt die Größe dem Gerät, wo es weitergeht. Doppeltes landet so nie in der Datei.
      const now = await sizeOf(file);
      if (from !== now) return say(409, { size: now });
      if (now + data.length > RIDE) return say(413, { error: 'Ritt zu groß' });
      if (konto) await mkdir(`${folder}/${konto}`, { recursive: true });
      const f = await open(file, 'a', 0o600);
      try { await f.writeFile(data); await f.sync(); } finally { await f.close(); }
      return say(200, { size: now + data.length });
    } finally { busy.delete(file); }
  }
  server.accounts = accounts;
  server.on('close', () => db.close());
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folder = process.env.ORDNER ?? '/daten', keys = keysIn(folder), port = Number(process.env.PORT ?? 8080), here = process.env.ADRESSE || '<Adresse dieses Servers>', s = receiver(folder, keys);
  // docker exec bascule node server.mjs passwort <E-Mail>: Rettung, wenn auch das verwaltende Konto nicht mehr hineinkommt
  if (process.argv[2] === 'passwort') { const m = s.accounts.byEmail(process.argv[3] ?? ''); console.log(m ? `Code für ein neues Passwort: ${here}/${s.accounts.code(m)}` : 'Kein Konto mit dieser Adresse.'); process.exit(m ? 0 : 1); }
  s.listen(port, () => console.log(`Bereit auf ${port}.\n${s.accounts.empty ? `Noch kein Konto. Einladung für das erste: ${here}/${keys.einrichten}` : `${s.accounts.members().length} Konten.`}\nSchlüssel zum Auswerten (lesen): ${keys.lesen}`));
  for (const n of ['SIGTERM', 'SIGINT']) process.on(n, () => { s.close(() => process.exit(0)); s.closeIdleConnections(); });
}
