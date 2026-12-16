// Disposable recovery rehearsal. Only fixed images and a local Docker context are accepted.
import { spawnSync } from 'node:child_process';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { addGraphqlRestoreDependency } from './restore-supabase-15-graphql.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const historical = '76df2e5ab280c3f02a9526845b13cf7c667eb25c';
const images = {
  db: 'sha256:af083ef64d0408c8f098ee6f5c364a59b26f36fbc0f3a334a62c5c1d57362e9b',
  auth: 'sha256:c0c25187a6b835e65a6f6e6c6b39d090e832d40e6de5186f2c038e0411944232',
  storage: 'sha256:97ed68d33417d253a45fe0a70f84324d92250a3e239bf18aa6cf87269dbf6727',
};
const runId = 'aveniq-restore-' + randomUUID().slice(0, 12);
const names = [];
const jwtSecret = randomBytes(32).toString('hex');
const dbPass = randomBytes(24).toString('hex');
const password = randomBytes(20).toString('hex');
const representativeStorage = process.argv.length === 3 && process.argv[2] === '--representative-storage';
const receipt = { mode: representativeStorage ? 'representative-storage' : 'historical', historical, images, assertions: [] };
let context;
let networkCreated = false;
let phase = 'preflight';
function requireCheck(ok, label) { if (!ok) throw new Error(label); }
function pass(label) { receipt.assertions.push(label); }
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function command(program, args, input) {
  const result = spawnSync(program, args, { cwd: root, input, timeout: 90000, maxBuffer: 16 * 1024 * 1024, windowsHide: true });
  return { ok: !result.error && result.status === 0, stdout: result.stdout || Buffer.alloc(0), stderr: result.stderr?.toString() || '' };
}
function checked(result, label) {
  // Never print DB output or command arguments. They can contain synthetic service credentials.
  requireCheck(result.ok, label);
  return result.stdout;
}
function git(args) { return checked(command('git', args), 'git source check').toString().trim(); }
const docker = (args, input) => command('docker', ['--context', context, ...args], input);
const run = (args, input) => checked(docker(args, input), 'Docker operation').toString().trim();

