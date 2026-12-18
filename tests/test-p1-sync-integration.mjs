import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import vm from 'node:vm';
import test from 'node:test';

// --baseline reads original sources without changing the working tree.
const baseline = process.argv.includes('--baseline');
const root = new URL('../', import.meta.url);
const read = name => baseline
  ? execFileSync('git', ['show', `c7adb471:${name}`], { cwd: root, encoding: 'utf8' })
  : readFileSync(new URL(name, root), 'utf8');
const app = read('app.js');
const client = read('supabase-client.js');
const uuid = n => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const tenant = uuid(9000);
const table = uuid(9001);
const extract = name => {
  const start = app.search(new RegExp(`^(?:async )?function ${name}\\(`, 'm'));
  const end = app.indexOf('\n}', start) + 2;
  assert.ok(start >= 0 && end > start, `missing ${name}`);
  return app.slice(start, end);
};
const row = (n, status = 'new', closed = false) => ({
  id: uuid(n), restaurant_id: tenant, table_id: table, order_number: n,
  status, created_at: closed ? '2026-10-01T00:00:00Z' : '2026-01-01T00:00:00Z',
  closed_at: closed ? '2026-10-01T00:00:00Z' : null,
  total: 10, subtotal: 10, tax: 0,
  order_items: [{ item_name: `Dish ${n}`, price: 10, quantity: 1 }]
});

