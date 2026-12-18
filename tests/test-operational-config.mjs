import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { validateOperationalConfig } from '../scripts/validate-operational-config.mjs';

const key = 'sb_publishable_synthetic_operational_fixture';
const sha = value => createHash('sha256').update(value).digest('hex');
function fixture() {
  const identity = { version: 1, environment: 'production', appOrigin: 'https://app.example.test',
    recoveryCallback: 'https://app.example.test/reset-password',
    supabase: { origin: 'https://synthetic-project.supabase.co', projectRef: 'synthetic-project', publicKeySha256: sha(key) } };
  return { config: { ...structuredClone(identity), publicKey: key }, policy: { ...structuredClone(identity), approved: true } };
}
const check = (result, id) => result.find(row => row.id === id)?.status;
const validate = mutate => { const { config, policy } = fixture(); mutate?.(config, policy); return validateOperationalConfig(config, policy); };

test('complete matching declared policy and actual public credential pass bounded identity checks', () => {
  const rows = validate();
  assert.ok(rows.length >= 6);
  assert.ok(rows.every(row => row.status === 'PASS'));
  assert.ok(rows.every(row => Object.keys(row).sort().join(',') === 'id,status'));
});

test('missing, unapproved and unsupported policy versions fail closed', () => {
  assert.equal(check(validateOperationalConfig({}, null), 'policy-schema'), 'BLOCKED');
  assert.equal(check(validate((c, p) => { p.approved = false; }), 'policy-approval'), 'BLOCKED');
  assert.equal(check(validate((c, p) => { p.version = 2; }), 'policy-schema'), 'FAIL');
});

test('environment, origin and project identities must all independently match', () => {
  assert.equal(check(validate(c => { c.environment = 'preview'; }), 'environment-binding'), 'FAIL');
  assert.equal(check(validate(c => { c.supabase.origin = 'https://different-project.supabase.co'; }), 'backend-binding'), 'FAIL');
  assert.equal(check(validate(c => { c.supabase.projectRef = 'different-project'; }), 'backend-binding'), 'FAIL');
  assert.equal(check(validate((c, p) => { c.supabase.projectRef = p.supabase.projectRef = 'wrong-ref'; }), 'backend-binding'), 'FAIL');
});

test('credential verification needs actual material and must match both declared fingerprints', () => {
  assert.equal(check(validate(c => { delete c.publicKey; }), 'public-credential'), 'BLOCKED');
  assert.equal(check(validate(c => { c.supabase.publicKeySha256 = sha('different'); }), 'public-credential'), 'FAIL');
  assert.equal(check(validate((c, p) => { p.supabase.publicKeySha256 = sha('different'); }), 'public-credential'), 'FAIL');
  const serviceJwt = [Buffer.from('{}').toString('base64url'), Buffer.from('{"role":"service_role"}').toString('base64url'), 'signature'].join('.');
  for (const credential of ['sb_secret_fixture_sentinel', serviceJwt, 'invalid-key']) {
    assert.equal(check(validate(c => { c.publicKey = credential; }), 'public-credential'), 'FAIL');
  }
});

test('sanitized input schema rejects unknown secret-bearing fields without echoing any input', () => {
  const sentinel = 'PRIVATE_CONFIG_SENTINEL';
  const rows = validate(c => { c.serviceKey = sentinel; });
  assert.equal(check(rows, 'config-schema'), 'FAIL');
  assert.equal(JSON.stringify(rows).includes(sentinel), false);
  assert.equal(check(validate(c => { c.supabase.password = sentinel; }), 'config-schema'), 'FAIL');
});

