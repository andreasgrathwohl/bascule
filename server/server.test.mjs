import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { keysIn, receiver } from './server.mjs';

test('annehmen, fortsetzen, lesen, und nichts ohne Schlüssel', async () => {
  const folder = mkdtempSync(`${tmpdir()}/bascule-`), keys = keysIn(folder), s = receiver(folder, keys).listen(0);
  await new Promise((ok) => s.once('listening', ok));
  const at = `http://127.0.0.1:${s.address().port}`, call = (path, key, body) => fetch(at + path, { method: body ? 'POST' : 'GET', body, headers: key ? { authorization: `Bearer ${key}` } : {} }), send = (from, text, key = keys.senden) => call(`/ritt/iphone-1?ab=${from}`, key, Buffer.from(text));
  assert.deepEqual(keysIn(folder), keys);
  assert.equal((await send(0, 'x', keys.lesen)).status, 401); assert.equal((await send(0, 'x', '')).status, 401);
  assert.deepEqual(await (await send(0, 'abc')).json(), { size: 3 });
  const twice = await send(0, 'abc'); assert.equal(twice.status, 409); assert.deepEqual(await twice.json(), { size: 3 });
  assert.equal((await send(3, 'def')).status, 200);
  assert.equal(await (await call('/ritt/iphone-1', keys.lesen)).text(), 'abcdef'); assert.equal(await (await call('/ritt/iphone-1?ab=4', keys.lesen)).text(), 'ef'); assert.equal((await call('/ritt/iphone-1?ab=6', keys.lesen)).status, 204);
  assert.equal((await call('/ritt/iphone-1', keys.senden)).status, 401); assert.equal((await call('/ritte')).status, 401);
  assert.deepEqual((await (await call('/ritte', keys.lesen)).json()).map((r) => [r.id, r.size]), [['iphone-1', 6]]);
  for (const bad of ['/ritt/..%2Fschluessel', '/ritt/a%2Fb', '/ritt/x?ab=-1']) assert.equal((await call(bad, keys.lesen)).status, 404);
  const both = await Promise.all([send(6, 'gh'), send(6, 'gh')]); assert.equal(both.filter((r) => r.status === 200).length, 1);
  assert.equal(readFileSync(`${folder}/iphone-1.bsc`, 'utf8'), 'abcdefgh');
  assert.equal((await call('/health')).status, 200);
  s.close(); s.closeAllConnections();
});
