// Aufräumen: viele Ritte auf einmal löschen, archivieren und zuordnen, Pferd löschen, Sperre mit Face ID.
//   npm run build && node e2e/ordnen.mjs [Ordner für Bilder]
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { preview } from 'vite';
import { ride } from 'bascule-auswertung/horse';
import { writeBackup } from '../src/data/backup.ts';
import { MemoryFiles } from '../src/data/files.ts';
import { encode } from '../src/demo/encode.ts';
import { paleText } from './kontrast.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const out = process.argv[2], file = `${mkdtempSync(`${tmpdir()}/bascule-`)}/stall.bascule`, files = new MemoryFiles(), pieces = [], rides = [];
if (out) mkdirSync(out, { recursive: true });
for (let n = 1; n <= 12; n++) {
  const start = 1_798_000_000 + n * 86400, pages = encode({ ...ride([{ gait: 'trot', s: 40, hand: 'left', hz: 1.32, amp: 0.45, v: 220 }], { seed: n }), track: [] }, n, 1, start);
  for (const p of pages) await files.append(`geraet-${n}.bsc`, p);
  rides.push({ id: `geraet-${n}`, number: n, pages: pages.length, start: start * 1000, seconds: 40, sport: n % 2 ? 1 : 2, horse: n <= 9 ? 'p1' : null, state: 'raw' });
}
await writeBackup({ horses: [{ id: 'p1', name: 'Luna' }, { id: 'p2', name: 'Max' }], rides, plans: [], trainings: [] }, files, async (b) => { pieces.push(b.slice()); }, () => {});
writeFileSync(file, Buffer.concat(pieces));
const app = await preview({ preview: { port: 4192 }, logLevel: 'error' }), url = app.resolvedUrls.local[0], browser = await chromium.launch();

async function walk(name, viewport, colorScheme) {
  const page = await (await browser.newContext({ viewport, colorScheme, hasTouch: true, deviceScaleFactor: 1, locale: 'de-DE', timezoneId: 'Europe/Berlin' })).newPage(), errors = [], list = viewport.width >= 1040;
  await page.addInitScript(() => { if (location.protocol !== 'about:') localStorage.setItem('bascule.ohneKonto', '1'); });
  page.setDefaultTimeout(10_000); page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.addInitScript(() => { window.basculeApple = { signIn: async () => { throw new Error(); }, lockKind: async () => ({ kind: 'Face ID' }), unlock: async () => { if (localStorage.getItem('fremd')) throw new Error('Nicht entsperrt.'); } }; });
  const see = async (n) => {
    if (out) await page.screenshot({ path: `${out}/${name}-${n}.png` });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: ${n} ist breiter als der Bildschirm`);
    assert.deepEqual(await page.$$eval('button, a, select, input:not([type=checkbox]), label:has(input[type=checkbox])', (l) => l.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent)), [], `${name}: ${n}, zu kleine Tippflächen`);
    assert.deepEqual(await page.evaluate(paleText), [], `${name}: ${n}, zu blass`);
  };
  const button = (t) => page.getByRole('button', { name: t, exact: true }), row = page.locator('a.ride-row'), box = page.locator('.picking'), open = async (id) => { await page.goto(`${url}#/pferd/${id}`); await page.locator('.list-head').waitFor(); };
  await page.goto(`${url}#/sicherung`); await page.getByLabel('Sicherungsdatei').setInputFiles(file); await button('12 Ritte einspielen').click(); await page.getByText('12 Ritte eingespielt.').waitFor();
  // Drei ohne Pferd: auf einmal zuordnen
  if (!list) { await page.goto(`${url}#/`); await page.locator('a.card', { hasText: '3 Ritte' }).click(); } else await open('-');
  await button('Auswählen').click(); await button('Alle 3').click(); await see('ordnen-1-ohne-pferd'); await button('Zuordnen').click(); await see('ordnen-2-zuordnen'); await button('Max').click(); await page.getByText('Alle Ritte sind einem Pferd zugeordnet.').waitFor();
  // Zwei archivieren, eins zurückholen
  await open('p1'); await button('Auswählen').click(); await box.nth(0).click(); await box.nth(1).click(); await page.getByText('2 ausgewählt').waitFor(); await see('ordnen-3-auswahl'); await button('Archivieren').click();
  await page.getByText('7 Ritte, 2 im Archiv').waitFor(); await page.getByLabel('Ritte nach Sportart').selectOption('-1'); assert.equal(await row.count(), 2); await button('Auswählen').click(); await box.first().click(); await button('Zurückholen').click(); await page.getByText('8 Ritte, 1 im Archiv').waitFor();
  // Alle Springritte löschen, erst nach Rückfrage
  await page.getByLabel('Ritte nach Sportart').selectOption('2'); await button('Auswählen').click(); const all = page.getByRole('button', { name: /^Alle \d/ }), n = +(await all.innerText()).slice(5); assert.ok(n >= 3); await all.click(); await button('Löschen').click(); await page.getByRole('heading', { name: `${n} Ritte löschen?` }).waitFor(); await see('ordnen-4-loeschen');
  await button('Behalten').click(); await page.getByText('8 Ritte, 1 im Archiv').waitFor(); await button('Löschen').click(); await button('Endgültig löschen').click(); await page.getByText(`${8 - n} Ritte, 1 im Archiv`).waitFor(); await see('ordnen-5-danach');
  // Neu geladen ist es immer noch so. Pferd löschen: einmal mit, einmal ohne seine Ritte.
  await page.goto('about:blank'); await open('p1'); await page.getByText(`${8 - n} Ritte, 1 im Archiv`).waitFor(); await button('Verwalten').click(); await see('ordnen-6-pferd'); await button('Pferd löschen').click(); await see('ordnen-7-pferd-loeschen'); await button(`${9 - n} Ritte mitlöschen`).click();
  await page.waitForTimeout(300); await open('p2'); assert.equal(await page.getByText('Luna').count(), 0);
  await button('Verwalten').click(); await button('Pferd löschen').click(); await button('3 Ritte ohne Pferd behalten').click(); await page.waitForTimeout(300); await open('-'); await button('Auswählen').click(); await button('Alle 3').waitFor();
  // Face ID: einschalten, fremdes Gesicht, richtiges Gesicht
  await page.goto(`${url}#/einstellungen`); await page.getByText('Mit Face ID öffnen').click(); await page.waitForFunction(() => localStorage.getItem('bascule.sperre') === '1'); await see('ordnen-8-sperre');
  await page.evaluate(() => localStorage.setItem('fremd', '1')); await page.reload(); await button('Entsperren').waitFor(); await button('Entsperren').click(); await page.waitForTimeout(200); assert.equal(await page.getByRole('link').count(), 0, 'gesperrt und doch etwas zu sehen'); await see('ordnen-9-gesperrt');
  await page.evaluate(() => localStorage.removeItem('fremd')); await button('Entsperren').click(); await page.getByRole('link', { name: 'Mehr' }).waitFor();
  assert.deepEqual(errors, [], name); await page.context().close();
}
try { await Promise.all([walk('handy', { width: 390, height: 844 }, 'light'), walk('tablet', { width: 1194, height: 834 }, 'dark'), walk('hochkant', { width: 834, height: 1194 }, 'light')]); console.log('ok, Aufräumen und Sperre'); } finally { await browser.close(); await app.close(); }
process.exit(0);