function launch(label, image, args) {
  const name = runId + '-' + label;
  run(['run', '-d', '--pull=never', '--rm', '--network', runId, '--network-alias', label, '--name', name, ...args, image]);
  names.push(name);
  return name;
}
function pg(db, database, sql, strict = false) {
  return docker(['exec', '-i', db, 'psql', '-XqAt', ...(strict ? ['-1'] : []), '-U', 'supabase_admin', '-d', database, '-v', 'VERBOSITY=verbose', '-v', 'ON_ERROR_STOP=1'], sql);
}
function query(db, databaseName, sql) {
  const result = pg(db, databaseName, sql);
  const code = result.stderr.match(/(?:ERROR|FATAL):\s+([0-9A-Z]{5}):/)?.[1];
  return checked(result, 'database assertion ' + (code ?? 'connection')).toString().trim();
}
async function waitFor(check, label) {
  const until = Date.now() + 65000;
  do {
    try { if (await check()) return; } catch {}
    await delay(400);
  } while (Date.now() < until);
  throw new Error(label);
}
async function database(label) {
  const db = launch(label, images.db, ['-e', 'POSTGRES_USER=supabase_admin', '-e', 'POSTGRES_PASSWORD=' + dbPass, '-e', 'PGPASSWORD=' + dbPass,
    '-e', 'POSTGRES_DB=postgres', '-e', 'JWT_SECRET=' + jwtSecret, '-e', 'JWT_EXP=3600']);
  await waitFor(() => {
    const response = docker(['exec', '-e', 'PGPASSWORD=' + dbPass, db, 'psql', '-h', '127.0.0.1', '-XqAt', '-U', 'supabase_admin', '-d', 'postgres', '-c',
      "select to_regprocedure('graphql_public.graphql(text,text,jsonb,jsonb)') is not null"]);
    return response.ok && response.stdout.toString().trim() === 't';
  }, 'database bootstrap timeout');
  return db;
}
function jwt(role) {
  const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const body = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode({ role, exp: Math.floor(Date.now() / 1000) + 1800 });
  return body + '.' + createHmac('sha256', jwtSecret).update(body).digest('base64url');
}
async function service(kind, side, databaseName) {
  const dbHost = side + 'db';
  const db = runId + '-' + dbHost;
  const auth = kind === 'auth';
  const port = auth ? 9999 : 5000;
  const role = auth ? 'supabase_auth_admin' : 'supabase_storage_admin';
  const servicePass = randomBytes(24).toString('hex');
  query(db, databaseName, "alter role " + role + " password '" + servicePass + "'");
  const url = 'postgres://' + role + ':' + servicePass + '@' + dbHost + ':5432/' + databaseName;
  const settings = auth ? {
    GOTRUE_DB_DATABASE_URL: url, GOTRUE_API_HOST: '0.0.0.0', GOTRUE_API_PORT: '9999', GOTRUE_DB_DRIVER: 'postgres',
    GOTRUE_JWT_SECRET: jwtSecret, GOTRUE_JWT_AUD: 'authenticated', GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated',
    GOTRUE_SITE_URL: 'http://127.0.0.1', API_EXTERNAL_URL: 'http://127.0.0.1', GOTRUE_MAILER_AUTOCONFIRM: 'true',
  } : {
    DATABASE_URL: url, DB_INSTALL_ROLES: 'false', AUTH_JWT_SECRET: jwtSecret, PGRST_JWT_SECRET: jwtSecret,
    ANON_KEY: jwt('anon'), SERVICE_KEY: jwt('service_role'), STORAGE_BACKEND: 'file', FILE_STORAGE_BACKEND_PATH: '/var/lib/storage',
    GLOBAL_S3_BUCKET: 'atlas-recovery', TENANT_ID: 'local-fixture', REGION: 'local', ENABLE_IMAGE_TRANSFORMATION: 'false', FILE_SIZE_LIMIT: '1048576',
  };
  const args = ['-p', '127.0.0.1::' + port];
  for (const [key, value] of Object.entries(settings)) args.push('-e', key + '=' + value);
  const name = launch(side + kind, images[kind], args);
  const address = run(['port', name, port + '/tcp']);
  requireCheck(/^127\.0\.0\.1:\d+$/.test(address), 'nonloopback service');
  const origin = 'http://' + address;
  const request = (path, options = {}) => fetch(origin + path, { ...options, redirect: 'error', signal: AbortSignal.timeout(5000) });
  await waitFor(async () => (await request(auth ? '/health' : '/status')).ok, kind + ' readiness timeout');
  return { name, request };
}
function postJson(body) { return { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }; }
async function session(api, path, body) {
  const response = await api.request(path, postJson(body));
  requireCheck(response.ok, 'auth exchange status ' + response.status);
  const value = await response.json();
  requireCheck(/^[a-f0-9-]{36}$/.test(value.user?.id) && value.refresh_token && value.access_token, 'auth response contract');
  return value;
}
function readSchema(db) {
  return run(['exec', db, 'pg_dump', '-U', 'supabase_admin', '--schema-only', '--schema=public', 'postgres']).replace(/^\\(?:un)?restrict .*$/gm, '');
}
async function migrations() {
  const path = 'supabase/migrations/';
  const earlier = git(['ls-tree', '--name-only', '-r', historical, path]).split(/\r?\n/).filter(x => x.endsWith('.sql'));
  const current = (await readdir(new URL('../' + path, import.meta.url))).filter(x => x.endsWith('.sql')).sort().map(x => path + x);
  requireCheck(earlier.length === 24 && earlier.every((name, i) => name === current[i]), 'unrecognized historical prefix');
  const scripts = [];
  for (const [i, name] of current.entries()) {
    const working = await readFile(new URL('../' + name, import.meta.url), 'utf8');
    // Git stores LF blobs. Refuse modified source while allowing a Windows CRLF checkout.
    const canonical = checked(command('git', ['cat-file', 'blob', 'HEAD:' + name]), 'current migration');
    requireCheck(working.replace(/\r\n/g, '\n') === canonical.toString().replace(/\r\n/g, '\n'), 'uncommitted migration input');
    if (i < earlier.length) {
      const previous = checked(command('git', ['cat-file', 'blob', historical + ':' + name]), 'historical migration');
      requireCheck(previous.equals(canonical), 'historical migration bytes differ');
    }
    scripts.push(canonical);
  }
  return { scripts, split: earlier.length };
}
function seedRestaurant(db, actor, index) {
  const venue = randomUUID(), table = randomUUID(), order = randomUUID();
  const cents = 625 + index;
  const value = (cents / 100).toFixed(2);
  const result = query(db, 'postgres', [
    'begin;',
    "insert into public.restaurants(id,name,slug,status) values ('" + venue + "','Atlas fixture','atlas-" + index + "','active');",
    "insert into public.restaurant_staff(restaurant_id,user_id,role) values ('" + venue + "','" + actor + "','owner');",
    "insert into public.tables(id,restaurant_id,table_number,table_name,local_id,name,table_token) values ('" + table + "','" + venue + "',1,'Table 1','table-1','Table 1',gen_random_uuid());",
    "insert into public.orders(id,restaurant_id,table_id,subtotal,total) values ('" + order + "','" + venue + "','" + table + "'," + value + ',' + value + ');',
    "set local role authenticated; set local \"request.jwt.claim.sub\"='" + actor + "';",
    "select public.record_authoritative_payment('" + venue + "','" + order + "'," + cents + ",'Cash','atlas-fixture','',gen_random_uuid())->>'payment_status'; commit;",
  ].join('\n'));
  requireCheck(result === 'paid', 'historical payment recording');
  return { venue, order };
}
function financial(db, databaseName) {
  return query(db, databaseName, "select jsonb_agg(to_jsonb(p) order by p.id) from public.payment_operations p join public.restaurants r on r.id=p.restaurant_id where r.slug in ('atlas-1','atlas-2')");
}
function visibleOrders(db, databaseName, userId) {
  return query(db, databaseName, `begin read only; set local role authenticated;
    set local "request.jwt.claim.sub"='${userId}';
    select coalesce(jsonb_agg(jsonb_build_array(id,restaurant_id,total) order by id),'[]') from public.orders;
    rollback;`);
}
const objects = [
  ['atlas-first', 'nested/menu.txt', 'text/plain', 17],
  ['atlas-first', 'a/b/c/menu-image.bin', 'application/octet-stream', 4096],
  ['atlas-second', 'nested/menu.txt', 'text/plain', 37],
  ['atlas-second', 'large/history.bin', 'application/octet-stream', 196613],
].map(([bucket, path, type, bytes]) => ({ bucket, path, type, bytes, body: randomBytes(bytes) }));
function storageRequest(api, path, options = {}) {
  return api.request(path, { ...options, headers: { authorization: 'Bearer ' + jwt('service_role'), ...options.headers } });
}
async function fillStorage(api) {
  for (const bucket of new Set(objects.map(x => x.bucket))) {
    requireCheck((await storageRequest(api, '/bucket', postJson({ id: bucket, name: bucket, public: false }))).ok, 'create private bucket');
  }
  for (const item of objects) {
    requireCheck((await storageRequest(api, '/object/' + item.bucket + '/' + item.path, {
      method: 'POST', headers: { 'content-type': item.type }, body: item.body,
    })).ok, 'upload object');
  }
}
async function checkObject(api, item) {
  const response = await storageRequest(api, '/object/authenticated/' + item.bucket + '/' + item.path);
  requireCheck(response.ok && digest(Buffer.from(await response.arrayBuffer())) === digest(item.body), 'restored object bytes');
}
function storageCatalog(db, databaseName) {
  return query(db, databaseName, "select jsonb_build_object('buckets',(select jsonb_agg(to_jsonb(b) order by id) from storage.buckets b),'objects',(select jsonb_agg(to_jsonb(o) order by id) from storage.objects o))");
}
function files(container) {
  const listing = run(['exec', container, 'find', '/var/lib/storage', '-type', 'f', '-print']);
  return listing ? listing.split(/\r?\n/).sort() : [];
}
// The pinned Linux file backend writes user.supabase attributes on upload.
// Preserve them alongside the bytes to recover MIME type and cache behavior.
const fileAttributesScript = `
  import * as attributes from 'fs-xattr';
  const [path, encoded] = process.argv.slice(1);
  const names = ['cache-control', 'content-type', 'etag'];
  if (encoded) {
    const saved = JSON.parse(encoded);
    for (const name of names) {
      if (saved[name] !== undefined) {
        await attributes.setAttribute(path, 'user.supabase.' + name, Buffer.from(saved[name], 'base64'));
      }
    }
  } else {
    const saved = {};
    for (const name of names) {
      try {
        const value = await attributes.getAttribute(path, 'user.supabase.' + name);
        if (value) saved[name] = value.toString('base64');
      } catch (error) {
        if (error.code !== 'ENODATA' && error.code !== 'ENOATTR') throw error;
      }
    }
    process.stdout.write(JSON.stringify(saved));
  }
`;
function readFileAttributes(container, path) {
  return run(['exec', container, 'node', '--input-type=module', '-e', fileAttributesScript, path]);
}
function captureMedia(container, objectCount) {
  const snapshot = files(container).map(path => {
    requireCheck(/^\/var\/lib\/storage\/[a-zA-Z0-9_.%/-]+$/.test(path) && !path.split('/').includes('..'), 'unexpected generated media path');
    return { path, bytes: checked(docker(['exec', container, 'cat', path]), 'media snapshot'), attributes: readFileAttributes(container, path) };
  });
  requireCheck(snapshot.length >= objectCount, 'incomplete media snapshot');
  return snapshot;
}