test('development cannot target hosted projects and production cannot use loopback', () => {
  assert.equal(check(validate((c, p) => { c.environment = p.environment = 'development'; }), 'backend-binding'), 'FAIL');
  assert.equal(check(validate((c, p) => { c.supabase.origin = p.supabase.origin = 'http://127.0.0.1:54321'; }), 'backend-binding'), 'FAIL');
  const rows = validate((c, p) => {
    for (const value of [c, p]) { value.environment = 'development'; value.supabase.origin = 'http://127.0.0.1:54321'; value.supabase.projectRef = 'local'; value.appOrigin = 'http://127.0.0.1:4175'; value.recoveryCallback = value.appOrigin + '/reset-password'; }
  });
  assert.ok(rows.every(row => row.status === 'PASS'));
});

test('callback and app-origin safety reject cross-environment links and URL ambiguity', () => {
  for (const callback of ['https://evil.example/reset-password', 'https://app.example.test/reset-password?code=x', 'https://app.example.test/reset-password#fragment', 'https://app.example.test/other', 'https://user@app.example.test/reset-password']) {
    assert.equal(check(validate((c, p) => { c.recoveryCallback = p.recoveryCallback = callback; }), 'recovery-callback'), 'FAIL');
  }
  assert.equal(check(validate(c => { c.appOrigin = 'https://other.example.test'; }), 'app-binding'), 'FAIL');
  assert.equal(check(validate((c, p) => { c.appOrigin = p.appOrigin = 'http://app.example.test'; }), 'app-binding'), 'FAIL');
  for (const origin of ['https://127.0.0.2', 'https://10.0.0.1', 'https://[::1]', 'https://app.localhost']) {
    assert.equal(check(validate((c, p) => {
      c.appOrigin = p.appOrigin = origin;
      c.recoveryCallback = p.recoveryCallback = origin + '/reset-password';
    }), 'recovery-callback'), 'FAIL');
  }
});

test('native backend must match approved web identity and policy presence', () => {
  assert.ok(validate((c, p) => { c.native = structuredClone(c.supabase); p.native = structuredClone(p.supabase); }).every(row => row.status === 'PASS'));
  assert.equal(check(validate(c => { c.native = structuredClone(c.supabase); }), 'native-binding'), 'BLOCKED');
  assert.equal(check(validate((c, p) => { c.native = structuredClone(c.supabase); p.native = structuredClone(p.supabase); c.native.origin = 'https://other-project.supabase.co'; }), 'native-binding'), 'FAIL');
});

test('CLI uses only optional public environment key, stays offline and emits fixed sanitized statuses', () => {
  const directory = mkdtempSync(join(tmpdir(), 'aveniq-operational-config-'));
  try {
    const { config, policy } = fixture(); delete config.publicKey;
    const configPath = join(directory, 'config.json'), policyPath = join(directory, 'policy.json');
    writeFileSync(configPath, JSON.stringify(config)); writeFileSync(policyPath, JSON.stringify(policy));
    const run = (keyValue = '') => spawnSync(process.execPath, ['scripts/validate-operational-config.mjs', configPath, policyPath], { encoding: 'utf8', env: { ...process.env, AVENIQ_SUPABASE_PUBLISHABLE_KEY: keyValue, AVENIQ_SUPABASE_SERVICE_ROLE_KEY: 'PRIVATE_SERVICE_SENTINEL' } });
    const good = run(key); assert.equal(good.status, 0, good.stderr); assert.ok(JSON.parse(good.stdout).every(row => row.status === 'PASS'));
    const absent = run(); assert.notEqual(absent.status, 0); assert.equal(check(JSON.parse(absent.stdout), 'public-credential'), 'BLOCKED');
    const bad = run('sb_secret_PRIVATE_CLI_SENTINEL'); assert.notEqual(bad.status, 0); assert.equal(bad.stdout.includes('PRIVATE'), false); assert.equal(bad.stderr.includes('PRIVATE'), false);
    writeFileSync(configPath, '{INVALID_PRIVATE_SENTINEL');
    const invalid = run(); assert.notEqual(invalid.status, 0); assert.equal(JSON.stringify(JSON.parse(invalid.stdout)).includes('PRIVATE'), false);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
