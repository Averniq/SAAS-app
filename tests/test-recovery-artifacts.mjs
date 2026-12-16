import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const script = new URL('../scripts/verify-recovery-artifacts.mjs', import.meta.url);
async function verifier() {
  const module = await import(script).catch(error => {
    if (error.code === 'ERR_MODULE_NOT_FOUND') return {};
    throw error;
  });
  assert.equal(typeof module.verifyRecoveryArtifacts, 'function', 'offline receipt verification must be implemented');
  return module.verifyRecoveryArtifacts;
}
const digest = data => createHash('sha256').update(data).digest('hex');
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'aveniq-receipt-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'mission'));
  async function entry(path, contents = path) {
    await writeFile(join(root, path), contents);
    return { path, bytes: Buffer.byteLength(contents), sha256: digest(contents) };
  }
  const evidence = await entry('mission/checks.json', '{"passed":true}');
  const manifest = {
    format: 1,
    bundles: { final: await entry('mission/rc-final.bundle') },
    android: { apk: await entry('mission/app.apk') },
    localSyntheticRecovery: {
      authArchive: await entry('mission/auth.dump'),
      coherentStorageArchive: await entry('mission/storage.dump'),
      media: await entry('mission/media-object'),
    },
    evidence: { 'checks.json': { bytes: evidence.bytes, sha256: evidence.sha256 } },
  };
  return { root, manifest, entry };
}
const expectedLabels = ['bundle.final', 'android.apk', 'recovery.authArchive', 'recovery.coherentStorageArchive', 'recovery.media', 'evidence.1'];

test('verifies actual outer-receipt shape and evidence relative to final bundle', async t => {
  const f = await fixture(t);
  const result = await (await verifier())(f.manifest, f.root);
  assert.equal(result.ok, true);
  assert.deepEqual(result.checks.map(check => check.label), expectedLabels);
  assert.ok(result.checks.every(check => check.status === 'PASS'));
  assert.equal(result.scope, 'local-file-integrity-only');
});

test('accepts declared absolute files within the explicit trusted root', async t => {
  const f = await fixture(t);
  f.manifest.bundles.final.path = resolve(f.root, f.manifest.bundles.final.path);
  const result = await (await verifier())(f.manifest, f.root);
  assert.equal(result.ok, true);
});

test('checks every declared historical/software bundle and instrumentation APK', async t => {
  const f = await fixture(t);
  f.manifest.bundles.starting = await f.entry('starting.bundle');
  f.manifest.bundles.software = await f.entry('mission/software.bundle');
  f.manifest.android.instrumentationApk = await f.entry('mission/instrumentation.apk');
  f.manifest.bundles.starting.sha256 = '0'.repeat(64);
  const result = await (await verifier())(f.manifest, f.root);
  assert.equal(result.ok, false);
  assert.ok(result.checks.some(check => check.label === 'bundle.starting' && check.code === 'SHA256_MISMATCH'));
  assert.ok(result.checks.some(check => check.label === 'android.instrumentationApk' && check.status === 'PASS'));
});

test('rejects empty bundles, APKs and database archives even when size and hash match', async t => {
  const verify = await verifier();
  const artifacts = [
    ['bundle.final', 'mission/rc-final.bundle', (manifest, entry) => { manifest.bundles.final = entry; }],
    ['bundle.starting', 'starting.bundle', (manifest, entry) => { manifest.bundles.starting = entry; }],
    ['bundle.software', 'mission/software.bundle', (manifest, entry) => { manifest.bundles.software = entry; }],
    ['android.apk', 'mission/app.apk', (manifest, entry) => { manifest.android.apk = entry; }],
    ['android.instrumentationApk', 'mission/instrumentation.apk', (manifest, entry) => { manifest.android.instrumentationApk = entry; }],
    ['recovery.authArchive', 'mission/auth.dump', (manifest, entry) => { manifest.localSyntheticRecovery.authArchive = entry; }],
    ['recovery.coherentStorageArchive', 'mission/storage.dump', (manifest, entry) => { manifest.localSyntheticRecovery.coherentStorageArchive = entry; }],
  ];
  for (const [label, path, assign] of artifacts) {
    const f = await fixture(t);
    assign(f.manifest, await f.entry(path, ''));
    const result = await verify(f.manifest, f.root);
    assert.equal(result.ok, false, label);
    assert.ok(result.checks.some(check => check.label === label && check.code === 'EMPTY_ARTIFACT'), label);
    assert.equal(JSON.stringify(result).includes(f.root), false, label);
  }
});