async function restoreMedia(container, snapshot, afterFirstCopy) {
  requireCheck(files(container).length === 0, 'destination media not empty');
  for (const [i, file] of snapshot.entries()) {
    if (i === 1 && afterFirstCopy) await afterFirstCopy();
    run(['exec', container, 'mkdir', '-p', file.path.slice(0, file.path.lastIndexOf('/'))]);
    checked(docker(['exec', '-i', container, 'sh', '-c', 'set -C; cat > "$1"', 'atlas-copy', file.path], file.bytes), 'exclusive media copy');
    run(['exec', container, 'node', '--input-type=module', '-e', fileAttributesScript, file.path, file.attributes]);
  }
  requireCheck(JSON.stringify(files(container)) === JSON.stringify(snapshot.map(x => x.path)), 'restored file inventory');
  for (const file of snapshot) {
    requireCheck(digest(checked(docker(['exec', container, 'cat', file.path]), 'read copied file')) === digest(file.bytes), 'restored file hash');
    requireCheck(readFileAttributes(container, file.path) === file.attributes, 'restored file attributes');
  }
}

function databaseBackup(source, checkTruncation = false) {
  const acl = JSON.parse(query(source, 'postgres', "select json_object_agg(nspname,nspacl::text) from pg_namespace where nspname in ('graphql','graphql_public')"));
  const dumpStart = performance.now();
  run(['exec', source, 'pg_dump', '-U', 'supabase_admin', '-Fc', '-f', '/tmp/atlas.dump', 'postgres']);
  const archive = checked(docker(['exec', source, 'cat', '/tmp/atlas.dump']), 'archive readback');
  receipt.archive = { bytes: archive.length, sha256: digest(archive), dumpMs: Math.round(performance.now() - dumpStart) };
  requireCheck(run(['exec', source, 'sha256sum', '/tmp/atlas.dump']).split(' ')[0] === receipt.archive.sha256, 'archive digest');
  if (checkTruncation) {
    const truncated = archive.subarray(0, 16);
    requireCheck(digest(truncated) !== receipt.archive.sha256, 'archive digest did not detect truncated input');
    const invalid = docker(['exec', '-i', source, 'pg_restore', '--list'], truncated);
    requireCheck(!invalid.ok, 'truncated archive accepted');
    pass('Truncated archive rejected by checksum and pg_restore archive reader before restore');
  }
  const sql = checked(docker(['exec', source, 'pg_restore', '--file=-', '/tmp/atlas.dump']), 'render archive').toString();
  return addGraphqlRestoreDependency(sql, { sqlSha256: digest(sql), schemaAcls: acl });
}

