// Livebild: dieselben Rechenwege wie im fertigen Ritt, laufend auf den letzten
// Sekunden. Der Sensor schickt dafür Mittelwerte mit 60 Hz.
import { classify, HOP, joinFrames, WINDOW, type Frame } from './gait.ts';
import { findHands } from './hand.ts';
import { findJumps } from './jump.ts';
import { FS, prepare } from './signal.ts';
import type { Gait, Hand, Place, RawRide } from './types.ts';

const KEEP = 12 * FS;
/** So weit hinten ist das Mittel über ±2 s vollständig */
const SETTLE = 2 * FS;
/** Längere Lücken heißen: neu angefangen oder lange weg. Sie zählen nicht als Zeit. */
const LONGEST_GAP = 20 * 60 * FS;

export interface LiveView {
  /** Sekunden seit Beginn, davon ohne Daten */
  seconds: number; missing: number;
  gait: Gait | null; hand: Hand | null;
  /** Schritte, Tritte oder Galoppsprünge je Minute */
  perMinute: number | null;
  table: Record<'walk' | 'trot' | 'canter', Record<Hand, number>>;
  handChanges: number;
  jumps: { t: number; height: number | null; airTime: number }[];
}

export class LiveRide {
  private rate: number;
  private base = NaN; // kann nach einem Neustart negativ sein
  private n = 0;
  private lost = 0;
  /** Die letzten Sekunden mit 120 Hz: Beschleunigung, Drehung, gültig */
  private last: number[][] = [];
  private frames: Frame[] = [];
  private yaw = new Float64Array(FS * 600);
  private valid = new Uint8Array(FS * 600);
  private done = 0;
  private jumps: LiveView['jumps'] = [];
  private place?: Place;
  constructor(rate = 480, place?: Place) { this.rate = rate; this.place = place; }

  /** first = Probennummer des ersten Mittelwerts, step = Proben je Mittelwert, values: je sechs Zahlen in g und Grad/s */
  add(first: number, step: number, values: number[][]) {
    const place = (i: number) => Math.round(((i - this.base) / this.rate) * FS);
    if (Number.isNaN(this.base)) this.base = first;
    // Zählt der Sensor wieder von vorn, geht es ohne Lücke weiter: Die Zeiten bleiben.
    if (place(first) < this.n - FS || place(first) - this.n > LONGEST_GAP) this.base = first - (this.n * this.rate) / FS;
    values.forEach((given, j) => {
      // Sechs Nullen schickt das iPhone, wo die Messung fehlte: So ohne Schwerkraft misst kein Sensor.
      const v = given.some((x) => x !== 0) ? given : [];
      const at = place(first + j * step), before = this.last.at(-1);
      if (at < this.n) return;
      const gap = at - this.n, near = gap <= 4 && before?.length && v.length ? before : null;
      for (let k = 0; k < gap; k++) this.push(near ? near.map((x, c) => x + ((v[c] - x) * (k + 1)) / (gap + 1)) : []);
      this.push(v);
    });
  }

  private push(v: number[]) {
    this.last.push(v);
    this.n++;
    if (!v.length) this.lost++;
    if (this.last.length > KEEP + 2 * FS) this.last.splice(0, 2 * FS);
    if (this.n >= WINDOW && (this.n - WINDOW) % HOP === 0) this.step();
  }

  private step() {
    // Fenster mit gültiger erster Probe: prepare zählt ab ihr.
    let from = Math.max(0, this.last.length - KEEP);
    while (from < this.last.length && !this.last[from].length) from++;
    const part = this.last.slice(from), start = this.n - part.length, index: number[] = [], acc: number[] = [], gyro: number[] = [];
    part.forEach((v, i) => { if (v.length) { index.push(i); acc.push(v[0], v[1], v[2]); gyro.push(v[3], v[4], v[5]); } });
    if (part.length < WINDOW || !index.length || index[index.length - 1] < part.length - FS) { this.frames.push({ gait: null, hz: 0 }); this.settle(null, start); return; }
    const raw: RawRide = { rate: FS, index: Uint32Array.from(index), acc: Float32Array.from(acc), gyro: Float32Array.from(gyro) }, s = prepare(raw);
    this.frames.push(s.n >= WINDOW ? classify(s, s.n - WINDOW, this.place) : { gait: null, hz: 0 });
    this.settle(s, start);
    if (this.place === 'rider') return;
    // Ein Sprung zählt erst, wenn die Landung und der Galopp danach zu sehen waren.
    const shift = start / FS, gaits = joinFrames(this.frames.slice(-2 * Math.ceil(KEEP / FS)), 0), begin = Math.max(0, this.frames.length - 2 * Math.ceil(KEEP / FS)) / 2;
    const near = gaits.map((g, i) => ({ value: g.value, from: i ? g.from + begin - shift : Math.min(0, begin - shift), to: i === gaits.length - 1 ? s.n / FS : g.to + begin - shift }));
    for (const j of findJumps(s, near, raw)) {
      const t = j.takeoff + shift;
      if (j.landing > s.n / FS - 1.2 || j.takeoff < 1 || (this.jumps.length && t < this.jumps[this.jumps.length - 1].t + 0.5)) continue;
      this.jumps.push({ t, height: j.height, airTime: j.airTime });
    }
  }

  /** Drehung endgültig übernehmen, sobald sie nicht mehr vom Rand abhängt */
  private settle(s: ReturnType<typeof prepare> | null, start: number) {
    const to = Math.max(this.done, this.n - SETTLE);
    if (to > this.yaw.length) { const y = new Float64Array(2 * to), v = new Uint8Array(2 * to); y.set(this.yaw); v.set(this.valid); this.yaw = y; this.valid = v; }
    if (s) for (let i = Math.max(this.done, start); i < Math.min(to, start + s.n); i++) { this.yaw[i] = s.yaw[i - start]; this.valid[i] = s.valid[i - start]; }
    this.done = to;
  }

  view(): LiveView {
    const table: LiveView['table'] = { walk: { left: 0, right: 0, straight: 0 }, trot: { left: 0, right: 0, straight: 0 }, canter: { left: 0, right: 0, straight: 0 } };
    const gaits = joinFrames(this.frames, this.n, this.place), { spans, changes } = findHands({ n: this.done, yaw: this.yaw.subarray(0, this.done), valid: this.valid.subarray(0, this.done) }, gaits);
    for (const g of gaits) if (g.value !== 'stand') spans.forEach((h, i) => { table[g.value as 'walk'][h.value] += Math.max(0, Math.min(g.to, i === spans.length - 1 ? this.n / FS : h.to) - Math.max(g.from, h.from)); });
    // Angezeigt wird, was zwei der letzten drei Fenster sagen.
    const recent = this.frames.slice(-3), now = recent.at(-1), gait = recent.length === 1 ? recent[0].gait : recent.length ? recent.map((f) => f.gait).find((g, i, l) => g !== null && l.indexOf(g) !== i) ?? null : null;
    const same = recent.filter((f) => f.gait === gait && f.hz);
    return { seconds: this.n / FS, missing: this.lost / FS, gait: now?.gait === null ? null : gait, hand: gait && gait !== 'stand' ? spans.at(-1)?.value ?? null : null, perMinute: same.length && gait !== 'stand' ? (60 * same.reduce((a, f) => a + f.hz, 0)) / same.length : null, table, handChanges: changes, jumps: this.jumps };
  }
}
