import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyse } from '../src/analyse.ts';
import { ride, track, type Part } from '../src/horse.ts';
import { LiveRide } from '../src/live.ts';
import type { RawRide } from '../src/types.ts';

/** Jede zweite Probe (240 Hz) und ein GPS-Punkt je Sekunde, wie vom Handy */
function phone(parts: Part[], place: 'saddle' | 'rider', seed = 3): RawRide {
  const r = ride(parts, { seed }), keep = [...r.index as number[]].map((_, i) => i).filter((i) => i % 2 === 0), a = r.acc as number[], g = r.gyro as number[];
  const points = track(parts, r, { seed, noise: 1.5 }).points.filter((_, i) => i % 10 === 0).map((p) => ({ ...p, sAcc: 1.1 }));
  return { rate: 240, index: keep.map((i) => i / 2), acc: keep.flatMap((i) => a.slice(3 * i, 3 * i + 3)), gyro: keep.flatMap((i) => g.slice(3 * i, 3 * i + 3)), track: points, speed: points, phone: place };
}
const near = (got: number, want: number, tol: number, what: string) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got} statt ${want}`);

test('Handy am Sattel: Gangarten, Hand, Bewegung und Sprünge wie beim Sensor', () => {
  const a = analyse(phone([{ gait: 'walk', s: 30, hand: 'left' }, { gait: 'trot', s: 60, hand: 'left' }, { gait: 'canter', s: 60, hand: 'right', jumps: [0.5, 0.5], every: 12 }], 'saddle'));
  near(a.table.trot.left, 60, 5, 'Trab links'); near(a.table.canter.right, 60, 8, 'Galopp rechts');
  assert.equal(a.jumps.length, 2); assert.ok(a.movement.trot && a.rhythm.trot); near(a.course!.canterSpeed!, 372, 12, 'Tempo');
});

test('Handy am Reiter: Leichttraben ist kein Galopp', () => {
  for (const hz of [1.22, 1.32, 1.42]) {
    // Der Reiter hebt sich einmal je ganzem Trabtritt; gerechnet wird wieder in Tritten.
    const raw = phone([{ gait: 'walk', s: 30, hand: 'left' }, { gait: 'trot', s: 60, hand: 'left', hz, amp: 0.45 }, { gait: 'canter', s: 60, hand: 'right', hz: 1.68 }], 'rider'), a = analyse(raw);
    near(a.table.trot.left, 60, 5, `Trab bei ${hz} Hz`); near(a.table.canter.right, 60, 8, 'Galopp');
    near(a.rhythm.trot!.perMinute, 60 * hz, 1.5, 'Takt im Trab');
    assert.deepEqual([a.jumps.length, a.leads.length, Object.keys(a.movement).length], [0, 0, 0]);
  }
  const sitting = analyse(phone([{ gait: 'trot', s: 60, hand: 'left' }], 'rider'));
  near(sitting.table.trot.left, 60, 3, 'Aussitzen'); near(sitting.rhythm.trot!.perMinute, 81, 1.5, 'Takt beim Aussitzen');
});

test('Livebild vom Handy am Reiter', () => {
  const raw = phone([{ gait: 'trot', s: 30, hand: 'left', hz: 1.3, amp: 0.45 }], 'rider'), live = new LiveRide(240, 'rider'), a = raw.acc as number[], g = raw.gyro as number[];
  for (let i = 0; i + 4 <= raw.index.length; i += 4) live.add(i, 4, [[...a.slice(3 * i, 3 * i + 3), ...g.slice(3 * i, 3 * i + 3)]]);
  const v = live.view(); assert.equal(v.gait, 'trot'); near(v.perMinute!, 156, 5, 'Tritte'); assert.equal(v.jumps.length, 0);
});
