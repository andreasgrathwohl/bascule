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
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const fits = async (where) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: ${where} ist breiter als der Bildschirm`);
  await page.goto(url);
  await page.getByText('Leg zuerst ein Pferd an').waitFor(); await shot('1-leer');
  await page.getByRole('link', { name: 'Sensor', exact: true }).click(); await shot('2-sensor');
  await page.getByRole('button', { name: 'Beispielsensor verbinden' }).click();
  await page.getByText('22 neue Ritte').waitFor({ timeout: 60000 });
  await page.getByLabel('Pferd für alle Ritte').selectOption('+');
  await page.getByLabel('Name').fill('Luna');
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await page.getByRole('button', { name: 'Einzelne Ritte anders zuordnen' }).click();
  assert.equal(await page.getByLabel('Pferd für Ritt 8', { exact: true }).locator('option:checked').innerText(), 'Luna');
  await shot('3-verbunden');
  await page.getByRole('button', { name: 'Übertragen und auswerten' }).click();
  await page.getByText('Ritt 2 von 22').waitFor({ timeout: 60000 }); await shot("4-uebertragen");
  // Anhalten und fortsetzen
  await page.getByRole('button', { name: 'Anhalten' }).click();
  await page.getByText('21 neue Ritte').waitFor();
  await page.getByRole('button', { name: 'Übertragen und auswerten' }).click();
  await page.getByText('Alles übertragen').waitFor({ timeout: 90000 }); await fits('Sensor');
  await page.getByRole('link', { name: 'Pferde', exact: true }).click();
  const list = viewport.width >= 1040, two = viewport.width >= 760, detail = page.locator('main');
  const tab = async (n) => { await page.locator('.tabs button', { hasText: n }).click(); };
  // Kein endloses Scrollen: So viele Bildschirme hoch darf eine Seite höchstens sein.
  const short = async (where, most) => { const n = await page.evaluate(() => document.documentElement.scrollHeight / innerHeight); heights.push(`${where} ${n.toFixed(2)}`); if (n > most) long.push(`${where} ${n.toFixed(2)}`); };
  const heights = [], long = [];
  if (!list) await page.locator('a.card', { hasText: 'Luna' }).getByText('Trab höher als üblich').waitFor({ timeout: 60000 });
  await page.waitForFunction(() => !document.body.innerText.includes('uswertung …') && !document.body.innerText.includes('Wartet auf') && !document.body.innerText.includes('Wird ausgewertet'), null, { timeout: 60000 }); await shot("5-pferde"); await fits('Pferde');
  if (!list) await page.locator('a.card', { hasText: 'Luna' }).click();
  await page.getByText('22 Ritte').waitFor(); await page.getByRole('heading', { name: 'Entwicklung' }).waitFor(); await shot('6-pferd'); await fits('Pferd'); await short('Pferd', two ? 1.5 : 1.7);
  if (list) assert.equal(await page.locator('a.ride-row').count(), 22);
  else { assert.equal(await page.locator('a.ride-row').count(), 6); await page.getByRole('button', { name: /^Ältere Ritte/ }).click(); assert.equal(await page.locator('a.ride-row').count(), 12); }
  await page.locator('a.ride-row', { hasText: 'Trab höher als üblich' }).click();
  await detail.getByRole('heading', { name: /^Trab höher/ }).waitFor(); await page.locator('.timeline').waitFor(); await shot('7-ritt'); await fits('Ritt'); await short('Dressur Verlauf', 1.3);
  if (!two) await tab('Hand'); await page.getByRole('heading', { name: 'Gangart und Hand' }).waitFor(); await short('Hand', 1.3);
  await tab('Bewegung'); await page.getByText('höher als üblich', { exact: true }).waitFor(); await shot('7a-bewegung'); await short('Bewegung', 1.3);
  await page.getByRole('button', { name: /^Auf und Ab:/ }).click(); await page.getByText('Was beeinflusst es?').waitFor(); await shot('7b-erklaert');
  await page.getByRole('button', { name: 'Fertig' }).click();
  // Von der Stelle im Takt zum Verlauf: Er muss danach im Bild sein.
  await tab('Takt'); await short('Takt', 1.3);
  const at = page.getByRole('button', { name: /^Im Verlauf zeigen/ }).first(), when = (await at.innerText()).trim();
  await at.click(); await page.locator('.timeline .row', { hasText: `${when} min` }).waitFor();
  assert.ok(await page.locator('.timeline .row').first().evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), `${name}: Verlauf nicht im Bild`);
  const tiny = () => page.$$eval('button, a, select, input', (l) => l.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent || e.tagName));
  assert.deepEqual(await tiny(), [], `${name}: zu kleine Tippflächen`);
  await page.reload();
  await page.locator('.timeline').waitFor(); // gespeichert
  await page.getByRole('button', { name: 'Ändern' }).click();
  await page.getByRole('button', { name: 'Springen' }).click(); await page.getByRole('button', { name: 'Fertig' }).click();
  await page.getByText('keinen Sprung erkannt').waitFor(); // Dressurritt als Springen angesehen
  await page.getByRole('button', { name: 'Ändern' }).click(); await page.getByRole('button', { name: 'Dressur' }).click(); await shot('8-aendern');
  await page.getByRole('button', { name: 'Ritt löschen' }).click();
  await page.getByRole('button', { name: 'Endgültig löschen' }).click();
  await page.getByText('21 Ritte').waitFor();
  // Springritt
  await page.getByLabel('Ritte nach Sportart').selectOption('2');
  await page.locator('a.ride-row', { hasText: '8 Sprünge' }).first().click();
  await page.getByRole('heading', { name: 'Alle Sprünge' }).waitFor();
  assert.equal(await page.locator('.strip button').count(), 8);
  await page.getByRole('button', { name: /^Sprung 3,/ }).click();
  await page.getByRole('heading', { name: 'Sprung 3', exact: true, level: 3 }).waitFor(); await shot('9-springen'); await fits('Springen'); await short('Sprünge', 1.4);
  await page.getByText('5 Galoppsprünge seit dem Hindernis davor').waitFor();
  assert.deepEqual(await tiny(), [], `${name}: zu kleine Tippflächen im Springen`);
  if (!two) { await tab('Werte'); await page.getByRole('heading', { name: 'Im Mittel' }).waitFor(); await short('Werte', 1.3); }
  // Geländeritt: der jüngste lässt zum Ende nach
  if (!list) await page.getByRole('link', { name: 'Luna' }).click();
  await page.getByLabel('Ritte nach Sportart').selectOption('3');
  await page.locator('a.ride-row', { hasText: 'Zum Ende kürzere Galoppsprünge' }).click();
  await page.getByRole('img', { name: /^Spur über/ }).waitFor(); await shot('10-gelaende'); await fits('Gelände'); await short('Strecke', two ? 1.3 : 1.4);
  const map = await page.getByRole('img', { name: /^Spur über/ }).boundingBox(), said = () => page.locator('.timeline > p').first().innerText(), was = await said();
  await page.mouse.click(map.x + map.width / 2, map.y + 10); assert.notEqual(await said(), was, `${name}: Tippen auf die Spur wirkt nicht`);
  if (!two) await tab('Tempo');
  await page.getByRole('button', { name: 'Schneller', exact: true }).click(); await page.locator('.stepper', { hasText: '425' }).waitFor(); await shot('11-tempo'); await short('Tempo', 1.3);
  await tab('Galopp'); await page.getByRole('heading', { name: 'Nach Steigung' }).waitFor(); await shot('12-galopp'); await fits('Galopp'); await short('Galopp', 1.3);
  if (!two) await tab('Sprünge');
  await page.locator('button.cross-jumps').first().waitFor(); assert.equal(await page.locator('button.cross-jumps').count(), 5); await shot('13-spruenge');
  assert.deepEqual(await tiny(), [], `${name}: zu kleine Tippflächen im Gelände`);
  await page.getByRole('button', { name: 'Sprung 2 auf der Strecke zeigen' }).click(); await page.getByRole('heading', { name: /^Sprung 2/ }).waitFor();
  console.log(name, heights.join(', '));
  assert.deepEqual(long, [], `${name}: zu lange Seiten`);
  assert.deepEqual(errors, []);
  console.log(`ok ${name}`);
}
const r = await Promise.allSettled([walk('handy', { width: 390, height: 844 }), walk('tablet', { width: 1180, height: 820 }), walk('hochkant', { width: 834, height: 1194 })]);
await browser.close(); await server.close();
for (const x of r) if (x.status === 'rejected') { console.error(String(x.reason.stack).slice(0, 900)); process.exitCode = 1; }
