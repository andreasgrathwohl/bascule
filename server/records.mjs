// Der gemeinsame Stand: Pferde, Ereignisse, Ritte, Pläne, Trainings. Jede Änderung bekommt eine fortlaufende
// Nummer; ein Gerät fragt nach allem, was neuer ist. Wer auf altem Stand ändert, bekommt den neuen und führt zusammen.
import { Refused } from './accounts.mjs';
export const KINDS = ['horse', 'event', 'ride', 'plan', 'training'];
const ID = /^[A-Za-z0-9-]{1,64}$/;

export class Records {
  constructor(db, onRemoved) {
    this.db = db; this.onRemoved = onRemoved;
    db.exec('CREATE TABLE IF NOT EXISTS records (kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT, rev INTEGER NOT NULL UNIQUE, PRIMARY KEY (kind, id)) STRICT;');
  }
  removed(ride) { const r = this.db.prepare("SELECT data FROM records WHERE kind = 'ride' AND id = ?").get(ride); return !!r?.data && !!JSON.parse(r.data).removed; }

  exchange(account, { since = 0, changes = [] }) {
    if (!Number.isSafeInteger(since) || since < 0 || !Array.isArray(changes) || changes.length > 5000) throw new Refused(400, 'Unverständlich');
    for (const c of changes) if (!KINDS.includes(c?.kind) || !ID.test(c.id) || !Number.isSafeInteger(c.rev) || !(c.data === null || (typeof c.data === 'object' && !Array.isArray(c.data)))) throw new Refused(400, 'Unverständlich');
    const get = this.db.prepare('SELECT rev FROM records WHERE kind = ? AND id = ?'), put = this.db.prepare('INSERT INTO records VALUES (?, ?, ?, ?) ON CONFLICT (kind, id) DO UPDATE SET data = excluded.data, rev = excluded.rev'), top = () => this.db.prepare('SELECT coalesce(max(rev), 0) n FROM records').get().n, gone = [];
    this.db.exec('BEGIN IMMEDIATE');
    try {
      let rev = top();
      for (const c of changes) {
        const have = get.get(c.kind, c.id)?.rev ?? 0;
        if (have !== c.rev) continue; // Jemand war schneller. Dessen Stand steht unten in der Antwort.
        const data = c.kind === 'ride' && !have && c.data && !c.data.rider ? { ...c.data, rider: account } : c.data;
        put.run(c.kind, c.id, data && JSON.stringify(data), ++rev);
        if (c.kind === 'ride' && data?.removed) gone.push(c.id);
      }
      this.db.exec('COMMIT');
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }
    for (const id of gone) this.onRemoved(id);
    // Auch was abgelehnt wurde, obwohl das Gerät es längst kennen müsste, sonst käme es nie weiter.
    const asked = new Set(changes.map((c) => `${c.kind}/${c.id}`)), rows = this.db.prepare('SELECT * FROM records WHERE rev > ? ORDER BY rev').all(since), known = new Set(rows.map((r) => `${r.kind}/${r.id}`));
    for (const k of asked) if (!known.has(k)) { const [kind, id] = k.split('/'), r = this.db.prepare('SELECT * FROM records WHERE kind = ? AND id = ?').get(kind, id); if (r) rows.push(r); }
    return { rev: top(), changes: rows.map((r) => ({ kind: r.kind, id: r.id, rev: r.rev, data: r.data && JSON.parse(r.data) })) };
  }
}
