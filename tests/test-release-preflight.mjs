import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { assessRelease, inventoryMigrationEntries } from '../scripts/release-preflight.mjs';

const sha = value => createHash('sha256').update(value).digest('hex');
const commit = 'a'.repeat(40);
const ancestor = 'b'.repeat(40);
const approvalReceipts = Object.fromEntries(['owner', 'reviewer'].map(role => [role,
  { commit, environment: 'production', role, actorId: `synthetic-${role}`, ref: `receipt-${role}` }]));
const evidence = {
  version: 1, commit, environment: 'production', approvalReceipts,
  controls: Object.fromEntries(['dependency-security', 'required-tests', 'build-reproducibility', 'rollback-readiness',
    'edge-auth', 'payment-configuration', 'printing-configuration', 'recovery-dependencies', 'hosted-qualification']
    .map(id => [id, 'PASS'])),
};
const config = { environment: 'production', recoveryCallback: 'https://app.example.test/reset-password', supabase: { origin: 'https://project.supabase.co' } };
const repository = { commit, clean: true, ancestor: true, migrationAppendOnly: true, lockSha256: sha('lock'), migrationSha256: sha('migrations'), callback: config.recoveryCallback };
const policy = {
  version: 1, environment: 'production', approvedCommit: commit, acceptedAncestor: ancestor,
  lockSha256: repository.lockSha256, migrationSha256: repository.migrationSha256, evidenceSha256: sha(JSON.stringify(evidence)), recoverySha256: sha('recovery'),
  gates: Object.fromEntries(['production', 'gate-b-hosted-pilot', 'rel14', 'hw12'].map(id => [id, 'GO'])),
  approvals: Object.fromEntries(Object.entries(approvalReceipts).map(([id, receipt]) => [id, { receiptSha256: sha(JSON.stringify(receipt)) }])),
};
const ready = () => ({
  repository: { ...repository }, policy: structuredClone(policy), evidenceText: JSON.stringify(evidence), config,
  configChecks: ['config-schema', 'policy-schema', 'policy-approval', 'environment-binding', 'backend-binding',
    'public-credential', 'app-binding', 'recovery-callback', 'native-binding'].map(id => ({ id, status: 'PASS' })),
  recoveryChecks: { status: 'PASS', receiptSha256: policy.recoverySha256 },
  effectiveBuild: { mode: 'production', context: 'production', origin: config.supabase.origin },
});
const check = (actual, id) => actual.checks.find(row => row.id === id).status;

test('complete technical evidence can be ready for review but never grants release authorization', () => {
  const result = assessRelease(ready());
  assert.equal(result.technicalStatus, 'READY_FOR_OWNER_REVIEW');
  assert.equal(result.releaseDecision, 'HOLD');
  assert.equal(result.authorizesRelease, false);
  assert.ok(result.checks.every(row => row.status === 'PASS'));
});

test('missing trusted policy and required evidence fail closed', () => {
  const result = assessRelease({});
  assert.equal(result.technicalStatus, 'HOLD');
  assert.equal(check(result, 'release-policy'), 'BLOCKED');
  assert.equal(check(result, 'dependency-security'), 'BLOCKED');
});

test('changed, copied or failed receipts cannot qualify required controls', () => {
  for (const candidate of [{ ...evidence, commit: ancestor }, { ...evidence, controls: { ...evidence.controls, 'required-tests': 'FAIL' } }]) {
    const input = ready();
    input.evidenceText = JSON.stringify(candidate);
    assert.equal(assessRelease(input).technicalStatus, 'HOLD');
    input.policy.evidenceSha256 = sha(input.evidenceText);
    assert.equal(assessRelease(input).technicalStatus, 'HOLD');
  }
});

test('a blocked gate, wrong approval scope, dirty repository or wrong callback blocks promotion', () => {
  for (const mutate of [
    input => { input.policy.gates.hw12 = 'HOLD'; },
    input => { input.policy.approvals.owner.receiptSha256 = sha('other-scope'); },
    input => { input.repository.clean = false; },
    input => { input.repository.callback = 'https://other.example.test/reset-password'; },
    input => { input.effectiveBuild.context = 'deploy-preview'; },
    input => { input.effectiveBuild.origin = 'https://other-project.supabase.co'; },
    input => { input.repository.migrationAppendOnly = false; },
    input => { input.configChecks = []; },
    input => { input.recoveryChecks.status = 'FAIL'; },
  ]) {
    const input = ready();
    mutate(input);
    assert.equal(assessRelease(input).technicalStatus, 'HOLD');
  }
});

