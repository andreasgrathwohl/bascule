// Ein Ritt oder ein Vergleich als Bild zum Verschicken, 1080 × 1350 Punkte. Immer hell: Es landet in fremden Chats.
import type { Analysis } from 'bascule-auswertung';

const INK = '#101b38', MUTED = '#526079', LINE = '#cbd4e2', GROUND = '#eef2f8', GAIT = ['#a9b6ca', '#7389ae', '#2f6bdb', '#182c6b'];
const FONT = '"Archivo Variable", system-ui, sans-serif', W = 1080, H = 1350, M = 72;
export interface Picture { over: string; name: string; title: string; example: boolean; strips: { bars: [number, number][]; label?: string }[]; course?: Analysis['course']; values: { label: string; value: string; note?: string }[]; foot?: string }

export async function draw(p: Picture): Promise<Blob> {
  await Promise.all([document.fonts.load(`750 60px ${FONT}`), document.fonts.load(`500 30px ${FONT}`)]).catch(() => {});
  const el = document.createElement('canvas'), c = el.getContext('2d')!;
  el.width = W; el.height = H;
  c.fillStyle = GROUND; c.fillRect(0, 0, W, H);
  c.textBaseline = 'alphabetic';
  const font = (weight: number, px: number) => { c.font = `${weight} ${px}px ${FONT}`; };
  /** Setzt Zeilen, höchstens most, und gibt die neue Höhe zurück */
  const write = (text: string, x: number, y: number, width: number, line: number, most: number) => {
    const rows: string[] = [''];
    for (const w of text.split(' ')) { const t = rows.at(-1) ? `${rows.at(-1)} ${w}` : w; if (c.measureText(t).width <= width || !rows.at(-1)) rows[rows.length - 1] = t; else rows.push(w); }
    rows.slice(0, most).forEach((r, i) => c.fillText(i === most - 1 && rows.length > most ? `${r} …` : r, x, y + i * line));
    return y + (Math.min(rows.length, most) - 1) * line;
  };
  c.fillStyle = MUTED; font(550, 32); c.fillText(p.over, M, 104);
  c.textAlign = 'right'; c.fillStyle = INK; font(750, 34); c.fillText('Bascule', W - M, 104); c.textAlign = 'left';
  font(700, 44); let y = p.name ? write(p.name, M, 182, W - 2 * M, 52, 1) : 120;
  font(780, 68); y = write(p.title, M, y + 88, W - 2 * M, 76, 3);
  if (p.example) { c.fillStyle = MUTED; font(600, 30); y += 50; c.fillText('Beispiel, kein echter Ritt', M, y); }
  y += 56;

  const rows = Math.ceil(p.values.length / 2), foot = p.foot ? 60 : 0, bottom = H - M - foot - rows * 132, room = bottom - y - 40;
  if (p.course) {
    const known = p.course.x.map((x, i) => ({ x: x!, y: p.course!.y[i]!, i })).filter((q) => q.x !== null && q.y !== null);
    const xs = known.map((q) => q.x), ys = known.map((q) => q.y), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(20, Math.max(...xs) - x0), h = Math.max(20, Math.max(...ys) - y0), s = Math.min((W - 2 * M) / w, room / h);
    const X = (q: { x: number }) => W / 2 + (q.x - x0 - w / 2) * s, Y = (q: { y: number }) => y + room / 2 - (q.y - y0 - h / 2) * s;
    c.lineCap = 'round';
    for (let k = 1; k < known.length; k++) {
      const a = known[k - 1], b = known[k], v = p.course.v[b.i] ?? 0, step = v <= 150 ? 1 : v <= 300 ? 2 : 3;
      if (b.i - a.i > 1) continue;
      c.strokeStyle = GAIT[step]; c.lineWidth = 5 + step * 3; c.beginPath(); c.moveTo(X(a), Y(a)); c.lineTo(X(b), Y(b)); c.stroke();
    }
  } else {
    const each = room / Math.max(1, p.strips.length), longest = Math.max(...p.strips.map((x) => x.bars.length));
    p.strips.forEach(({ bars, label }, n) => {
      const top = y + n * each + (label ? 44 : 0), high = Math.min(260, each - (label ? 70 : 20)), w = (W - 2 * M) / longest;
      if (label) { c.fillStyle = MUTED; font(600, 30); c.fillText(label, M, top - 14); }
      bars.forEach(([g, v], i) => { const h = Math.min(1, 0.08 + Math.sqrt(v / 0.8) * 0.92) * high; c.fillStyle = GAIT[g]; c.beginPath(); c.roundRect(M + i * w, top + (high - h) / 2, w - 5, h, 5); c.fill(); });
    });
  }
  p.values.forEach((v, i) => {
    const x = i % 2 ? W / 2 + 20 : M, top = bottom + Math.floor(i / 2) * 132, wide = W / 2 - M - 20;
    c.fillStyle = LINE; c.fillRect(x, top, wide, 2);
    c.fillStyle = MUTED; font(550, 30); write(v.label, x, top + 44, wide, 34, 1);
    c.fillStyle = INK; font(750, 48); c.fillText(v.value, x, top + 100);
    if (v.note) { const w = c.measureText(v.value).width; c.fillStyle = MUTED; font(550, 28); write(v.note, x + w + 16, top + 100, wide - w - 16, 34, 1); }
  });
  if (p.foot) { c.fillStyle = MUTED; font(500, 26); c.fillText(p.foot, M, H - M + 10); }
  return new Promise((ok, no) => el.toBlob((b) => (b ? ok(b) : no(new Error('Das Bild ließ sich nicht erzeugen.'))), 'image/png'));
}
