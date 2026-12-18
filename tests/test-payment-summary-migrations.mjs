import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { replayPaymentSummaryMigrations } from '../scripts/payment-summary-migrations.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(root, 'artifacts/p1-integration/migration-fixtures');
const staff = '20261018044445_staff_management.sql';
const transport = '20261018092519_staff_invitation_transport_boundary.sql';
const lifecycle = '20261030110856_platform_restaurant_lifecycle_authorization.sql';
const actual = (await readdir(resolve(root, 'supabase/migrations'))).filter(x => x.endsWith('.sql')).sort();
async function fixture(names, action) {
  await mkdir(output, { recursive: true });
  const path = await mkdtemp(resolve(output, 'replay-'));
  try {
    await mkdir(resolve(path, 'supabase/migrations'), { recursive: true });
    for (const name of names) await writeFile(resolve(path, 'supabase/migrations', name), `-- ${name}`);
    await action(path);
  } finally {
    assert.ok(resolve(path).startsWith(output + sep));
    await rm(path, { recursive: true, force: true });
  }
}

test('combined 29-migration chain is ordered and never replays present Staff migrations', async () => {
  assert.equal(actual.length, 29);
  await fixture([...actual].reverse(), async path => {
    const applied = [];
    const result = await replayPaymentSummaryMigrations({ root: path, sql: async source => applied.push(source),
      loadCompatibility: async () => { throw new Error('Existing Staff migration must not be fetched'); } });
    assert.deepEqual(applied, actual.map(name => `-- ${name}`));
    assert.deepEqual(result.canonical, actual);
    assert.deepEqual(result.compatibility, []);
    assert.equal(new Set(result.applied).size, 29);
  });
});

test('original P1-02 23-file baseline loads Staff compatibility exactly once', async () => {
  const legacy = actual.filter(name => !["20261217140446_customer_qr_receipt.sql", staff, transport, lifecycle, "20261030122932_order_cancellation_audit.sql", "20261102121342_invitation_acceptance_recovery.sql"].includes(name));
  assert.equal(legacy.length, 23);
  await fixture(legacy, async path => {
    const applied = [], loaded = [];
    const result = await replayPaymentSummaryMigrations({ root: path, sql: async source => applied.push(source),
      loadCompatibility: async name => { loaded.push(name); return '-- historical Staff compatibility'; } });
    assert.deepEqual(loaded, [staff]);
    assert.equal(applied.length, 24);
    assert.equal(applied.at(-1), '-- historical Staff compatibility');
    assert.deepEqual(result.compatibility, [staff]);
    assert.equal(new Set(result.applied).size, result.applied.length);
  });
});

test('Staff present without transport does not replay or silently invent a transport migration', async () => {
  await fixture([staff], async path => {
    const result = await replayPaymentSummaryMigrations({ root: path, sql: async () => {},
      loadCompatibility: async () => { throw new Error('Unnecessary compatibility replay'); } });
    assert.deepEqual(result.applied, [staff]);
  });
});

test('canonical SQL failure propagates before later migrations or compatibility', async () => {
  await fixture(['001_first.sql', '002_second.sql'], async path => {
    const seen = [];
    await assert.rejects(replayPaymentSummaryMigrations({ root: path, sql: async source => {
      seen.push(source); throw new Error('canonical failure');
    }, loadCompatibility: async () => { throw new Error('must not load fallback'); } }), /canonical failure/);
    assert.deepEqual(seen, ['-- 001_first.sql']);
  });
});

test('compatibility loading and SQL failures propagate', async () => {
  await fixture([], async path => {
    await assert.rejects(replayPaymentSummaryMigrations({ root: path, sql: async () => {},
      loadCompatibility: async () => { throw new Error('missing compatibility source'); } }), /missing compatibility source/);
    await assert.rejects(replayPaymentSummaryMigrations({ root: path, sql: async () => { throw new Error('compatibility SQL failure'); },
      loadCompatibility: async () => '-- compatibility' }), /compatibility SQL failure/);
  });
});

test('duplicate migration timestamps fail before database execution', async () => {
  await fixture(['20261018044445_one.sql', '20261018044445_two.sql'], async path => {
    let calls = 0;
    await assert.rejects(replayPaymentSummaryMigrations({ root: path, sql: async () => { calls++; } }), /duplicate migration timestamp/i);
    assert.equal(calls, 0);
  });
});
// Combined acceptance must execute the explicit printing SQL too, not only copy it.
test('explicit combined replay installs pinned printing candidate and fails on tampering', async () => {
 await fixture(actual, async path => {
  await mkdir(resolve(path,'supabase/kitchen-print-candidates'),{recursive:true});
  const candidate='20261020112017_kitchen_printing_mainline.sql', source='-- synthetic pinned candidate';
  const {createHash}=await import('node:crypto');
  await writeFile(resolve(path,'supabase/kitchen-print-candidates',candidate),source);
  await writeFile(resolve(path,'supabase/p2-inv-07-test-inventory.json'),JSON.stringify({printingCandidates:[{filename:candidate,sha256:createHash('sha256').update(source).digest('hex')}]}));
  const seen=[];
  const result=await replayPaymentSummaryMigrations({root:path,includePrinting:true,sql:async s=>seen.push(s)});
  assert.deepEqual(result.printing,[candidate]); assert.equal(seen.at(-1),source);
  await writeFile(resolve(path,'supabase/kitchen-print-candidates',candidate),source+' changed');
  await assert.rejects(replayPaymentSummaryMigrations({root:path,includePrinting:true,sql:async()=>{}}),/Printing candidate hash mismatch/);
 });
});
