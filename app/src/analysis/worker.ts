import { analyse, type Analysis, type LeadReference } from 'bascule-auswertung';
import { decode, PAGE, readPage, toRaw } from 'bascule-auswertung/recording';
import { gpx } from './export.ts';
import { exampleRides } from '../demo/rides.ts';

export type Job = { id: number; kind: 'analyse'; data: Uint8Array; leadReference?: LeadReference } | { id: number; kind: 'gpx'; data: Uint8Array; name: string } | { id: number; kind: 'examples'; now: number };
export interface Analysed { analysis: Analysis; startMs: number }

/** Beginn aus GPS-Zeit oder Handyzeit, falls der Sensor ihn nicht kannte */
function start(r: ReturnType<typeof decode>): number {
  const g = r.gnss.find((x) => x.unix > 0), p = r.phone[0], t0 = r.clock[0]?.nowUs ?? 0;
  if (g) return g.unix * 1000 - (g.rxUs - t0) / 1000;
  return p ? p.unixMs - (p.tUs - t0) / 1000 : 0;
}

self.onmessage = (e: MessageEvent<Job>) => {
  const job = e.data;
  try {
    if (job.kind === 'examples') { postMessage({ id: job.id, value: exampleRides(job.now) }); return; }
    const pages = Array.from({ length: Math.floor(job.data.length / PAGE) }, (_, i) => readPage(job.data, i * PAGE)).filter((p) => p !== null);
    const recording = decode(pages);
    if (!recording.meta) throw new Error('Die Grunddaten des Ritts fehlen.');
    if (job.kind === 'gpx') { postMessage({ id: job.id, value: gpx(recording, start(recording), job.name) }); return; }
    const value: Analysed = { analysis: analyse({ ...toRaw(recording), leadReference: job.leadReference }), startMs: start(recording) };
    postMessage({ id: job.id, value });
  } catch (error) { postMessage({ id: job.id, error: error instanceof Error ? error.message : String(error) }); }
};
