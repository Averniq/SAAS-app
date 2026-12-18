import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { validateOperationalConfig } from './validate-operational-config.mjs';
import { verifyRecoveryArtifacts } from './verify-recovery-artifacts.mjs';
import { validateSupabaseOrigin } from './supabase-origin.mjs';

const tracks = {
  canonical: 'supabase/migrations',
  convergence: 'supabase/production-convergence-migrations',
  printing: 'supabase/kitchen-print-candidates',
};
const requiredControls = ['dependency-security', 'required-tests', 'build-reproducibility', 'rollback-readiness',
  'edge-auth', 'payment-configuration', 'printing-configuration', 'recovery-dependencies', 'hosted-qualification'];
const gateNames = ['production', 'gate-b-hosted-pilot', 'rel14', 'hw12'];
const configRows = ['config-schema', 'policy-schema', 'policy-approval', 'environment-binding', 'backend-binding',
  'public-credential', 'app-binding', 'recovery-callback', 'native-binding'];
const roles = ['owner', 'reviewer'];
const hash = value => createHash('sha256').update(value).digest('hex');
const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const commitId = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const opaqueId = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(value);
const pass = value => value ? 'PASS' : 'FAIL';

export function inventoryMigrationEntries(entries) {
  const seen = new Set();
  const ordered = entries.map(({ track, filename, sha256 }) => {
    const match = /^(\d{3}|\d{14})_[a-z0-9_]+\.sql$/.exec(filename);
    if (!Object.hasOwn(tracks, track) || !match || !sha(sha256)) throw new Error('INVALID_MIGRATION_ENTRY');
    const version = `${track}/${BigInt(match[1])}`;
    if (seen.has(version)) throw new Error('DUPLICATE_MIGRATION_VERSION');
    seen.add(version);
    return { track, filename, sha256 };
  }).sort((left, right) => {
    const a = `${left.track}/${left.filename}`, b = `${right.track}/${right.filename}`;
    return a < b ? -1 : a > b ? 1 : 0;
  });
  return { sha256: hash(JSON.stringify(ordered)), entries: ordered };
}

function git(root, args, encoding = 'utf8') {
  return spawnSync('git', args, { cwd: root, encoding, timeout: 10_000, windowsHide: true });
}

function gitText(root, args) {
  const result = git(root, args);
  if (result.status !== 0) throw new Error('REPOSITORY_CHECK_FAILED');
  return result.stdout.trim();
}

function gitBlob(root, object) {
  const result = git(root, ['cat-file', 'blob', object], null);
  if (result.status !== 0) throw new Error('COMMITTED_INPUT_UNAVAILABLE');
  return result.stdout;
}

