// Nimmt jemanden, der schon im Apple-Entwicklerkonto steht, in die interne Testgruppe von Bascule auf.
// Lädt niemanden neu ins Konto ein. Repo und Protokolle sind öffentlich: Wer gemeint ist, kommt nur als
// gesalzener Prüfwert herein, erzeugt mit `node .github/tester.mjs prüfwert "<Adresse, Teil vor dem @ oder Vor- und Nachname>"`.
import { createPrivateKey, randomBytes, scryptSync, sign } from 'node:crypto';
const code = (text, salt) => scryptSync(text.trim().toLowerCase(), salt, 24, { N: 1 << 15, maxmem: 1 << 26 }).toString('hex');
if (process.argv[2] === 'prüfwert') { const salt = randomBytes(12).toString('hex'); console.log(`${salt}.${code(process.argv[3], salt)}`); process.exit(0); }
const { KEY_ID, ISSUER_ID, KEY_P8, WER = '' } = process.env;
if (!/^[0-9a-f]{24}\.[0-9a-f]{48}$/.test(WER)) throw new Error('Hier gehört ein Prüfwert hin, keine Adresse.');
const [salt, hash] = WER.split('.');
const b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url'), now = Math.floor(Date.now() / 1000);
const head = `${b64({ alg: 'ES256', kid: KEY_ID, typ: 'JWT' })}.${b64({ iss: ISSUER_ID, iat: now, exp: now + 600, aud: 'appstoreconnect-v1' })}`;
const token = `${head}.${sign('sha256', Buffer.from(head), { key: createPrivateKey(KEY_P8), dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
async function api(path, body) {
  const r = await fetch(path.startsWith('https://') ? path : `https://api.appstoreconnect.apple.com/v1/${path}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const t = await r.text(), j = t ? JSON.parse(t) : {};
  if (!r.ok) throw new Error(`Apple ${r.status}: ${(j.errors ?? []).map((e) => `${e.code}, ${e.title} ${e.detail ?? ''}`.replace(/\S+@\S+/g, '(Adresse)')).join('; ')}`);
  return j;
}
async function all(path) { const out = []; for (let j = await api(path); ; j = await api(j.links.next)) { out.push(...j.data); if (!j.links?.next) return out; } }
const fits = (mail) => !!mail && (code(mail, salt) === hash || code(mail.split('@')[0], salt) === hash);

const app = (await api('apps?filter[bundleId]=app.bascule.pferd')).data.find((a) => a.attributes.bundleId === 'app.bascule.pferd');
if (!app) throw new Error('App nicht gefunden.');
const users = (await all('users?limit=200')).filter((u) => fits(u.attributes.username) || code(`${u.attributes.firstName} ${u.attributes.lastName}`, salt) === hash), testers = (await all('betaTesters?limit=200')).filter((t) => fits(t.attributes.email));
const groups = (await all(`apps/${app.id}/betaGroups?limit=50`)).filter((g) => g.attributes.isInternalGroup);
console.log(`Passende Konten: ${users.length}, passende Testereinträge: ${testers.length}, interne Gruppen: ${groups.length}`);
if (users.length !== 1) throw new Error(users.length ? 'Mehrere passen. Bitte die ganze Adresse angeben.' : 'Kein Konto im Entwicklerteam passt. Es wurde nichts geändert.');
if (groups.length !== 1) throw new Error('Es gibt nicht genau eine interne Gruppe. Es wurde nichts geändert.');
const [user] = users, [group] = groups, mail = user.attributes.username.toLowerCase(), inGroup = async () => (await all(`betaGroups/${group.id}/betaTesters?limit=200`)).some((t) => t.attributes.email?.toLowerCase() === mail);
if (await inGroup()) { console.log('Ist schon Tester von Bascule.'); process.exit(0); }
// Wer schon andere Apps testet, hat einen Eintrag: den verwenden. Apple lehnt einen zweiten ab.
const known = testers.concat(await all(`betaTesters?filter[email]=${encodeURIComponent(user.attributes.username)}&limit=200`)).filter((t) => t.attributes.email?.toLowerCase() === mail);
console.log(`Schon Tester anderer Apps: ${known.length > 0}, sieht alle Apps: ${user.attributes.allAppsVisible}`);
// Nur auf ausdrücklichen Wunsch: diese eine App für das Konto sichtbar machen. Rolle und andere Apps bleiben.
if (process.env.FREISCHALTEN === 'true' && !user.attributes.allAppsVisible) {
  const seen = async () => (await all(`users/${user.id}/visibleApps?limit=200`)).map((a) => a.id), before = await seen();
  if (!before.includes(app.id)) await api(`users/${user.id}/relationships/visibleApps`, { data: [{ type: 'apps', id: app.id }] });
  const after = await seen();
  if (!after.includes(app.id) || !before.every((id) => after.includes(id))) throw new Error('Die Freischaltung stimmt nicht, bitte in App Store Connect nachsehen.');
  console.log(`Bascule sichtbar, vorher schon: ${before.includes(app.id)}`);
}
// Apple führt dieselbe Person teils mehrfach, und eine frische Freischaltung wirkt nicht sofort.
const ways = [...known.map((t) => () => api(`betaGroups/${group.id}/relationships/betaTesters`, { data: [{ type: 'betaTesters', id: t.id }] })),
  () => api('betaTesters', { data: { type: 'betaTesters', attributes: { email: user.attributes.username, firstName: user.attributes.firstName, lastName: user.attributes.lastName }, relationships: { betaGroups: { data: [{ type: 'betaGroups', id: group.id }] } } } })];
console.log(`Einträge: ${known.length}, Arten: ${known.map((t) => t.attributes.inviteType).join(', ')}`);
let done = false, why = '';
for (let n = 0; n < 6 && !done; n++) {
  if (n) await new Promise((ok) => setTimeout(ok, 10_000));
  for (const [k, way] of ways.entries()) try { await way(); done = true; console.log(`Weg ${k + 1} ging, Versuch ${n + 1}`); break; } catch (e) { why = e.message; if (!n) console.log(`Weg ${k + 1}: ${why}`); }
}
if (!done) throw new Error(why);
if (!(await inGroup())) throw new Error('Apple hat zugestimmt, der Eintrag fehlt aber noch.');
console.log(`Aufgenommen. Bekommt alle Builds von selbst: ${group.attributes.hasAccessToAllBuilds}`);
