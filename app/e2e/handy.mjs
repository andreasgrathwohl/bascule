// Aufnehmen mit dem iPhone, Training damit und Ereignisse. Der Rekorder ist nachgebaut, die Seiten sind echt.
//   npm run build && node e2e/handy.mjs [Ordner für Bilder]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { preview } from 'vite';
import { ride, track } from 'bascule-auswertung/horse';
import { crc32 } from 'bascule-auswertung/recording';
import { encode } from '../src/demo/encode.ts';
import { paleText } from './kontrast.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const parts = [{ gait: 'walk', s: 30, hand: 'left', v: 100 }, { gait: 'trot', s: 60, hand: 'left', hz: 1.32, amp: 0.45, v: 220 }, { gait: 'canter', s: 50, hand: 'right', hz: 1.68, v: 380 }, { gait: 'walk', s: 20, hand: 'right', v: 100 }], r = ride(parts, { seed: 4 });
const pages = encode({ ...r, track: track(parts, r, { seed: 4 }).points.filter((_, i) => i % 10 === 0) }, 1, 1, 1_798_000_000);
/** Rittnummer, Messstelle und Beginn einsetzen, Prüfsumme neu: So hätte das iPhone sie geschrieben. */
function stamped(session, role) {
  return pages.map((p, i) => { const b = Uint8Array.from(p), d = new DataView(b.buffer); d.setUint32(8, session, true); if (!i) { b[36] = role; const ms = session * 1000; d.setUint32(32 + 48 + 4 + 8, ms % 2 ** 32, true); d.setUint32(32 + 48 + 4 + 12, Math.floor(ms / 2 ** 32), true); } d.setUint32(28, 0, true); d.setUint32(28, crc32(b.subarray(0, 32 + d.getUint16(6, true))), true); return b; });
}
const server = await preview({ preview: { port: 4190 }, logLevel: 'error' }), url = server.resolvedUrls.local[0], browser = await chromium.launch();

