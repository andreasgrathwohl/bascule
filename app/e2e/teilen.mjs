// Teilen, Vergleichen und Wischen, mit sechs fertigen Ritten statt Übertragung. Läuft neben weg.mjs.
//   npm run build && node e2e/teilen.mjs [Ordner für Bilder]
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { preview } from 'vite';
import { rawName, writeBackup } from '../src/data/backup.ts';
import { exampleRides } from '../src/demo/rides.ts';
import { paleText } from './kontrast.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const own = exampleRides(Date.now()).filter((r) => [7, 8, 20, 21, 22, 23].includes(r.id)), raw = new Map(own.map((r) => [rawName(`e-${r.id}`), Buffer.concat(r.pages)])), pieces = [];
await writeBackup({ horses: [{ id: 'luna', name: 'Luna' }], plans: [], trainings: [], rides: own.map((r) => ({ id: `e-${r.id}`, number: r.id, pages: r.pages.length, start: r.startUnix * 1000, seconds: r.seconds, sport: r.sport, horse: 'luna', state: 'raw', example: true })) }, { read: async (n) => raw.get(n) ?? null }, async (b) => { pieces.push(b.slice()); }, () => {});
const seed = Buffer.concat(pieces);
const server = await preview({ preview: { port: 4189 }, logLevel: 'error' }), url = server.resolvedUrls.local[0], browser = await chromium.launch();

