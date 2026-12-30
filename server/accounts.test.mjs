import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { after, test } from 'node:test';
import { appleCheck, sha } from './accounts.mjs';
import { keysIn, receiver } from './server.mjs';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }), jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1' };
const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const appleToken = (claims, head = { alg: 'RS256', kid: 'k1' }) => { const t = `${b64(head)}.${b64({ iss: 'https://appleid.apple.com', aud: 'app.bascule.pferd', exp: Date.now() / 1000 + 60, sub: 'anna', ...claims })}`; return `${t}.${sign('RSA-SHA256', Buffer.from(t), privateKey).toString('base64url')}`; };
const open = [];
after(() => open.forEach((s) => { s.close(); s.closeAllConnections(); }));
async function start() {
  const folder = mkdtempSync(`${tmpdir()}/bascule-`), keys = keysIn(folder), s = receiver(folder, keys, { apple: appleCheck({ keys: async () => [jwk] }) }).listen(0, '127.0.0.1');
  open.push(s);
  await new Promise((ok) => s.once('listening', ok));
  const at = `http://127.0.0.1:${s.address().port}`;
  const call = async (path, body, token, ip = '1') => { const r = await fetch(at + path, { method: body === undefined ? 'GET' : 'POST', body: body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body), headers: { 'cf-connecting-ip': ip, ...(token ? { authorization: `Bearer ${token}` } : {}) } }), t = await r.text(); return { code: r.status, ...(t.startsWith('{') ? JSON.parse(t) : { text: t }) }; };
  return { folder, keys, call, at };
}
const PASS = 'ein langes Passwort';

test('erstes Konto nur mit Einrichtungs-Code, danach nur mit Einladung, jede einmal', async () => {
  const { keys, call } = await start(), a = { name: 'Anna', email: 'Anna@Example.de ', password: PASS };
  assert.equal((await call('/konto/anlegen', { ...a, code: 'FALSCH' })).code, 403);
  const first = await call('/konto/anlegen', { ...a, code: keys.einrichten.toLowerCase().replace('-', ' ') });
  assert.equal(first.code, 200); assert.equal(first.me.email, 'anna@example.de');
  assert.equal((await call('/konto/anlegen', { ...a, email: 'b@example.de', code: keys.einrichten })).code, 403);
  assert.equal((await call('/konto/einladen', {})).code, 401);
  const { code } = await call('/konto/einladen', {}, first.token), b = { code, name: 'Ben', email: 'b@example.de', password: PASS };
  assert.equal((await call('/konto/anlegen', { ...b, password: 'kurz' })).code, 400);
  const both = await Promise.all([call('/konto/anlegen', b), call('/konto/anlegen', { ...b, email: 'c@example.de' })]);
  assert.deepEqual(both.map((x) => x.code).sort(), [200, 403]);
  assert.equal((await call('/konto', undefined, first.token)).others.length, 1);
  assert.equal((await call('/konto/anmelden', { email: 'anna@example.de', password: 'falsch falsch' })).code, 401);
  assert.equal((await call('/konto/anmelden', { email: 'ANNA@example.de', password: PASS })).me.name, 'Anna');
});

test('Abmelden, neues Passwort und Löschen beenden alte Anmeldungen', async () => {
  const { keys, call } = await start(), a = await call('/konto/anlegen', { code: keys.einrichten, name: 'Anna', email: 'a@example.de', password: PASS }), b = await call('/konto/anlegen', { code: (await call('/konto/einladen', {}, a.token)).code, name: 'Ben', email: 'b@example.de', password: PASS });
  const { code } = await call('/konto/einladen', { account: b.me.id }, a.token);
  assert.equal((await call('/konto/anlegen', { code, name: 'X', email: 'x@example.de', password: PASS })).code, 403);
  const again = await call('/konto/passwort', { code, password: 'ein anderes Passwort' });
  assert.equal(again.me.name, 'Ben'); assert.equal((await call('/konto', undefined, b.token)).code, 401); assert.equal((await call('/konto/passwort', { code, password: PASS })).code, 403);
  await call('/konto/abmelden', {}, a.token); assert.equal((await call('/konto', undefined, a.token)).code, 401);
  await call('/konto/loeschen', {}, again.token); assert.equal((await call('/konto', undefined, again.token)).code, 401);
});

test('Anmelden mit Apple nur mit echter, frischer Bestätigung für diese App', async () => {
  const { keys, call } = await start(), nonce = async () => (await call('/konto/nonce', {})).nonce, n = await nonce(), good = { token: appleToken({ nonce: sha(n) }), nonce: n };
  assert.equal((await call('/konto/anlegen', { code: keys.einrichten, name: 'Anna', apple: good })).me.apple, true);
  assert.equal((await call('/konto/anmelden', { apple: good })).code, 401, 'dieselbe Bestätigung ein zweites Mal');
  const enter = async (claims, head, bend = (t) => t) => { const x = await nonce(); return (await call('/konto/anmelden', { apple: { nonce: x, token: bend(appleToken({ nonce: sha(x), ...claims }, head)) } }, undefined, String(Math.random()))).code; };
  assert.equal(await enter({}), 200);
  assert.equal(await enter({ sub: 'fremd' }), 404);
  for (const bad of [{ aud: 'andere.app' }, { iss: 'https://example.com' }, { exp: 1 }, { nonce: 'x' }]) assert.equal(await enter(bad), 401);
  assert.equal(await enter({}, { alg: 'none', kid: 'k1' }), 401);
  assert.equal(await enter({}, undefined, (t) => { const [h, , s] = t.split('.'); return `${h}.${b64({ sub: 'anna' })}.${s}`; }), 401);
});

