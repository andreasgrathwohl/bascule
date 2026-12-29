import type { Hand } from 'bascule-auswertung';
import { ride, track, type Part } from 'bascule-auswertung/horse';
import type { DemoRide } from './device.ts';
import { encode } from './encode.ts';

const DAY = 86_400;

/** Acht künstliche Dressurritte, sieben Springritte und sieben Geländeritte und ein Intervalltraining, alle verkürzt. */
export const exampleRides = (nowMs: number): DemoRide[] => [...dressage(nowMs), ...jumping(nowMs), ...outside(nowMs), endurance(nowMs)];

/** Runde über einen Hügel. Der letzte wird absichtlich zum Ende kürzer im Galoppsprung und schneller im Takt. */
export function outside(nowMs: number): DemoRide[] {
  return Array.from({ length: 7 }, (_, i) => {
    const last = i === 6, w = Math.sin(i * 1.9), v = 6.5 + 0.12 * w, hz = 1.68 + 0.02 * w;
    const p = (gait: Part['gait'], s: number, hand: Hand, speed: number, x: Partial<Part> = {}): Part => ({ gait, s, hand, v: speed, turn: 3.2, ...x });
    const parts = [
      p('walk', 30, 'left', 1.7), p('trot', 35, 'right', 3.6, { turn: 1.5 }), p('canter', 75, 'left', v, { hz, jumps: [0.45, 0.5, 0.48], every: 24 }), p('trot', 14, 'left', 3.6, { turn: 6 }),
      p('canter', 60, 'right', v + 0.6, { hz: hz + 0.05, turn: 1.6 }), p('canter', 60, 'left', v, { hz: last ? hz + 0.15 : hz, turn: 4.2, jumps: [0.5, 0.46], every: 26 }), p('walk', 40, 'left', 1.6, { turn: 1 }),
    ];
    const start = Math.floor(nowMs / 1000) - (6 - i) * 4 * DAY - 2 * DAY - 9000, r = ride(parts, { seed: 51 + i, bias: 0.6 });
    const hill = (d: number) => 11 * (1 - Math.cos((2 * Math.PI * Math.min(d, 1500)) / 750)) + 2.5 * Math.sin(d / 60);
    return { id: i + 16, pages: encode({ ...r, track: track(parts, r, { hill, jumpCost: 0.7 + 0.1 * w, seed: 5 + i, noise: 0.7 }).points }, i + 16, 3, start), startUnix: start, seconds: Math.round(r.index[r.index.length - 1] / r.rate), sport: 3, flags: 0 };
  });
}

/** Drei gleich lange Galopps mit Schritt dazwischen. Der letzte hat absichtlich kürzere Sprünge bei gleichem Tempo. */
export function endurance(nowMs: number): DemoRide {
  const p = (gait: Part['gait'], s: number, hand: Hand, speed: number, x: Partial<Part> = {}): Part => ({ gait, s, hand, v: speed, turn: 3, ...x }), work = (hand: Hand, hz: number) => p('canter', 80, hand, 6.6, { hz }), rest = (hand: Hand) => p('walk', 45, hand, 1.7);
  const parts = [p('walk', 30, 'left', 1.7), p('trot', 35, 'left', 3.6), work('left', 1.68), rest('left'), work('right', 1.7), rest('right'), work('left', 1.8), p('walk', 40, 'left', 1.6)];
  const start = Math.floor(nowMs / 1000) - DAY - 9000, r = ride(parts, { seed: 77, bias: 0.6 });
  return { id: 23, pages: encode({ ...r, track: track(parts, r, { hill: (d) => 2 * Math.sin(d / 90), jumpCost: 0.7, seed: 9, noise: 0.7 }).points }, 23, 3, start), startUnix: start, seconds: Math.round(r.index[r.index.length - 1] / r.rate), sport: 3, flags: 0 };
}

/** Der letzte ist absichtlich länger in der Luft. */
export function jumping(nowMs: number): DemoRide[] {
  return Array.from({ length: 7 }, (_, i) => {
    const last = i === 6, more = last ? 0.06 : 0.01 * Math.sin(i * 2.1), air = [0.36, 0.42, 0.48, 0.44, 0.52, 0.5, 0.57, 0.54].map((v) => v + more);
    const parts: Part[] = [
      { gait: 'walk', s: 20, hand: 'left' }, { gait: 'trot', s: 25, hand: 'left' },
      { gait: 'canter', s: 22, hand: 'left', jumps: air.slice(0, 3), every: 5 }, { gait: 'trot', s: 12, hand: 'right' },
      { gait: 'canter', s: 34, hand: 'right', jumps: air.slice(3), every: 4 }, { gait: 'walk', s: 20, hand: 'right' },
    ];
    const start = Math.floor(nowMs / 1000) - (6 - i) * 3 * DAY - DAY - 7200, r = ride(parts, { seed: 31 + i, bias: 0.6 });
    return { id: i + 9, pages: encode(r, i + 9, 2, start), startUnix: start, seconds: Math.round(r.index[r.index.length - 1] / r.rate), sport: 2, flags: 0 };
  });
}

/** Der letzte weicht absichtlich ab. */
export function dressage(nowMs: number): DemoRide[] {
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
