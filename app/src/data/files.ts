import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';

/** Dateien der App. Am Handy echte Dateien, im Browser IndexedDB. */
export interface Files {
  read(name: string): Promise<Uint8Array | null>;
  size(name: string): Promise<number>;
  append(name: string, data: Uint8Array): Promise<void>;
  readText(name: string): Promise<string | null>;
  /** Ersetzt die Datei ganz oder gar nicht, auch wenn die App dabei beendet wird. */
  writeText(name: string, text: string): Promise<void>;
  remove(name: string): Promise<void>;
}

export class MemoryFiles implements Files {
  private map = new Map<string, Uint8Array>();
  async read(name: string) { return this.map.get(name)?.slice() ?? null; }
  async size(name: string) { return this.map.get(name)?.length ?? 0; }
  async append(name: string, data: Uint8Array) { const a = this.map.get(name) ?? new Uint8Array(0), b = new Uint8Array(a.length + data.length); b.set(a); b.set(data, a.length); this.map.set(name, b); }
  async readText(name: string) { const b = this.map.get(name); return b ? new TextDecoder().decode(b) : null; }
  async writeText(name: string, text: string) { this.map.set(name, new TextEncoder().encode(text)); }
  async remove(name: string) { this.map.delete(name); }
}

const wrap = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

/** Angehängtes liegt als einzelne Stücke unter [Name, laufende Nummer]. */
class BrowserFiles implements Files {
  private db = new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open('bascule', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('parts');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  private all = (name: string) => IDBKeyRange.bound([name, 0], [name, Infinity]);
  private async run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => Promise<T>): Promise<T> {
    const tx = (await this.db).transaction('parts', mode), done = new Promise<void>((ok, no) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => no(tx.error); });
    const v = await f(tx.objectStore('parts'));
    await done;
    return v;
  }
  async read(name: string) {
    const parts = await this.run('readonly', (s) => wrap(s.getAll(this.all(name)) as IDBRequest<Uint8Array[]>));
    if (!parts.length) return null;
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }
  async size(name: string) { return (await this.read(name))?.length ?? 0; }
  async append(name: string, data: Uint8Array) {
    await this.run('readwrite', async (s) => { const keys = await wrap(s.getAllKeys(this.all(name))); await wrap(s.put(data.slice(), [name, keys.length])); });
  }
  async readText(name: string) { const b = await this.read(name); return b ? new TextDecoder().decode(b) : null; }
  async writeText(name: string, text: string) {
    await this.run('readwrite', async (s) => { await wrap(s.delete(this.all(name))); await wrap(s.put(new TextEncoder().encode(text), [name, 0])); });
  }
  async remove(name: string) { await this.run('readwrite', (s) => wrap(s.delete(this.all(name)))); }
}

export function toBase64(b: Uint8Array) {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

class DeviceFiles implements Files {
  private directory = Directory.Data;
  async size(path: string) { try { return (await Filesystem.stat({ path, directory: this.directory })).size; } catch { return 0; } }
  async read(path: string) {
    if (!(await this.size(path))) return null;
    // Nicht über readFile: Base64 einer Stunde Ritt wären rund 35 MB Text.
    const { uri } = await Filesystem.getUri({ path, directory: this.directory });
    const r = await fetch(Capacitor.convertFileSrc(uri));
    if (!r.ok) throw new Error('Die Datei lässt sich nicht lesen.');
    return new Uint8Array(await r.arrayBuffer());
  }
  async append(path: string, data: Uint8Array) { await Filesystem.appendFile({ path, directory: this.directory, data: toBase64(data) }); }
  async readText(name: string) {
    // Beim Ersetzen beendet: Die neue Fassung liegt vollständig daneben.
    const path = (await this.size(name)) ? name : `${name}.neu`;
    if (!(await this.size(path))) return null;
    return (await Filesystem.readFile({ path, directory: this.directory, encoding: Encoding.UTF8 })).data as string;
  }
  async writeText(path: string, text: string) {
    const from = `${path}.neu`;
    await Filesystem.writeFile({ path: from, directory: this.directory, data: text, encoding: Encoding.UTF8 });
    await Filesystem.rename({ from, to: path, directory: this.directory, toDirectory: this.directory });
  }
  async remove(path: string) { for (const p of [path, `${path}.neu`]) if (await this.size(p)) await Filesystem.deleteFile({ path: p, directory: this.directory }); }
}

export const openFiles = (): Files => (Capacitor.isNativePlatform() ? new DeviceFiles() : new BrowserFiles());