function inspectRepository(root, ancestor) {
  const commit = gitText(root, ['rev-parse', 'HEAD']);
  // A recovered checkout can change text line endings. Bind committed bytes and
  // use the separate cleanliness check to reject working-tree modifications.
  const files = gitText(root, ['ls-tree', '-r', '-z', commit, '--', ...Object.values(tracks)]).split('\0');
  const inventory = inventoryMigrationEntries(files.filter(entry => /\.sql$/i.test(entry)).map(entry => {
    const match = /^(?:100644|100755) blob ([a-f0-9]{40})\t(supabase\/[^/]+)\/(.+)$/.exec(entry);
    if (!match) throw new Error('INVALID_MIGRATION_PATH');
    const [, object, folder, filename] = match;
    const track = Object.keys(tracks).find(name => tracks[name] === folder);
    return { track, filename, sha256: hash(gitBlob(root, object)) };
  }));
  const lineage = commitId(ancestor) && git(root, ['merge-base', '--is-ancestor', ancestor, commit]).status === 0;
  const changes = lineage ? gitText(root, ['diff', '--name-status', '--no-renames', ancestor, commit, '--', ...Object.values(tracks)]) : null;
  const migrationAppendOnly = changes !== null && changes.split(/\r?\n/).every(line => !line || line.startsWith('A\t'));
  const source = gitBlob(root, `${commit}:supabase-client.js`).toString('utf8');
  const callbacks = [...source.matchAll(/\.resetPasswordForEmail\([^\n]+redirectTo:\s*"([^"\r\n]+)"/g)];
  return {
    commit, clean: gitText(root, ['status', '--porcelain=v1', '--untracked-files=normal']) === '',
    ancestor: lineage, migrationAppendOnly, inventory, migrationSha256: inventory.sha256,
    lockSha256: hash(gitBlob(root, `${commit}:pnpm-lock.yaml`)), callback: callbacks.length === 1 ? callbacks[0][1] : null,
  };
}

function decodeEvidence(text) {
  try { return JSON.parse(text); } catch { return null; }
}

export function assessRelease({ repository, policy, evidenceText, config, configChecks, recoveryChecks, effectiveBuild } = {}) {
  const checks = [];
  const add = (id, status) => checks.push({ id, status });
  const trustedShape = policy?.version === 1 && policy.environment === 'production' && commitId(policy.approvedCommit)
    && commitId(policy.acceptedAncestor) && sha(policy.lockSha256) && sha(policy.migrationSha256)
    && sha(policy.evidenceSha256) && sha(policy.recoverySha256);
  add('release-policy', policy == null ? 'BLOCKED' : pass(trustedShape));
  add('source-commit', trustedShape && repository ? pass(repository.commit === policy.approvedCommit) : 'BLOCKED');
  add('repository-clean', repository ? pass(repository.clean === true) : 'BLOCKED');
  add('approved-ancestry', trustedShape && repository ? pass(repository.ancestor === true) : 'BLOCKED');
  add('lockfile-digest', trustedShape && repository ? pass(repository.lockSha256 === policy.lockSha256) : 'BLOCKED');
  add('migration-inventory', trustedShape && repository ? pass(repository.migrationSha256 === policy.migrationSha256 && repository.migrationAppendOnly === true) : 'BLOCKED');

  const receiptPresent = trustedShape && typeof evidenceText === 'string';
  const evidence = receiptPresent ? decodeEvidence(evidenceText) : null;
  const bound = receiptPresent && hash(evidenceText) === policy.evidenceSha256 && evidence?.version === 1
    && evidence.commit === policy.approvedCommit && evidence.environment === policy.environment;
  add('evidence-binding', receiptPresent ? pass(bound) : 'BLOCKED');
  for (const id of requiredControls) {
    const status = bound && Object.hasOwn(evidence.controls ?? {}, id) ? evidence.controls[id] : undefined;
    add(id, status === undefined || status === 'BLOCKED' ? 'BLOCKED' : pass(status === 'PASS'));
  }
  for (const id of roles) {
    const issued = trustedShape && Object.hasOwn(policy.approvals ?? {}, id) ? policy.approvals[id] : null;
    const submitted = bound && Object.hasOwn(evidence.approvalReceipts ?? {}, id) ? evidence.approvalReceipts[id] : null;
    add(`${id}-receipt`, !issued || !submitted ? 'BLOCKED' : pass(submitted.commit === policy.approvedCommit
      && submitted.environment === policy.environment && submitted.role === id && opaqueId(submitted.actorId)
      && opaqueId(submitted.ref) && sha(issued.receiptSha256)
      && hash(JSON.stringify(submitted)) === issued.receiptSha256));
  }
  const owner = bound ? evidence.approvalReceipts?.owner : null;
  const reviewer = bound ? evidence.approvalReceipts?.reviewer : null;
  add('independent-review', owner && reviewer ? pass(opaqueId(owner.actorId) && opaqueId(reviewer.actorId)
    && owner.actorId.toLowerCase() !== reviewer.actorId.toLowerCase() && owner.ref !== reviewer.ref) : 'BLOCKED');
  for (const id of gateNames) {
    const state = trustedShape && Object.hasOwn(policy.gates ?? {}, id) ? policy.gates[id] : null;
    add(`gate-${id}`, state === 'GO' ? 'PASS' : 'BLOCKED');
  }

  const reported = Array.isArray(configChecks);
  add('configuration', reported ? pass(configChecks.length === configRows.length &&
    configRows.every(id => configChecks.some(row => row?.id === id && row.status === 'PASS'))) : 'BLOCKED');
  add('effective-build-inputs', !effectiveBuild?.context || !effectiveBuild.origin || !config ? 'BLOCKED'
    : pass(effectiveBuild.context === 'production' && (!effectiveBuild.mode || effectiveBuild.mode === 'production')
      && config.environment === 'production' && effectiveBuild.origin === config.supabase?.origin));
  add('effective-source-callback', config && repository ? pass(repository.callback === config.recoveryCallback) : 'BLOCKED');
  add('backup-artifact-integrity', !trustedShape || !recoveryChecks ? 'BLOCKED'
    : pass(recoveryChecks.status === 'PASS' && recoveryChecks.receiptSha256 === policy.recoverySha256));

  return {
    version: 1,
    candidateCommit: commitId(repository?.commit) ? repository.commit : null,
    technicalStatus: checks.every(check => check.status === 'PASS') ? 'READY_FOR_OWNER_REVIEW' : 'HOLD',
    releaseDecision: 'HOLD', authorizesRelease: false, checks,
  };
}

async function main(args) {
  const root = gitText(process.cwd(), ['rev-parse', '--show-toplevel']);
  if (args.length === 1 && args[0] === '--inventory') {
    console.log(JSON.stringify(inspectRepository(root).inventory, null, 2));
    return;
  }
  if (![0, 5].includes(args.length)) throw new Error('INPUT_INVALID');
  const [policyPath, evidencePath, configPath, receiptPath, artifactRoot] = args;
  const policy = policyPath ? JSON.parse(readFileSync(policyPath, 'utf8')) : null;
  const repository = inspectRepository(root, policy?.acceptedAncestor);
  const evidenceText = evidencePath ? readFileSync(evidencePath, 'utf8') : undefined;
  const config = configPath ? JSON.parse(readFileSync(configPath, 'utf8')) : null;
  if (config && Object.hasOwn(config, 'publicKey')) throw new Error('CONFIG_MUST_NOT_CONTAIN_KEY');
  const configChecks = config ? validateOperationalConfig({ ...config, publicKey: process.env.AVENIQ_SUPABASE_PUBLISHABLE_KEY }, policy?.configuration) : undefined;
  let recoveryChecks;
  if (receiptPath) {
    const receiptText = readFileSync(receiptPath, 'utf8');
    const verified = await verifyRecoveryArtifacts(JSON.parse(receiptText), artifactRoot);
    recoveryChecks = { status: pass(verified.ok), receiptSha256: hash(receiptText) };
  }
  let origin = null;
  if (process.env.AVENIQ_SUPABASE_URL) {
    try { origin = validateSupabaseOrigin(process.env.AVENIQ_SUPABASE_URL); } catch { origin = 'invalid'; }
  }
  const effectiveBuild = { mode: process.env.AVENIQ_PUBLIC_CONFIG_MODE, context: process.env.CONTEXT, origin };
  writeResult(assessRelease({ repository, policy, evidenceText, config, configChecks, recoveryChecks, effectiveBuild }));
}

function writeResult(result) {
  console.log(JSON.stringify(result, null, 2));
  const pending = result.checks.filter(row => row.status !== 'PASS');
  console.error(`Release HOLD. Technical preflight ${result.technicalStatus}. ${pending.length} control(s) need evidence or correction.`);
  for (const row of pending) console.error(`${row.status} ${row.id}`);
  process.exitCode = result.technicalStatus === 'READY_FOR_OWNER_REVIEW' ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await main(process.argv.slice(2)); }
  catch {
    writeResult({ ...assessRelease(), checks: [{ id: 'preflight-input-or-repository', status: 'FAIL' }] });
  }
}
