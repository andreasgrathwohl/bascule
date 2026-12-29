// Geht den Hauptweg im Browser: Beispielsensor verbinden, Pferd anlegen, übertragen, Ritt ansehen.
//   npm run build && node e2e/weg.mjs [Ordner für Bilder]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { preview } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');

const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 4179 }, logLevel: 'error' }), url = server.resolvedUrls.local[0];
const browser = await chromium.launch();
async function walk(name, viewport) {
  const page = await (await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'de-DE', timezoneId: 'Europe/Berlin' })).newPage();
  const errors = [], shot = async (n) => { if (out) await page.screenshot({ path: `${out}/${name}-${n}.png`, fullPage: true }); };
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const fits = async (where) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: ${where} ist breiter als der Bildschirm`);
  await page.goto(url);
  await page.getByText('Leg zuerst ein Pferd an').waitFor(); await shot('1-leer');
  await page.getByRole('link', { name: 'Sensor', exact: true }).click(); await shot('2-sensor');
  await page.getByRole('button', { name: 'Beispielsensor verbinden' }).click();
  await page.getByText('8 neue Ritte').waitFor({ timeout: 60000 });
  await page.getByLabel('Pferd für Ritt 8').selectOption('+');
  await page.getByLabel('Name').fill('Luna');
  await page.getByRole('button', { name: 'Anlegen' }).click();
  assert.equal(await page.getByLabel('Pferd für Ritt 1', { exact: true }).locator('option:checked').innerText(), 'Luna');
  await shot('3-verbunden');
  await page.getByRole('button', { name: 'Übertragen und auswerten' }).click();
  await page.getByText('Ritt 2 von 8').waitFor({ timeout: 60000 }); await shot("4-uebertragen");
  // Anhalten und fortsetzen
  await page.getByRole('button', { name: 'Anhalten' }).click();
  await page.getByText('7 neue Ritte').waitFor();
  await page.getByRole('button', { name: 'Übertragen und auswerten' }).click();
  await page.getByText('Alles übertragen').waitFor({ timeout: 90000 }); await fits('Sensor');
  await page.getByRole('link', { name: 'Pferde', exact: true }).click();
  await page.locator('a.card', { hasText: 'Luna' }).getByText('Trab höher als üblich').waitFor({ timeout: 30000 }); await shot("5-pferde"); await fits('Pferde');
  await page.locator('a.card', { hasText: 'Luna' }).click(); await page.getByText('8 Ritte').waitFor(); await shot('6-pferd');
  assert.equal(await page.locator('a.card').count(), 8);
  await page.locator('a.card').first().click();
  await page.getByRole('heading', { name: 'Gangart und Hand' }).waitFor(); await shot('7-ritt'); await fits('Ritt');
  await page.getByText('höher als üblich', { exact: true }).waitFor();
  const small = await page.$$eval('button, a, select, input', (l) => l.filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => e.textContent || e.tagName));
  assert.deepEqual(small, [], `${name}: zu kleine Tippflächen`);
  await page.reload();
  await page.getByRole('heading', { name: 'Gangart und Hand' }).waitFor(); // gespeichert
  await page.getByRole('button', { name: 'Springen' }).click();
  await page.getByText('Auswertung für Springen fehlt noch').waitFor();
  await page.getByRole('button', { name: 'Dressur' }).click();
  await page.getByRole('button', { name: 'Ändern' }).click(); await shot('8-aendern');
  await page.getByRole('button', { name: 'Ritt löschen' }).click();
  await page.getByRole('button', { name: 'Endgültig löschen' }).click();
  await page.getByText('7 Ritte').waitFor();
  assert.deepEqual(errors, []);
  console.log(`ok ${name}`);
}
const r = await Promise.allSettled([walk('handy', { width: 390, height: 844 }), walk('tablet', { width: 1180, height: 820 })]);
await browser.close(); await server.close();
for (const x of r) if (x.status === 'rejected') { console.error(x.reason); process.exitCode = 1; }
