// Gelände: Weg, Tempo, Höhe und Galoppsprünge aus GPS und Bewegung zusammen.
import { median } from './rhythm.ts';
import type { Course, CourseJump, Gait, Jump, RawRide, Slope, Span, Stride, Stretch, TrackPoint } from './types.ts';

/** Annahmen, bis echte Geländeritte vorliegen. Tempo durchgehend in m/min. */
export const COURSE_LIMITS = {
  /** Punkte, deren Ort oder Tempo schlechter ist, zählen nicht */
  placeM: 15, accuracyMs: 0.8,
  /** Das GPS im Handy ist gröber und liefert einen Punkt je Sekunde */
  phoneMs: 1.5,
  /** Kürzere Aussetzer werden überbrückt */
  bridgeS: 4,
  /** Darunter steht das Pferd, das GPS zittert nur */
  stand: 18,
  /** Mittel über ±so viele Sekunden, in dem die GPS-Höhe das Steigen und Sinken nachführt */
  heightS: 45,
  /** Steigung über ±so viele Meter Weg, ab diesem Wert gilt es als bergauf oder bergab */
  slopeM: 25, slope: 0.03,
  /** Kleinere Wellen zählen nicht als Höhenmeter: So sehr schwankt die GPS-Höhe */
  climbM: 3,
  /** Handy: auf ebenem Reitplatz schwankte die Höhe über 33 min um gut 4 m nach beiden Seiten */
  phoneClimbM: 12,
  /** Kürzere Unterbrechungen gehören zur selben Galoppstrecke, kürzere Strecken zählen nicht */
  joinS: 10, stretchM: 100,
  /** Verglichen wird früh gegen spät nur bei so ähnlichem Tempo */
  pair: 30,
  leastStrides: 20,
};
const L = COURSE_LIMITS;
const avg = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

/** Werte je Sekunde aus den GPS-Punkten, kurze Lücken gerade überbrückt */
function seconds(track: TrackPoint[], n: number, pick: (p: TrackPoint) => number): (number | null)[] {
  const sum = new Float64Array(n), hit = new Float64Array(n);
  for (const p of track) { const k = Math.floor(p.t); if (k >= 0 && k < n) { sum[k] += pick(p); hit[k]++; } }
  const out: (number | null)[] = Array.from({ length: n }, (_, k) => (hit[k] ? sum[k] / hit[k] : null));
  for (let k = 0, last = -1; k < n; k++) {
    if (!hit[k]) continue;
    if (last >= 0 && k - last > 1 && k - last - 1 <= L.bridgeS) for (let j = last + 1; j < k; j++) out[j] = out[last]! + ((out[k]! - out[last]!) * (j - last)) / (k - last);
    last = k;
  }
  return out;
}

/**
 * Höhe: Steigen und Sinken misst das GPS viel ruhiger als die
 * Höhe selbst. Aufsummiert läuft es aber weg. Deshalb kommt das Schnelle aus der
 * Geschwindigkeit und das Langsame aus der Höhe.
 */
function heights(track: TrackPoint[], n: number): (number | null)[] {
  const z = seconds(track, n, (p) => p.height), up = seconds(track, n, (p) => p.up);
  const own: (number | null)[] = Array(n).fill(null), out: (number | null)[] = Array(n).fill(null);
  for (let from = 0; from < n; from++) {
    if (z[from] === null) continue;
    let to = from, h = 0;
    for (; to < n && z[to] !== null; to++) { own[to] = h + up[to]! / 2; h += up[to]!; }
    for (let k = from; k < to; k++) {
      // Fenster zu beiden Seiten gleich lang, sonst kippt der Rand bei Steigung.
      const w = Math.min(L.heightS, k - from, to - 1 - k), s = Math.max(w, Math.min(10, to - from - 1));
      let sum = 0, c = 0;
      for (let j = Math.max(from, k - s); j <= Math.min(to - 1, k + s); j++) { sum += z[j]! - own[j]!; c++; }
      out[k] = own[k]! + sum / c;
    }
    from = to;
  }
  return out;
}