function fixture(rows, { role = 'kitchen', rpcMissing = false, operationCount = 0, timeoutMs = null, publicOrder = false } = {}) {
  const requests = [];
  let failLaterPage = false;
  let financialFailure = false;
  let databaseError = false;
  let stallSummary = false;
  let refreshMode = 'online';
  const deadlines = [];
  const abortSignal = timeoutMs === null ? AbortSignal : { timeout(ms) { deadlines.push(ms); return AbortSignal.timeout(timeoutMs); } };
  let changeSummary = value => value;
  const nodes = new Map();
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, {
      innerHTML: '', value: '', addEventListener() {}, querySelectorAll: () => []
    });
    return nodes.get(id);
  };
  const storage = new Map();
  const sessionKey = 'aveniq-owner-session';
  let now = Date.now();
  const session = { access_token: 'fake-local-token', refresh_token: 'fake-local-renewal',
    expires_at: Math.floor(now / 1000) + 3600, user: { id: uuid(9002) } };
  const authStorage = new Map([[sessionKey, JSON.stringify(session)]]);
  const authListeners = new Map();
  const documentListeners = new Map();
  const navigation = [];
  const syncStatuses = [];
  const orderAlerts = [];
  const recordedPayments = new Map();
  let poll, nextOrderPage;
  const window = {
    TABLEORDER_SUPABASE: { url: 'https://local.example.invalid', publishableKey: 'fake-local-key' },
    location: { pathname: publicOrder ? '/order/test-public-order-token' : `/dashboard/test/${role === 'kitchen' ? 'kitchen' : 'frontdesk'}`, search: '', hash: '',
      replace: path => navigation.push(path) },
    localStorage: { getItem: key => authStorage.get(key) ?? null, setItem: (key, value) => authStorage.set(key, value),
      removeItem: key => authStorage.delete(key) },
    addEventListener: (name, listener) => authListeners.set(name, listener),
    dispatchEvent: event => authListeners.get(event.type)?.(event),
    CustomEvent: class { constructor(type, { detail }) { this.type = type; this.detail = detail; } },
    setInterval: (callback, delay) => (poll = { callback, delay }),
    clearInterval: handle => { if (handle === poll) poll = undefined; }
  };
  const response = (value, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(value) });
  class TestDate extends Date { static now() { return now; } }
  vm.runInContext(client, vm.createContext({ Date: TestDate, setTimeout, clearTimeout, window, URLSearchParams,
    AbortController, AbortSignal: abortSignal, fetch: async (address, options) => {
    const url = new URL(address); const q = url.searchParams;
    requests.push({ url, options });
    if (url.pathname.endsWith('/get_public_qr_order_status')) {
      assert.equal(options.headers.Authorization, 'Bearer fake-local-key');
      const body = JSON.parse(options.body);
      assert.equal(body.p_token, 'test-public-order-token');
      const order = rows.find(entry => entry.id === body.p_order_id);
      return response({ id: order.id, order_number: order.order_number, status: order.status,
        items: [{ name: 'Dish', unit_price: 12, base_price: 12, quantity: 1 }] });
    }
    if (url.pathname === '/auth/v1/token') {
      assert.equal(q.get('grant_type'), 'refresh_token');
      assert.equal(JSON.parse(options.body).refresh_token, session.refresh_token);
      if (refreshMode === 'unavailable') return response({ message: 'temporary outage' }, 503);
      if (refreshMode === 'expired') return response({ error_code: 'session_expired', msg: 'Session expired' }, 400);
      return response({ ...session, access_token: 'rotated-local-token', refresh_token: 'rotated-local-renewal',
        expires_at: Math.floor(now / 1000) + 3600 });
    }
    const active = JSON.parse(authStorage.get(sessionKey));
    assert.ok(active.expires_at > Math.floor(now / 1000) + 15, 'expired access must never reach operations or payment');
    assert.equal(options.headers.Authorization, `Bearer ${active.access_token}`);
    let result;
    if (url.pathname === '/rest/v1/orders') {
      assert.equal(q.get('restaurant_id'), `eq.${tenant}`);
      if (nextOrderPage) {
        const pending = nextOrderPage;
        nextOrderPage = null;
        await pending;
      }
      let selected = rows.filter(entry => entry.restaurant_id === tenant);
      if (q.has('or')) {
        selected = selected.filter(entry => ['new', 'preparing', 'ready'].includes(entry.status)
          || (entry.status === 'completed' && entry.closed_at === null));
        selected.sort((a, b) => a.id.localeCompare(b.id));
      } else selected.sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
      if (q.has('id')) {
        if (failLaterPage) throw new Error('later operational page unavailable');
        selected = selected.filter(entry => entry.id > q.get('id').slice(3));
      }
      result = selected.slice(0, Number(q.get('limit')) || 500);
    } else if (url.pathname.endsWith('/get_authoritative_order_payment_summaries')) {
      if (stallSummary) {
        assert.ok(options.signal, 'summary transport requires abort signal');
        return new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true }));
      }
      if (financialFailure) throw new Error('financial transport unavailable');
      if (databaseError) return { ok: false, status: 500, text: async () => JSON.stringify({ code: 'XX000', message: 'synthetic database failure' }) };
      if (rpcMissing) return { ok: false, status: 404, text: async () => JSON.stringify({ code: 'PGRST202', message: 'summary RPC unavailable' }) };
      const body = JSON.parse(options.body);
      assert.equal(body.p_restaurant_id, tenant);
      assert.ok(body.p_order_ids.length > 0 && body.p_order_ids.length <= 100);
      result = changeSummary(body.p_order_ids.map(orderId => {
        const entry = rows.find(row => row.id === orderId);
        const total = Math.round(entry.total * 100);
        const recorded = recordedPayments.get(orderId);
        const paid = recorded?.amount_cents ?? operationCount;
        return { restaurant_id: tenant, order_id: orderId, total_cents: total,
          paid_cents: paid, remaining_cents: total - paid,
          payment_status: paid === total && total > 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid', operation_count: recorded ? 1 : operationCount };
      }));
    } else if (url.pathname.endsWith('/record_authoritative_payment')) {
      const body = JSON.parse(options.body);
      const order = rows.find(row => row.id === body.p_order_id);
      assert.equal(body.p_restaurant_id, tenant);
      assert.ok(order);
      assert.equal(body.p_amount_cents, Math.round(order.total * 100));
      result = { payment_id: uuid(20000), amount_cents: body.p_amount_cents,
        paid_cents: body.p_amount_cents, remaining_cents: 0, payment_status: 'paid', idempotent_replay: false };
      recordedPayments.set(order.id, result);
    } else throw new Error(`Unexpected request: ${url.pathname}`);
    return response(result);
  } }));
  const profile = { id: uuid(9002), restaurantId: tenant, role };
  const c = vm.createContext({
    window, document: { hidden: false, getElementById: node, addEventListener: (name, fn) => documentListeners.set(name, fn) },
    state: { orders: [] }, staffUser: publicOrder ? null : profile, isPublicEntry: publicOrder,
    selectedFrontTableId: table, paymentFinancialContext: null, paymentSubmissionInProgress: false,
    paymentSubmissionGeneration: 0, cloudSyncBusy: false, cloudSyncInitialized: false,
    cloudSyncTimer: null, platformUser: null, platformRestaurants: [], onboardingRestaurant: null,
    onboardingMenuItems: [], pendingStaffView: '', staffLogoutPending: false,
    knownCloudOrderIds: new Set(), lastCloudSyncAt: null, soundEnabled: false,
    highlightedKitchenOrderIds: new Set(), kitchenStatusUpdateIds: new Set(),
    localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value) },
    isAuthenticatedDashboardRoute: () => true, allTables: () => [{ id: table, cloudId: table, name: 'Table 1' }],
    restaurant: () => ({ name: 'Test Restaurant' }), dateLabel: String, escapeHtml: String,
    optionSummary: () => '', money: n => `$${n.toFixed(2)}`, subtotalBeforeTax: n => n, taxIncludedIn: () => 0,
    createPublicOrderIdempotencyKey: randomUUID, kitchenOrderAlertKey: order => order.id,
    saveState() {}, render() {}, renderReports() {}, setCloudSyncStatus: (status, label) => syncStatuses.push([status, label]),
    timeLabel: String, clearIssuedQrSessionState() {}, renderStaffSession() {}, showOwnerAuth() {},
    showKitchenNewOrderAlert: orders => orderAlerts.push(Array.from(orders, order => order.cloudId)),
    showOrderToast: message => c.messages.push(message), messages: [],
    console: { warn: (...args) => c.warnings.push(args.join(' ')) }, warnings: []
  });
  if (publicOrder) {
    Object.assign(c, {
      activeView: 'customer', selectedTableId: table, lockedTableToken: 'test-public-order-token',
      qrSessionGeneration: 0, customerStatusBusy: false, customerStatusError: '', customerStatusTimer: null,
      currentTable: () => ({ token: 'test-public-order-token' }),
      persistPublicOrderTracking() {}, renderCustomerOrderStatus() {}, renderOrderConfirmation() {}
    });
  }
  const names = ['cloudSyncSummary', 'openOrdersForTable', 'tableTotal', 'orderLineTotal', 'orderSubtotal', 'orderTax', 'orderTotal',
    'paymentAmountCents', 'canRecordAuthoritativePayment', 'kitchenActionsFor', 'createPaymentAttempt',
    'paymentContextIsCurrent', 'preservedCustomerOrders', 'beginPaymentFinancialSession',
    'readPaymentFinancialRecords', 'persistPaymentFinancialState', 'restoreOrderFinancialState',
    'applyAuthoritativePaymentOperations', 'applyAuthoritativePaymentSummaries', 'cloudOrderToLocal', 'syncCloudOrders', 'markOrdersPaid',
    'renderKitchen', 'renderFrontDesk', 'renderInvoice', 'startCloudOrderSync', 'stopCloudOrderSync'];
  if (publicOrder) names.push('currentDiningOrders', 'trackedCustomerOrders', 'reconcileCustomerOrder', 'syncCustomerOrderStatuses', 'startCustomerOrderStatusSync');
  vm.runInContext(names.map(extract).join('\n'), c);
  const authListenerStart = app.indexOf('window.addEventListener?.("aveniq:auth-state-change"');
  const authListenerEnd = app.indexOf('\n});', authListenerStart) + 4;
  if (authListenerStart >= 0) vm.runInContext(app.slice(authListenerStart, authListenerEnd), c);
  if (!baseline) {
    const visibilityStart = app.indexOf('document.addEventListener("visibilitychange"');
    const visibilityEnd = app.indexOf('\n});', visibilityStart) + 4;
    assert.ok(visibilityStart >= 0 && visibilityEnd > visibilityStart);
    vm.runInContext(app.slice(visibilityStart, visibilityEnd), c);
  }
  if (!publicOrder) c.beginPaymentFinancialSession(profile);
  return { c, node, requests, navigation, syncStatuses, orderAlerts, authStorage,
    getPoll: () => poll,
    setHidden(value) { c.document.hidden = value; documentListeners.get('visibilitychange')(); },
    holdNextOrderPage() {
      let release;
      nextOrderPage = new Promise(resolve => { release = resolve; });
      return release;
    },
    expireSession: () => { now = (session.expires_at + 1) * 1000; },
    setRefreshMode: value => { refreshMode = value; }, failNextPage: () => { failLaterPage = true; },
    setFinancialFailure: value => { financialFailure = value; },
    setDatabaseError: value => { databaseError = value; },
    setStallSummary: value => { stallSummary = value; }, deadlines,
    setRpcMissing: value => { rpcMissing = value; },
    setOperationCount: value => { operationCount = value; },
    changeSummary: fn => { changeSummary = fn; } };
}

