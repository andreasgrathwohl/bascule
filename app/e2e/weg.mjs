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
  // Am großen Tablet nur der Bildschirm: Ein Ganzseiten-Bild verstellt kurz die Breite und damit das Layout.
  const errors = [], shot = async (n) => { if (out) await page.screenshot({ path: `${out}/${name}-${n}.png`, fullPage: viewport.width < 1040 }); };
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const fits = async (where) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: ${where} ist breiter als der Bildschirm`);
  const small = () => page.$$eval('button, a, select, summary', (l) => l.filter((e) => e.offsetParent && !e.classList.contains('inline') && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent));
  const one = async (where, most) => { const n = await page.evaluate(() => document.documentElement.scrollHeight / innerHeight); assert.ok(n <= most, `${name}: ${where} ist ${n.toFixed(2)} Bildschirme hoch`); };
  // Text unter 4,5:1 zum Grund dahinter (große Schrift 3:1), ausgegraute Knöpfe ausgenommen
  const pale = () => page.evaluate(() => {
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
  });
  await page.addInitScript(() => { const old = speechSynthesis.speak.bind(speechSynthesis); speechSynthesis.speak = (u) => { sessionStorage.said = JSON.stringify([...JSON.parse(sessionStorage.said ?? '[]'), u.text]); old(u); }; });
  await page.goto(url);
  await page.getByText('Leg zuerst ein Pferd an').waitFor(); await shot('1-leer');
  await page.getByRole('link', { name: 'Sensor', exact: true }).click(); await shot('2-sensor');
  await page.getByRole('button', { name: 'Beispielsensor verbinden' }).click();
  await page.getByText('23 neue Ritte').waitFor({ timeout: 60000 });
  await page.getByLabel('Pferd für alle Ritte').selectOption('+');
  await page.getByLabel('Name').fill('Luna');
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await page.getByRole('button', { name: 'Einzelne Ritte anders zuordnen' }).click();
  assert.equal(await page.getByLabel('Pferd für Ritt 8', { exact: true }).locator('option:checked').innerText(), 'Luna');
  await shot('3-verbunden');
  // Livebild: Der Beispielsensor spielt einen Ritt in echter Geschwindigkeit ab.
  await page.getByRole('link', { name: 'Livebild ansehen' }).click();
  await page.getByRole('button', { name: 'Aufnahme starten' }).click();
  await page.getByText(/^Aufnahme 0:/).waitFor();
  await page.locator('.live[data-gait="walk"]').waitFor({ timeout: 15000 });
  await page.locator('.hand-now', { hasText: 'Hand' }).waitFor({ timeout: 45000 });
  for (const [i, x] of ['Dressur', 'Springen', 'Gelände'].entries()) {
    await page.getByRole('button', { name: x, exact: true }).click(); await shot(`3${'abc'[i]}-live`); await fits(`Live ${x}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), `${name}: Live ${x} braucht Scrollen`);
  }
  assert.deepEqual(await page.$$eval('button, a, select', (l) => l.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent)), [], `${name}: zu kleine Tippflächen in Live`);
  await page.getByRole('button', { name: 'Aufnahme beenden' }).click();
  await page.getByRole('button', { name: 'Beenden', exact: true }).click();
  await page.getByRole('heading', { name: 'Sensor' }).waitFor();
  // Training: mit Sensor, jede Ansage wird mitgeschrieben
  await page.getByRole('link', { name: 'Training', exact: true }).click();
  if (viewport.width < 760) { await shot('3d-plaene'); await one('Pläne', 1.1); }
  await page.locator('a.plan', { hasText: 'Galopp-Ausdauer' }).click();
  await page.getByRole('button', { name: 'Tempo: mehr' }).click(); await page.locator('.step', { hasText: '425' }).waitFor();
  await shot('3e-plan'); await fits('Plan'); await one('Plan', 1.15);
  assert.deepEqual(await small(), [], `${name}: zu kleine Tippflächen im Plan`);
  await page.getByRole('button', { name: 'Training starten' }).click();
  await page.locator('.run[data-gait="walk"]').waitFor(); await page.getByText('Aufnahme läuft').waitFor();
  const skip = () => page.getByRole('button', { name: 'Überspringen' }).click();
  await skip(); await page.locator('.run[data-gait="trot"]').waitFor(); await skip(); await page.locator('.run[data-gait="canter"]').waitFor();
  await page.getByText('Intervall 1 von 3').waitFor(); await page.waitForTimeout(1200); await shot('3f-lauf'); await fits('Training'); await one('Training', 1.001);
  assert.deepEqual(await small(), [], `${name}: zu kleine Tippflächen im Training`);
  await page.getByRole('button', { name: 'Tasten sperren' }).click();
  const lock = page.getByRole('button', { name: /Zum Entsperren/ }); await lock.click(); assert.ok(await lock.isVisible(), 'kurzes Tippen darf nicht entsperren'); await shot('3g-gesperrt');
  await lock.click({ delay: 1200 }); await lock.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Pause', exact: true }).click(); const held = await page.locator('.left').innerText(); await page.waitForTimeout(1500); assert.equal(await page.locator('.left').innerText(), held, 'Pause hält die Zeit nicht an');
  // Neustart der App: Das Training steht noch da
  await page.reload(); await page.locator('.run', { hasText: 'Pause' }).waitFor(); assert.equal(await page.locator('.left').innerText(), held);
  await page.getByRole('button', { name: 'Weiter', exact: true }).click(); await page.waitForTimeout(1100);
  await page.getByRole('button', { name: 'Beenden', exact: true }).click(); await page.locator('dialog, [role=dialog]').getByRole('button', { name: 'Beenden', exact: true }).click();
  await page.getByRole('heading', { name: 'Beendet' }).waitFor(); await shot('3h-fertig');
  const heard = await page.evaluate(() => JSON.parse(sessionStorage.said ?? '[]'));
  assert.deepEqual(heard.slice(0, 3), ['Aufwärmen im Schritt, 10 Minuten.', 'Aufwärmen im Trab, 8 Minuten.', 'Galopp. Intervall 1 von 3, 4 Minuten, Tempo 425.']);
  // Der Neustart hat den Beispielsensor getrennt
  await page.getByRole('link', { name: 'Sensor', exact: true }).click(); await page.getByRole('button', { name: 'Beispielsensor verbinden' }).click(); await page.getByText('23 neue Ritte').waitFor({ timeout: 60000 });
  if (await page.getByLabel('Pferd für alle Ritte').count()) await page.getByLabel('Pferd für alle Ritte').selectOption({ label: 'Luna' });
  await page.getByRole('button', { name: 'Übertragen und auswerten' }).click();
  await page.getByText('Ritt 2 von 23').waitFor({ timeout: 60000 }); await shot("4-uebertragen");
  // Anhalten und fortsetzen
  await page.getByRole('button', { name: 'Anhalten' }).click();
  await page.getByText('22 neue Ritte').waitFor();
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
  await page.getByText('23 Ritte').waitFor(); await page.getByRole('heading', { name: 'Entwicklung' }).waitFor(); await shot('6-pferd'); await fits('Pferd'); await short('Pferd', two ? 1.5 : 1.7);
  if (list) assert.equal(await page.locator('a.ride-row').count(), 23);
  else { assert.equal(await page.locator('a.ride-row').count(), 6); await page.getByRole('button', { name: /^Ältere Ritte/ }).click(); assert.equal(await page.locator('a.ride-row').count(), 12); }
  await page.locator('a.ride-row', { hasText: 'Trab höher als üblich' }).click();
  await detail.getByRole('heading', { name: /^Trab höher/ }).waitFor(); await page.locator('.timeline').waitFor(); await shot('7-ritt'); await fits('Ritt'); await short('Dressur Verlauf', 1.3);
  if (!two) await tab('Hand'); await page.getByRole('heading', { name: 'Gangart und Hand' }).waitFor(); await short('Hand', 1.3);
  await tab('Bewegung'); await page.getByText('höher als üblich', { exact: true }).waitFor(); await shot('7a-bewegung'); await short('Bewegung', 1.3);
  await page.getByRole('button', { name: /^Vertikale Bewegung:/ }).click(); await page.getByText('Was beeinflusst es?').waitFor(); await shot('7b-erklaert');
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
  await page.getByText('22 Ritte').waitFor();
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
  // Boden: zwei Tipps, danach steht er oben am Ritt
  await page.getByRole('button', { name: 'Boden eintragen' }).click(); await page.getByRole('button', { name: 'Gras', exact: true }).click(); await page.getByRole('button', { name: 'tief', exact: true }).click(); await shot('13a-boden');
  await page.getByRole('button', { name: 'Fertig' }).click(); await page.getByRole('button', { name: 'Boden: Gras, tief' }).waitFor();
  // Intervalltraining: ohne gemerktes Training an gleich langen Galopps erkannt
  if (!list) { await page.goBack(); await page.getByLabel('Ritte nach Sportart').selectOption('3'); }
  await page.locator('a.ride-row').filter({ hasText: /3 × Galopp/ }).first().click();
  await tab('Intervalle'); await page.getByRole('heading', { name: 'Intervalle' }).waitFor(); assert.equal(await page.locator('button.pieces').count(), 3); await page.getByText(/Galoppsprünge waren zuletzt/).waitFor(); await shot('13b-intervalle'); await fits('Intervalle'); await short('Intervalle', 1.3);
  assert.deepEqual(await tiny(), [], `${name}: zu kleine Tippflächen bei Intervallen`);
  const rideUrl = page.url();
  // Sicherung: speichern, auf einem zweiten Gerät einspielen
  await page.getByRole('link', { name: 'Mehr' }).click();
  await page.getByText('22 Ritte', { exact: false }).first().waitFor(); await fits('Sicherung'); await short('Sicherung', 1.05);
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByRole('button', { name: 'Sicherung erstellen' }).click()]);
  await page.getByText('Sicherung erstellt').waitFor(); await shot('14-gesichert');
  assert.match(file.suggestedFilename(), /^Bascule-.*\.bascule$/);
  await page.getByRole('link', { name: 'Einstellungen' }).click(); assert.deepEqual(await pale(), []);
  await page.getByRole('button', { name: 'Dunkel' }).click(); assert.deepEqual(await pale(), [], `${name}: Dunkel, zu wenig Kontrast`);
  for (const to of ['#/', '#/training/ausdauer', '#/sensor', '#/sicherung']) { await page.goto(`${url}${to}`); await page.waitForTimeout(500); assert.deepEqual(await pale(), [], `${name}: Dunkel ${to}, zu wenig Kontrast`); }
  await page.goto(rideUrl); await page.getByRole('heading', { name: 'Intervalle' }).waitFor(); assert.deepEqual(await pale(), [], `${name}: Dunkel Ritt, zu wenig Kontrast`); await shot('17-dunkel-intervalle');
  await tab('Strecke'); await page.getByRole('img', { name: /^Spur über/ }).waitFor(); assert.deepEqual(await pale(), []); await shot('18-dunkel-strecke');
  await page.goto(`${url}#/einstellungen`);
 await fits('Einstellungen'); await short('Einstellungen', 1.05); await shot('16-dunkel');
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(11, 17, 34)');
  const path = await file.path();
  const other = await (await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'de-DE', timezoneId: 'Europe/Berlin' })).newPage();
  other.setDefaultTimeout(8000); other.on('pageerror', (e) => errors.push(e.message));
  await other.goto(`${url}#/sicherung`);
  await other.getByLabel('Sicherungsdatei').setInputFiles(path);
  await other.getByText('22 Ritte neu').waitFor(); if (out) await other.screenshot({ path: `${out}/${name}-15-einspielen.png` });
  await other.getByRole('button', { name: '22 Ritte einspielen' }).click();
  await other.getByText('22 Ritte eingespielt').waitFor({ timeout: 60000 });
  await other.getByRole('link', { name: 'Pferde' }).click();
  if (!list) await other.locator('a.card', { hasText: 'Luna' }).click();
  await other.getByText('22 Ritte').first().waitFor();
  await other.getByLabel('Ritte nach Sportart').selectOption('3');
  await other.locator('a.ride-row', { hasText: 'Zum Ende kürzere Galoppsprünge' }).click(); await other.getByRole('img', { name: /^Spur über/ }).waitFor();
  // Noch einmal dieselbe Datei: nichts doppelt
  await other.getByRole('link', { name: 'Mehr' }).click();
  await other.getByLabel('Sicherungsdatei').setInputFiles(path);
  await other.getByText('Kein neuer Ritt, 22 schon hier').waitFor();
  console.log(name, heights.join(', '));
  assert.deepEqual(long, [], `${name}: zu lange Seiten`);
  assert.deepEqual(errors, []);
  console.log(`ok ${name}`);
}
const r = await Promise.allSettled([walk('handy', { width: 390, height: 844 }), walk('tablet', { width: 1180, height: 820 }), walk('hochkant', { width: 834, height: 1194 })]);
await browser.close(); await server.close();
for (const x of r) if (x.status === 'rejected') { console.error(String(x.reason.stack).slice(0, 900)); process.exitCode = 1; }