export function measureCourse(raw: RawRide, duration: number, gaits: Span<Gait>[], strides: Stride[], jumps: Jump[]): Course | null {
  const track = (raw.track ?? []).filter((p) => p.hAcc <= L.placeM && p.sAcc <= (raw.phone ? L.phoneMs : L.accuracyMs)), n = Math.ceil(duration);
  const v = seconds(track, n, (p) => p.v).map((x) => (x !== null && x < L.stand ? 0 : x)), covered = v.filter((x) => x !== null).length;
  if (covered < 30) return null;
  const x = seconds(track, n, (p) => p.east), y = seconds(track, n, (p) => p.north), z = heights(track, n);
  // Weg aus dem Tempo: genauer als die Summe zitternder Punkte.
  const d = new Float64Array(n + 1);
  for (let k = 0; k < n; k++) d[k + 1] = d[k] + (v[k] ?? 0) / 60;
  const at = (k: number) => (d[k] + d[k + 1]) / 2;

  const grade: (number | null)[] = Array(n).fill(null);
  for (let k = 0, a = 0, b = 0; k < n; k++) {
    while (at(a) < at(k) - L.slopeM) a++;
    b = Math.max(b, k);
    while (b + 1 < n && at(b + 1) <= at(k) + L.slopeM) b++;
    let c = 0, sd = 0, sz = 0;
    for (let j = a; j <= b; j++) if (z[j] !== null && v[j]) { c++; sd += at(j); sz += z[j]!; }
    if (!v[k] || c < 3) continue;
    let xx = 0, xy = 0;
    for (let j = a; j <= b; j++) if (z[j] !== null && v[j]) { const e = at(j) - sd / c; xx += e * e; xy += e * (z[j]! - sz / c); }
    if (xx / c > (L.slopeM * 0.35) ** 2) grade[k] = xy / xx;
  }
  const slopeAt = (k: number): Slope | null => { const g = grade[k]; return g === null || g === undefined ? null : g > L.slope ? 'up' : g < -L.slope ? 'down' : 'flat'; };

  const turn = raw.phone ? L.phoneClimbM : L.climbM;
  const climbed = (from: number, to: number) => {
    // Von Wendepunkt zu Wendepunkt: Erst ein Rückweg über climbM schließt einen Anstieg ab.
    let up = 0, down = 0, low = Infinity, high = -Infinity, dir = 0;
    for (let k = from; k < to; k++) {
      const h = z[k];
      if (h === null) continue;
      if (dir <= 0) { if (h < low) low = h; else if (h > low + turn) { if (dir) down += high - low; dir = 1; high = h; continue; } }
      if (dir >= 0) { if (h > high) high = h; else if (h < high - turn) { if (dir) up += high - low; dir = -1; low = h; } }
    }
    if (dir > 0) up += high - low; else if (dir < 0) down += high - low;
    return { up, down };
  };

  // Jeder Galoppsprung mit seinem Tempo. In der Nähe eines Sprungs gilt keins von beiden.
  const own = strides.filter((s) => s.gait === 'canter' && !jumps.some((j) => s.t > j.takeoff - 1.5 && s.t < j.landing + 1.5))
    .map((s) => ({ t: s.t, k: Math.min(n - 1, Math.floor(s.t)), duration: s.duration })).filter((s) => (v[s.k] ?? 0) > 60)
    .map((s) => ({ ...s, v: v[s.k]!, length: (v[s.k]! / 60) * s.duration, slope: slopeAt(s.k) }));

  const canter = gaits.filter((g) => g.value === 'canter'), joined: { from: number; to: number }[] = [];
  for (const g of canter) { const last = joined.at(-1); if (last && g.from - last.to < L.joinS) last.to = g.to; else joined.push({ from: g.from, to: g.to }); }
  const stretches: Stretch[] = joined.flatMap(({ from, to }) => {
    const a = Math.round(from), b = Math.min(n, Math.round(to)), own_ = own.filter((s) => s.t >= from && s.t < to), distance = d[b] - d[a], missing = v.slice(a, b).filter((q) => q === null).length;
    if (distance < L.stretchM) return [];
    const c = climbed(a, b);
    return [{ from: a, to: b, distance, missing, up: c.up, down: c.down, stride: own_.length >= 10 ? median(own_.map((s) => s.length)) : null }];
  });

  const slopes: Course['slopes'] = {};
  for (const w of ['up', 'flat', 'down'] as const) {
    const s = own.filter((q) => q.slope === w);
    if (s.length >= L.leastStrides) slopes[w] = { strides: s.length, speed: avg(s.map((q) => q.v)), stride: median(s.map((q) => q.length)), perMinute: 60 / median(s.map((q) => q.duration)) };
  }
  const canterV = v.filter((q, k): q is number => q !== null && q > 60 && canter.some((g) => k + 0.5 >= g.from && k + 0.5 < g.to));
  const all = climbed(0, n);
  return {
    x: x.map((q) => (q === null ? null : round(q, 1))), y: y.map((q) => (q === null ? null : round(q, 1))), v: v.map((q) => (q === null ? null : round(q, 1))), z: z.map((q) => (q === null ? null : round(q, 1))), grade: grade.map((q) => (q === null ? null : round(q, 3))),
    distance: d[n], up: all.up, down: all.down, missing: n - covered, canterSpeed: canterV.length >= 20 ? median(canterV) : null,
    stretches, slopes, tiring: tiring(own), jumps: jumps.map((j, i) => cost(track, jumps, j, i, d)),
  };
}