test('accepts recorded empty media and evidence logs', async t => {
  const f = await fixture(t);
  f.manifest.localSyntheticRecovery.media = await f.entry('mission/media-object', '');
  const evidence = await f.entry('mission/checks.json', '');
  f.manifest.evidence['checks.json'] = { bytes: evidence.bytes, sha256: evidence.sha256 };
  const result = await (await verifier())(f.manifest, f.root);
  assert.equal(result.ok, true);
  assert.ok(result.checks.some(check => check.label === 'recovery.media' && check.status === 'PASS'));
  assert.ok(result.checks.some(check => check.label === 'evidence.1' && check.status === 'PASS'));
});

test('keeps size mismatch for an empty archive declared as nonempty', async t => {
  const f = await fixture(t);
  f.manifest.localSyntheticRecovery.authArchive = await f.entry('mission/auth.dump', '');
  f.manifest.localSyntheticRecovery.authArchive.bytes = 1;
  const result = await (await verifier())(f.manifest, f.root);
  assert.ok(result.checks.some(check => check.label === 'recovery.authArchive' && check.code === 'SIZE_MISMATCH'));
});

test('rejects unknown versions and malformed required sections', async t => {
  const f = await fixture(t);
  const verify = await verifier();
  for (const value of [null, [], {}, { ...f.manifest, format: 2 }, { ...f.manifest, format: '1' },
    { ...f.manifest, android: {} }, { ...f.manifest, bundles: {} },
    { ...f.manifest, localSyntheticRecovery: {} }, { ...f.manifest, evidence: {} },
    { ...f.manifest, evidence: [] }]) {
    assert.equal((await verify(value, f.root)).ok, false);
  }
});

test('rejects missing required metadata and invalid size/hash types', async t => {
  const f = await fixture(t);
  const verify = await verifier();
  for (const change of [{ path: '' }, { path: null }, { sha256: 'abc' }, { sha256: 'f'.repeat(63) + 'Z' },
    { bytes: -1 }, { bytes: 1.5 }, { bytes: '4' }, { bytes: Number.MAX_SAFE_INTEGER + 1 },
    { bytes: null }, { bytes: undefined }, { sha256: undefined }]) {
    const manifest = structuredClone(f.manifest);
    Object.assign(manifest.localSyntheticRecovery.authArchive, change);
    assert.equal((await verify(manifest, f.root)).ok, false);
  }
});

test('independently rejects correct digest with incorrect size and same-sized corruption', async t => {
  const f = await fixture(t);
  const verify = await verifier();
  f.manifest.android.apk.bytes++;
  let result = await verify(f.manifest, f.root);
  assert.ok(result.checks.some(check => check.label === 'android.apk' && check.code === 'SIZE_MISMATCH'));
  f.manifest.android.apk.bytes--;
  const path = join(f.root, f.manifest.localSyntheticRecovery.media.path);
  const bytes = await readFile(path);
  bytes[0] ^= 1;
  await writeFile(path, bytes);
  result = await verify(f.manifest, f.root);
  assert.ok(result.checks.some(check => check.label === 'recovery.media' && check.code === 'SHA256_MISMATCH'));
});

test('missing files and directories cannot satisfy artifact checks', async t => {
  const f = await fixture(t);
  await rm(join(f.root, f.manifest.android.apk.path));
  f.manifest.localSyntheticRecovery.authArchive.path = 'mission';
  const result = await (await verifier())(f.manifest, f.root);
  assert.equal(result.ok, false);
  assert.ok(result.checks.some(check => check.label === 'android.apk' && check.code === 'FILE_UNAVAILABLE'));
  assert.ok(result.checks.some(check => check.label === 'recovery.authArchive' && check.code === 'NOT_REGULAR_FILE'));
});

