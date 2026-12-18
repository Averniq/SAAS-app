import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Explicit allowlist: these suites use only local sources/VMs/mocked transport.
// Do not discover/run historical Docker, hosted authorization or browser stacks.
const suites = [
  'test-p1-client-completeness.mjs',
  'test-p1-qr-recovery.mjs',
  'test-p1-sync-integration.mjs',
  'test-payment-writer-client-adapter.mjs',
  'test-payment-writer-bootstrap.mjs',
  'test-payment-writer-adversarial.mjs',
  'test-payment-writer-hydration.mjs',
  'test-payment-writer-lifecycle.mjs',
  'test-customer-review-order-flow.mjs',
  'test-public-order-uuid-idempotency-lifecycle.mjs',
  'test-public-order-lifecycle-runtime.mjs',
  'test-customer-order-tracking-reload.mjs',
  'test-kitchen-lifecycle-contract.mjs',
  'test-kitchen-lifecycle-ui.mjs',
  'test-app-host-membership-routing.mjs',
  'test-authenticated-catalogue-qr-metadata-resilience.mjs',
  'test-dashboard-customer-catalogue-authority.mjs',
  'test-qr-export.mjs',
  'test-table-rename.mjs'
];
let failures = 0;
for (const suite of suites) {
  const result = spawnSync(process.execPath, [`tests/${suite}`], {
    cwd: fileURLToPath(new URL('../', import.meta.url)), encoding: 'utf8', windowsHide: true
  });
  process.stdout.write(result.stdout || '');
  process.stderr.write(result.stderr || '');
  if (result.error) process.stderr.write(`${result.error.message}\n`);
  if (result.status !== 0) { failures++; console.error(`FAILED: ${suite}`); }
  else console.log(`PASS: ${suite}`);
}
console.log(`P1 regression suites: ${suites.length - failures}/${suites.length} passed.`);
if (failures) process.exitCode = 1;