const fixtureBucket = 'atlas-phase-ii-private';
const storagePolicyInventory = "select jsonb_build_array((select relrowsecurity from pg_class where oid='storage.objects'::regclass),(select jsonb_agg(to_jsonb(p) order by policyname) from pg_policies p where schemaname='storage' and tablename='objects'))";
function installStorageFixturePolicies(source) {
  const allowed = "bucket_id = '" + fixtureBucket + "' AND owner_id = (select auth.uid()::text) AND split_part(name, '/', 1) = (select auth.uid()::text)";
  query(source, 'postgres', 'create policy atlas_fixture_owner_read on storage.objects for select to authenticated using (' + allowed +
    '); create policy atlas_fixture_owner_insert on storage.objects for insert to authenticated with check (' + allowed + ');');
  const inventory = query(source, 'postgres', storagePolicyInventory);
  const [rls, policies] = JSON.parse(inventory);
  requireCheck(rls && policies.length === 2 && policies.every(p => p.roles.length === 1 && p.roles[0] === 'authenticated'), 'fixture Storage policy scope');
  return inventory;
}

function fixtureObjects(members) {
  return [
    [0, 'receipt/empty.txt', 'text/plain', Buffer.alloc(0)],
    [0, 'shared/menu/details.json', 'application/json', Buffer.from('{"name":"Atlas fixture"}')],
    [0, 'media/photos/large.bin', 'application/octet-stream', randomBytes(786433)],
    [1, 'shared/menu/details.json', 'application/json', Buffer.from('{"name":"Second fixture"}')],
    [1, 'archive/deep/path/day.csv', 'text/csv', Buffer.from('day,amount\n1,0\n')],
    [1, 'media/photos/block.bin', 'application/octet-stream', randomBytes(65537)],
  ].map(([owner, relative, type, body]) => ({ owner, path: members[owner].user.id + '/' + relative, type, body }));
}

