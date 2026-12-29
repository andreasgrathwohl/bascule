import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyse } from '../src/analyse.ts';
import { ride, trueRise } from '../src/horse.ts';

const near = (got: number, want: number, tol: number, what: string) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got.toFixed(3)} statt ${want.toFixed(3)} ± ${tol}`);

test('Sprünge: alle gefunden, Zeit und Höhe stimmen, in fünf Einbaulagen', () => {
  for (let seed = 1; seed <= 5; seed++) {
    const r = ride([{ gait: 'trot', s: 20, hand: 'left' }, { gait: 'canter', s: 60, hand: 'left', jumps: [0.35, 0.45, 0.55, 0.65, 0.5, 0.4], every: 7 }, { gait: 'walk', s: 20, hand: 'left' }], { seed, bias: 1 });
    const a = analyse(r);
    assert.equal(a.jumps.length, 6, `Lage ${seed}: ${a.jumps.map((j) => j.takeoff.toFixed(1))}`);
    a.jumps.forEach((j, k) => {
      near(j.takeoff, r.truth[k].takeoff, 0.06, 'Absprung');
      near(j.airTime, r.truth[k].landing - r.truth[k].takeoff, 0.08, 'Flugzeit');
      near(j.height!, r.truth[k].height, 0.1 * r.truth[k].height, `Höhe Sprung ${k + 1}`);
      assert.equal(j.approach.length, 3);
    });
    assert.deepEqual(a.rhythm.canter!.losses, [], 'Sprünge sind kein Taktverlust');
  }
});

test('Galoppsprünge zwischen Hindernissen werden gezählt', () => {
  for (const every of [2, 3, 4, 5, 6]) {
    const a = analyse(ride([{ gait: 'canter', s: 40, hand: 'left', jumps: [0.5, 0.5, 0.5], every }]));
    assert.deepEqual(a.jumps.map((j) => j.stridesSinceLast), [null, every, every], `Abstand ${every}`);
  }
});

test('kräftiger Galopp, Trab und Passage sind keine Sprünge', () => {
  const a = analyse(ride([{ gait: 'canter', s: 40, hand: 'left', amp: 1.1 }, { gait: 'trot', s: 30, hand: 'left', amp: 1 }, { gait: 'trot', s: 30, hand: 'left', hz: 1.8, amp: 0.8 }]));
  assert.equal(a.jumps.length, 0);
});

test('Landestoß kommt über 16 g aus dem ±80-g-Kanal, Weite aus dem GPS', () => {
  const r = ride([{ gait: 'canter', s: 20, hand: 'left', jumps: [0.5] }]);
  const at = Math.round((r.truth[0].landing + 0.05) * 480);
  const a = analyse({ ...r, high: [{ index: at, g: [0, 0, 22] }], speed: Array.from({ length: 300 }, (_, k) => ({ t: k / 10, v: 6 })) });
  near(a.jumps[0].landingG, 22, 0.01, 'Stoß');
  near(a.jumps[0].width!, 3, 0.5, 'Weite');
  assert.equal(analyse(r).jumps[0].width, null);
});

test('Galopp links und rechts, Außengalopp erkannt', () => {
  for (let seed = 1; seed <= 5; seed++) {
    const a = analyse(ride([
      { gait: 'canter', s: 40, hand: 'left' }, { gait: 'trot', s: 20, hand: 'left' }, { gait: 'canter', s: 15, hand: 'left', lead: 'right' },
      { gait: 'trot', s: 20, hand: 'right' }, { gait: 'canter', s: 40, hand: 'right' }], { seed }));
    const at = (t: number) => a.leads.find((l) => t >= l.from && t < l.to)?.value;
    assert.deepEqual([at(20), at(67), at(115)], ['left', 'right', 'right']);
    near(a.counterCanter, 15, 3, 'Außengalopp');
  }
});

test('gemerkte Seite: ein Ritt nur im Außengalopp wird mit ihr richtig', () => {
  const ref = analyse(ride([{ gait: 'canter', s: 40, hand: 'left' }])).leadReference!;
  const r = ride([{ gait: 'canter', s: 40, hand: 'right', lead: 'left' }]);
  assert.equal(analyse({ ...r, leadReference: ref }).leads[0].value, 'left');
});

test('Bewegung: Auf und Ab, Gleichmaß, Nicken', () => {
  for (const [gait, amp, hz] of [['walk', 0.12, 1.8], ['trot', 0.6, 2.7], ['trot', 0.8, 2.5], ['canter', 0.7, 1.65]] as const) {
    const m = analyse(ride([{ gait, s: 40, hand: 'left', amp, hz }])).movement[gait]!;
    near(m.rise, trueRise(amp, hz), 0.06 * trueRise(amp, hz), `Auf und Ab ${gait}`);
    if (gait === 'trot') assert.ok(m.symmetry! > 0.97, `gleichmäßig ${m.symmetry}`);
    if (gait === 'canter') near(m.nod!, (2 * 60) / (2 * Math.PI * hz), 0.8, 'Nicken');
  }
  const s = [0, 0.1, 0.2, 0.4].map((asymmetry) => analyse(ride([{ gait: 'trot', s: 40, hand: 'left' }], { asymmetry })).movement.trot!.symmetry!);
  assert.ok(s.every((v, i) => !i || v < s[i - 1] - 0.01), `sinkt mit der Ungleichheit: ${s}`);
});