test('actual sync renders all 603 older active orders in Kitchen and Front Desk despite 650 newer historical rows', async () => {
  const active = Array.from({ length: 603 }, (_, n) => row(n + 1, ['new', 'preparing', 'ready'][n % 3]));
  const history = Array.from({ length: 650 }, (_, n) => row(n + 2000, 'cancelled', true));
  const { c, node } = fixture([...active, ...history]);
  assert.equal(await c.syncCloudOrders({ notify: false }), true, c.warnings.join('; '));
  assert.equal(c.state.orders.filter(order => ['New', 'Preparing', 'Ready'].includes(order.status)).length, 603);
  assert.equal((node('kitchenBoard').innerHTML.match(/<article /g) || []).length, 603);
  assert.match(node('frontTableList').innerHTML, /603 open orders - \$6030\.00/);
  for (const order of active) {
    assert.ok(node('kitchenBoard').innerHTML.includes(`Order #${order.order_number}</p>`));
    assert.ok(node('invoicePanel').innerHTML.includes(`Order #${order.order_number} ·`));
  }
  assert.ok(!node('kitchenBoard').innerHTML.includes('Order #2000</p>'));
});

test('later operational page failure preserves the previous complete Kitchen and Front Desk snapshot', async () => {
  const { c, node, failNextPage } = fixture(Array.from({ length: 603 }, (_, n) => row(n + 1)));
  assert.equal(await c.syncCloudOrders({ notify: false }), true, c.warnings.join('; '));
  const before = ['kitchenBoard', 'frontTableList', 'invoicePanel'].map(id => node(id).innerHTML);
  failNextPage();
  assert.equal(await c.syncCloudOrders({ notify: false }), false, 'partial order load must not replace either screen');
  assert.deepEqual(['kitchenBoard', 'frontTableList', 'invoicePanel'].map(id => node(id).innerHTML), before);
  assert.equal(c.state.orders.length, 603);
});

test('missing-summary RPC rejection stops markOrdersPaid before the writer RPC and leaves order unpaid', async () => {
  const { c, requests } = fixture([{ ...row(1), total: 20,
    order_items: [{ item_name: 'Dish 1', price: 20, quantity: 1 }] }], { role: 'cashier', rpcMissing: true });
  c.state.orders = [{ id: 'cloud_1', cloudId: uuid(1), paymentRestaurantId: tenant,
    tableId: table, total: 20, status: 'New', items: [{ price: 20, quantity: 1 }] }];
  await c.markOrdersPaid(c.state.orders);
  assert.ok(requests.some(({ url }) => url.pathname.endsWith('/get_authoritative_order_payment_summaries')),
    'payment must reach the real summary client before its guard is asserted');
  assert.equal(requests.filter(({ url }) => url.pathname.endsWith('/record_authoritative_payment')).length, 0,
    'missing summary RPC must fail closed and block payment');
  assert.equal(c.state.orders[0].confirmedPayment, undefined);
  assert.equal(c.state.orders[0].paymentAttempt, undefined);
  assert.equal(c.state.orders[0].status, 'New');
  assert.ok(c.messages.some(message => /could not be refreshed/i.test(message)));
  assert.ok(c.warnings.some(message => /summary|unavailable/i.test(message)), 'guard must reject unavailable summary');
});