function fetchPrivateObject(storage, item, token) {
  return storage.request('/object/authenticated/' + fixtureBucket + '/' + item.path, {
    headers: { authorization: 'Bearer ' + token },
  });
}

async function checkUserStorage(storage, items, members) {
  for (const [index, item] of items.entries()) {
    const owner = await fetchPrivateObject(storage, item, members[item.owner].access_token);
    requireCheck(owner.status === 200, 'authorized object status ' + owner.status + ' for object ' + (index + 1));
    requireCheck(owner.headers.get('content-type')?.split(';')[0] === item.type, 'authorized object MIME mismatch for object ' + (index + 1));
    requireCheck(owner.headers.get('cache-control')?.includes('max-age=7200'), 'authorized object cache policy mismatch for object ' + (index + 1));
    requireCheck(digest(Buffer.from(await owner.arrayBuffer())) === digest(item.body), 'authorized object bytes mismatch for object ' + (index + 1));
    const neighbor = await fetchPrivateObject(storage, item, members[1 - item.owner].access_token);
    requireCheck([400, 403, 404].includes(neighbor.status), 'unexpected non-owner object response');
    await neighbor.body?.cancel();
  }
}

async function rehearseRepresentativeStorage(source, target, scripts) {
  phase = 'representative-storage-setup';
  for (const migration of scripts) query(source, 'postgres', migration);
  const auth = await service('auth', 'source', 'postgres');
  const storage = await service('storage', 'source', 'postgres');
  const members = [];
  for (const index of [1, 2]) {
    members.push(await session(auth, '/signup', { email: 'atlas-storage-' + index + '@example.test', password }));
  }
  requireCheck((await storageRequest(storage, '/bucket', postJson({ id: fixtureBucket, name: fixtureBucket, public: false }))).ok, 'create private fixture bucket');
  const policies = installStorageFixturePolicies(source);
  const items = fixtureObjects(members);
  for (const item of items) {
    const uploaded = await storage.request('/object/' + fixtureBucket + '/' + item.path, {
      method: 'POST', body: item.body,
      headers: { authorization: 'Bearer ' + members[item.owner].access_token, 'content-type': item.type, 'cache-control': 'max-age=7200' },
    });
    requireCheck(uploaded.ok, 'authorized object upload ' + uploaded.status);
  }
  await checkUserStorage(storage, items, members);
  const catalog = storageCatalog(source, 'postgres');
  const fixture = JSON.parse(catalog);
  requireCheck(fixture.buckets.length === 1 && fixture.buckets[0].id === fixtureBucket && fixture.buckets[0].public === false
    && fixture.objects.length === items.length, 'representative fixture catalog count');
  for (const item of items) {
    const row = fixture.objects.find(object => object.name === item.path);
    requireCheck(row?.bucket_id === fixtureBucket && row.owner_id === members[item.owner].user.id
      && row.metadata?.mimetype === item.type && row.metadata?.size === item.body.length, 'representative fixture ownership metadata');
  }
  const snapshot = captureMedia(storage.name, items.length);
  run(['stop', auth.name, storage.name]);
  pass('Two ordinary users uploaded six private objects; owner reads succeeded and non-owner reads were denied');
  phase = 'representative-storage-restore';
  const prepared = databaseBackup(source);
  run(['stop', source]);
  run(['exec', target, 'createdb', '-U', 'supabase_admin', '--template=template0', 'restored']);
  const startRestore = performance.now();
  checked(pg(target, 'restored', prepared, true), 'strict Storage SQL restore');
  receipt.restoreMs = Math.round(performance.now() - startRestore);
  requireCheck(storageCatalog(target, 'restored') === catalog
    && query(target, 'restored', storagePolicyInventory) === policies, 'restored catalog or fixture policies differ');
  pass('Strict SQL restore preserved bucket privacy, object metadata, owner identities and both fixture RLS policies');
  const destination = await service('storage', 'target', 'restored');
  await restoreMedia(destination.name, snapshot);
  const restoredAuth = await service('auth', 'target', 'restored');
  const restoredMembers = [];
  for (const original of members) {
    const restored = await session(restoredAuth, '/token?grant_type=refresh_token', { refresh_token: original.refresh_token });
    requireCheck(restored.user.id === original.user.id && restored.refresh_token !== original.refresh_token, 'restored Storage session identity and rotation');
    restoredMembers.push(restored);
  }
  phase = 'representative-storage-readback';
  await checkUserStorage(destination, items, restoredMembers);
  receipt.storage = {
    privateBuckets: 1, owners: members.length, mediaFiles: snapshot.length,
    bytes: items.reduce((total, item) => total + item.body.length, 0),
    objects: items.map(item => ({ owner: item.owner + 1, bytes: item.body.length, mime: item.type, sha256: digest(item.body) })),
    authorizedReadsPerSide: items.length, deniedReadsPerSide: items.length,
  };
  pass('Refreshed ordinary sessions read all restored bytes with the original MIME and cache policy; non-owner reads remained denied');
}