/** Wischen mit echten Berührungen, wie am iPhone */
async function swipes(page) {
  const cdp = await page.context().newCDPSession(page), send = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const swipe = async (x0, y0, x1, y1, { ms = 240, hold } = {}) => { await send('touchStart', x0, y0); for (let i = 1; i <= 12; i++) { await send('touchMove', x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * i) / 12); await page.waitForTimeout(ms / 12); } if (hold) await hold(); await send('touchEnd'); await page.waitForTimeout(420); };
  const at = () => page.evaluate(() => location.hash), depth = () => page.evaluate(() => history.length);
  await page.getByRole('link', { name: 'Pferde', exact: true }).click(); await page.locator('a.card', { hasText: 'Luna' }).click();
  await page.getByLabel('Ritte nach Sportart').selectOption('3'); await page.locator('a.ride-row').nth(2).waitFor();
  await page.evaluate(() => scrollTo(0, 300)); const y = await page.evaluate(() => scrollY), horse = await at(); assert.ok(y > 100);
  await page.locator('a.ride-row', { hasText: 'Zum Ende kürzere' }).click(); await page.getByRole('img', { name: /^Spur über/ }).waitFor(); await page.waitForTimeout(250); assert.equal(await page.evaluate(() => scrollY), 0);
  // Quer: nächster Teil und wieder zurück, die Seite bleibt
  const now = () => page.locator('.tabs [aria-current]').innerText();
  assert.equal(await now(), 'Strecke'); await swipe(330, 260, 90, 264); assert.equal(await now(), 'Tempo', 'quer wischen blättert nicht weiter'); await swipe(90, 300, 330, 304); assert.equal(await now(), 'Strecke', 'quer wischen blättert nicht zurück');
  // Senkrecht scrollt nur
  await swipe(200, 600, 210, 300); assert.equal(await now(), 'Strecke'); await page.evaluate(() => scrollTo(0, 0));
  // Vom Rand, aber zu kurz: bleibt
  const ride = await at(); await swipe(5, 400, 90, 404, { ms: 700, hold: () => page.waitForTimeout(150) }); assert.equal(await at(), ride); assert.equal(await page.locator('.under').count(), 0); assert.equal(await page.evaluate(() => document.querySelector('.app > main').style.transform), '');
  // Vom Rand: Darunter erscheint das Pferd, danach steht seine Liste wieder an derselben Stelle.
  await swipe(5, 400, 260, 404, { hold: async () => { assert.ok(await page.locator('.under h1', { hasText: 'Luna' }).count()); if (out) await page.screenshot({ path: `${out}/handy-19-wischen.png` }); } });
  assert.equal(await at(), horse, 'Wischen vom Rand geht nicht zurück'); assert.ok(Math.abs(await page.evaluate(() => scrollY) - y) < 3, 'Die Liste steht nicht mehr, wo sie war'); assert.equal(await page.getByLabel('Ritte nach Sportart').inputValue(), '3'); assert.equal(await page.locator('.under').count(), 0);
  await swipe(5, 400, 260, 404); await page.getByRole('heading', { name: 'Deine Pferde' }).waitFor(); await swipe(5, 400, 260, 404); await page.getByRole('heading', { name: 'Deine Pferde' }).waitFor(); assert.ok(await depth() < 30);
  // Blatt nach unten weg; mit offenem Blatt geht der Rand nicht zurück
  await page.getByRole('button', { name: 'Pferd anlegen' }).click(); const top = (await page.locator('dialog').boundingBox()).y; await swipe(5, top + 30, 260, top + 34); assert.ok(await page.locator('dialog').isVisible());
  await swipe(200, top + 14, 204, top + 14 + 220); await page.locator('dialog').waitFor({ state: 'detached' });
}
async function walk(name, viewport) {
  const page = await (await browser.newContext({ viewport, hasTouch: true, deviceScaleFactor: 1, locale: 'de-DE', timezoneId: 'Europe/Berlin' })).newPage(), errors = [], long = [], list = viewport.width >= 1040;
  await page.addInitScript(() => { if (location.protocol !== 'about:') localStorage.setItem('bascule.ohneKonto', '1'); });
  page.setDefaultTimeout(8000); page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const shot = async (n) => { if (out) await page.screenshot({ path: `${out}/${name}-${n}.png`, fullPage: !list }); }, pale = () => page.evaluate(paleText);
  const fits = async (where) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: ${where} ist breiter als der Bildschirm`);
  const short = async (where, most) => { const n = await page.evaluate(() => document.documentElement.scrollHeight / innerHeight); if (n > most) long.push(`${where} ${n.toFixed(2)}`); };
  const tiny = () => page.$$eval('button, a, select, input', (l) => l.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent || e.tagName));
  await page.goto(`${url}#/sicherung`);
  await page.getByLabel('Sicherungsdatei').setInputFiles({ name: 'beispiel.bascule', mimeType: 'application/octet-stream', buffer: seed });
  await page.getByRole('button', { name: '6 Ritte einspielen' }).click(); await page.getByText('6 Ritte eingespielt').waitFor({ timeout: 20000 });
  await page.getByRole('link', { name: 'Pferde', exact: true }).click();
  if (!list) await page.locator('a.card', { hasText: 'Luna' }).click();
  await page.locator('a.ride-row').nth(5).waitFor(); await page.waitForFunction(() => !/uswertung …|Wartet auf|Wird ausgewertet/.test(document.body.innerText), null, { timeout: 40000 });
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tabelle teilen' }).click()]); assert.equal(readFileSync(await csv.path(), 'utf8').trim().split('\r\n').length, 7);
  // Ereignis: Linie im Diagramm, danach wieder entfernt
  const ago = (d) => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10), chart = () => page.locator('.trend svg text', { hasText: 'Hufschmied' });
  await page.getByRole('button', { name: 'Ereignis eintragen' }).click(); await page.locator('dialog select').selectOption({ label: 'Hufschmied' }); await page.locator('dialog input[type=date]').fill(ago(4)); await shot('19a-ereignis'); assert.deepEqual(await tiny(), []); assert.deepEqual(await pale(), []);
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click(); await chart().first().waitFor(); await shot('19b-linie'); await fits('Entwicklung');
  await page.getByRole('button', { name: 'Ereignis eintragen' }).click(); await page.getByRole('button', { name: /^Hufschmied.*entfernen/ }).click(); await chart().first().waitFor({ state: 'detached' }); await page.keyboard.press('Escape'); await page.locator('dialog').waitFor({ state: 'detached' });
  await page.locator('a.ride-row').filter({ hasText: /3 × Galopp/ }).click(); await page.locator('.tabs').waitFor(); await page.waitForTimeout(300); await shot('13b-knoepfe'); await fits('Ritt');
  // Teilen: Bild, Tabelle, Spur und der ganze Ritt als Datei
  await page.getByRole('button', { name: 'Teilen', exact: true }).click(); await page.getByAltText(/^Vorschau/).waitFor(); await shot('13c-teilen'); assert.deepEqual(await tiny(), [], `${name}: zu kleine Tippflächen beim Teilen`); assert.deepEqual(await pale(), []);
  const get = async (button) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.getByRole('button', { name: button }).click()]); return { name: d.suggestedFilename(), data: readFileSync(await d.path()) }; };
  const image = await get('Bild teilen'); assert.match(image.name, /^Bascule-Luna-Gelande-[\d-]+\.png$/); if (out) writeFileSync(`${out}/${name}-bild-ritt.png`, image.data);
  const table = (await get(/^Tabelle/)).data.toString('utf8').split('\r\n'); assert.match(table[0], /"Tempo \(m\/min\)"/); assert.ok(table.length > 400); assert.ok(table.some((z) => { const c = z.split(';'); return c[1] === '"Galopp"' && +c[4].replace(',', '.') > 350; }), 'Tempo in der Tabelle ist nicht m/min');
  const spur = (await get(/^GPS-Spur/)).data.toString(); assert.ok((spur.match(/<trkpt /g) ?? []).length > 380); assert.match(spur, /<time>\d{4}-/);
  const single = await get(/^Ganzer Ritt/); assert.match(single.name, /\.bascule$/); assert.equal(single.data.subarray(0, 8).toString(), 'BASCULE1');
  await page.keyboard.press('Escape');
  // Vergleichen: der letzte Geländeritt davor ist vorgewählt
  await page.getByRole('link', { name: 'Vergleichen' }).click(); await page.locator('.against tbody tr').first().waitFor(); await page.getByRole('img', { name: /^Tempo über den Weg/ }).waitFor(); await page.waitForTimeout(300); await shot('13d-vergleich'); await fits('Vergleich'); await short('Vergleich', 1.4);
  assert.match(await page.getByLabel('Vergleichen mit').locator('option:checked').innerText(), /5:19 min/); assert.deepEqual(await tiny(), [], `${name}: zu kleine Tippflächen im Vergleich`); assert.deepEqual(await pale(), []);
  await page.getByRole('button', { name: 'Galopp', exact: true }).click(); await page.locator('.against th', { hasText: 'Frequenz' }).waitFor(); await page.locator('.against th', { hasText: 'm/min' }).waitFor();
  const both = await get('Bild teilen'); if (out) writeFileSync(`${out}/${name}-bild-vergleich.png`, both.data);
  await page.getByLabel('Vergleichen mit').locator('optgroup[label=Dressur] option').first().evaluate((o) => { o.selected = true; o.parentElement.parentElement.dispatchEvent(new Event('change', { bubbles: true })); }); await page.locator('.strip-of').first().waitFor(); await shot('13e-vergleich-dressur');
  await page.locator('a.back').click(); await page.locator('.tabs').waitFor();
  if (name === 'handy') await swipes(page);
  assert.deepEqual(long, [], `${name}: zu lange Seiten`); assert.deepEqual(errors, []);
  console.log(`ok ${name}`);
}
const r = await Promise.allSettled([walk('handy', { width: 390, height: 844 }), walk('tablet', { width: 1180, height: 820 }), walk('hochkant', { width: 834, height: 1194 })]);
await browser.close(); await server.close();
for (const x of r) if (x.status === 'rejected') { console.error(String(x.reason.stack).slice(0, 900)); process.exitCode = 1; }
