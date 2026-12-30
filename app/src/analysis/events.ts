// Ereignisse wie Hufschmied und Sattel: Was war davor, was ist seitdem?
import type { EventKind, HorseEvent } from '../data/types.ts';

export const EVENT: Record<EventKind, string> = { farrier: 'Hufschmied', saddle: 'Sattel', vet: 'Tierarzt', break: 'Pause', other: 'Anderes' };
export const EVENTS = Object.keys(EVENT) as EventKind[];
export const eventName = (e: HorseEvent) => (e.kind === 'other' && e.note ? e.note : EVENT[e.kind]);

const mid = (v: number[]) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/** So viele Ritte braucht jede Seite, sonst ist der Unterschied Zufall */
export const SIDE = 3;

/** Mitte der Ritte vor und seit dem letzten Ereignis, das beides hat. points zeitlich geordnet */
export function sinceEvent(points: { start: number; v: number }[], events: HorseEvent[]): { event: HorseEvent; before: number; after: number } | null {
  for (const event of [...events].sort((a, b) => b.day - a.day)) {
    // Ein früheres Ereignis begrenzt die Zeit davor, ein späteres die danach.
    const prev = Math.max(0, ...events.filter((e) => e.day < event.day).map((e) => e.day)), later = Math.min(Infinity, ...events.filter((e) => e.day > event.day).map((e) => e.day));
    const before = points.filter((p) => p.start < event.day && p.start >= prev), after = points.filter((p) => p.start >= event.day && p.start < later);
    if (before.length >= SIDE && after.length >= SIDE) return { event, before: mid(before.map((p) => p.v)), after: mid(after.map((p) => p.v)) };
  }
  return null;
}
