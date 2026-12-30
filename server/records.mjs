// Der Stand eines Kontos: Pferde, Ereignisse, Ritte, Pläne, Trainings. Kein Konto sieht das andere. Jede Änderung bekommt eine fortlaufende
// Nummer; ein Gerät fragt nach allem, was neuer ist. Wer auf altem Stand ändert, bekommt den neuen und führt zusammen.
import { Refused } from './accounts.mjs';
export const KINDS = ['horse', 'event', 'ride', 'plan', 'training'];
const ID = /^[A-Za-z0-9-]{1,64}$/;

export class Records {
  constructor(db, onRemoved) {
    this.db = db; this.onRemoved = onRemoved;
    db.exec('CREATE TABLE IF NOT EXISTS entries (account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT, rev INTEGER NOT NULL, PRIMARY KEY (account, kind, id), UNIQUE (account, rev)) STRICT;');
  }
  removed(account, ride) { const r = this.db.prepare("SELECT data FROM entries WHERE account = ? AND kind = 'ride' AND id = ?").get(account, ride); return !!r?.data && !!JSON.parse(r.data).removed; }

  exchange(account, { since = 0, changes = [] }) {
    if (!Number.isSafeInteger(since) || since < 0 || !Array.isArray(changes) || changes.length > 5000) throw new Refused(400, 'Unverständlich');
    for (const c of changes) if (!KINDS.includes(c?.kind) || !ID.test(c.id) || !Number.isSafeInteger(c.rev) || !(c.data === null || (typeof c.data === 'object' && !Array.isArray(c.data)))) throw new Refused(400, 'Unverständlich');
    const get = this.db.prepare('SELECT rev FROM entries WHERE account = ? AND kind = ? AND id = ?'), put = this.db.prepare('INSERT INTO entries VALUES (?, ?, ?, ?, ?) ON CONFLICT (account, kind, id) DO UPDATE SET data = excluded.data, rev = excluded.rev'), top = () => this.db.prepare('SELECT coalesce(max(rev), 0) n FROM entries WHERE account = ?').get(account).n, gone = [];
    this.db.exec('BEGIN IMMEDIATE');
    try {
      let rev = top();
      for (const c of changes) {
        const have = get.get(account, c.kind, c.id)?.rev ?? 0;
        if (have !== c.rev) continue; // Ein anderes Gerät war schneller. Dessen Stand steht unten in der Antwort.
        put.run(account, c.kind, c.id, c.data && JSON.stringify(c.data), ++rev);
        if (c.kind === 'ride' && c.data?.removed) gone.push(c.id);
      }
      this.db.exec('COMMIT');
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }
    for (const id of gone) this.onRemoved(account, id);
    // Auch was abgelehnt wurde, obwohl das Gerät es längst kennen müsste, sonst käme es nie weiter.
    const asked = new Set(changes.map((c) => `${c.kind}/${c.id}`)), rows = this.db.prepare('SELECT * FROM entries WHERE account = ? AND rev > ? ORDER BY rev').all(account, since), known = new Set(rows.map((r) => `${r.kind}/${r.id}`));
    for (const k of asked) if (!known.has(k)) { const [kind, id] = k.split('/'), r = this.db.prepare('SELECT * FROM entries WHERE account = ? AND kind = ? AND id = ?').get(account, kind, id); if (r) rows.push(r); }
    return { rev: top(), changes: rows.map((r) => ({ kind: r.kind, id: r.id, rev: r.rev, data: r.data && JSON.parse(r.data) })) };
  }
}
