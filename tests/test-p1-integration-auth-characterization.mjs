import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import test from 'node:test';

// Integration SECURITY CHARACTERIZATION ONLY: these tests intentionally assert
// existing open findings. A passing test REPRODUCES a defect; it does not mean
// security acceptance. No real network or production credentials are used.
// Keep historical High exploit witnesses reproducible after remediation.
// Current-source acceptance lives in test-security-session-lifecycle.mjs.
const clientSource = execFileSync('git', ['show', 'cb74ea3b40a8025573204f43ac861f3dab8cf5f2:supabase-client.js'], {encoding:'utf8'});
// Medium defect witnesses remain historical; intended current behavior is tested separately.
const appSource = execFileSync('git', ['show', '7a142aae73c58a84b577d345228727131e337408:app.js'], {encoding:'utf8',windowsHide:true});
const key = 'aveniq-owner-session';
const session = (token, expired = false) => ({ access_token: token, refresh_token: 'fake-refresh',
  expires_at: Math.floor(Date.now() / 1000) + (expired ? -10 : 3600), user: { id: 'fake-user' } });
const response = (value, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(value) });
function fixture(initial, fetch, storage = new Map()) {
  if (initial) storage.set(key, JSON.stringify(initial));
  const window = { TABLEORDER_SUPABASE: { url: 'https://audit.invalid', publishableKey: 'fake-key' },
    location: { pathname: '/dashboard/a/frontdesk', search: '', hash: '' },
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) } };
  vm.runInContext(clientSource, vm.createContext({ window, fetch, URLSearchParams, URL, console }));
  return { api: window.TableOrderCloud, storage };
}
function deferred() { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; }

test('BASELINE OPEN AUDIT FINDING: transient refresh network failure permanently discards renewable staff session', async () => {
  let calls = 0;
  const f = fixture(session('expired', true), async () => { calls++; throw new TypeError('offline'); });
  await assert.rejects(f.api.getSession(), /offline/);
  assert.equal(f.storage.has(key), false);
  assert.equal(await f.api.getSession(), null);
  assert.equal(calls, 1, 'reconnection cannot retry because refresh token was deleted');
});

test('BASELINE OPEN AUDIT FINDING: existing second tab continues to use cached session after shared-storage signout', async () => {
  const storage = new Map();
  const f = fixture(session('old-staff-token'), async () => { throw new Error('unexpected request'); }, storage);
  storage.delete(key); // Same shared-storage mutation performed by another tab signOut().
  assert.equal((await f.api.getSession()).access_token, 'old-staff-token');
});

test('BASELINE OPEN AUDIT FINDING: refresh started before signout resurrects session after logout completes', async () => {
  const refresh = deferred();
  const f = fixture(session('expired', true), async url => url.includes('grant_type=refresh_token')
    ? refresh.promise : response(null));
  const pending = f.api.getSession();
  await f.api.signOut();
  assert.equal(f.storage.has(key), false);
  refresh.resolve(response(session('revived-token')));
  await pending;
  assert.equal(JSON.parse(f.storage.get(key)).access_token, 'revived-token');
});

test('BASELINE OPEN AUDIT FINDING: concurrent refresh failure removes successfully refreshed session', async () => {
  const a = deferred(), b = deferred(); let calls = 0;
  const f = fixture(session('expired', true), async () => (++calls === 1 ? a.promise : b.promise));
  const first = f.api.getSession(), second = f.api.getSession();
  assert.equal(calls, 2);
  a.resolve(response(session('rotated-token'))); await first;
  b.resolve(response({ message: 'Refresh token already used' }, 400)); await second;
  assert.equal(await f.api.getSession(), null);
  assert.equal(f.storage.has(key), false);
});

function extract(name) {
  const start = appSource.search(new RegExp(`^async function ${name}\\(`, 'm'));
  assert.ok(start >= 0);
  return appSource.slice(start, appSource.indexOf('\n}', start) + 2);
}
function trackingFixture(handler) {
  const orders = [{ cloudId: 'missing', status: 'New' }, { cloudId: 'healthy', status: 'New' }];
  const c = vm.createContext({ customerStatusBusy: false, document: { hidden: false }, activeView: 'customer', staffUser: null,
    trackedCustomerOrders: () => orders, currentTable: () => ({}), customerStatusError: '',
    window: { TableOrderCloud: { loadCustomerOrderStatus: handler } },
    persistPublicOrderTracking() {}, saveState() {}, renderCustomerOrderStatus() {} });
  vm.runInContext(extract('syncCustomerOrderStatuses'), c);
  return { c, orders };
}

test('OPEN AUDIT FINDING: one failed tracked order prevents other healthy order from updating', async () => {
  const f = trackingFixture(async id => { if (id === 'missing') throw new Error('order unavailable'); return { status: 'ready' }; });
  await f.c.syncCustomerOrderStatuses();
  assert.equal(f.orders[1].status, 'New');
  assert.equal(f.c.customerStatusError, 'order unavailable');
});

test('OPEN AUDIT FINDING: unresolved tracked request keeps busy guard set and blocks subsequent polling', async () => {
  const stalled = deferred(); let calls = 0;
  const f = trackingFixture(async () => { calls++; return stalled.promise; });
  const pending = f.c.syncCustomerOrderStatuses();
  await Promise.resolve();
  await f.c.syncCustomerOrderStatuses();
  assert.equal(calls, 2, 'only initial two requests; next poll is ignored');
  assert.equal(f.c.customerStatusBusy, true);
  stalled.resolve({ status: 'ready' }); await pending;
});