test('rejects relative traversal and absolute external artifact references without leaking paths', async t => {
  const f = await fixture(t);
  const verify = await verifier();
  const privateMarker = 'secret-external-path';
  for (const path of ['../' + privateMarker, 'mission/../media-object', 'mission\\..\\' + privateMarker,
    join(tmpdir(), privateMarker), 'C:\\outside\\' + privateMarker, '\\\\server\\' + privateMarker,
    'C:relative-private', 'file:///private/' + privateMarker]) {
    f.manifest.android.apk.path = path;
    const result = await verify(f.manifest, f.root);
    assert.equal(result.ok, false);
    assert.ok(result.checks.some(check => check.label === 'android.apk' && check.code === 'PATH_REJECTED'));
    assert.equal(JSON.stringify(result).includes(privateMarker), false);
  }
});

test('rejects evidence traversal and foreign absolute evidence keys', async t => {
  const f = await fixture(t);
  const verify = await verifier();
  for (const key of ['../checks.json', 'sub/../../checks.json', resolve(f.root, 'mission/checks.json')]) {
    const manifest = structuredClone(f.manifest);
    manifest.evidence = { [key]: f.manifest.evidence['checks.json'] };
    assert.equal((await verify(manifest, f.root)).ok, false);
  }
});

test('realpath rejects a junction or symlink escape even when lexical path is inside root', async t => {
  const f = await fixture(t);
  const outside = await mkdtemp(join(tmpdir(), 'aveniq-external-'));
  t.after(() => rm(outside, { recursive: true, force: true }));
  await writeFile(join(outside, 'secret-file'), 'secret');
  await symlink(outside, join(f.root, 'mission/linked'), process.platform === 'win32' ? 'junction' : 'dir');
  f.manifest.localSyntheticRecovery.media = { path: 'mission/linked/secret-file', bytes: 6, sha256: digest('secret') };
  const result = await (await verifier())(f.manifest, f.root);
  assert.equal(result.ok, false);
  assert.ok(result.checks.some(check => check.label === 'recovery.media' && check.code === 'PATH_REJECTED'));
  assert.equal(JSON.stringify(result).includes(outside), false);
});

test('does not expose arbitrary manifest fields or sensitive evidence names in results', async t => {
  const f = await fixture(t);
  const marker = 'sensitive-sentinel-do-not-echo';
  f.manifest.password = marker;
  f.manifest.bundles.final.verified = true;
  f.manifest.evidence[marker] = { sha256: 'a'.repeat(64), bytes: 5 };
  const result = await (await verifier())(f.manifest, f.root);
  assert.equal(result.ok, false);
  assert.equal(JSON.stringify(result).includes(marker), false);
  assert.equal(JSON.stringify(result).includes(f.root), false);
});

test('CLI accepts contained receipt input and exits nonzero on failure without sensitive output', async t => {
  const f = await fixture(t);
  const receipt = join(f.root, 'mission/receipt.json');
  await writeFile(receipt, JSON.stringify(f.manifest));
  const command = ['scripts/verify-recovery-artifacts.mjs', '--root', f.root, '--manifest', receipt];
  let result = spawnSync(process.execPath, command, { encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).ok, true);
  f.manifest.android.apk.sha256 = '0'.repeat(64);
  await writeFile(receipt, JSON.stringify(f.manifest));
  result = spawnSync(process.execPath, command, { encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).ok, false);
  assert.equal((result.stdout + result.stderr).includes(f.root), false);
});

test('CLI refuses an external or malformed manifest without echoing its content', async t => {
  const f = await fixture(t);
  const external = await mkdtemp(join(tmpdir(), 'aveniq-external-receipt-'));
  t.after(() => rm(external, { recursive: true, force: true }));
  await writeFile(join(external, 'receipt.json'), 'secret-raw-content');
  for (const manifest of [join(external, 'receipt.json'), 'mission/invalid.json']) {
    await writeFile(join(f.root, 'mission/invalid.json'), 'secret-raw-content');
    const result = spawnSync(process.execPath, ['scripts/verify-recovery-artifacts.mjs', '--root', f.root, '--manifest', manifest], { encoding: 'utf8', windowsHide: true });
    assert.equal(result.status, 1);
    assert.equal((result.stdout + result.stderr).includes('secret-raw-content'), false);
    assert.equal((result.stdout + result.stderr).includes(external), false);
  }
});
