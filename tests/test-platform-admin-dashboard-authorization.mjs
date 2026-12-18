import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const client = readFileSync(new URL('../supabase-client.js', import.meta.url), 'utf8');
const migration = readFileSync(new URL('../supabase/migrations/011_consolidate_rls_policies.sql', import.meta.url), 'utf8');
const qrMigration = readFileSync(new URL('../supabase/migrations/20261001115919_canonical_public_qr.sql', import.meta.url), 'utf8');
const canonicalMigrations = readdirSync(new URL('../supabase/migrations/', import.meta.url))
  .filter(name => name.endsWith('.sql'))
  .map(name => readFileSync(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8'))
  .join('\n');

assert.match(client, /getPlatformDashboardProfile/, 'platform dashboard entry must resolve an explicit route slug');
assert.match(client, /slug=eq\.\$\{encodeURIComponent\(slug\)\}/, 'platform lookup must scope its restaurant query to the route slug');
assert.match(client, /PLATFORM_RESTAURANT_NOT_FOUND/, 'unknown platform dashboard slugs must fail closed');
assert.match(client, /PLATFORM_RESTAURANT_ACCESS_DENIED/, 'platform-only users must not enter an operational restaurant workspace');
assert.match(client, /getMemberships\(\)\)\.find\(\(entry\) => entry\.restaurant_id === restaurant\.id/, 'workspace access must match the selected restaurant to the authenticated user membership');
assert.match(client, /role: membership\.role/, 'workspace role must be projected from the database membership');
assert.match(client, /activePlatformDashboard\?\.userId === session\?\.user\?\.id/, 'a platform dashboard context must never survive into another authenticated user session');
assert.doesNotMatch(client, /memberships\[0\]/, 'platform access must never select a membership implicitly');
assert.match(app, /const master = await window\.TableOrderCloud\.getPlatformProfile\(\);/, 'dashboard entry must check platform access before staff membership');
assert.match(app, /getPlatformDashboardProfile\(route\.restaurantSlug\)/, 'platform dashboard must use membership-checked workspace resolution');
assert.match(app, /entry\.canOpenWorkspace/, 'portfolio workspace links must depend on active tenant membership');
assert.match(app, /Request access from a restaurant Owner/, 'the platform console must explain why a workspace cannot be opened');

assert.match(migration, /create policy "authenticated read allowed restaurants"[\s\S]*?public\.is_platform_admin\(\)/i, 'platform console can still enumerate restaurant metadata');
for (const table of ['tables', 'categories', 'menu_items', 'orders', 'order_items']) {
  const policies = canonicalMigrations.match(new RegExp(`create policy[^;]+on public\\.${table}[^;]+;`, 'gis')) || [];
  assert.ok(policies.length && policies.every(policy => !/is_platform_admin/.test(policy)), `${table} data must remain tenant-membership scoped`);
}
for (const fn of ['issue_public_qr_table_token', 'get_public_qr_table_token_metadata']) {
  const signature = qrMigration.slice(qrMigration.indexOf(`create function public.${fn}`));
  assert.match(signature.slice(0, signature.indexOf('$$;') + 3), /has_restaurant_role\([^;]+\['owner','manager'\]/, `${fn} must retain tenant owner/manager authorization`);
}
console.log('Platform dashboard membership and canonical RLS contract: PASS');
