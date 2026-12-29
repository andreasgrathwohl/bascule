import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { Sink } from './backup.ts';
import { toBase64 } from './files.ts';

const FOLDER = 'sicherung', directory = Directory.Cache;

/** Räumt die Kopie weg, die nur zum Weitergeben da war. */
export async function clearShared() { if (Capacitor.isNativePlatform()) await Filesystem.rmdir({ path: FOLDER, directory, recursive: true }).catch(() => {}); }

/** Ziel für eine große Datei. Am Handy über das Teilen-Fenster (Dateien, AirDrop, Drive), im Browser als Download. */
export async function shareTarget(name: string): Promise<{ write: Sink; finish: () => Promise<boolean> }> {
  if (!Capacitor.isNativePlatform()) {
    const parts: BlobPart[] = [];
    return { write: async (b) => { parts.push(b.slice()); }, finish: async () => {
      const url = URL.createObjectURL(new Blob(parts)), a = document.createElement('a');
      a.href = url; a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      return true;
    } };
  }
  await clearShared();
  const path = `${FOLDER}/${name}`;
  await Filesystem.mkdir({ path: FOLDER, directory, recursive: true });
  let size = 0;
  return { write: async (b) => { await Filesystem.appendFile({ path, directory, data: toBase64(b) }); size += b.length; }, finish: async () => {
    if ((await Filesystem.stat({ path, directory })).size !== size) throw new Error('Das Gerät hat nicht alles gespeichert. Ist der Speicher voll?');
    const { uri } = await Filesystem.getUri({ path, directory });
    try { await Share.share({ title: name, files: [uri], dialogTitle: 'Teilen oder ablegen' }); return true; } catch (e) { if (/cancel/i.test(e instanceof Error ? e.message : String(e))) return false; throw e; }
  } };
}

/** Eine kleine Datei weitergeben. false = abgebrochen */
export async function shareFile(name: string, data: Blob | string): Promise<boolean> {
  const t = await shareTarget(name), b = new Uint8Array(await new Blob([data]).arrayBuffer());
  for (let o = 0; o < b.length; o += 1 << 20) await t.write(b.subarray(o, o + (1 << 20)));
  return t.finish();
}