for (const failure of ['rpc-missing', 'network']) test(`${failure} failure refreshes operations, hides uncertain balances and recovers payment availability`, async () => {
  const rows = [row(1)];
  const { c, node, requests, setFinancialFailure, setRpcMissing } = fixture(rows, { role: 'cashier' });
  await c.syncCloudOrders({ notify: false });
  const pending = { idempotencyKey: uuid(30000), amountCents: 1000, method: 'Card', reference: 'same tender', note: '' };
  c.state.orders[0].paymentAttempt = pending;
  c.state.orders[0].confirmedPayment = { paidCents: 100, remainingCents: 900, paymentStatus: 'partial' };
  rows[0].status = 'ready'; rows.push(row(2));
  if (failure === 'rpc-missing') setRpcMissing(true); else setFinancialFailure(true);
  await c.syncCloudOrders({ notify: false });
  assert.equal(c.state.orders.length, 2);
  assert.equal(c.state.orders.find(order => order.cloudId === uuid(1)).status, 'Ready');
  assert.ok(node('kitchenBoard').innerHTML.includes('Order #2</p>'));
  assert.ok(node('invoicePanel').innerHTML.includes('Order #2 ·'));
  assert.match(node('invoicePanel').innerHTML, /balance.*unavailable/i);
  assert.ok(!node('invoicePanel').innerHTML.includes('Amount due'));
  assert.equal(node('markPaid').disabled, true);
  assert.throws(() => c.paymentAmountCents(c.state.orders[0]), /unavailable/i);
  await c.markOrdersPaid(c.state.orders);
  assert.equal(requests.filter(({ url }) => url.pathname.endsWith('/record_authoritative_payment')).length, 0);
  assert.equal(c.state.orders.find(order => order.cloudId === uuid(1)).paymentAttempt.idempotencyKey, pending.idempotencyKey);
  setRpcMissing(false); setFinancialFailure(false);
  await c.syncCloudOrders({ notify: false });
  assert.equal(node('markPaid').disabled, false);
  assert.equal(c.state.orders[0].financialSyncUnavailable, false);
  await c.markOrdersPaid([c.state.orders.find(order => order.cloudId === uuid(1))]);
  const sent = requests.filter(({ url }) => url.pathname.endsWith('/record_authoritative_payment'));
  assert.equal(sent.length, 1);
  assert.equal(JSON.parse(sent[0].options.body).p_idempotency_key, pending.idempotencyKey);
});

test('switching to an unhydrated table keeps payments disabled until its balance succeeds', async () => {
  const secondTable = uuid(9003);
  const { c, node, setFinancialFailure } = fixture([row(1), { ...row(2), table_id: secondTable }], { role: 'cashier' });
  c.allTables = () => [{ id: table, cloudId: table, name: 'Table 1' }, { id: secondTable, cloudId: secondTable, name: 'Table 2' }];
  setFinancialFailure(true);
  await c.syncCloudOrders({ notify: false });
  assert.equal(node('markPaid').disabled, true);
  c.selectedFrontTableId = secondTable;
  c.renderFrontDesk();
  assert.equal(node('markPaid').disabled, true, 'an operational row is not proof of a balance');
  assert.match(node('invoicePanel').innerHTML, /balance.*unavailable/i);
  assert.throws(() => c.paymentAmountCents(c.state.orders.find(order => order.cloudId === uuid(2))), /unavailable/i);
  setFinancialFailure(false);
  await c.syncCloudOrders({ notify: false });
  assert.equal(node('markPaid').disabled, false);
});

for (const count of [1000, 1001, 5001]) test('complete summary hydrates ' + count + ' operations with one request', async () => {
  const { c, requests } = fixture([{ ...row(1), total: 100 }], { role: 'cashier', operationCount: count });
  assert.equal(await c.syncCloudOrders({ notify: false }), true);
  assert.equal(c.state.orders[0].confirmedPayment.remainingCents, 10000 - count);
  assert.equal(c.paymentAmountCents(c.state.orders[0]), 10000 - count);
  assert.equal(requests.filter(({ url }) => url.pathname.endsWith('/get_authoritative_order_payment_summaries')).length, 1);
  assert.equal(requests.filter(({ url }) => url.pathname.endsWith('/list_authoritative_payment_operations')).length, 0);
});
test('250 selected orders use three bounded financial requests per refresh', async () => {
  const { c, requests } = fixture(Array.from({ length: 250 }, (_, n) => row(n + 1)), { role: 'cashier' });
  assert.equal(await c.syncCloudOrders({ notify: false }), true);
  const reads = requests.filter(({ url }) => url.pathname.endsWith('/get_authoritative_order_payment_summaries'));
  assert.equal(reads.length, 3);
  assert.deepEqual(reads.map(({ options }) => JSON.parse(options.body).p_order_ids.length), [100, 100, 50]);
});
for (const [name, change] of [
  ['missing', () => []],
  ['wrong tenant', values => values.map(value => ({ ...value, restaurant_id: uuid(7777) }))],
  ['inconsistent cents', values => values.map(value => ({ ...value, remaining_cents: 1 }))],
]) test(name + ' summary hides balances while publishing Kitchen updates', async () => {
  const rows = [row(1)]; const { c, node, changeSummary } = fixture(rows, { role: 'cashier' });
  await c.syncCloudOrders(); rows[0].status = 'ready'; changeSummary(change);
  assert.equal(await c.syncCloudOrders(), false);
  assert.equal(c.state.orders[0].status, 'Ready');
  assert.equal(node('markPaid').disabled, true);
  assert.match(node('invoicePanel').innerHTML, /balance.*unavailable/i);
});
test('paid summary after a lost response retains and replays the pending UUID', async () => {
  const { c, node, setOperationCount } = fixture([row(1)], { role: 'cashier' });
  await c.syncCloudOrders(); const sent = [];
  c.window.TableOrderCloud.recordAuthoritativePayment = async (_, attempt) => {
    sent.push(attempt.idempotencyKey); setOperationCount(1000);
    if (sent.length === 1) throw new Error('response lost after database commit');
    return { paymentId: uuid(20000), amountCents: 1000, paidCents: 1000, remainingCents: 0, paymentStatus: 'paid', idempotentReplay: true };
  };
  await c.markOrdersPaid(c.state.orders);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(c.state.orders[0].confirmedPayment.paymentStatus, 'paid');
  const key = c.state.orders[0].paymentAttempt.idempotencyKey;
  assert.match(node('invoicePanel').innerHTML, /Retry payment confirmation/);
  assert.equal(node('markPaid').disabled, false);
  assert.equal(c.openOrdersForTable(table).length, 1, 'paid-but-unconfirmed attempt must remain reachable for replay');
  await c.markOrdersPaid(c.state.orders);
  assert.deepEqual(sent, [key, key]);
  assert.equal(c.state.orders[0].paymentAttempt, undefined);
});

