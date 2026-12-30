// Zeichnet App-Symbol und Startbild für iPhone, Apple Watch und Android. Aufruf: node symbol/bauen.mjs
// Das Zeichen: die Balken aus der App, angeordnet als Flugbogen über dem Sprung, der höchste in Orange.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const COUNT = 7, W = 62, STEP = 100;
const bars = (scale = 1, colors = ['#8fb4ff', '#ffffff', '#ff7a45']) => Array.from({ length: COUNT }, (_, i) => {
  const u = (i - (COUNT - 1) / 2) / ((COUNT - 1) / 2), x = 512 + (i - (COUNT - 1) / 2) * STEP, h = 150 + 150 * (1 - u * u), mid = 640 - 250 * (1 - u * u), fill = i === (COUNT - 1) / 2 ? colors[2] : Math.abs(u) > 0.5 ? colors[0] : colors[1];
  return `<rect x="${x - W / 2}" y="${mid - h / 2}" width="${W}" height="${h}" rx="${W / 2}" fill="${fill}"/>`;
}).join('');
const place = (s, cx = 512, cy = 512) => `<g transform="translate(${cx} ${cy}) scale(${s}) translate(-512 -477)">${bars()}</g>`;
const base = readFileSync(new URL('symbol.svg', import.meta.url), 'utf8');
const icon = base.replace('<g id="zeichen"></g>', place(1.14)), ground = '<rect width="1024" height="1024" fill="#101b38"/>';
const svg = (body, w = 1024, h = 1024) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const browser = await chromium.launch(), page = await browser.newPage();
async function out(path, markup, w, h = w, clear = false) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:${w}px;height:${h}px}</style>${markup}`);
  writeFileSync(path, await page.screenshot({ omitBackground: clear }));
}
const ios = 'ios/App/App/Assets.xcassets', res = 'android/app/src/main/res';
await out(`${ios}/AppIcon.appiconset/AppIcon-512@2x.png`, icon, 1024);
// Die Uhr schneidet rund aus.
await out('ios/App/BasculeWatch/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', base.replace('<g id="zeichen"></g>', place(0.98)), 1024);
const splash = (w, h) => svg(`<rect width="${w}" height="${h}" fill="#101b38"/>${place(Math.min(w, h) / 1024 * 0.45, w / 2, h / 2)}`, w, h);
for (const n of ['', '-1', '-2']) await out(`${ios}/Splash.imageset/splash-2732x2732${n}.png`, splash(2732, 2732), 2732);
const round = icon.replace('<rect id="grund"', '<clipPath id="c"><circle cx="512" cy="512" r="500"/></clipPath><g clip-path="url(#c)"><rect id="grund"').replace('</svg>', '</g></svg>'), square = icon.replace('<rect id="grund"', '<clipPath id="c"><rect x="40" y="40" width="944" height="944" rx="190"/></clipPath><g clip-path="url(#c)"><rect id="grund"').replace('</svg>', '</g></svg>');
for (const [d, s] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
  await out(`${res}/mipmap-${d}/ic_launcher.png`, square, 48 * s, 48 * s, true);
  await out(`${res}/mipmap-${d}/ic_launcher_round.png`, round, 48 * s, 48 * s, true);
  await out(`${res}/mipmap-${d}/ic_launcher_foreground.png`, svg(place(0.6)), 108 * s, 108 * s, true);
  const [a, b] = { mdpi: [320, 480], hdpi: [480, 800], xhdpi: [720, 1280], xxhdpi: [960, 1600], xxxhdpi: [1280, 1920] }[d];
  await out(`${res}/drawable-port-${d}/splash.png`, splash(a, b), a, b);
  await out(`${res}/drawable-land-${d}/splash.png`, splash(b, a), b, a);
}
await out(`${res}/drawable/splash.png`, splash(480, 320), 480, 320);
mkdirSync('public', { recursive: true });
await out('public/symbol.png', square, 64, 64, true);
await browser.close();
