import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {assertPreserved} from './p2-int-10-preservation.mjs';

// Immutable commits, never HEAD. Keep the historical merge proof independently
// of the exact pilot sources, including QR recovery, balances and receipt reads.
export const integration = '939188fe9d8aeecb249240e769cd00e879e279b6';
export const pilot = '9040badc6cd3eab864e40326217f24ca915246bb';
export function pinned(ref, path) {
  return execFileSync('git', ['show', ref + ':' + path], {
    cwd: fileURLToPath(new URL('../', import.meta.url)), encoding:'utf8',
    windowsHide:true, maxBuffer:8*1024*1024
  }).replaceAll('\r\n','\n');
}

export function assertPilotSource(source, path) {
  assertPreserved(pinned(integration, path), path);
  assert.ok(source.replaceAll('\r\n','\n') === pinned(pilot, path),
    path + ' is not exact accepted source composition for the pilot');
}
