import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const sourceScripts = fileURLToPath(new URL('../scripts/', import.meta.url));
const url = 'https://releasefixture.supabase.co';
const key = 'sb_publishable_fixture123';
const secret = 'sb_secret_fixture123';
const asset = 'android/app/src/main/assets';
const digest = value => createHash('sha256').update(value).digest('hex');
const identity = credential => ({ origin: url, projectRef: 'releasefixture', publicKeySha256: digest(credential) });

function pair(credential = key) {
  const shared = {
    version: 1,
    environment: 'production',
    supabase: identity(credential),
    appOrigin: 'https://kitchen.example.com',
    recoveryCallback: 'https://kitchen.example.com/reset-password',
    native: identity(credential)
  };
  return [{ ...shared }, { ...shared, approved: true }];
}

function generatedConfig(credential = key, origin = url) {
  return '// Generated at build time from AVENIQ_SUPABASE_URL and AVENIQ_SUPABASE_PUBLISHABLE_KEY; safe for browser delivery.\n'
    + 'window.TABLEORDER_SUPABASE = '
    + JSON.stringify({ url: origin, publishableKey: credential, restaurantSlug: '', staffUsername: '', staffEmail: '' })
    + ';\n';
}

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'kitchen-assets-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'scripts'));
  await mkdir(join(root, asset, 'public'), { recursive: true });
  for (const name of ['prepare-kitchen-assets.mjs', 'validate-operational-config.mjs', 'supabase-origin.mjs']) {
    await copyFile(join(sourceScripts, name), join(root, 'scripts', name));
  }
  const [observed, policy] = pair();
  await writeFile(join(root, 'observed.json'), JSON.stringify(observed));
  await writeFile(join(root, 'policy.json'), JSON.stringify(policy));
  await writeFile(join(root, asset, 'public', 'supabase-config.js'), generatedConfig());
  return {
    root,
    observed,
    policy,
    output: join(root, asset, 'kitchen-backend.json'),
    saveObserved: value => writeFile(join(root, 'observed.json'), JSON.stringify(value)),
    savePolicy: value => writeFile(join(root, 'policy.json'), JSON.stringify(value)),
    saveWeb: value => writeFile(join(root, asset, 'public', 'supabase-config.js'), value),
    run(...options) {
      return spawnSync(process.execPath, [join(root, 'scripts', 'prepare-kitchen-assets.mjs'), join(root, 'observed.json'), join(root, 'policy.json'), ...options], {
        cwd: root, encoding: 'utf8'
      });
    }
  };
}

function failed(result, ...sensitive) {
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, 'Kitchen asset preparation failed.\n');
  for (const value of sensitive) assert.equal((result.stdout + result.stderr).includes(value), false);
}

test('matching synthetic hosted pair creates the native asset', async t => {
  const f = await fixture(t);
  const result = f.run();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
  const content = await readFile(f.output, 'utf8');
  assert.deepEqual(JSON.parse(content), { url, publishableKey: key });
  assert.ok(Buffer.byteLength(content) <= 16384);
});

test('web credential mismatch fails without leaking values', async t => {
  const f = await fixture(t);
  const different = 'sb_publishable_other456';
  await f.saveWeb(generatedConfig(different));
  failed(f.run(), url, key, different);
  await assert.rejects(readFile(f.output));
});

test('web URL mismatch fails without leaking either URL', async t => {
  const f = await fixture(t);
  const different = 'https://otherfixture.supabase.co';
  await f.saveWeb(generatedConfig(key, different));
  failed(f.run(), url, different, key);
  await assert.rejects(readFile(f.output));
});

test('disabled web config is rejected', async t => {
  const f = await fixture(t);
  await f.saveWeb('// Backend disabled: supply an explicit disposable public configuration pair.\nwindow.TABLEORDER_SUPABASE = {url:"",publishableKey:"",restaurantSlug:"",staffUsername:"",staffEmail:""};\n');
  failed(f.run(), url, key);
  await assert.rejects(readFile(f.output));
});

test('service credential is rejected without leaking it', async t => {
  const f = await fixture(t);
  const [observed, policy] = pair(secret);
  await f.saveObserved(observed);
  await f.savePolicy(policy);
  await f.saveWeb(generatedConfig(secret));
  failed(f.run(), url, secret);
  await assert.rejects(readFile(f.output));
});

test('missing native approval is rejected', async t => {
  const f = await fixture(t);
  const { native: _native, ...policy } = f.policy;
  await f.savePolicy(policy);
  failed(f.run(), url, key);
  await assert.rejects(readFile(f.output));
});

test('observed file cannot carry a raw publicKey', async t => {
  const f = await fixture(t);
  await f.saveObserved({ ...f.observed, publicKey: key });
  failed(f.run(), url, key);
  await assert.rejects(readFile(f.output));
});

test('existing native asset is preserved', async t => {
  const f = await fixture(t);
  const existing = 'keep this existing asset';
  await writeFile(f.output, existing);
  failed(f.run(), url, key, existing);
  assert.equal(await readFile(f.output, 'utf8'), existing);
});

test('preview requires explicit opt-in and matching policy, and cannot accept production', async t => {
  const f = await fixture(t);
  failed(f.run('--preview'), key);
  await f.saveObserved({ ...f.observed, environment: 'preview' });
  failed(f.run('--preview'), key);
  await f.savePolicy({ ...f.policy, environment: 'preview' });
  failed(f.run(), key);
  failed(f.run('--other'), key);
  assert.equal(f.run('--preview').status, 0);
  assert.deepEqual(JSON.parse(await readFile(f.output, 'utf8')), { url, publishableKey: key });
});
