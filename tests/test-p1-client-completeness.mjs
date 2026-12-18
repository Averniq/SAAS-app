import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const source = readFileSync(new URL('../supabase-client.js', import.meta.url), 'utf8');
const uuid = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const tenant = uuid(9000);
const orderId = uuid(8000);
const response = (value) => ({ ok: true, text: async () => JSON.stringify(value) });
function client(handler, loggedIn = true, abortSignal = AbortSignal) {
  const requests = [];
  const session = { access_token: 'fake-local-token', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: uuid(9001) } };
  const window = {
    TABLEORDER_SUPABASE: { url: 'https://local.example.invalid', publishableKey: 'fake-local-key' },
    location: { pathname: '/dashboard/test/frontdesk', search: '', hash: '' },
    localStorage: { getItem: key => key === "aveniq-owner-session" && loggedIn ? JSON.stringify(session) : null }
  };
  vm.runInContext(source, vm.createContext({ setTimeout, clearTimeout, window, URLSearchParams, AbortSignal: abortSignal, fetch: async (url, options) => {
    const parsed = new URL(url);
    requests.push({ url: parsed, options });
    assert.equal(options.headers.Authorization, 'Bearer fake-local-token');
    return response(await handler(parsed, options, requests.length));
  } }));
  return { api: window.TableOrderCloud, requests };
}
function row(n, status, time, restaurantId = tenant) {
  return { id: uuid(n), restaurant_id: restaurantId, status, created_at: time, closed_at: null };
}
function orderServer(rows, { cap = 500, failCursor = false, repeatCursor = false } = {}) {
  return (url) => {
    assert.equal(url.pathname, '/rest/v1/orders');
    const q = url.searchParams;
    assert.equal(q.get('restaurant_id'), `eq.${tenant}`, 'every page must scope the tenant');
    let selected = rows.filter((entry) => entry.restaurant_id === tenant);
    const operational = q.has('or');
    if (operational) {
      assert.equal(q.get('or'), '(status.in.(new,preparing,ready),and(status.eq.completed,closed_at.is.null))');
      assert.equal(q.get('order'), 'id.asc', 'unique ID is the stable operational cursor');
      selected = selected.filter((entry) => ['new', 'preparing', 'ready'].includes(entry.status)
        || (entry.status === 'completed' && entry.closed_at === null));
      selected.sort((a, b) => a.id.localeCompare(b.id));
    } else {
      assert.match(q.get('order'), /^created_at\.desc/);
      assert.equal(q.get('limit'), '500', 'recent history remains bounded');
      selected.sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
    }
    if (q.has('id')) {
      if (failCursor) throw new Error('page unavailable');
      assert.match(q.get('id'), /^gt\./);
      if (!repeatCursor) selected = selected.filter((entry) => entry.id > q.get('id').slice(3));
    }
    return selected.slice(0, Math.min(Number(q.get('limit')), cap));
  };
}

test('old operational orders survive newer history, short server pages, tenant filtering and deduplication', async () => {
  const active = Array.from({ length: 804 }, (_, n) => row(n + 1, ['new', 'preparing', 'ready', 'completed'][n % 4], '2026-01-01'));
  const history = Array.from({ length: 650 }, (_, n) => ({ ...row(n + 2000, 'completed', '2026-10-01'), closed_at: '2026-10-01' }));
  const recentActive = row(7000, 'ready', '2026-10-02');
  const alien = row(7500, 'new', '2026-10-03', uuid(9999));
  const { api, requests } = client(orderServer([...active, ...history, recentActive, alien], { cap: 137 }));
  const orders = await api.loadOrders(tenant);
  const ids = new Set(orders.map((entry) => entry.id));
  assert.equal(active.every((entry) => ids.has(entry.id)), true, 'all 603 active and 201 unpaid completed older orders must be returned');
  assert.equal(ids.has(recentActive.id), true);
  assert.equal(ids.has(alien.id), false);
  assert.equal(requests[0].url.searchParams.get('order'), 'created_at.desc,id.desc');
  assert.equal(ids.size, orders.length, 'history and operational overlap must appear once');
  assert.equal(orders.filter((entry) => entry.closed_at !== null).length, 136);
  const pages = requests.filter(({ url }) => url.searchParams.has('or'));
  assert.equal(pages.length, 7, 'continue after short pages until an empty page');
  assert.equal(pages[1].url.searchParams.get('id'), `gt.${uuid(137)}`);
  const defaultCap = client(orderServer([...active, ...history, recentActive, alien]));
  const full = await defaultCap.api.loadOrders(tenant);
  assert.equal(full.length, 1304, '805 operational orders plus 499 recent historical orders');
});

