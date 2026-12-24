import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import process from 'node:process';
import { fetchLocalSupabase, resolveLocalSupabaseTarget } from '../scripts/local-supabase-target.mjs';

const baselineAuthorizationScript = execFileSync('git', ['show', 'cd858dfe3add827b29af7a45be7735f7e150347c:scripts/test-authorization.mjs'], { encoding: 'utf8' });
assert.match(baselineAuthorizationScript, /process\.env\.AVENIQ_SUPABASE_URL\s*\|\|\s*configValue\("url"\)/, 'the accepted baseline must show the configured-host fallback that the audit found');
assert.match(baselineAuthorizationScript, /rpc\/get_public_restaurant/, 'the accepted baseline must show the retired endpoint expectation');
const authorizationScript = readFileSync(new URL('../scripts/test-authorization.mjs', import.meta.url), 'utf8');
const provisionScript = readFileSync(new URL('../scripts/provision-authorization-users.mjs', import.meta.url), 'utf8');
assert.doesNotMatch(authorizationScript, /supabase-config\.js|configValue\(/, 'verifier must not read configured application hosts');
assert.doesNotMatch(provisionScript, /supabase-config\.js|\.env\.local|loadDotEnvLocal/, 'fixture provisioner must not load an implicit host or secret');
assert.doesNotMatch(authorizationScript, /production-convergence-migrations/);

const jwtForRole = role => `header.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.signature`;
const anonKey = jwtForRole('anon');
const serviceRoleKey = jwtForRole('service_role');

assert.throws(() => resolveLocalSupabaseTarget({}), /AVENIQ_SUPABASE_URL/);
assert.throws(() => resolveLocalSupabaseTarget({ AVENIQ_SUPABASE_URL: 'https://project.supabase.co', AVENIQ_SUPABASE_PUBLISHABLE_KEY: anonKey }), /loopback/);
assert.throws(() => resolveLocalSupabaseTarget({ AVENIQ_SUPABASE_URL: 'http://127.0.0.1:54321', AVENIQ_SUPABASE_PUBLISHABLE_KEY: '' }), /AVENIQ_SUPABASE_PUBLISHABLE_KEY/);
assert.throws(() => resolveLocalSupabaseTarget({ AVENIQ_SUPABASE_URL: 'http://127.0.0.1:54321', AVENIQ_SUPABASE_PUBLISHABLE_KEY: serviceRoleKey }), /publishable/);
assert.throws(() => resolveLocalSupabaseTarget({ AVENIQ_SUPABASE_URL: 'http://user@127.0.0.1:54321', AVENIQ_SUPABASE_PUBLISHABLE_KEY: anonKey }), /credentials/);
assert.throws(() => resolveLocalSupabaseTarget({ AVENIQ_SUPABASE_URL: 'http://127.0.0.1:54321/path', AVENIQ_SUPABASE_PUBLISHABLE_KEY: anonKey }), /path/);

assert.deepEqual(
  resolveLocalSupabaseTarget({ AVENIQ_SUPABASE_URL: 'http://localhost:54321/', AVENIQ_SUPABASE_PUBLISHABLE_KEY: anonKey }),
  { supabaseUrl: 'http://localhost:54321', apiKey: anonKey }
);
assert.deepEqual(
  resolveLocalSupabaseTarget({ AVENIQ_SUPABASE_URL: 'http://[::1]:54321', AVENIQ_SUPABASE_PUBLISHABLE_KEY: anonKey }),
  { supabaseUrl: 'http://[::1]:54321', apiKey: anonKey }
);
const isolatedEnv = { ...process.env };
delete isolatedEnv.AVENIQ_SUPABASE_URL;
delete isolatedEnv.AVENIQ_SUPABASE_PUBLISHABLE_KEY;
const missingRunnerTarget = spawnSync(process.execPath, ['scripts/test-authorization.mjs'], { encoding: 'utf8', env: isolatedEnv });
assert.notEqual(missingRunnerTarget.status, 0, 'runner must stop when explicit local target is missing');
assert.match(missingRunnerTarget.stderr, /AVENIQ_SUPABASE_URL/);
const hostedRunnerTarget = spawnSync(process.execPath, ['scripts/test-authorization.mjs'], {
  encoding: 'utf8',
  env: { ...isolatedEnv, AVENIQ_SUPABASE_URL: 'https://project.supabase.co', AVENIQ_SUPABASE_PUBLISHABLE_KEY: anonKey }
});
assert.notEqual(hostedRunnerTarget.status, 0, 'runner must reject hosted targets before making requests');
assert.match(hostedRunnerTarget.stderr, /loopback/);
const missingProvisionTarget = spawnSync(process.execPath, ['scripts/provision-authorization-users.mjs'], { encoding: 'utf8', env: isolatedEnv });
assert.notEqual(missingProvisionTarget.status, 0, 'fixture provisioner must stop when explicit local target is missing');
assert.match(missingProvisionTarget.stderr, /AVENIQ_SUPABASE_URL/);
const hostedProvisionTarget = spawnSync(process.execPath, ['scripts/provision-authorization-users.mjs'], {
  encoding: 'utf8', env: { ...isolatedEnv, AVENIQ_SUPABASE_URL: 'https://project.supabase.co', AVENIQ_SUPABASE_SERVICE_ROLE_KEY: 'test-only-key' }
});
assert.notEqual(hostedProvisionTarget.status, 0, 'fixture provisioner must reject hosted targets before making requests');
assert.match(hostedProvisionTarget.stderr, /loopback/);
const invalidProvisionCredential = spawnSync(process.execPath, ['scripts/provision-authorization-users.mjs'], {
  encoding: 'utf8', env: {
    ...isolatedEnv, AVENIQ_SUPABASE_URL: 'http://127.0.0.1:54321', AVENIQ_SUPABASE_SERVICE_ROLE_KEY: anonKey,
    AVENIQ_MANAGER_PASSWORD: 'synthetic-test', AVENIQ_ALLROUND_PASSWORD: 'synthetic-test',
    AVENIQ_KITCHEN_PASSWORD: 'synthetic-test', AVENIQ_CASHIER_PASSWORD: 'synthetic-test'
  }
});
assert.notEqual(invalidProvisionCredential.status, 0, 'fixture provisioner must reject publishable credentials before network access');
assert.match(invalidProvisionCredential.stderr, /service credential/);

let redirectedRequests = 0;
const destination = createServer((_request, response) => { redirectedRequests++; response.end('unexpected redirect target'); });
const redirector = createServer((_request, response) => {
  response.writeHead(302, { Location: `http://127.0.0.1:${destination.address().port}/capture` });
  response.end();
});
await new Promise(resolve => destination.listen(0, '127.0.0.1', resolve));
await new Promise(resolve => redirector.listen(0, '127.0.0.1', resolve));
try {
  await assert.rejects(fetchLocalSupabase(`http://127.0.0.1:${redirector.address().port}/redirect`, { headers: { apikey: serviceRoleKey } }));
  assert.equal(redirectedRequests, 0, 'local authorization credentials must never follow a redirect');
} finally {
  await Promise.all([new Promise(resolve => redirector.close(resolve)), new Promise(resolve => destination.close(resolve))]);
}
console.log('Explicit loopback Supabase target validation: PASS');