/** Erstes gegen letztes Drittel der Galoppsprünge, nur Paare mit gleichem Tempo und gleicher Steigung. */
function tiring(own: { v: number; length: number; slope: Slope | null }[]): Course['tiring'] {
  const known = own.filter((s) => s.slope !== null), third = Math.floor(known.length / 3);
  if (third < L.leastStrides) return null;
  const sort = (l: typeof known) => { const by = new Map<string, number[]>(); for (const s of l) { const k = `${s.slope}${Math.round(s.v / L.pair)}`; by.set(k, [...(by.get(k) ?? []), s.length / s.v]); } return by; };
  const early = sort(known.slice(0, third)), late = sort(known.slice(-third));
  let sum = 0, weight = 0;
  for (const [k, e] of early) { const l = late.get(k); if (!l || e.length < 5 || l.length < 5) continue; const w = Math.min(e.length, l.length); sum += w * (median(l) / median(e) - 1); weight += w; }
  // Bei gleichem Tempo ändert sich die Länge genauso wie die Dauer.
  return weight >= L.leastStrides ? { change: sum / weight, strides: weight } : null;
}

/** Was der Sprung an Zeit kostet: Tempo drei Sekunden davor und danach gegen das Tempo weiter weg. */
function cost(track: TrackPoint[], all: Jump[], j: Jump, i: number, d: Float64Array): CourseJump {
  const near = (from: number, to: number) => track.filter((p) => p.t >= from && p.t < to);
  const k = Math.min(d.length - 2, Math.max(0, Math.floor(j.takeoff))), at = d[k] + (d[k + 1] - d[k]) * (j.takeoff - k);
  const far = near(j.takeoff - 6, j.takeoff - 3), after = near(j.landing + 3, j.landing + 6), mid = near(j.takeoff - 3, j.landing + 3), need = (s: number) => s * 5;
  const alone = (i === 0 || j.takeoff - all[i - 1].landing > 9) && (i === all.length - 1 || all[i + 1].takeoff - j.landing > 9);
  const before = far.length >= need(3) ? avg(far.map((p) => p.v)) : null;
  if (!alone || before === null || before < 120 || after.length < need(3) || mid.length < need(6)) return { at, before, lost: null };
  const v1 = avg(after.map((p) => p.v)), len = j.landing - j.takeoff + 6;
  // Übergang oder Tempowechsel: Dann ist nicht der Sprung die Ursache.
  if (v1 < 120 || v1 > 1.2 * before || v1 < before / 1.2) return { at, before, lost: null };
  return { at, before, lost: avg(mid.map((p) => 1 - p.v / (before + ((v1 - before) * (p.t - j.takeoff + 3)) / len))) * len };
}