test('later operational page failure rejects the whole load instead of returning recent partial data', async () => {
  const rows = Array.from({ length: 501 }, (_, n) => row(n + 1, 'new', '2026-01-01'));
  const { api } = client(orderServer(rows, { failCursor: true }));
  await assert.rejects(() => api.loadOrders(tenant), /page unavailable/);
});

test('a nonadvancing operational page fails safely', async () => {
  const { api } = client(orderServer([row(1, 'new', '2026-01-01')], { repeatCursor: true }));
  await assert.rejects(() => api.loadOrders(tenant), /pagination|cursor/i);
});

test('missing restaurant or login prevents order requests', async () => {
  const { api, requests } = client(() => { throw new Error('must not fetch'); });
  await assert.rejects(() => api.loadOrders(), /restaurant/i);
  assert.equal(requests.length, 0);
  const signedOut = client(() => { throw new Error('must not fetch'); }, false);
  await assert.rejects(() => signedOut.api.loadOrders(tenant), /login/i);
  assert.equal(signedOut.requests.length, 0);
});

test('tenant response validation rejects foreign, missing and malformed IDs on history and active pages', async () => {
  for (const activePage of [false, true]) {
    for (const malformed of [{ ...row(1, 'new', '2026-01-01'), restaurant_id: uuid(9999) },
      { ...row(1, 'new', '2026-01-01'), restaurant_id: undefined },
      { ...row(1, 'new', '2026-01-01'), restaurant_id: null }]) {
      let injected = false;
      const { api } = client(url => {
        if (!injected && url.searchParams.has('or') === activePage) { injected = true; return [malformed]; }
        return [];
      });
      await assert.rejects(() => api.loadOrders(tenant), /tenant|restaurant|response.*verified/i);
    }
  }
});

const operation = (n, target = orderId) => ({ id: uuid(n), order_id: target, amount_cents: 100,
  payment_method: 'Card', payment_reference: '', note: '', recorded_at: '2026-10-01T00:00:00Z', recorded_by: uuid(9001) });
function ledgerClient(operations) {
  return client((url, options) => {
    assert.equal(url.pathname, '/rest/v1/rpc/list_authoritative_payment_operations');
    assert.deepEqual(JSON.parse(options.body), { p_restaurant_id: tenant, p_order_id: orderId });
    return operations.slice(0, 1000); // The deployed RPC caps its output independently of the client.
  });
}
for (const size of [1000, 1001]) {
  test(`a ${size}-operation ledger fails closed when RPC returns its 1000 row cap`, async () => {
    const { api } = ledgerClient(Array.from({ length: size }, (_, n) => operation(n + 1)));
    await assert.rejects(() => api.listAuthoritativePaymentOperations(orderId, tenant), /incomplete|limit|truncat/i);
  });
}
test('per-order ledger rejects another order and duplicate payment IDs', async () => {
  for (const entries of [[operation(1, uuid(8001))], [operation(1), operation(1)]]) {
    const { api } = ledgerClient(entries);
    await assert.rejects(() => api.listAuthoritativePaymentOperations(orderId, tenant), /could not be verified/i);
  }
});
test('empty and uncapped valid ledgers retain normalized amounts', async () => {
  for (const entries of [[], [operation(1)], [operation(1), operation(2)]]) {
    const { api } = ledgerClient(entries);
    const result = await api.listAuthoritativePaymentOperations(orderId, tenant);
    assert.equal(result.length, entries.length);
    assert.equal(result.reduce((sum, entry) => sum + entry.amountCents, 0), entries.length * 100);
    assert.equal(result.every((entry) => entry.orderId === orderId), true);
  }
});

