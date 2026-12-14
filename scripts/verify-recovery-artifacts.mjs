import { createHash } from 'node:crypto';
import { open, realpath, stat } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const scope = 'local-file-integrity-only';
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const within = (root, file) => {
  const path = relative(root, file);
  return path !== '' && !isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep);
};
class VerificationError extends Error {
  constructor(code) { super(code); this.code = code; }
}
const fail = code => { throw new VerificationError(code); };
const result = checks => ({ ok: checks.every(check => check.status === 'PASS'), scope, checks });
const rejected = (label, code) => ({ label, status: 'FAIL', code });
const nonEmptyArtifacts = new Set([
  'bundle.final', 'bundle.starting', 'bundle.software',
  'android.apk', 'android.instrumentationApk',
  'recovery.authArchive', 'recovery.coherentStorageArchive',
]);

async function trustedDirectory(root) {
  if (typeof root !== 'string' || !root || root.includes('\0')) fail('ROOT_UNAVAILABLE');
  try {
    const lexical = resolve(root);
    const canonical = await realpath(lexical);
    if (!(await stat(canonical)).isDirectory()) fail('ROOT_UNAVAILABLE');
    return { lexical, canonical };
  } catch { fail('ROOT_UNAVAILABLE'); }
}

function resolveEntry(path, root, base = root.lexical, relativeOnly = false) {
  if (typeof path !== 'string' || !path || path !== path.trim() || /[\x00-\x1f]/.test(path)
      || path.split(/[\\/]/).includes('..') || /^[\\/]{2}/.test(path)) fail('PATH_REJECTED');
  if (path.includes(':') && !(process.platform === 'win32' && /^[A-Za-z]:[\\/]/.test(path)
      && !path.slice(2).includes(':'))) fail('PATH_REJECTED');
  const normalized = path.replaceAll('\\', '/');
  if (relativeOnly && isAbsolute(normalized)) fail('PATH_REJECTED');
  const target = resolve(base, normalized);
  if (!within(root.lexical, target)) fail('PATH_REJECTED');
  return target;
}

async function containedFile(path, root) {
  let canonical;
  try { canonical = await realpath(path); } catch { fail('FILE_UNAVAILABLE'); }
  if (!within(root.canonical, canonical)) fail('PATH_REJECTED');
  let handle;
  try {
    const before = await stat(canonical);
    if (!before.isFile()) fail('NOT_REGULAR_FILE');
    handle = await open(canonical, 'r');
    const opened = await handle.stat();
    // Do not read through a replaced leaf/parent after checking its real path.
    if (opened.dev !== before.dev || opened.ino !== before.ino) fail('FILE_CHANGED');
    if (!opened.isFile()) fail('NOT_REGULAR_FILE');
    const now = await realpath(path);
    if (!within(root.canonical, now) || now !== canonical) fail('PATH_REJECTED');
    return { handle, before: opened };
  } catch (error) {
    await handle?.close().catch(() => {});
    if (error instanceof VerificationError) throw error;
    fail('FILE_UNAVAILABLE');
  }
}

function validateEntry(entry) {
  if (!record(entry) || typeof entry.path !== 'string' || !Number.isSafeInteger(entry.bytes)
      || entry.bytes < 0 || typeof entry.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(entry.sha256)) {
    fail('INVALID_ENTRY');
  }
}

async function verifyEntry(label, entry, root, base, relativeOnly = false) {
  let handle;
  try {
    validateEntry(entry);
    const path = resolveEntry(entry.path, root, base, relativeOnly);
    const opened = await containedFile(path, root);
    handle = opened.handle;
    if (opened.before.size !== entry.bytes) fail('SIZE_MISMATCH');
    if (opened.before.size === 0 && nonEmptyArtifacts.has(label)) fail('EMPTY_ARTIFACT');
    const hash = createHash('sha256');
    let bytes = 0;
    for await (const chunk of handle.createReadStream({ autoClose: false })) {
      bytes += chunk.length;
      hash.update(chunk);
    }
    if (bytes !== entry.bytes) fail('SIZE_MISMATCH');
    if (hash.digest('hex') !== entry.sha256.toLowerCase()) fail('SHA256_MISMATCH');
    const after = await handle.stat();
    if (after.size !== opened.before.size || after.mtimeMs !== opened.before.mtimeMs
        || after.ctimeMs !== opened.before.ctimeMs) fail('FILE_CHANGED');
    return { label, status: 'PASS', code: 'SHA256_AND_SIZE_VERIFIED' };
  } catch (error) {
    return rejected(label, error instanceof VerificationError ? error.code : 'FILE_UNAVAILABLE');
  } finally { await handle?.close().catch(() => {}); }
}

