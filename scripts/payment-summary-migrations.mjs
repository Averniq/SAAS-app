// Test-only fresh-database replay shared by the disposable payment harnesses.
import { createHash } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const staffMigration = '20261018044445_staff_management.sql';
const compatibilityRef = '8d0a6c1b6925630389aed145f5f46bd595a22613';
const exec = promisify(execFile);

async function historicalStaffSource(root, name) {
  const entry = resolve(root, '.git');
  const gitDir = (await stat(entry)).isDirectory() ? entry
    : resolve(root, (await readFile(entry, 'utf8')).trim().replace(/^gitdir:\s*/, ''));
  const { stdout } = await exec('git', [`--git-dir=${gitDir}`, `--work-tree=${root}`,
    'show', `${compatibilityRef}:supabase/migrations/${name}`], { windowsHide: true, maxBuffer: 2 * 1024 * 1024 });
  return stdout;
}

export async function replayPaymentSummaryMigrations({ root, sql, loadCompatibility, includePrinting = process.env.AVENIQ_KITCHEN_PRINT_CANDIDATES === "1" }) {
  const directory = root instanceof URL ? fileURLToPath(root) : resolve(root);
  const migrations = resolve(directory, 'supabase/migrations');
  const canonical = (await readdir(migrations)).filter(name => name.endsWith('.sql')).sort();
  const timestamps = canonical.map(name => name.split('_')[0]);
  if (new Set(timestamps).size !== timestamps.length) throw new Error('Duplicate migration timestamp in payment test replay');
  const applied = new Set();
  for (const name of canonical) {
    await sql(await readFile(resolve(migrations, name), 'utf8'));
    applied.add(name);
  }
  const compatibility = [];
  // The original 23-file P1-02 branch predates Staff Management. Its compatibility
  // test needs the historical Staff migration. Current main already applies it
  // in canonical timestamp order, so never replay it after the transport boundary.
  if (!applied.has(staffMigration)) {
    const source = await (loadCompatibility || (name => historicalStaffSource(directory, name)))(staffMigration);
    await sql(source);
    applied.add(staffMigration);
    compatibility.push(staffMigration);
  }
  const printing = [];
  if (includePrinting) {
    const inventory = JSON.parse(await readFile(resolve(directory,'supabase/p2-inv-07-test-inventory.json'),'utf8'));
    if (inventory.printingCandidates?.length !== 1) throw new Error('Explicit pinned printing inventory required');
    for (const entry of inventory.printingCandidates) {
      if (!/^\d{14}_[a-z0-9_]+\.sql$/.test(entry.filename)) throw new Error('Invalid printing candidate');
      const source = await readFile(resolve(directory,'supabase/kitchen-print-candidates',entry.filename),'utf8');
      const hash = createHash('sha256').update(source.replace(/\r\n/g,'\n')).digest('hex');
      if (hash !== entry.sha256) throw new Error('Printing candidate hash mismatch: '+entry.filename);
      await sql(source); printing.push(entry.filename); applied.add(entry.filename);
    }
  }
  return { canonical, compatibility, printing, applied: [...applied] };
}