async function walk(name, viewport) {
  const page = await (await browser.newContext({ viewport, hasTouch: true, deviceScaleFactor: 1, locale: 'de-DE', timezoneId: 'Europe/Berlin' })).newPage(), errors = [], list = viewport.width >= 1040;
  page.setDefaultTimeout(8000); page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.exposeFunction('pagesFor', (session, role) => stamped(session, role).map((b) => Buffer.from(b).toString('base64')));
  // Der Rekorder: merkt sich über Neuladen hinweg, ob er läuft, und legt die Datei wie das iPhone direkt ab.
  await page.addInitScript(() => {
    if (location.protocol === 'about:') return; // leere Zwischenseite, hat keinen Speicher
    const on = {}, state = () => JSON.parse(localStorage.getItem('rekorder') ?? 'null');
    const write = async (name, list) => { const db = await new Promise((ok, no) => { const q = indexedDB.open('bascule', 1); q.onsuccess = () => ok(q.result); q.onerror = no; }); await new Promise((ok) => { const tx = db.transaction('parts', 'readwrite'); list.forEach((b, i) => tx.objectStore('parts').put(Uint8Array.from(atob(b), (c) => c.charCodeAt(0)), [name, i])); tx.oncomplete = ok; }); db.close(); };
    let n = 0;
    setInterval(() => { if (!state()) return; const values = Array.from({ length: 15 }, (_, k) => { const t = (n + k) / 60, a = 2 * Math.PI * 1.32 * t; return [0, 0, 1 + 0.45 * Math.sin(a) + 0.11 * Math.sin(2 * a + 1), 0, 5, 19]; }); on.live?.({ first: n * 4, step: 4, values, seconds: n / 60, speed: 221 }); n += 15; }, 50);
    window.basculePhone = {
      prepare: async () => ({ motion: true, place: !localStorage.getItem('ohneOrt'), precise: true }),
      start: async (o) => { localStorage.setItem('rekorder', JSON.stringify(o)); await write(o.name, await window.pagesFor(o.session, o.role)); },
      stop: async () => { localStorage.removeItem('rekorder'); return { pages: 1, seconds: 160, error: '' }; },
      status: async () => ({ motion: true, place: true, precise: true, recording: !!state(), name: state()?.name ?? '', seconds: 5 }),
      server: async (o) => {
        if (o.address !== undefined) { if (o.key === 'falsch') throw new Error('Der Schlüssel stimmt nicht.'); localStorage.setItem('server', o.address); }
        const address = localStorage.getItem('server') ?? ''; return { address, pending: 0, state: address ? 'ok' : '', reason: '' };
      },
      addListener: async (k, f) => { on[k] = f; return { remove: async () => {} }; },
    };
  });
  const shot = async (n) => { if (out) await page.screenshot({ path: `${out}/${name}-${n}.png`, fullPage: !list }); };
  const sound = async (where) => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: ${where} ist breiter als der Bildschirm`);
    assert.deepEqual(await page.$$eval('button, a, select, input:not([type=checkbox]), label.check', (l) => l.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent || e.tagName)), [], `${name}: ${where}, zu kleine Tippflächen`);
    assert.deepEqual(await page.evaluate(paleText), [], `${name}: ${where}, zu blass`);
  };
  // Das Erste ist die Anmeldung; ohne Konto geht es weiter und bleibt auch nach dem Neuladen so.
  await page.goto(url); await page.getByRole('button', { name: 'Anmelden', exact: true }).waitFor(); assert.equal(await page.locator('nav').count(), 0); await page.waitForTimeout(300); await shot('19-anfang'); await sound('Anfang');
  assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight), `${name}: Anfang ist länger als der Bildschirm`);
  await page.getByRole('button', { name: 'Ohne Konto weiter' }).click(); await page.getByRole('button', { name: 'Pferd anlegen' }).waitFor(); await page.reload();
  await page.getByRole('button', { name: 'Pferd anlegen' }).click(); await page.getByLabel('Name').fill('Luna'); await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await page.getByRole('link', { name: 'Sensor', exact: true }).click(); await shot('20-sensor'); await sound('Sensor');
  if (!list) await page.getByRole('link', { name: 'Pferde', exact: true }).click();
  // Angemeldet heißt für den Rekorder: Er kennt den Server. Konto selbst: e2e/konto.mjs
  await page.evaluate(() => localStorage.setItem('server', 'https://bascule.example.de')); await page.goto(`${url}#/${list ? 'sensor' : ''}`);
  // Aufnehmen, am Reiter
  await page.getByRole('button', { name: 'Mit dem iPhone aufnehmen' }).click(); await page.locator('dialog select').selectOption({ label: 'Luna' }); await shot('21-iphone'); await sound('Blatt iPhone');
  await page.getByRole('button', { name: 'Aufnahme starten' }).click();
  await page.locator('h1', { hasText: 'Trab' }).waitFor(); await page.getByText(/221 m\/min/).waitFor(); await page.getByText('linke Hand').waitFor(); await page.getByText('Wird an deinen Server übertragen.').waitFor(); await shot('22-live'); await sound('Live');
  // App beendet und neu geöffnet: Die Aufnahme läuft weiter.
  await page.goto('about:blank'); await page.goto(`${url}#/sensor`); await page.getByRole('link', { name: 'Zur Aufnahme' }).click(); await page.getByText(/iPhone \d:\d\d/).waitFor();
  await page.getByRole('button', { name: 'Aufnahme beenden' }).click(); await page.getByRole('button', { name: 'Beenden', exact: true }).click();
  await page.getByText('Mit dem iPhone am Reiter aufgenommen').waitFor(); await page.locator('.tabs').waitFor(); await page.waitForTimeout(300); await shot('23-ritt'); await sound('Ritt');
  const hand = await page.locator('main').innerText(); assert.match(hand, /Trab/); assert.ok(!/Sprung \d/.test(hand));
  // Abgebrochen: iOS hat die App beendet, die Datei ist da. Beim Öffnen wird sie gerettet.
  await page.goto(`${url}#/sensor`); await page.getByRole('button', { name: 'Mit dem iPhone aufnehmen' }).click(); await page.getByRole('button', { name: 'Am Sattel' }).click(); await page.evaluate(() => localStorage.setItem('ohneOrt', '1'));
  await page.getByRole('button', { name: 'Aufnahme starten' }).click(); await page.getByText(/Ohne Standort fehlen/).waitFor(); await page.evaluate(() => { localStorage.removeItem('rekorder'); localStorage.removeItem('ohneOrt'); });
  await page.goto('about:blank'); await page.goto(url); if (!list) await page.locator('a.card', { hasText: 'Luna' }).click(); await page.locator('a.ride-row').nth(1).waitFor();
  // Training mit dem iPhone
  await page.goto(`${url}#/training`); if (!list) await page.locator('a.plan').first().click(); await page.getByRole('group', { name: 'Mit dem iPhone aufnehmen' }).getByRole('button', { name: 'Am Reiter' }).click(); await shot('24-training'); await sound('Training');
  await page.getByRole('button', { name: 'Training starten' }).click(); await page.getByText('Aufnahme läuft').waitFor(); await page.getByText('Gerade Trab').waitFor();
  await page.getByRole('button', { name: 'Beenden' }).click(); await page.locator('dialog').getByRole('button', { name: 'Beenden' }).click(); await page.getByRole('button', { name: 'Aufnahme beenden und auswerten' }).click();
  await page.getByText('Mit dem iPhone am Reiter aufgenommen').waitFor();
  assert.deepEqual(errors, [], name);
  await page.context().close();
}
try { await Promise.all([walk('handy', { width: 390, height: 844 }), walk('tablet', { width: 1194, height: 834 }), walk('hochkant', { width: 834, height: 1194 })]); console.log('ok, Aufnahme mit dem iPhone'); } finally { await browser.close(); await server.close(); }
process.exit(0);
