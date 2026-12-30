// Schaltet „Anmelden mit Apple“ für die Kennung von Bascule ein (App Store Connect API). Ändert sonst nichts.
import { createPrivateKey, sign } from 'node:crypto';
const { KEY_ID, ISSUER_ID, KEY_P8 } = process.env, ID = 'app.bascule.pferd', now = Math.floor(Date.now() / 1000);
const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url'), head = `${b64({ alg: 'ES256', kid: KEY_ID, typ: 'JWT' })}.${b64({ iss: ISSUER_ID, iat: now, exp: now + 300, aud: 'appstoreconnect-v1' })}`;
const token = `${head}.${sign('sha256', Buffer.from(head), { key: createPrivateKey(KEY_P8), dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
async function api(path, body) {
  const r = await fetch(`https://api.appstoreconnect.apple.com/v1/${path}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }), j = await r.json();
  if (!r.ok) throw new Error(`Apple ${r.status}: ${(j.errors ?? []).map((e) => `${e.code}, ${e.title}`).join('; ')}`);
  return j;
}
const app = (await api(`bundleIds?filter[identifier]=${ID}&limit=200`)).data.find((b) => b.attributes.identifier === ID);
if (!app) throw new Error('Kennung nicht gefunden.');
const on = async () => (await api(`bundleIds/${app.id}/bundleIdCapabilities`)).data.some((c) => c.attributes.capabilityType === 'APPLE_ID_AUTH');
if (await on()) console.log('Ist schon eingeschaltet.');
else {
  await api('bundleIdCapabilities', { data: { type: 'bundleIdCapabilities', attributes: { capabilityType: 'APPLE_ID_AUTH', settings: [{ key: 'APPLE_ID_AUTH_APP_CONSENT', options: [{ key: 'PRIMARY_APP_CONSENT' }] }] }, relationships: { bundleId: { data: { type: 'bundleIds', id: app.id } } } } });
  if (!(await on())) throw new Error('Apple hat zugestimmt, eingeschaltet ist es aber nicht.');
  console.log('Eingeschaltet.');
}
