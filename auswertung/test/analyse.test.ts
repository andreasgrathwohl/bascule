import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyse, type Span } from '../src/analyse.ts';
import { ride, type Part } from '../src/horse.ts';

const near = (got: number, want: number, tol: number, what: string) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got.toFixed(2)} statt ${want} ± ${tol}`);
/** Anteil der Zeit, in der Ergebnis und Vorgabe übereinstimmen */
function agreement(parts: Part[], spans: Span<string>[], key: 'gait' | 'hand') {
  let t = 0, ok = 0, all = 0;
  for (const p of parts) for (let k = 0; k < p.s * 10; k++, t += 0.1) { all++; if (spans.find((s) => t >= s.from && t < s.to)?.value === p[key]) ok++; }
  return ok / all;
}
const LESSON: Part[] = [
  { gait: 'walk', s: 60, hand: 'left' }, { gait: 'walk', s: 60, hand: 'right' }, { gait: 'trot', s: 80, hand: 'right', arena: true },
  { gait: 'trot', s: 60, hand: 'left' }, { gait: 'canter', s: 40, hand: 'left' }, { gait: 'trot', s: 20, hand: 'left' },
  { gait: 'canter', s: 40, hand: 'right', arena: true }, { gait: 'walk', s: 40, hand: 'right' }, { gait: 'stand', s: 20, hand: 'right' },
];

test('Dressurstunde: Gangart, Hand, Tabelle, in zehn Einbaulagen', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const a = analyse(ride(LESSON, { seed, bias: 1 }));
    assert.ok(agreement(LESSON, a.gaits, 'gait') > 0.97, `Gangart, Lage ${seed}`);
    assert.ok(agreement(LESSON, a.hands, 'hand') > 0.95, `Hand, Lage ${seed}`);
    assert.equal(a.handChanges, 3);
    near(a.table.trot.left, 80, 6, 'Trab links');
    near(a.table.trot.right, 80, 6, 'Trab rechts');
    near(a.table.canter.left, 40, 5, 'Galopp links');
    near(a.rhythm.trot!.perMinute, 81, 1.5, 'Takt Trab');
    near(a.rhythm.canter!.perMinute, 99, 2, 'Takt Galopp');
    assert.ok(a.rhythm.trot!.steady > 0.98 && a.rhythm.canter!.steady > 0.98, `Takt ruhig ${a.rhythm.trot!.steady} ${a.rhythm.canter!.steady}`);
  }
});

test('Taktverlust wird gefunden und an der richtigen Stelle gezeigt', () => {
  for (const gait of ['walk', 'trot', 'canter'] as const) {
    const a = analyse(ride([{ gait, s: 90, hand: 'left' }], { hiccups: [30, 60] }));
    const r = a.rhythm[gait]!;
    assert.equal(r.losses.length, 2, `${gait}: ${r.losses}`);
    near(r.losses[0], 30, 1.5, gait);
    near(r.losses[1], 60, 1.5, gait);
  }
});

test('ungleiches Auffußen ist kein Taktverlust', () => {
  assert.ok(analyse(ride([{ gait: 'trot', s: 60, hand: 'left' }], { asymmetry: 0.3 })).rhythm.trot!.steady > 0.98);
});

test('Passage ist langsam wie Galopp und bleibt Trab', () => {
  const p: Part[] = [{ gait: 'trot', s: 30, hand: 'left' }, { gait: 'trot', s: 20, hand: 'left', hz: 1.8, amp: 0.7 }, { gait: 'canter', s: 30, hand: 'left' }];
  assert.ok(agreement(p, analyse(ride(p)).gaits, 'gait') > 0.95);
});

test('flacher Trab und eiliger Schritt werden nicht verwechselt', () => {
  const p: Part[] = [{ gait: 'walk', s: 30, hand: 'left', hz: 2.1, amp: 0.2 }, { gait: 'trot', s: 30, hand: 'left', hz: 2.5, amp: 0.3 }];
  assert.ok(agreement(p, analyse(ride(p)).gaits, 'gait') > 0.95);
});

test('lange gerade Strecke zählt zu keiner Hand, auch mit Nullfehler des Kreisels', () => {
  const p: Part[] = [{ gait: 'trot', s: 40, hand: 'left' }, { gait: 'trot', s: 120, hand: 'straight' }, { gait: 'trot', s: 40, hand: 'right' }];
  const a = analyse(ride(p, { bias: 1.5 }));
  assert.ok(agreement(p, a.hands, 'hand') > 0.95);
  assert.equal(a.handChanges, 1);
});

test('eine Ecke andersherum ist noch kein Handwechsel, eine Volte schon', () => {
  const l = { gait: 'trot', hand: 'left' } as const, r = { gait: 'trot', hand: 'right' } as const;
  assert.equal(analyse(ride([{ ...l, s: 40 }, { ...r, s: 3 }, { ...l, s: 40 }])).handChanges, 0);
  assert.equal(analyse(ride([{ ...l, s: 40 }, { ...r, s: 19 }, { ...l, s: 40 }])).handChanges, 2);
});

test('Lücken: fehlende Zeit wird genannt, der Rest stimmt', () => {
  const p: Part[] = [{ gait: 'trot', s: 60, hand: 'left' }];
  const a = analyse(ride(p, { gaps: [[20, 20.08], [30, 38]] }));
  near(a.missing, 8, 0.2, 'fehlt');
  near(a.duration, 60, 0.1, 'Dauer');
  assert.equal(a.rhythm.trot!.losses.length, 0, String(a.rhythm.trot!.losses));
  assert.ok(!a.strides.some((s) => s.t > 30 && s.t < 37.9));
});

test('leerer und sehr kurzer Ritt', () => {
  assert.deepEqual(analyse({ rate: 480, index: [], acc: [], gyro: [] }).gaits, []);
  assert.equal(analyse(ride([{ gait: 'trot', s: 2, hand: 'left' }])).rhythm.trot, undefined);
});
