// Nimmt Ritte an, während sie laufen (docs/SERVER.md). Ohne fremde Pakete.
//   POST /ritt/<Kennung>?ab=<Byte>   hängt an, nur mit dem Schlüssel zum Senden
//   GET  /ritte, GET /ritt/<Kennung>?ab=<Byte>   nur mit dem Schlüssel zum Lesen
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { open, readdir, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const PIECE = 1 << 20, RIDE = 400 << 20, ID = /^[A-Za-z0-9-]{1,64}$/;

/** Beim ersten Start erzeugt und behalten. Zwei Schlüssel: Wer das Handy hat, kann damit nichts lesen. */
export function keysIn(folder) {
  mkdirSync(folder, { recursive: true });
  const file = `${folder}/schluessel.json`;
  if (!existsSync(file)) writeFileSync(file, JSON.stringify({ senden: randomBytes(18).toString('base64url'), lesen: randomBytes(18).toString('base64url') }), { mode: 0o600 });
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function receiver(folder, keys) {
  const busy = new Set(), sizeOf = (f) => stat(f).then((s) => s.size, () => 0);
  const may = (req, key) => { const a = Buffer.from(req.headers.authorization ?? ''), b = Buffer.from(`Bearer ${key}`); return a.length === b.length && timingSafeEqual(a, b); };
  return createServer(async (req, res) => {
    const say = (code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
    try {
      const url = new URL(req.url, 'http://x'), id = url.pathname.match(/^\/ritt\/([^/]+)$/)?.[1], from = Number(url.searchParams.get('ab') ?? 0);
      if (req.method === 'GET' && url.pathname === '/health') return say(200, { ok: true });
      if (!may(req, req.method === 'POST' ? keys.senden : keys.lesen)) return say(401, { error: 'Schlüssel falsch' });
      if (req.method === 'POST' && url.pathname === '/probe') return say(200, { ok: true });
      if (req.method === 'GET' && url.pathname === '/ritte') {
        const names = (await readdir(folder)).filter((n) => n.endsWith('.bsc'));
        return say(200, await Promise.all(names.map(async (n) => { const s = await stat(`${folder}/${n}`); return { id: n.slice(0, -4), size: s.size, changed: s.mtime.toISOString() }; })));
      }
      if (!id || !ID.test(id) || !Number.isSafeInteger(from) || from < 0) return say(404, { error: 'Unbekannt' });
      const file = `${folder}/${id}.bsc`, size = await sizeOf(file);
      if (req.method === 'GET') {
        if (!size) return say(404, { error: 'Unbekannt' });
        if (from >= size) { res.writeHead(204, { 'x-size': size }); return res.end(); }
        res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': size - from, 'x-size': size, 'cache-control': 'no-store' });
        return createReadStream(file, { start: from, end: size - 1 }).on('error', () => res.destroy()).pipe(res);
      }
      if (req.method !== 'POST') return say(405, { error: 'Geht nicht' });
      const parts = []; let n = 0;
      for await (const c of req) { n += c.length; if (n > PIECE) { say(413, { error: 'Stück zu groß' }); return req.destroy(); } parts.push(c); }
      if (busy.has(id)) return say(503, { error: 'Gleich noch einmal' });
      busy.add(id);
      try {
        // Passt der Anschluss nicht, sagt die Größe dem Handy, wo es weitergeht. Doppeltes landet so nie in der Datei.
        const now = await sizeOf(file);
        if (from !== now) return say(409, { size: now });
        if (now + n > RIDE) return say(413, { error: 'Ritt zu groß' });
        const f = await open(file, 'a', 0o600);
        try { await f.writeFile(Buffer.concat(parts)); await f.sync(); } finally { await f.close(); }
        return say(200, { size: now + n });
      } finally { busy.delete(id); }
    } catch (e) { console.error(e.message); if (!res.headersSent) say(500, { error: 'Fehler im Server' }); else res.destroy(); }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folder = process.env.ORDNER ?? '/daten', keys = keysIn(folder), port = Number(process.env.PORT ?? 8080);
  const s = receiver(folder, keys).listen(port, () => console.log(`Bereit auf ${port}.\nSchlüssel für die App (senden): ${keys.senden}\nSchlüssel zum Auswerten (lesen): ${keys.lesen}`));
  for (const n of ['SIGTERM', 'SIGINT']) process.on(n, () => { s.close(() => process.exit(0)); s.closeIdleConnections(); });
}
