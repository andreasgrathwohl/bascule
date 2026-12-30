// Aus app/ios: swiftc App/App/Sender.swift sender-pruefen.swift -parse-as-library -o /tmp/sender && node sender-pruefen.mjs /tmp/sender
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { keysIn, receiver } from '../../server/server.mjs';
const there = mkdtempSync(`${tmpdir()}/server-`), here = mkdtempSync(`${tmpdir()}/iphone-`), keys = keysIn(there), s = receiver(there, keys).listen(0, '127.0.0.1');
await new Promise((ok) => s.once('listening', ok));
const code = await new Promise((ok) => spawn(process.argv[2], [`http://127.0.0.1:${s.address().port}`, keys.senden, here], { stdio: 'inherit' }).on('exit', ok));
assert.equal(code, 0);
assert.ok(readFileSync(`${there}/iphone-7.bsc`).equals(readFileSync(`${here}/soll`)), 'Auf dem Server steht etwas anderes als auf dem iPhone');
console.log('ok, Senden an den Server'); process.exit(0);
