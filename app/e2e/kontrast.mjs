/** Läuft im Browser: Text unter 4,5:1 zum Grund dahinter (große Schrift 3:1), ausgegraute Knöpfe ausgenommen */
export const paleText = () => {
    const rgb = (c) => { const m = c.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m[3] ?? 1]; }, lum = (c) => { const [r, g, b] = c.map((x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const bad = [];
    for (const e of document.querySelectorAll('body *')) {
      if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || !e.checkVisibility?.() || e.closest(':disabled, .hidden')) continue;
      const st = getComputedStyle(e), svg = e.closest('svg'); let p = e, bg = [0, 0, 0, 0];
      while (p && bg[3] < 0.99) { bg = rgb(getComputedStyle(p).backgroundColor); p = p.parentElement; }
      const a = lum(rgb(svg ? st.fill : st.color).slice(0, 3)), b = lum(bg.slice(0, 3)), k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), px = parseFloat(st.fontSize), big = px >= 24 || (px >= 18.6 && +st.fontWeight >= 700);
      if (k < (big ? 3 : 4.5)) bad.push(`${e.textContent.trim().slice(0, 30)} ${k.toFixed(1)}`);
    }
    return bad;
  };