test('Raten wird gebremst, auch wenn alles gleichzeitig kommt', async () => {
  const { call } = await start(), tries = await Promise.all(Array.from({ length: 14 }, () => call('/konto/anmelden', { email: 'a@example.de', password: 'falsch falsch' }, undefined, '9')));
  assert.equal(tries.filter((t) => t.code === 401).length, 10); assert.equal(tries.filter((t) => t.code === 429).length, 4);
  assert.equal((await call('/konto/anmelden', { email: 'a@example.de', password: 'falsch falsch' }, undefined, '8')).code, 401);
});

test('Abgleich: Wer auf altem Stand ändert, bekommt den neuen; Konten sind getrennt; Löschen', async () => {
  const { folder, keys, call, at } = await start(), a = await call('/konto/anlegen', { code: keys.einrichten, name: 'Anna', email: 'a@example.de', password: PASS }), t = a.token, sync = (since, ...changes) => call('/abgleich', { since, changes }, t);
  assert.equal((await call('/abgleich', { since: 0, changes: [] })).code, 401); assert.equal((await call('/abgleich', { since: 0 }, keys.lesen)).code, 401);
  const one = await sync(0, { kind: 'horse', id: 'h1', rev: 0, data: { name: 'Luna' } }, { kind: 'ride', id: 'r1', rev: 0, data: { number: 1 } });
  assert.equal(one.rev, 2);
  assert.deepEqual((await sync(2, { kind: 'horse', id: 'h1', rev: 1, data: { name: 'Luna B' } })).changes.map((c) => c.rev), [3]);
  const late = await sync(3, { kind: 'horse', id: 'h1', rev: 1, data: { name: 'Zu spät' } });
  assert.deepEqual([late.rev, late.changes[0].data.name], [3, 'Luna B']);
  for (const bad of [{ kind: 'x', id: 'a', rev: 0, data: {} }, { kind: 'horse', id: '../a', rev: 0, data: {} }, { kind: 'horse', id: 'a', rev: 0, data: [] }]) assert.equal((await sync(0, bad)).code, 400);
  // Ein zweites Konto sieht nichts davon, auch nicht unter derselben Kennung, und darf nicht einladen.
  const b = await call('/konto/anlegen', { code: (await call('/konto/einladen', {}, t)).code, name: 'Ben', email: 'b@example.de', password: PASS });
  assert.deepEqual([b.me.admin, b.others, a.me.admin], [false, [], true]); assert.equal((await call('/konto/einladen', { account: a.me.id }, b.token)).code, 403);
  assert.equal((await call('/ritt/r1?ab=0', Buffer.from('abc'), t)).size, 3); assert.equal((await call('/ritt/r1', undefined, b.token)).code, 404); assert.equal((await call(`/ritt/r1?konto=${a.me.id}`, undefined, b.token)).code, 404); assert.equal((await call('/ritte', undefined, b.token)).text, '[]');
  const theirs = await call('/abgleich', { since: 0, changes: [{ kind: 'horse', id: 'h1', rev: 0, data: { name: 'Max' } }] }, b.token); assert.deepEqual([theirs.rev, theirs.changes.length, theirs.changes[0].data.name], [1, 1, 'Max']);
  assert.match((await call('/ritte', undefined, keys.lesen)).text, new RegExp(a.me.id)); assert.equal((await call(`/ritt/r1?konto=${a.me.id}`, undefined, keys.lesen)).text, 'abc');
  assert.equal((await call('/ritt/r1?ab=1&bis=2', undefined, t)).text, 'b');
  await sync(3, { kind: 'ride', id: 'r1', rev: 2, data: { number: 1, removed: true } });
  for (let i = 0; i < 50 && existsSync(`${folder}/${a.me.id}/r1.bsc`); i++) await new Promise((ok) => setTimeout(ok, 10));
  assert.ok(!existsSync(`${folder}/${a.me.id}/r1.bsc`)); assert.equal((await call('/ritt/r1?ab=0', Buffer.from('abc'), t)).code, 410);
  const cors = async (origin) => (await fetch(`${at}/konto`, { method: 'OPTIONS', headers: { origin } })).headers.get('access-control-allow-origin');
  assert.equal(await cors('capacitor://localhost'), 'capacitor://localhost'); assert.equal(await cors('https://example.com'), null);
});
