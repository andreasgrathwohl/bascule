// Zwei Geräte, ein Server: registrieren, einladen, Ritt herüberholen, ändern, löschen, ohne Netz weiterarbeiten.
//   npm run build && node e2e/konto.mjs [Ordner für Bilder]
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { preview } from 'vite';
import { ride, track } from 'bascule-auswertung/horse';
import { keysIn, receiver } from '../../server/server.mjs';
import { writeBackup } from '../src/data/backup.ts';
import { MemoryFiles } from '../src/data/files.ts';
import { encode } from '../src/demo/encode.ts';
import { paleText } from './kontrast.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const out = process.argv[2], folder = mkdtempSync(`${tmpdir()}/bascule-`), file = `${folder}/ritt.bascule`;
if (out) mkdirSync(out, { recursive: true });
// Ein echter Ritt als Datei zum Einspielen
const parts = [{ gait: 'walk', s: 30, hand: 'left', v: 100 }, { gait: 'trot', s: 60, hand: 'left', hz: 1.32, amp: 0.45, v: 220 }, { gait: 'canter', s: 40, hand: 'right', hz: 1.68, v: 380 }], r = ride(parts, { seed: 4 });
const pages = encode({ ...r, track: track(parts, r, { seed: 4 }).points.filter((_, i) => i % 10 === 0) }, 5, 1, 1_798_000_000), files = new MemoryFiles(), pieces = [];
for (const p of pages) await files.append('geraet-5.bsc', p);
await writeBackup({ horses: [{ id: 'p1', name: 'Luna' }], rides: [{ id: 'geraet-5', number: 5, pages: pages.length, start: 1_798_000_000_000, seconds: 130, sport: 1, horse: 'p1', state: 'raw' }], plans: [], trainings: [] }, files, async (b) => { pieces.push(b.slice()); }, () => {});
writeFileSync(file, Buffer.concat(pieces));

const app = await preview({ preview: { port: 4191 }, logLevel: 'error' }), url = app.resolvedUrls.local[0], keys = keysIn(folder);
const server = receiver(folder, keys, { origins: [new URL(url).origin], apple: async (token) => ({ sub: token, email: null }) }).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
const at = `http://127.0.0.1:${server.address().port}`, browser = await chromium.launch(), PASS = 'ein langes Passwort';