/**
 * Read-only verification of the format-1 outer mission receipt. Relative artifact
 * paths are rooted at trustedRoot; evidence keys are beside bundles.final.path.
 * SHA/size agreement does not authenticate the receipt, prove Git fsck, inspect
 * archive contents, verify signatures, or authorize any recorded release gate.
 */
export async function verifyRecoveryArtifacts(manifest, trustedRoot) {
  try {
    const root = await trustedDirectory(trustedRoot);
    if (!record(manifest) || manifest.format !== 1) return result([rejected('manifest', 'FORMAT_UNSUPPORTED')]);
    if (!record(manifest.bundles) || !record(manifest.android) || !record(manifest.localSyntheticRecovery)
        || !record(manifest.evidence) || Object.keys(manifest.evidence).length === 0
        || Object.keys(manifest.evidence).length > 10000
        || Object.keys(manifest.bundles).some(key => !['starting', 'software', 'final'].includes(key))) {
      return result([rejected('manifest', 'INVALID_MANIFEST')]);
    }
    const checks = [];
    const required = [
      ['bundle.final', manifest.bundles.final],
      ['android.apk', manifest.android.apk],
      ['recovery.authArchive', manifest.localSyntheticRecovery.authArchive],
      ['recovery.coherentStorageArchive', manifest.localSyntheticRecovery.coherentStorageArchive],
      ['recovery.media', manifest.localSyntheticRecovery.media],
    ];
    for (const [label, entry] of required) checks.push(await verifyEntry(label, entry, root));
    for (const name of ['starting', 'software']) {
      if (Object.hasOwn(manifest.bundles, name)) checks.push(await verifyEntry('bundle.' + name, manifest.bundles[name], root));
    }
    if (Object.hasOwn(manifest.android, 'instrumentationApk')) {
      checks.push(await verifyEntry('android.instrumentationApk', manifest.android.instrumentationApk, root));
    }
    let evidenceBase;
    try { evidenceBase = dirname(resolveEntry(manifest.bundles.final?.path, root)); } catch { /* dependency fails closed below */ }
    let number = 0;
    for (const [path, metadata] of Object.entries(manifest.evidence)) {
      const label = 'evidence.' + (++number);
      checks.push(evidenceBase
        ? await verifyEntry(label, { ...(record(metadata) ? metadata : {}), path }, root, evidenceBase, true)
        : rejected(label, 'EVIDENCE_BASE_INVALID'));
    }
    return result(checks);
  } catch (error) {
    return result([rejected('manifest', error instanceof VerificationError ? error.code : 'INVALID_MANIFEST')]);
  }
}

async function main(args) {
  let handle;
  try {
    if (args.length !== 4 || new Set([args[0], args[2]]).size !== 2
        || ![args[0], args[2]].every(flag => ['--root', '--manifest'].includes(flag))) fail('ARGUMENTS_INVALID');
    const values = new Map([[args[0], args[1]], [args[2], args[3]]]);
    const root = await trustedDirectory(values.get('--root'));
    const path = resolveEntry(values.get('--manifest'), root);
    const opened = await containedFile(path, root);
    handle = opened.handle;
    if (opened.before.size > 2 * 1024 * 1024) fail('MANIFEST_TOO_LARGE');
    let manifest;
    try { manifest = JSON.parse(await handle.readFile('utf8')); } catch { fail('MANIFEST_INVALID_JSON'); }
    const report = await verifyRecoveryArtifacts(manifest, values.get('--root'));
    process.stdout.write(JSON.stringify(report) + '\n');
    if (!report.ok) process.exitCode = 1;
  } catch (error) {
    process.stdout.write(JSON.stringify(result([rejected('manifest', error instanceof VerificationError ? error.code : 'MANIFEST_UNAVAILABLE')])) + '\n');
    process.exitCode = 1;
  } finally { await handle?.close().catch(() => {}); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main(process.argv.slice(2));