test('migration inventory is order independent, track aware and changes with file content', () => {
  const one = { track: 'canonical', filename: '001_start.sql', sha256: sha('a') };
  const two = { track: 'printing', filename: '20260101000000_print.sql', sha256: sha('b') };
  assert.deepEqual(inventoryMigrationEntries([one, two]), inventoryMigrationEntries([two, one]));
  assert.notEqual(inventoryMigrationEntries([one, two]).sha256,
    inventoryMigrationEntries([one, { ...two, sha256: sha('c') }]).sha256);
  assert.throws(() => inventoryMigrationEntries([one, { ...one, filename: '001_again.sql' }]));
  assert.throws(() => inventoryMigrationEntries([{ ...one, filename: '001_start.txt' }]));
});

test('a single actor cannot supply both owner and independent review receipts', () => {
  const input = ready();
  const submitted = structuredClone(evidence);
  submitted.approvalReceipts.reviewer.actorId = submitted.approvalReceipts.owner.actorId.toUpperCase();
  input.evidenceText = JSON.stringify(submitted);
  input.policy.evidenceSha256 = sha(input.evidenceText);
  input.policy.approvals.reviewer.receiptSha256 = sha(JSON.stringify(submitted.approvalReceipts.reviewer));
  assert.equal(check(assessRelease(input), 'independent-review'), 'FAIL');
});

test('CLI emits a current HOLD, shows separate migration tracks, and sanitizes invalid arguments', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const cli = (...args) => spawnSync(process.execPath, ['scripts/release-preflight.mjs', ...args], { cwd: root, encoding: 'utf8', timeout: 15_000 });
  const current = cli();
  assert.equal(current.status, 1);
  const report = JSON.parse(current.stdout);
  assert.equal(report.technicalStatus, 'HOLD');
  assert.match(report.candidateCommit, /^[a-f0-9]{40}$/);
  assert.match(current.stderr, /Release HOLD/);
  const inventory = cli('--inventory');
  assert.equal(inventory.status, 0);
  assert.deepEqual(new Set(JSON.parse(inventory.stdout).entries.map(entry => entry.track)), new Set(['canonical', 'convergence', 'printing']));
  const invalid = cli('synthetic-never-echo-marker');
  assert.equal(invalid.status, 1);
  assert.equal(JSON.parse(invalid.stdout).checks[0].status, 'FAIL');
  assert.doesNotMatch(invalid.stdout + invalid.stderr, /synthetic-never-echo-marker/);
});

test('CLI uses committed bytes for inventory even if checkout line endings differ', () => {
  const temp = realpathSync(tmpdir());
  const root = mkdtempSync(join(temp, 'aveniq-inventory-eol-'));
  const cli = fileURLToPath(new URL('../scripts/release-preflight.mjs', import.meta.url));
  const git = (...args) => {
    const result = spawnSync('git', ['-c', 'core.autocrlf=false', ...args], { cwd: root, encoding: 'utf8', timeout: 15_000 });
    assert.equal(result.status, 0, result.stderr);
  };
  try {
    git('init');
    for (const relative of ['supabase/migrations', 'supabase/production-convergence-migrations', 'supabase/kitchen-print-candidates']) {
      mkdirSync(join(root, relative), { recursive: true });
      writeFileSync(join(root, relative, '001_fixture.sql'), 'select 1;\n');
    }
    writeFileSync(join(root, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n');
    writeFileSync(join(root, 'supabase-client.js'), '');
    git('add', '--', '.');
    git('-c', 'user.name=Synthetic', '-c', 'user.email=synthetic@example.test', 'commit', '-m', 'Synthetic line ending fixture');
    const inventory = () => {
      const result = spawnSync(process.execPath, [cli, '--inventory'], { cwd: root, encoding: 'utf8', timeout: 15_000 });
      assert.equal(result.status, 0, result.stderr);
      return JSON.parse(result.stdout);
    };
    const initial = inventory();
    writeFileSync(join(root, 'supabase/migrations/001_fixture.sql'), 'select 1;\r\n');
    assert.deepEqual(inventory(), initial);
  } finally {
    const resolved = realpathSync(root);
    assert.equal(dirname(resolved), temp);
    assert.match(basename(resolved), /^aveniq-inventory-eol-/);
    rmSync(resolved, { recursive: true, force: true });
  }
});