async function device(name, viewport, apple) {
  const context = await browser.newContext({ viewport, hasTouch: true, deviceScaleFactor: 1, locale: 'de-DE', timezoneId: 'Europe/Berlin' }), page = await context.newPage(), errors = [];
  page.setDefaultTimeout(10_000); page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  if (apple) await page.addInitScript((sub) => { window.basculeApple = { signIn: async () => ({ token: sub, name: '' }) }; }, apple);
  const see = async (n) => {
    if (out) await page.screenshot({ path: `${out}/${name}-${n}.png` });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: ${n} ist breiter als der Bildschirm`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight * 1.5), `${name}: ${n} ist zu lang`);
    assert.deepEqual(await page.$$eval('button, a, select, input:not([type=checkbox])', (l) => l.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent || e.name)), [], `${name}: ${n}, zu kleine Tippflächen`);
    assert.deepEqual(await page.evaluate(paleText), [], `${name}: ${n}, zu blass`);
  };
  const to = async (hash) => { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(150); };
  const sync = async () => { await to('/konto'); await page.getByRole('button', { name: 'Jetzt abgleichen' }).click(); await page.waitForTimeout(400); await page.getByRole('button', { name: 'Jetzt abgleichen', disabled: false }).waitFor(); };
  return { page, context, errors, see, to, sync };
}
const button = (d, name) => d.page.getByRole('button', { name, exact: true });

try {
  const [a, b] = await Promise.all([device('konto-tablet', { width: 1194, height: 834 }), device('konto-handy', { width: 390, height: 844 }, 'apfel-ben')]);
  // Anna spielt einen Ritt ein, noch ohne Konto, und registriert sich dann mit E-Mail
  await a.page.goto(`${url}#/sicherung`); await a.page.getByLabel('Sicherungsdatei').setInputFiles(file); await button(a, '1 Ritt einspielen').click(); await a.page.getByText('1 Ritt eingespielt.').waitFor();
  await a.page.getByRole('link', { name: 'Mehr' }).click(); await a.page.getByLabel('Einladung').fill(`${at}/AAAAA-BBBBB`); await a.page.getByLabel('Dein Name').fill('Anna'); await a.page.getByLabel('E-Mail-Adresse').fill('anna@example.de'); await a.page.getByLabel('Passwort').fill(PASS);
  assert.equal(await a.page.getByText('Mit Apple').count(), 0, 'ohne iPhone kein Apple');
  await button(a, 'Registrieren').last().click(); await a.page.getByText('Die Einladung stimmt nicht').waitFor(); await a.see('1-registrieren');
  await a.page.getByLabel('Einladung').fill(`${at}/${keys.einrichten}`); await button(a, 'Registrieren').last().click();
  await a.page.getByRole('heading', { name: 'Anna' }).waitFor(); await a.page.getByText('Zuletzt abgeglichen: heute').waitFor(); await a.see('2-konto');
  await button(a, 'Jemanden einladen').click(); await button(a, 'Einladung erzeugen').click(); const code = await a.page.locator('.code').innerText(); await a.see('3-einladung'); await a.page.keyboard.press('Escape');
  // Ben registriert sich mit Apple und bekommt Pferd und Ritt, ausgewertet auf seinem Gerät
  await b.page.goto(url); await b.page.getByRole('link', { name: 'Mehr' }).click(); await b.page.getByLabel('Einladung').fill(`Einladung zu Bascule: ${code.includes('://') ? '' : 'http://'}${code}`); await b.see('1-registrieren');
  await b.page.getByLabel('Dein Name').fill('Ben'); await button(b, 'Mit Apple registrieren').click(); await b.page.getByText('Angemeldet mit Apple').waitFor(); await b.page.getByText('Zuletzt abgeglichen').waitFor(); await b.see('2-konto');
  await b.to('/'); await b.page.locator('a.card', { hasText: 'Luna' }).click(); await b.page.locator('a.ride-row').first().click(); await b.page.locator('.tabs').waitFor(); await b.page.getByText(/, Anna$/).waitFor(); await b.see('3-ritt').catch((e) => { if (!/zu lang/.test(e.message)) throw e; });
  // Beide ändern etwas anderes am selben Ritt, Anna ohne Netz
  await a.sync(); await a.context.setOffline(true); await a.to('/ritt/geraet-5'); await button(a, 'Ändern').click(); await button(a, 'Springen').click(); await button(a, 'Fertig').click();
  await b.page.getByRole('button', { name: 'Ändern' }).click(); await b.page.getByLabel('Geritten von').selectOption({ label: 'Ben' }); await b.see('4-aendern').catch((e) => { if (!/zu lang/.test(e.message)) throw e; }); await button(b, 'Fertig').click(); await b.sync();
  await a.to('/konto'); await button(a, 'Jetzt abgleichen').click(); await a.page.getByText('Der Server ist nicht erreichbar.').waitFor(); await a.see('4-ohne-netz');
  await a.context.setOffline(false); await a.sync(); await a.page.getByText('Zuletzt abgeglichen').waitFor(); await b.sync();
  for (const d of [a, b]) { await d.to('/ritt/geraet-5'); await d.page.getByText(/, Ben$/).waitFor(); await d.page.locator('.sport', { hasText: 'Springen' }).waitFor(); }
  // Neu öffnen: noch angemeldet. Löschen gilt für alle.
  await b.page.goto('about:blank'); await b.page.goto(`${url}#/konto`); await b.page.getByRole('heading', { name: 'Ben' }).waitFor();
  await b.to('/ritt/geraet-5'); await button(b, 'Ändern').click(); await button(b, 'Ritt löschen').click(); await b.page.getByText('auf allen Geräten im Stall').waitFor(); await button(b, 'Endgültig löschen').click(); await b.sync(); await a.sync();
  await a.to('/ritt/geraet-5'); await a.page.getByText('Diesen Ritt gibt es nicht mehr.').waitFor();
  // Abmelden lässt alles da; falsches Passwort; neues Passwort über Ben
  await a.to('/konto'); await button(a, 'Abmelden oder Konto löschen').click(); await button(a, 'Abmelden').click(); await button(a, 'Anmelden').last().waitFor(); await a.to('/'); await a.page.getByRole('heading', { name: 'Luna' }).waitFor();
  await a.to('/konto'); await a.page.getByLabel('Server').fill(at); await a.page.getByLabel('E-Mail-Adresse').fill('anna@example.de'); await a.page.getByLabel('Passwort').fill('ganz falsch'); await button(a, 'Anmelden').last().click(); await a.page.getByText('E-Mail-Adresse oder Passwort stimmt nicht.').waitFor(); await a.see('5-anmelden');
  await b.to('/konto'); await button(b, 'Neues Passwort für Anna').click(); await button(b, 'Code erzeugen').click(); const again = await b.page.locator('.code').innerText(); await b.see('5-code'); await b.page.keyboard.press('Escape');
  await button(a, 'Passwort vergessen').click(); await a.page.getByLabel('Code').fill(again.includes('://') ? again : `http://${again}`); await a.page.getByLabel('Neues Passwort').fill('noch ein Passwort'); await button(a, 'Passwort speichern').click(); await a.page.getByRole('heading', { name: 'Anna' }).waitFor();
  for (const d of [a, b]) assert.deepEqual(d.errors, []);
  console.log('ok, Konto und Abgleich');
} finally { await browser.close(); await app.close(); server.close(); server.closeAllConnections(); }
process.exit(0);