test('payment writer preserves partial, full and replay response checks', async () => {
  let paymentResponse = { payment_id: uuid(7001), amount_cents: 100, paid_cents: 100, remaining_cents: 100, payment_status: 'partial', idempotent_replay: false };
  const { api } = client((url, options) => {
    assert.equal(url.pathname, '/rest/v1/rpc/record_authoritative_payment');
    const body = JSON.parse(options.body);
    assert.equal(body.p_order_id, orderId);
    assert.equal(body.p_restaurant_id, tenant);
    assert.equal(body.p_idempotency_key, uuid(7002));
    return paymentResponse;
  });
  const attempt = { amountCents: 100, method: 'Card', idempotencyKey: uuid(7002) };
  assert.equal((await api.recordAuthoritativePayment(orderId, attempt, tenant)).remainingCents, 100);
  paymentResponse = { ...paymentResponse, paid_cents: 200, remaining_cents: 0, payment_status: 'paid', idempotent_replay: true };
  assert.equal((await api.recordAuthoritativePayment(orderId, attempt, tenant)).idempotentReplay, true);
  paymentResponse = { ...paymentResponse, payment_id: 'invalid' };
  await assert.rejects(() => api.recordAuthoritativePayment(orderId, attempt, tenant), /could not be verified/);
});

const summary = (count = 0) => ({ restaurant_id: tenant, order_id: orderId, total_cents: 10000,
  paid_cents: count, remaining_cents: 10000 - count, payment_status: count ? 'partial' : 'unpaid', operation_count: count });
for (const count of [0, 1, 1000, 1001, 5001]) test('summary adapter accepts complete aggregate at operation count ' + count, async () => {
  const { api, requests } = client((url, options) => {
    assert.equal(url.pathname, '/rest/v1/rpc/get_authoritative_order_payment_summaries');
    assert.deepEqual(JSON.parse(options.body), { p_restaurant_id: tenant, p_order_ids: [orderId] });
    return [summary(count)];
  });
  const result = await api.getAuthoritativeOrderPaymentSummaries([orderId], tenant);
  assert.equal(result[0].remainingCents, 10000 - count);
  assert.equal(result[0].operationCount, count);
  assert.equal(requests.length, 1);
});
for (const [name, change] of [
  ['missing order', () => []], ['duplicate order', () => [summary(), summary()]],
  ['foreign tenant', () => [{ ...summary(), restaurant_id: uuid(7777) }]],
  ['foreign order', () => [{ ...summary(), order_id: uuid(7777) }]],
  ['noninteger cents', () => [{ ...summary(), remaining_cents: 99.5 }]],
  ['inconsistent balance', () => [{ ...summary(), paid_cents: 1 }]],
  ['false settlement', () => [{ ...summary(), payment_status: 'paid' }]],
  ['negative count', () => [{ ...summary(), operation_count: -1 }]],
  ['unsafe cents', () => [{ ...summary(), total_cents: Number.MAX_SAFE_INTEGER + 1 }]],
]) test('summary adapter rejects ' + name, async () => {
  const { api } = client(change);
  await assert.rejects(() => api.getAuthoritativeOrderPaymentSummaries([orderId], tenant));
});
test('summary adapter rejects invalid or unbounded requests without transport', async () => {
  const { api, requests } = client(() => { throw new Error('must not reach transport'); });
  for (const ids of [[], [null], ['bad-id'], [orderId, orderId], Array.from({ length: 101 }, (_, n) => uuid(n + 1))]) {
    await assert.rejects(() => api.getAuthoritativeOrderPaymentSummaries(ids, tenant));
  }
  assert.equal(requests.length, 0);
});

test('summary adapter accepts fully settled and zero-total states', async () => {
  for (const entry of [
    { ...summary(), paid_cents: 10000, remaining_cents: 0, payment_status: 'paid', operation_count: 2 },
    { ...summary(), total_cents: 0, remaining_cents: 0 },
  ]) {
    const { api } = client(() => [entry]);
    const result = await api.getAuthoritativeOrderPaymentSummaries([orderId], tenant);
    assert.equal(result[0].remainingCents, 0);
    assert.equal(result[0].paymentStatus, entry.payment_status);
  }
});

test('stalled summary request aborts after its configured deadline and later request recovers', async () => {
  let timeout; let stalled = true;
  const fakeSignal = { timeout(ms) { timeout = ms; return AbortSignal.timeout(20); } };
  const { api } = client(async (_url, options) => {
    if (!stalled) return [summary()];
    assert.ok(options.signal, 'financial request must provide an abort signal');
    return new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
    });
  }, true, fakeSignal);
  const keepAlive = setTimeout(() => {}, 500);
  try {
    await assert.rejects(() => api.getAuthoritativeOrderPaymentSummaries([orderId], tenant), error => error.name === 'TimeoutError');
    assert.equal(timeout, 10000);
    stalled = false;
    const result = await api.getAuthoritativeOrderPaymentSummaries([orderId], tenant);
    assert.equal(result[0].remainingCents, 10000);
  } finally { clearTimeout(keepAlive); }
});
