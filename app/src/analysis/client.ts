import type { LeadReference } from 'bascule-auswertung';
import type { DemoRide } from '../demo/device.ts';
import type { Analysed } from './worker.ts';

let worker: Worker | null = null, last = 0;
const open = new Map<number, { resolve: (v: never) => void; reject: (e: Error) => void }>();

function call<T>(message: object, transfer: Transferable[] = []): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; value: never; error?: string }>) => {
      const p = open.get(e.data.id);
      open.delete(e.data.id);
      if (e.data.error !== undefined) p?.reject(new Error(e.data.error)); else p?.resolve(e.data.value);
    };
    // Etwa zu wenig Arbeitsspeicher: alle Wartenden abbrechen, beim nächsten Mal neu starten.
    worker.onerror = () => { worker?.terminate(); worker = null; for (const p of open.values()) p.reject(new Error('Die Auswertung wurde abgebrochen.')); open.clear(); };
  }
  const id = ++last;
  return new Promise<T>((resolve, reject) => { open.set(id, { resolve, reject }); worker!.postMessage({ id, ...message }, transfer); });
}

export const analyseFile = (data: Uint8Array, leadReference?: LeadReference) => call<Analysed>({ kind: 'analyse', data, leadReference }, [data.buffer as ArrayBuffer]);
export const makeExamples = () => call<DemoRide[]>({ kind: 'examples', now: Date.now() });
export const gpxOf = (data: Uint8Array, name: string) => call<string>({ kind: 'gpx', data, name }, [data.buffer as ArrayBuffer]);