test('ambiguous partial cash receipt replays without duplication, then a distinct request settles the remainder', async () => {
  const { c, node, setOperationCount } = fixture([row(1)], { role: 'cashier' });
  assert.equal(await c.syncCloudOrders(), true);
  const order = c.state.orders[0];
  assert.equal(order.paymentRestaurantId, tenant);
  const current = () => c.state.orders.find(entry => entry.cloudId === order.cloudId);
  const partialRequest = uuid(30001);
  order.paymentAttempt = { idempotencyKey: partialRequest, amountCents: 375,
    method: 'Cash', reference: 'cash receipt', note: '' };

  const writes = [];
  const recorded = new Map();
  c.window.TableOrderCloud.recordAuthoritativePayment = async (_, attempt) => {
    assert.equal(c.staffUser.role, 'cashier');
    assert.equal(current().paymentRestaurantId, tenant);
    writes.push({ id: attempt.idempotencyKey, cents: attempt.amountCents });
    const previous = recorded.get(attempt.idempotencyKey);
    if (previous) {
      assert.equal(attempt.amountCents, previous.amountCents);
    } else {
      recorded.set(attempt.idempotencyKey, { amountCents: attempt.amountCents });
      setOperationCount([...recorded.values()].reduce((sum, entry) => sum + entry.amountCents, 0));
    }
    if (writes.length === 1) throw new Error('response lost after partial cash receipt committed');
    const paidCents = [...recorded.values()].reduce((sum, entry) => sum + entry.amountCents, 0);
    return { paymentId: uuid(writes.length === 2 ? 20001 : 20002),
      amountCents: attempt.amountCents, paidCents, remainingCents: 1000 - paidCents,
      paymentStatus: paidCents === 1000 ? 'paid' : 'partial', idempotentReplay: Boolean(previous) };
  };

  await c.markOrdersPaid([current()]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(current().paymentAttempt.idempotencyKey, partialRequest);
  assert.equal(current().confirmedPayment.paidCents, 375);
  assert.equal(current().confirmedPayment.remainingCents, 625);
  assert.equal(current().confirmedPayment.paymentStatus, 'partial');
  assert.equal(current().status, 'New');
  assert.equal(recorded.size, 1);

  await c.markOrdersPaid([current()]);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(writes.slice(0, 2), [
    { id: partialRequest, cents: 375 }, { id: partialRequest, cents: 375 }
  ]);
  assert.equal(recorded.size, 1, 'replay of an ambiguous receipt never records a duplicate payment');
  assert.equal(current().confirmedPayment.paidCents, 375);
  assert.equal(current().confirmedPayment.remainingCents, 625);
  assert.equal(current().confirmedPayment.paymentStatus, 'partial');
  assert.equal(c.paymentAmountCents(current()), 625);
  assert.equal(current().status, 'New', 'partial payment must not mark the order Paid');
  assert.equal(current().paymentAttempt, undefined);

  await c.markOrdersPaid([current()]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(writes.length, 3);
  assert.equal(writes[2].cents, 625);
  assert.notEqual(writes[2].id, partialRequest, 'final settlement needs a distinct request');
  assert.equal(recorded.size, 2);
  assert.equal([...recorded.values()].reduce((sum, entry) => sum + entry.amountCents, 0), 1000);
  assert.equal(current().confirmedPayment.paidCents, 1000);
  assert.equal(current().confirmedPayment.remainingCents, 0);
  assert.equal(current().confirmedPayment.paymentStatus, 'paid');
  assert.equal(current().status, 'New', 'payment must not advance the Kitchen lifecycle');
  assert.match(node('invoicePanel').innerHTML, /No open orders for this table/i);
});

test('Kitchen role cannot record a cash receipt for the tenant', async () => {
  const { c, requests } = fixture([row(1)], { role: 'kitchen' });
  assert.equal(await c.syncCloudOrders(), true);
  assert.equal(c.state.orders[0].paymentRestaurantId, tenant);
  await c.markOrdersPaid(c.state.orders);
  assert.equal(requests.filter(({ url }) => url.pathname.endsWith('/record_authoritative_payment')).length, 0);
  assert.equal(requests.filter(({ url }) => url.pathname.endsWith('/get_authoritative_order_payment_summaries')).length, 0);
  assert.equal(c.state.orders[0].confirmedPayment, undefined);
  assert.equal(c.state.orders[0].status, 'New');
});

test('database summary error blocks payment while publishing Front Desk and Kitchen operations', async () => {
  const rows = [row(1)]; const { c, node, setDatabaseError } = fixture(rows, { role: 'cashier' });
  await c.syncCloudOrders(); rows[0].status = 'ready'; setDatabaseError(true);
  assert.equal(await c.syncCloudOrders(), false);
  assert.equal(c.state.orders[0].status, 'Ready');
  assert.equal(c.state.orders[0].financialSyncUnavailable, true);
  assert.equal(node('markPaid').disabled, true);
  assert.match(node('kitchenBoard').innerHTML, /Order #1/);
});
test('summary total controls payment amount despite stale operational order and item totals', async () => {
  const { c, changeSummary } = fixture([row(1)], { role: 'cashier' });
  changeSummary(values => values.map(value => ({ ...value, total_cents: 1500, paid_cents: 1000, remaining_cents: 500, payment_status: 'partial', operation_count: 1 })));
  assert.equal(await c.syncCloudOrders(), true);
  assert.equal(c.state.orders[0].total, 10);
  assert.equal(c.paymentAmountCents(c.state.orders[0]), 500);
});

test('pending summary never blocks operational refreshes and repeated IDs reuse one in-flight request', async () => {
  const rows = [row(1)]; const { c, node } = fixture(rows, { role: 'cashier' });
  await c.syncCloudOrders();
  let resolveSummary; const summary = new Promise(resolve => { resolveSummary = resolve; }); let reads = 0;
  c.window.TableOrderCloud.getAuthoritativeOrderPaymentSummaries = () => { reads++; return summary; };
  rows[0].status = 'ready'; rows.push(row(2));
  const first = c.syncCloudOrders({ notify: false });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(c.state.orders.length, 2, 'new operations must publish before financial response arrives');
  assert.equal(c.state.orders.find(order => order.cloudId === uuid(1)).status, 'Ready');
  assert.match(node('kitchenBoard').innerHTML, /Order #2/);
  assert.equal(node('markPaid').disabled, true);
  assert.equal(c.cloudSyncBusy, false, 'operational poll fence must release while summary remains pending');
  rows[0].status = 'preparing';
  const second = c.syncCloudOrders({ notify: false });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(c.state.orders.find(order => order.cloudId === uuid(1)).status, 'Preparing');
  assert.equal(reads, 1, 'unchanged IDs and payment generation must share pending summary');
  resolveSummary(rows.map(entry => ({ restaurantId: tenant, orderId: entry.id, totalCents: 1000,
    paidCents: 0, remainingCents: 1000, paymentStatus: 'unpaid', operationCount: 0 })));
  await Promise.all([first, second]);
  assert.equal(c.state.orders.find(order => order.cloudId === uuid(1)).status, 'Preparing', 'old financial completion cannot republish stale Ready state');
  assert.equal(node('markPaid').disabled, false);
});

test('new operational orders can start their own bounded summary while older financial read hangs', async () => {
  const rows = [row(1)]; const { c } = fixture(rows, { role: 'cashier' });
  await c.syncCloudOrders();
  const waiting = [];
  c.window.TableOrderCloud.getAuthoritativeOrderPaymentSummaries = ids => new Promise(resolve => waiting.push({ ids, resolve }));
  rows[0].status = 'ready';
  const first = c.syncCloudOrders({ notify: false });
  await new Promise(resolve => setImmediate(resolve));
  rows.push(row(2));
  const second = c.syncCloudOrders({ notify: false });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(c.state.orders.length, 2);
  assert.equal(waiting.length, 2, 'a changed order ID set needs a new bounded summary');
  waiting[1].resolve(waiting[1].ids.map(orderId => ({ restaurantId: tenant, orderId, totalCents: 1000, paidCents: 0, remainingCents: 1000, paymentStatus: 'unpaid', operationCount: 0 })));
  await second;
  waiting[0].resolve(waiting[0].ids.map(orderId => ({ restaurantId: tenant, orderId, totalCents: 1000, paidCents: 1000, remainingCents: 0, paymentStatus: 'paid', operationCount: 1 })));
  await first;
  assert.equal(c.state.orders.length, 2, 'old summary cannot discard new operational order');
  assert.equal(c.state.orders.find(order => order.cloudId === uuid(1)).authoritativePaymentSummary.paidCents, 0, 'stale paid result must be discarded');
});

test('cashier sees the combined balance, confirmed payments and exact open count after service', async () => {
  const { c, node, changeSummary } = fixture([row(5, 'completed'), row(6, 'completed')], { role: 'cashier' });
  let settled = false;
  changeSummary(values => values.map(value => {
    const total = value.order_id === uuid(5) ? 1500 : 700;
    const paid = settled ? total : total === 1500 ? 500 : 0;
    return { ...value, total_cents: total, paid_cents: paid, remaining_cents: total - paid,
      payment_status: settled ? 'paid' : paid ? 'partial' : 'unpaid', operation_count: paid ? 1 : 0 };
  }));
  assert.equal(await c.syncCloudOrders(), true);
  assert.match(node('frontTableList').innerHTML, /2 open orders - \$17\.00 due/);
  const invoice = node('invoicePanel').innerHTML;
  assert.ok(invoice.includes('Already paid</span><strong>$5.00'));
  assert.ok(invoice.includes('Amount due</span><strong>$17.00'));
  assert.ok(invoice.includes('Record payment of $17.00'));
  assert.match(c.cloudSyncSummary(), /2 open/);
  settled = true;
  assert.equal(await c.syncCloudOrders(), true);
  assert.match(c.cloudSyncSummary(), /0 open/);
  assert.match(node('frontTableList').innerHTML, /0 open orders/);
  c.staffUser.role = 'kitchen';
  assert.match(c.cloudSyncSummary(), /0 active/);
  c.state.orders[0].status = 'Preparing';
  assert.match(c.cloudSyncSummary(), /1 active/);
});

test('unpaid authoritative summary total is displayed consistently in invoice and Front Desk table', async () => {
  const { c, node, changeSummary } = fixture([row(1)], { role: 'cashier' });
  changeSummary(values => values.map(value => ({ ...value, total_cents: 1500, remaining_cents: 1500 })));
  assert.equal(await c.syncCloudOrders(), true);
  assert.equal(c.paymentAmountCents(c.state.orders[0]), 1500);
  assert.ok(node('invoicePanel').innerHTML.includes('<span>Total</span><strong>$15.00</strong>'));
  assert.match(node('frontTableList').innerHTML, /1 open order - \$15\.00/);
});
test('timed-out summary is evicted and next operational poll recovers without reload', async () => {
  const rows = [row(1)];
  const { c, node, setStallSummary, requests, deadlines } = fixture(rows, { role: 'cashier', timeoutMs: 20 });
  await c.syncCloudOrders();
  setStallSummary(true); rows[0].status = 'ready';
  const keepAlive = setTimeout(() => {}, 500);
  try {
    assert.equal(await c.syncCloudOrders(), false);
    assert.equal(c.state.orders[0].status, 'Ready');
    assert.equal(node('markPaid').disabled, true);
    assert.equal(c.paymentFinancialContext.summaryRequests.size, 0);
    assert.deepEqual(deadlines, [10000, 10000], 'both summary attempts must use actual timeout signals');
    setStallSummary(false);
    assert.equal(await c.syncCloudOrders(), true);
    assert.equal(node('markPaid').disabled, false);
    assert.equal(requests.filter(({url}) => url.pathname.endsWith('/get_authoritative_order_payment_summaries')).length, 3);
  } finally { clearTimeout(keepAlive); }
});

test('Kitchen misses polls during session renewal outage and reconciles the active snapshot once after reconnect', async () => {
  const rows = [row(1)];
  const f = fixture(rows);
  f.c.startCloudOrderSync();
  await new Promise(resolve => setImmediate(resolve));
  const { callback: poll, delay } = f.getPoll();
  assert.equal(delay, 3000, 'Kitchen uses its registered snapshot polling interval');
  assert.match(f.node('kitchenBoard').innerHTML, /Order #1/);
  const before = f.node('kitchenBoard').innerHTML;
  const originalReadCount = f.requests.length;
  f.expireSession();
  f.setRefreshMode('unavailable');
  rows[0].status = 'preparing';
  rows.push(row(2));
  assert.equal(await poll(), false);
  rows[0].status = 'ready';
  assert.equal(f.node('kitchenBoard').innerHTML, before, 'Keep the last complete board during a transient outage');
  assert.equal(f.syncStatuses.at(-1)[0], 'offline');
  assert.equal(f.c.cloudSyncBusy, false);
  assert.deepEqual(f.requests.slice(originalReadCount).map(({ url }) => url.pathname), ['/auth/v1/token', '/auth/v1/token']);
  assert.deepEqual(f.navigation, []);

  f.setRefreshMode('online');
  assert.equal(await poll(), true);
  assert.equal(f.c.state.orders.find(order => order.cloudId === uuid(1)).status, 'Ready');
  assert.match(f.node('kitchenBoard').innerHTML, /Order #2/);
  assert.deepEqual(f.orderAlerts, [[uuid(2)]]);
  assert.equal(f.syncStatuses.at(-1)[0], 'live');
  assert.ok(f.requests.slice(originalReadCount + 3).every(({ options }) => options.headers.Authorization === 'Bearer rotated-local-token'));
  assert.equal(await poll(), true);
  assert.deepEqual(f.orderAlerts, [[uuid(2)]], 'A full second snapshot must not alert the same order again');
});

test('Front Desk blocks payment while an expired session cannot renew, then uses the rotated session', async () => {
  const f = fixture([row(1)], { role: 'cashier' });
  assert.equal(await f.c.syncCloudOrders(), true);
  const before = f.requests.length;
  f.expireSession();
  f.setRefreshMode('unavailable');
  await f.c.markOrdersPaid(f.c.state.orders);
  assert.deepEqual(f.requests.slice(before).map(({ url }) => url.pathname), ['/auth/v1/token', '/auth/v1/token']);
  assert.equal(f.c.state.orders[0].status, 'New');
  assert.match(f.c.messages.at(-1), /could not be refreshed/);
  assert.deepEqual(f.navigation, []);

  f.setRefreshMode('online');
  await f.c.markOrdersPaid(f.c.state.orders);
  const writes = f.requests.filter(({ url }) => url.pathname.endsWith('/record_authoritative_payment'));
  assert.equal(writes.length, 1);
  assert.equal(writes[0].options.headers.Authorization, 'Bearer rotated-local-token');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.c.state.orders[0].confirmedPayment.paymentStatus, 'paid');
  assert.equal(f.c.state.orders[0].status, 'New', 'Payment must not advance the Kitchen lifecycle');
});

test('definitive staff session expiry clears the active operation and directs the cashier to sign in', async () => {
  const f = fixture([row(1)], { role: 'cashier' });
  f.c.startCloudOrderSync();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(f.getPoll());
  assert.equal(f.c.state.orders.length, 1);
  const before = f.requests.length;
  f.expireSession();
  f.setRefreshMode('expired');
  await f.c.markOrdersPaid(f.c.state.orders);
  assert.deepEqual(f.requests.slice(before).map(({ url }) => url.pathname), ['/auth/v1/token']);
  assert.equal(f.c.staffUser, null);
  assert.equal(f.c.paymentFinancialContext, null);
  assert.equal(f.c.state.orders.length, 0);
  assert.equal(f.getPoll(), undefined);
  assert.equal(f.authStorage.has('aveniq-owner-session'), false);
  assert.deepEqual(f.navigation, ['/login']);
});

test('a visibility return does not duplicate an in-flight Kitchen poll', { skip: baseline }, async () => {
  const rows = [row(1)];
  const f = fixture(rows);
  f.c.startCloudOrderSync();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.getPoll().delay, 3000);
  assert.equal(f.requests.length, 2, 'one nonempty operational page and one cursor terminator');
  f.setHidden(true);
  assert.equal(f.requests.length, 2, 'hiding the view does not trigger a new staff read');

  const release = f.holdNextOrderPage();
  const pending = f.getPoll().callback();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.requests.length, 3, 'a scheduled staff read is eligible while hidden');
  f.setHidden(false);
  assert.equal(await f.getPoll().callback(), false);
  assert.equal(f.requests.length, 3, 'both foreground catch-up and another tick coalesce behind the busy guard');

  rows[0].status = 'ready';
  release();
  assert.equal(await pending, true);
  assert.equal(f.requests.length, 4, 'only the original operation finishes pagination');
  assert.equal(f.c.state.orders[0].status, 'Ready');
  assert.equal(f.syncStatuses.at(-1)[0], 'live');
});

test('stopping staff polling discards a late response from the old order context', { skip: baseline }, async () => {
  const rows = [row(1)];
  const f = fixture(rows);
  f.c.startCloudOrderSync();
  await new Promise(resolve => setImmediate(resolve));
  const release = f.holdNextOrderPage();
  const pending = f.getPoll().callback();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.c.cloudSyncBusy, true);
  f.c.stopCloudOrderSync();
  rows.push(row(2));
  release();
  assert.equal(await pending, false);
  assert.equal(f.getPoll(), undefined);
  assert.equal(f.c.state.orders.length, 0, 'a response from the stopped context cannot repopulate orders');
  assert.deepEqual(f.orderAlerts, []);
  assert.equal(f.syncStatuses.at(-1)[0], 'offline');
});

test('stopping and immediately restarting Kitchen polling fences the old response from the new poll', { skip: baseline }, async () => {
  const rows = [row(1)];
  const f = fixture(rows);
  f.c.startCloudOrderSync();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.c.state.orders.length, 1);

  const releaseOld = f.holdNextOrderPage();
  const oldPoll = f.getPoll().callback();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.c.cloudSyncBusy, true);

  f.c.stopCloudOrderSync();
  assert.equal(f.c.state.orders.length, 0);
  rows[0].status = 'ready';
  rows.push(row(2));
  const releaseFresh = f.holdNextOrderPage();
  f.c.startCloudOrderSync();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(f.getPoll(), 'restart registers a new Kitchen poll');
  assert.equal(f.c.cloudSyncBusy, true, 'fresh poll has acquired the guard');
  const boardBeforeOld = f.node('kitchenBoard').innerHTML;

  releaseOld();
  assert.equal(await oldPoll, false);
  assert.equal(f.c.state.orders.length, 0, 'old response cannot restore its stale snapshot');
  assert.equal(f.node('kitchenBoard').innerHTML, boardBeforeOld);
  assert.deepEqual(f.orderAlerts, [], 'old response cannot alert for the new order');
  assert.equal(f.c.cloudSyncBusy, true, 'old completion cannot release the fresh poll guard');
  const requestsWhileFreshPending = f.requests.length;
  assert.equal(await f.getPoll().callback(), false);
  assert.equal(f.requests.length, requestsWhileFreshPending, 'another tick cannot start a third poll');

  rows[0].status = 'preparing';
  rows.push(row(3));
  releaseFresh();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.c.cloudSyncBusy, false);
  assert.equal(f.c.state.orders.length, 3, 'fresh poll publishes the current snapshot');
  assert.equal(f.c.state.orders.find(order => order.cloudId === uuid(1)).status, 'Preparing');
  assert.match(f.node('kitchenBoard').innerHTML, /Order #3<\/p>/);
  assert.deepEqual(f.orderAlerts, []);
});

