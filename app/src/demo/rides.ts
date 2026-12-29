import type { Hand } from 'bascule-auswertung';
import { ride, type Part } from 'bascule-auswertung/horse';
import type { DemoRide } from './device.ts';
import { encode } from './encode.ts';

const DAY = 86_400;

/** Künstliche Dressurritte, verkürzt. Der letzte weicht absichtlich ab. */
export function exampleRides(nowMs: number): DemoRide[] {
  return Array.from({ length: 8 }, (_, i) => {
    const last = i === 7, w = Math.sin(i * 2.4), trot = { hz: 2.62 + 0.02 * w, amp: last ? 0.72 : 0.58 + 0.015 * w };
    const p = (gait: Part['gait'], s: number, hand: Hand, x: Partial<Part> = {}): Part => ({ gait, s, hand, ...(gait === 'trot' ? trot : {}), ...x });
    const parts = [
      p('walk', 35, 'left'), p('walk', 25, 'right'), p('trot', 45, 'left'), p('trot', last ? 20 : 40, 'right'), p('walk', 12, 'right'),
      p('canter', 35, 'left'), p('trot', 15, 'left'), p('canter', last ? 18 : 32, 'right'), p('trot', last ? 40 : 15, 'left'), p('walk', 30, last ? 'left' : 'right'), p('stand', 8, 'left'),
    ];
    const start = Math.floor(nowMs / 1000) - (7 - i) * 3 * DAY - 7200;
    return { id: i + 1, pages: encode(ride(parts, { seed: 11, bias: 0.6, hiccups: last ? [70, 178] : [70] }), i + 1, 1, start), startUnix: start, seconds: parts.reduce((s, x) => s + x.s, 0), sport: 1, flags: 0 };
  });
}
