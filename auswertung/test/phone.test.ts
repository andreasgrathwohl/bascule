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

test('Handy am Reiter: Galopp mit zwei gleich starken Stößen bleibt am Stück', () => {
  // So sah es am echten Ritt aus: 1,6 und 3,2 Hz fast gleich stark, mal der eine vorn, mal der andere.
  const rate = 240, index: number[] = [], acc: number[] = [], gyro: number[] = [], part = (from: number, s: number, f: (t: number) => number) => { for (let i = from * rate; i < (from + s) * rate; i++) { const t = i / rate; index.push(i); acc.push(0, 0, 1 + f(t)); gyro.push(0, 0, 18); } }, w = 2 * Math.PI;
  part(0, 30, (t) => 0.2 * Math.sin(w * 1.6 * t)); part(30, 60, (t) => 1.4 * Math.sin(w * 2.6 * t) + 0.15 * Math.sin(w * 1.3 * t));
  part(90, 90, (t) => (0.95 + 0.2 * Math.sin(t / 3)) * Math.sin(w * 1.6 * t) + (0.95 - 0.2 * Math.sin(t / 3)) * Math.sin(w * 3.2 * t + 1)); part(180, 30, (t) => 0.2 * Math.sin(w * 1.6 * t));
  const a = analyse({ rate, index, acc, gyro, phone: 'rider' });
  assert.deepEqual(a.gaits.map((g) => g.value), ['walk', 'trot', 'canter', 'walk']);
  near(a.gaits[2].to - a.gaits[2].from, 90, 3, 'Galopp'); near(a.rhythm.canter!.perMinute, 96, 1, 'Sprünge'); near(a.rhythm.trot!.perMinute, 78, 1, 'Trab');
});

test('Gesperrter Bildschirm: Dauer und Lücke stehen in der Auswertung, das Livebild zählt sie als fehlend', () => {
  const raw = phone([{ gait: 'trot', s: 60, hand: 'left' }], 'rider'), index = raw.index as number[], cut = index.findIndex((i) => i >= 20 * 240), end = index.findIndex((i) => i >= 25 * 240), part = (l: number[], k: number) => [...l.slice(0, k * cut), ...l.slice(k * end)];
  const a = analyse({ ...raw, index: part(index, 1), acc: part(raw.acc as number[], 3), gyro: part(raw.gyro as number[], 3), away: [[10, 40]] });
  near(a.away!.seconds, 30, 0.01, 'Gesperrt'); near(a.away!.missing, 5, 0.1, 'Lücke'); near(a.missing, 5, 0.1, 'Gesamt');
  const live = new LiveRide(240, 'rider'); for (let s = 0; s < 30; s++) live.add(s * 240, 4, Array.from({ length: 60 }, (_, k) => (s >= 20 && s < 25 ? [0, 0, 0, 0, 0, 0] : [0, 0, 1 + 0.9 * Math.sin((2 * Math.PI * 2.6 * k) / 60), 0, 0, 18])));
  near(live.view().missing, 5, 0.2, 'Livebild');
});