test('Kitchen devices independently catch up missed state without replaying old notifications', { skip: baseline }, async () => {
  const rows = [row(1)];
  const first = fixture(rows), second = fixture(rows);
  for (const device of [first, second]) device.c.startCloudOrderSync();
  await new Promise(resolve => setImmediate(resolve));
  second.setHidden(true);
  rows[0].status = 'ready';
  rows.push(row(2));
  assert.equal(await first.getPoll().callback(), true);
  assert.deepEqual(first.orderAlerts, [[uuid(2)]]);
  assert.equal(second.c.state.orders.length, 1);
  second.setHidden(false);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(second.c.state.orders.length, 2);
  assert.equal(second.c.state.orders.find(order => order.cloudId === uuid(1)).status, 'Ready');
  assert.deepEqual(second.orderAlerts, [], 'foreground reconciliation reflects the snapshot without replaying an alert');
  assert.equal(await second.getPoll().callback(), true);
  assert.deepEqual(second.orderAlerts, [], 'the later timer does not alert the reconciled order again');
});

test('customer skips hidden reads and resumes token-bound reconciliation on visibility return', { skip: baseline }, async () => {
  const rows = [row(1)];
  const f = fixture(rows, { publicOrder: true });
  const tracked = { id: 'tracked-order', cloudId: uuid(1), tableId: table, status: 'New',
    customerTracked: true, createdAt: new Date().toISOString(), customerAmountsPending: true };
  f.c.state.orders = [tracked];
  f.setHidden(true);
  f.c.startCustomerOrderStatusSync();
  assert.equal(f.getPoll().delay, 5000);
  await f.getPoll().callback();
  assert.equal(f.requests.length, 0, 'startup and timer skip customer network reads while hidden');
  rows[0].status = 'completed';
  f.setHidden(false);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.requests.length, 1);
  assert.equal(tracked.status, 'Served');
  assert.equal(tracked.total, 12);
  assert.equal(tracked.customerAmountsPending, false);
  await f.getPoll().callback();
  assert.equal(f.requests.length, 1, 'terminal order with verified amount needs no recurring read');
});