const fixtureAcl = "select jsonb_build_array(pg_has_role('atlas_member','atlas_reader','member'),has_table_privilege('atlas_member','atlas_validation.receipt','select'),(select pg_get_userbyid(relowner) from pg_class where oid='atlas_validation.receipt'::regclass),(select defaclacl::text from pg_default_acl where defaclnamespace='atlas_validation'::regnamespace))";
async function rehearse() {
  requireCheck(!process.env.DOCKER_HOST && (process.argv.length === 2 || representativeStorage), 'expected local Docker context and supported rehearsal mode');
  const sourcePaths = ['scripts/qualify-local-recovery.mjs', 'scripts/restore-supabase-15-graphql.mjs'];
  receipt.sourceCommit = git(['rev-parse', 'HEAD']);
  receipt.sourceInputs = Object.fromEntries(sourcePaths.map(path => [path, git(['hash-object', '--', path])]));
  receipt.committedInputs = Object.entries(receipt.sourceInputs).every(([path, oid]) => git(['rev-parse', 'HEAD:' + path]) === oid);
  context = checked(command('docker', ['context', 'show']), 'Docker context').toString().trim();
  const endpoint = run(['context', 'inspect', context, '--format', '{{.Endpoints.docker.Host}}']);
  requireCheck(/^(?:npipe:\/\/\/\/\.\/pipe\/[a-zA-Z0-9_-]+|unix:\/\/\/[^\\\s]+)$/.test(endpoint), 'Docker context must be local');
  for (const image of Object.values(images)) requireCheck(run(['image', 'inspect', '--format', '{{.Id}}', image]) === image, 'cached image unavailable');
  const { scripts, split } = await migrations();
  receipt.canonicalMigrations = scripts.length;
  receipt.historicalMigrations = split;
  receipt.migrationTree = git(['rev-parse', 'HEAD:supabase/migrations']);
  run(['network', 'create', runId]);
  networkCreated = true;
  phase = 'historical-prefix';
  const source = await database('sourcedb');
  const target = await database('targetdb');
  if (representativeStorage) {
    await rehearseRepresentativeStorage(source, target, scripts);
    return;
  }
  for (const [index, migration] of scripts.slice(0, split).entries()) {
    phase = 'historical-migration-' + (index + 1);
    query(source, 'postgres', migration);
  }
  phase = 'historical-users-and-restaurant';
  const auth = await service('auth', 'source', 'postgres');
  const sessions = [];
  const expectedOrders = [];
  for (const n of [1, 2]) {
    sessions.push(await session(auth, '/signup', { email: 'atlas' + n + '@example.test', password }));
    expectedOrders.push(seedRestaurant(source, sessions[n - 1].user.id, n));
  }
  const originalLedger = financial(source, 'postgres');
  requireCheck(JSON.parse(originalLedger).length === 2, 'pre-upgrade ledger count');
  phase = 'prefix-upgrade';
  const oldSchema = readSchema(source);
  const firstForward = scripts[split].toString();
  const commitLine = /^commit;\r?$/im;
  requireCheck(/^begin;\r?$/im.test(firstForward) && commitLine.test(firstForward), 'expected transactional first forward migration');
  const interrupted = pg(source, 'postgres', firstForward.replace(commitLine, 'select 1/0;\ncommit;'));
  requireCheck(!interrupted.ok && /22012/.test(interrupted.stderr), 'expected interrupted migration transaction');
  requireCheck(readSchema(source) === oldSchema && financial(source, 'postgres') === originalLedger, 'historical rollback left changes');
  for (const migration of scripts.slice(split)) query(source, 'postgres', migration);
  for (const migration of scripts) query(target, 'postgres', migration);
  requireCheck(readSchema(source) === readSchema(target), 'fresh and upgraded public schema differ');
  requireCheck(financial(source, 'postgres') === originalLedger, 'payment history changed across upgrade');
  pass('Historical 24-file upgrade and fresh canonical installation have equal public schema and unchanged two-venue ledger entries');
  pass('Interrupted first forward migration rolls back schema and ledger before successful upgrade');
  const visibility = sessions.map(value => visibleOrders(source, 'postgres', value.user.id));
  for (const [index, view] of visibility.entries()) {
    const rows = JSON.parse(view);
    const { venue, order } = expectedOrders[index];
    requireCheck(rows.length === 1 && rows[0][0] === order && rows[0][1] === venue, 'synthetic venue scoped views');
  }
  phase = 'private-storage';
  const storage = await service('storage', 'source', 'postgres');
  await fillStorage(storage);
  for (const item of objects) await checkObject(storage, item);
  const catalog = storageCatalog(source, 'postgres');
  const catalogObjects = JSON.parse(catalog);
  requireCheck(catalogObjects.buckets.length === 2 && catalogObjects.buckets.every(bucket => bucket.public === false) && catalogObjects.objects.length === objects.length, 'private storage catalog count');
  const snapshot = captureMedia(storage.name, objects.length);
  phase = 'consistent-archive';
  run(['stop', auth.name, storage.name]); // Quiesce the generated services before capturing the database.
  query(source, 'postgres', 'create role atlas_reader nologin; create role atlas_member nologin; grant atlas_reader to atlas_member; create schema atlas_validation authorization atlas_reader; set role atlas_reader; alter default privileges in schema atlas_validation grant select on tables to atlas_member; create table atlas_validation.receipt(id int); reset role;');
  const roles = run(['exec', source, 'pg_dumpall', '-U', 'supabase_admin', '--roles-only', '--no-role-passwords'])
    .split(/\r?\n/).filter(line => /^(?:CREATE ROLE atlas_(?:reader|member);|ALTER ROLE atlas_(?:reader|member) WITH [A-Z ]+;|GRANT atlas_reader TO atlas_member(?: GRANTED BY supabase_admin)?;)$/.test(line));
  requireCheck(roles.length === 5, 'unrecognized password-free fixture role format');
  const privileges = query(source, 'postgres', fixtureAcl);
  requireCheck(JSON.parse(privileges).slice(0, 3).join(',') === 'true,true,atlas_reader', 'source role evidence');
  const prepared = databaseBackup(source, true);
  run(['stop', source]);
  phase = 'strict-role-portability';
  run(['exec', target, 'createdb', '-U', 'supabase_admin', '--template=template0', 'restored']);
  const missing = pg(target, 'restored', prepared, true);
  requireCheck(!missing.ok && /role "atlas_(reader|member)" does not exist/.test(missing.stderr), 'expected missing custom global role');
  requireCheck(query(target, 'restored', "select to_regnamespace('auth') is null") === 't', 'failed restore rollback');
  query(target, 'postgres', roles.join('\n'));
  const startRestore = performance.now();
  checked(pg(target, 'restored', prepared, true), 'strict restore after role import');
  receipt.restoreMs = Math.round(performance.now() - startRestore);
  requireCheck(query(target, 'restored', fixtureAcl) === privileges, 'role membership, owner or default ACL differs');
  requireCheck(financial(target, 'restored') === originalLedger, 'restored ledger differs');
  pass('Missing two synthetic cluster roles cause atomic restore failure; password-free globals restore membership, ownership, grants and default privileges');
  const duplicate = pg(target, 'restored', prepared, true);
  requireCheck(!duplicate.ok && /already exists/.test(duplicate.stderr), 'expected duplicate strict restore rejection');
  requireCheck(query(target, 'restored', fixtureAcl) === privileges && financial(target, 'restored') === originalLedger
    && storageCatalog(target, 'restored') === catalog, 'repeat restore changed retained records');
  pass('Duplicate strict restore rejected while ledger, access controls and media catalog remain unchanged');
  phase = 'restore-media';
  requireCheck(storageCatalog(target, 'restored') === catalog, 'restored storage metadata differs');
  const destination = await service('storage', 'target', 'restored');
  // Copy one file first. An interrupted copy must leave an object unavailable.
  await restoreMedia(destination.name, snapshot, async () => {
    let missingCount = 0;
    for (const item of objects) {
      const response = await storageRequest(destination, '/object/authenticated/' + item.bucket + '/' + item.path);
      if (!response.ok) missingCount++;
      await response.arrayBuffer();
    }
    requireCheck(missingCount > 0, 'partial copy reported complete');
    receipt.missingDuringPartialCopy = missingCount;
  });
  for (const item of objects) await checkObject(destination, item);
  receipt.storage = { privateBuckets: 2, sizes: objects.map(x => x.bytes), mediaFiles: snapshot.length };
  pass('Four objects in two private buckets at nested and shared relative paths recovered with matching DB metadata and byte digests');
  phase = 'refresh-session';
  const restoredAuth = await service('auth', 'target', 'restored');
  for (const [index, original] of sessions.entries()) {
    const refreshed = await session(restoredAuth, '/token?grant_type=refresh_token', { refresh_token: original.refresh_token });
    requireCheck(refreshed.user.id === original.user.id && refreshed.refresh_token !== original.refresh_token, 'refresh identity or rotation');
    const response = await restoredAuth.request('/user', { headers: { authorization: 'Bearer ' + refreshed.access_token } });
    requireCheck(response.ok && (await response.json()).id === original.user.id, 'restored current-user contract');
    requireCheck(visibleOrders(target, 'restored', refreshed.user.id) === visibility[index], 'restored authenticated order visibility');
  }
  pass('Both pre-loss sessions refreshed and rotated on the independent restored Auth service; each replacement access token resolves its original user');
  pass('Both authenticated venue owners retain their original RLS-filtered order view after restore');
}

const started = performance.now();
try {
  await rehearse();
  receipt.result = 'PASS';
} catch (error) {
  receipt.result = 'FAIL';
  receipt.failure = { phase, reason: /^(Error|AssertionError)$/.test(error.name) && /^[a-zA-Z0-9 ,;-]{1,100}$/.test(error.message) ? error.message : 'check failed' };
  process.exitCode = 1;
} finally {
  for (const name of [...names].reverse()) {
    if (docker(['inspect', name]).ok && !docker(['rm', '-f', '-v', name]).ok) receipt.cleanupFailed = true;
  }
  if (networkCreated && !docker(['network', 'rm', runId]).ok) receipt.cleanupFailed = true;
  if (receipt.cleanupFailed) { receipt.result = 'FAIL'; process.exitCode = 1; }
  receipt.elapsedMs = Math.round(performance.now() - started);
  console.log(JSON.stringify(receipt, null, 2));
}
