import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyse } from '../src/analyse.ts';
import { ride, type Part } from '../src/horse.ts';
import { LiveRide } from '../src/live.ts';
import type { RawRide } from '../src/types.ts';

const near = (got: number, want: number, tol: number, what: string) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got.toFixed(2)} statt ${want.toFixed(2)} ± ${tol}`);
/** Wie die Firmware: Mittel über 8 Proben, sechs davon je Paket */
function feed(l: LiveRide, r: RawRide, o: { shift?: number; drop?: (packet: number) => boolean; each?: (t: number) => void } = {}) {
  for (let p = 0; (p + 1) * 48 <= r.index.length; p++) {
    if (o.drop?.(p)) continue;
    const values = Array.from({ length: 6 }, (_, j) => Array.from({ length: 6 }, (_, c) => { let s = 0; for (let i = 0; i < 8; i++) { const k = 3 * (p * 48 + j * 8 + i) + (c % 3); s += c < 3 ? r.acc[k] : r.gyro[k]; } return s / 8; }));
    l.add(r.index[p * 48] + (o.shift ?? 0), 8, values);
    o.each?.((p + 1) / 10);
  }
}
const LESSON: Part[] = [{ gait: 'walk', s: 40, hand: 'left' }, { gait: 'trot', s: 50, hand: 'left' }, { gait: 'trot', s: 40, hand: 'right' }, { gait: 'canter', s: 40, hand: 'right' }, { gait: 'walk', s: 30, hand: 'left' }];

test('Live zeigt dasselbe wie der fertige Ritt', () => {
  const r = ride(LESSON, { seed: 4, bias: 1 }), a = analyse(r), l = new LiveRide();
  feed(l, r);
  const v = l.view();
  for (const g of ['walk', 'trot', 'canter'] as const) for (const h of ['left', 'right'] as const) near(v.table[g][h], a.table[g][h], 5, `${g} ${h}`);
  assert.equal(v.handChanges, a.handChanges);
  assert.equal(v.missing, 0);
});

test('Gangart steht nach höchstens fünf Sekunden da', () => {
  const l = new LiveRide(), seen: [number, string | null][] = [], r = ride(LESSON, { seed: 2 });
  feed(l, r, { each: (t) => { if (Number.isInteger(t)) seen.push([t, l.view().gait]); } });
  LESSON.forEach((p, i) => { for (const [t, got] of seen) if (t >= r.starts[i] + 5 && t < (r.starts[i + 1] ?? r.index.length / 480)) assert.equal(got, p.gait, `bei ${t} s, Wechsel bei ${r.starts[i].toFixed(1)}`); });
});

test('Sprünge zählen, auch bei Livebild mit 60 Hz', () => {
  const r = ride([{ gait: 'trot', s: 20, hand: 'left' }, { gait: 'canter', s: 60, hand: 'left', jumps: [0.4, 0.45, 0.55, 0.65, 0.5], every: 7 }], { seed: 3 }), l = new LiveRide();
  feed(l, r);
  const v = l.view();
  assert.equal(v.jumps.length, 5, v.jumps.map((j) => j.t.toFixed(1)).join(' '));
  v.jumps.forEach((j, i) => { near(j.t, r.truth[i].takeoff, 0.12, 'Absprung'); near(j.height!, r.truth[i].height, 0.2 * r.truth[i].height, 'Höhe'); });
  const flat = new LiveRide();
  feed(flat, ride([{ gait: 'canter', s: 60, hand: 'left', amp: 1.1 }]));
  assert.equal(flat.view().jumps.length, 0);
});

test('Funkloch und Neustart des Sensors: Zeiten bleiben, Lücke wird genannt', () => {
  const r = ride(LESSON, { seed: 4 }), l = new LiveRide();
  feed(l, r, { drop: (p) => (p > 600 && p < 700) || p % 97 === 0 });
  near(l.view().missing, 10 + 2, 1, 'ohne Daten');
  near(l.view().seconds, 200, 1, 'Dauer');
  const before = l.view().table.trot.left;
  const more = ride([{ gait: 'trot', s: 30, hand: 'right' }]);
  feed(l, more, { shift: -5 });
  near(l.view().seconds, (r.index.length + more.index.length) / 480, 0.3, 'Dauer nach Neustart');
  near(l.view().table.trot.left, before, 3, 'Trab links bleibt');
});

test('eine Stunde rechnet flüssig', () => {
  const r = ride([{ gait: 'trot', s: 60, hand: 'left' }, { gait: 'walk', s: 30, hand: 'right' }]), l = new LiveRide();
  for (let k = 0; k < 40; k++) feed(l, r, { shift: k * (r.index.length - (r.index.length % 48)) });
  const t = performance.now();
  l.view();
  assert.ok(performance.now() - t < 250, `Ansicht braucht ${(performance.now() - t).toFixed(0)} ms`);
  near(l.view().seconds, (40 * r.index.length) / 480, 5, 'Dauer');
});
