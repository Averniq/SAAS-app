import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import vm from 'node:vm';
import test from 'node:test';

const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const clone = value => JSON.parse(JSON.stringify(value));
function source(name) {
  const start = app.search(new RegExp(`^(?:async )?function ${name}\\(`, 'm'));
  assert.ok(start >= 0, name);
  return app.slice(start, app.indexOf('\n}', start) + 2);
}
function fixture(storage = new Map()) {
  const nodes = new Map();
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, { value: '', textContent: '', innerHTML: '', disabled: false,
      classList: { add() {}, remove() {} }, addEventListener() {}, querySelectorAll: () => [] });
    return nodes.get(id);
  };
  node('orderNote').value = 'Original note';
  const item = { id: 'ramen', cloudId: 'menu-a', name: 'Ramen', price: 10 };
  const c = vm.createContext({
    crypto: webcrypto, APP_ROUTE: { area: 'order' }, lockedTableToken: 'fake-table-token',
    PUBLIC_ORDER_DRAFT_STORAGE_PREFIX: 'aveniq-public-order:',
    publicOrderIdempotencyKey: '', publicOrderDraftRestored: false, publicOrderSubmissionInProgress: false,
    selectedTableId: 'table-a', lastConfirmedOrderId: '',
    state: { cart: [{ id: 'line-a', itemId: 'ramen', quantity: 2, options: [] }], orders: [] },
    document: { getElementById: node },
    sessionStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    restaurant: () => ({ isOpen: true, cloudId: 'tenant-a', taxRate: 10 }),
    allTables: () => [{ id: 'table-a', cloudId: 'cloud-table-a' }], itemById: () => item,
    optionExtraTotal: () => 0, optionSignature: id => id, escapeHtml: String, money: String, optionSummary: () => '',
    cartSubtotal: () => 20, cartTotal: () => 20, cartTax: () => 1.82, subtotalBeforeTax: () => 18.18,
    nowLabel: () => 'now', closeReviewOrder() {}, applyLockedTableSelection: () => true,
    loadCloudDataIntoApp: async () => true, renderCart() {}, renderCustomerOrderStatus() {}, syncCustomerOrderStatuses() {},
    renderMobileCustomerControls() {}, renderOrderConfirmation() {},
    showOrderSuccessModal() {}, showOrderToast: message => c.messages.push(message), messages: [],
    console: { error() {} }, window: { TableOrderCloud: {} }
  });
  const names = ['isCanonicalPublicOrderRoute', 'publicOrderDraftStorageKey', 'publicOrderTrackingStorageKey',
    'currentDiningOrders', 'persistPublicOrderTracking', 'restorePublicOrderTracking', 'createPublicOrderIdempotencyKey',
    'isValidPublicOrderIdempotencyKey', 'publicOrderDraftNote', 'persistPublicOrderDraft', 'restorePublicOrderDraft',
    'clearPublicOrderDraft', 'reconcileCustomerOrder', 'normalizeCart', 'cartEntries', 'addToCart', 'submitOrder'];
  vm.runInContext(names.map(source).join('\n'), c);
  c.saveState = () => c.persistPublicOrderDraft();
  if (!storage.has(c.publicOrderDraftStorageKey())) {
    c.restorePublicOrderDraft();
    c.persistPublicOrderDraft();
  }
  return { c, storage, node, item };
}
function lostResponseServer(c) {
  const ledger = new Map(); const requests = []; let online = false;
  c.window.TableOrderCloud.submitOrder = async order => {
    requests.push(clone(order));
    const previous = ledger.get(order.idempotencyKey);
    if (previous) assert.deepEqual(clone(order.items), previous.payload.items, 'replay must retain items');
    if (previous) assert.equal(order.note, previous.payload.note, 'replay must retain note');
    if (!previous) ledger.set(order.idempotencyKey, { payload: clone(order), result: { id: 'order-a', number: 7 } });
    if (!online) throw new Error('response lost after commit');
    return ledger.get(order.idempotencyKey).result;
  };
  return { ledger, requests, reconnect: () => { online = true; } };
}

function useCatalogueStartup(c) {
  Object.assign(c, {
    defaultRestaurant: { taxRate: 10 }, isAuthenticatedDashboardRoute: () => false,
    optionConfigForTemplate: () => [], render() {}, setDatabaseStatus() {},
    localStorage: new Proxy({}, { get() { throw new Error('Public QR must not access staff storage'); } }),
  });
  c.window.TableOrderCloud.loadRestaurantData = async () => ({
    restaurant: { id: 'tenant-a', slug: 'fixture', name: 'Fixture', is_open: true, tax_rate: 10 },
    tables: [{ id: 'cloud-table-a', local_id: 'table-a', name: 'Table A' }],
    menuItems: [{ id: 'menu-a', local_id: 'ramen', name: 'Ramen', price: 10 }],
  });
  vm.runInContext([source('saveState'), source('loadCloudDataIntoApp')].join('\n'), c);
}

for (const unavailable of ['draft', 'tracking']) {
  test('temporary unreadable '+unavailable+' at catalogue startup preserves the original order across saves and retries', async () => {
    const first = fixture();
    const server = lostResponseServer(first.c);
    await first.c.submitOrder();
    const draftKey = first.c.publicOrderDraftStorageKey();
    const original = first.storage.get(draftKey);
    const { c } = fixture(first.storage);
    c.state.cart = [];
    useCatalogueStartup(c);
    c.window.TableOrderCloud.submitOrder = first.c.window.TableOrderCloud.submitOrder;
    const get = c.sessionStorage.getItem;
    const blockedKey = unavailable === 'draft' ? draftKey : c.publicOrderTrackingStorageKey();
    c.sessionStorage.getItem = key => {
      if (key === blockedKey) throw new Error('Synthetic storage read denial');
      return get(key);
    };
    assert.equal(await c.loadCloudDataIntoApp({ silent: true }), false, 'Startup must report an unavailable saved order');
    c.saveState(); // May be called while the catalogue is loading.
    c.addToCart('ramen');
    await c.submitOrder();
    assert.equal(first.storage.get(draftKey), original, 'Failed hydration does not overwrite or remove the saved request');
    assert.equal(server.requests.length, 1, 'No unverified replacement is sent');
    assert.match(c.messages.join(' '), /storage|saved order/i);
    c.sessionStorage.getItem = get;
    server.reconnect();
    assert.equal(await c.loadCloudDataIntoApp({ silent: true }), true);
    assert.equal(c.state.publicOrderPendingSubmission.idempotencyKey, server.requests[0].idempotencyKey);
    await c.submitOrder();
    assert.deepEqual(server.requests[1], server.requests[0]);
    assert.equal(server.ledger.size, 1);
    assert.equal(first.storage.has(draftKey), false);
  });
}

test('malformed tracking does not cancel a valid pending order; a truncated draft blocks replacement', async () => {
  const first = fixture();
  const server = lostResponseServer(first.c);
  await first.c.submitOrder();
  first.storage.set(first.c.publicOrderTrackingStorageKey(), '{');
  const reloaded = fixture(first.storage);
  reloaded.c.state.cart = [];
  useCatalogueStartup(reloaded.c);
  assert.equal(await reloaded.c.loadCloudDataIntoApp({ silent: true }), true);
  assert.equal(reloaded.c.state.publicOrderPendingSubmission.idempotencyKey, server.requests[0].idempotencyKey);
  const key = first.c.publicOrderDraftStorageKey();
  const original = first.storage.get(key);
  const truncated = original.slice(0, original.length - 1);
  first.storage.set(key, truncated);
  const damaged = fixture(first.storage);
  damaged.c.state.cart = [];
  useCatalogueStartup(damaged.c);
  damaged.c.window.TableOrderCloud.submitOrder = first.c.window.TableOrderCloud.submitOrder;
  assert.equal(await damaged.c.loadCloudDataIntoApp({ silent: true }), false);
  damaged.c.addToCart('ramen');
  damaged.c.saveState();
  await damaged.c.submitOrder();
  assert.equal(first.storage.get(key), truncated);
  assert.equal(damaged.c.state.cart.length, 0);
  assert.equal(damaged.c.state.publicOrderPendingSubmission, undefined);
  assert.match(damaged.c.messages.join(' '), /staff/);
  assert.equal(server.requests.length, 1);
  first.storage.set(key, original);
  server.reconnect();
  assert.equal(await damaged.c.loadCloudDataIntoApp({ silent: true }), true);
  await damaged.c.submitOrder();
  assert.equal(server.ledger.size, 1);
  assert.deepEqual(server.requests[1], server.requests[0]);
});

test('a damaged pending request cannot become an editable replacement order', async () => {
  const first = fixture();
  const server = lostResponseServer(first.c);
  await first.c.submitOrder();
  const key = first.c.publicOrderDraftStorageKey();
  const saved = JSON.parse(first.storage.get(key));
  saved.idempotencyKey = 'corrupted';
  const damaged = JSON.stringify(saved);
  first.storage.set(key, damaged);
  const { c } = fixture(first.storage);
  c.state.cart = [];
  useCatalogueStartup(c);
  c.window.TableOrderCloud.submitOrder = first.c.window.TableOrderCloud.submitOrder;
  assert.equal(await c.loadCloudDataIntoApp({ silent: true }), false);
  c.addToCart('ramen');
  c.saveState();
  await c.submitOrder();
  assert.equal(first.storage.get(key), damaged);
  assert.equal(server.requests.length, 1);
  assert.match(c.messages.join(' '), /staff/);
});

test('lost response persists immutable payload before dispatch and retries the same UUID', async () => {
  const { c, storage } = fixture(); const server = lostResponseServer(c);
  await c.submitOrder();
  const saved = JSON.parse(storage.get(c.publicOrderDraftStorageKey()));
  assert.deepEqual(saved.pendingSubmission.items, server.requests[0].items);
  assert.equal(saved.pendingSubmission.idempotencyKey, server.requests[0].idempotencyKey);
  assert.equal(c.state.orders.length, 0);
  server.reconnect(); await c.submitOrder(); await c.submitOrder();
  assert.equal(server.ledger.size, 1); assert.equal(server.requests.length, 2);
  assert.equal(c.state.orders.length, 1); assert.equal(c.state.publicOrderPendingSubmission, undefined);
});

test('truncated HTTP acknowledgement survives reload and a later poll catches up after interrupted status reads', { timeout: 10_000 }, async t => {
  const submissions = [];
  const statusReads = [];
  const orders = new Map();
  const snapshot = {
    id: 'order-a', order_number: 7, status: 'new',
    items: [{ menu_item_id: 'menu-a', name: 'Ramen', unit_price: 12.50, base_price: 12.50, quantity: 2 }]
  };
  function sendJson(response, object, truncate) {
    const json = JSON.stringify(object);
    response.writeHead(200, {
      'content-type': 'application/json', 'content-length': Buffer.byteLength(json), connection: 'close'
    });
    response.end(truncate ? json.slice(0, 8) : json);
  }
  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (request.url === '/rest/v1/rpc/submit_public_qr_order') {
      submissions.push(payload);
      if (!orders.has(payload.p_idempotency_key)) orders.set(payload.p_idempotency_key, snapshot);
      const recorded = orders.get(payload.p_idempotency_key);
      sendJson(response, { id: recorded.id, order_number: recorded.order_number }, submissions.length === 1);
    } else if (request.url === '/rest/v1/rpc/get_public_qr_receipt') {
      statusReads.push(payload);
      sendJson(response, snapshot, statusReads.length <= 2);
    } else {
      response.writeHead(404).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  const adapter = readFileSync(new URL('../supabase-client.js', import.meta.url), 'utf8');
  function connect(c) {
    Object.assign(c, { fetch, URLSearchParams, URL, AbortController, setTimeout, clearTimeout });
    Object.assign(c.window, {
      TABLEORDER_SUPABASE: { url: `http://127.0.0.1:${server.address().port}`, publishableKey: 'synthetic' },
      location: { pathname: '/order/fake-table-token', search: '' }, addEventListener() {}
    });
    vm.runInContext(adapter, c);
  }

  const first = fixture();
  connect(first.c);
  await first.c.submitOrder();
  assert.equal(submissions.length, 1);
  assert.equal(orders.size, 1);
  assert.equal(first.c.state.orders.length, 0);
  assert.equal(first.c.state.cart.length, 1);
  assert.equal(first.c.state.publicOrderPendingSubmission.idempotencyKey, submissions[0].p_idempotency_key);

  const { c } = fixture(first.storage);
  connect(c);
  c.restorePublicOrderDraft();
  await c.submitOrder();
  assert.equal(submissions.length, 2);
  assert.deepEqual(submissions[1], submissions[0]);
  assert.equal(orders.size, 1);
  assert.equal(statusReads.length, 1);
  assert.equal(c.state.orders.length, 1);
  const [order] = c.state.orders;
  assert.equal(order.cloudId, snapshot.id);
  assert.equal(order.customerAmountsPending, true);
  assert.equal(c.state.cart.length, 0);
  assert.equal(c.state.publicOrderPendingSubmission, undefined);

  Object.assign(c, { customerStatusBusy: false, customerStatusError: '', activeView: 'customer', staffUser: null, qrSessionGeneration: 1 });
  vm.runInContext(['trackedCustomerOrders', 'currentTable', 'syncCustomerOrderStatuses'].map(source).join('\n'), c);
  snapshot.status = 'preparing';
  await c.syncCustomerOrderStatuses();
  assert.equal(c.customerStatusBusy, false);
  assert.ok(order.customerStatusError);
  assert.equal(order.status, 'New');
  assert.equal(order.customerAmountsPending, true);

  snapshot.status = 'ready';
  await c.syncCustomerOrderStatuses();
  assert.equal(order.status, 'Ready');
  assert.equal(order.total, 25);
  assert.equal(order.customerAmountsPending, false);
  assert.equal(order.customerStatusError, '');
  assert.equal(c.customerStatusError, '');
  assert.equal(statusReads.length, 3);
  assert.ok(statusReads.every(read => read.p_request_key === order.idempotencyKey && read.p_order_id === order.cloudId && read.p_token === c.lockedTableToken));
  assert.equal(submissions.length, 2, 'polling must never replay a mutation');
});

test('unresolved cart cannot add items or clear the attempt', async () => {
  const { c } = fixture(); lostResponseServer(c); await c.submitOrder();
  const original = clone(c.state.cart); const key = c.publicOrderIdempotencyKey;
  c.addToCart('ramen');
  assert.deepEqual(clone(c.state.cart), original);
  const handler = app.match(/document\.getElementById\("clearCart"\)\.addEventListener\("click", (\(\) => \{[\s\S]*?\n  \})\);/);
  vm.runInContext(`(${handler[1]})()`, c);
  assert.deepEqual(clone(c.state.cart), original); assert.equal(c.publicOrderIdempotencyKey, key);
});

test('quantity handlers refuse edits and pending note is read-only', async () => {
  const { c, node } = fixture(); lostResponseServer(c); await c.submitOrder();
  const buttons = ['inc', 'dec'].map(action => ({ dataset: { [action]: 'line-a' }, addEventListener(_event, fn) { this.click = fn; } }));
  node('cartList').querySelectorAll = selector => selector === '[data-inc]' ? [buttons[0]] : [buttons[1]];
  vm.runInContext(source('renderCart'), c); c.renderCart();
  assert.equal(node('orderNote').readOnly, true); assert.equal(node('clearCart').disabled, true);
  for (const button of buttons) { button.click(); assert.equal(c.state.cart[0].quantity, 2); }
  assert.match(node('submitOrder').textContent, /retry|confirm/i);
});

test('reload and catalogue changes preserve exact submission and recover after reconnect', async () => {
  const first = fixture(); const server = lostResponseServer(first.c); await first.c.submitOrder();
  const restored = fixture(first.storage); restored.c.restorePublicOrderDraft();
  restored.item.price = 99;
  restored.node('orderNote').value = 'Changed outside the readonly control';
  restored.c.window.TableOrderCloud.submitOrder = async order => {
    assert.deepEqual(clone(order.items), server.requests[0].items);
    assert.equal(order.note, 'Original note'); assert.equal(order.idempotencyKey, server.requests[0].idempotencyKey);
    return { id: 'order-a', number: 7 };
  };
  await restored.c.submitOrder();
  assert.equal(restored.c.state.orders.length, 1); assert.equal(restored.c.state.cart.length, 0);
});

test('compatible earlier draft reader replays a committed order after its acknowledgement is lost', async () => {
  const first = fixture();
  const server = lostResponseServer(first.c);
  await first.c.submitOrder();
  assert.equal(server.ledger.size, 1, 'the synthetic server committed before losing the acknowledgement');
  assert.equal(first.c.state.orders.length, 0);

  const draftKey = first.c.publicOrderDraftStorageKey();
  const captured = JSON.parse(first.storage.get(draftKey));
  const original = clone(server.requests[0]);
  assert.equal(captured.idempotencyKey, original.idempotencyKey);
  assert.deepEqual(captured.pendingSubmission.items, original.items);
  assert.equal(captured.pendingSubmission.note, original.note);

  // Model an earlier compatible reader and writer at the storage boundary. The
  // fixture supplies the current on-disk shape; this projection names only the
  // fields that reader carries through, including the immutable request.
  const earlierReaderRoundTrip = ({ version, cart, note, idempotencyKey, selectedTableId, tableId, pendingSubmission }) =>
    JSON.stringify({ version, cart, note, idempotencyKey, selectedTableId, tableId, pendingSubmission });
  const earlierDraft = earlierReaderRoundTrip(captured);
  first.storage.set(draftKey, earlierDraft);

  const restored = fixture(first.storage);
  restored.c.restorePublicOrderDraft();
  assert.equal(restored.c.state.publicOrderPendingSubmission.idempotencyKey, original.idempotencyKey);
  assert.deepEqual(clone(restored.c.state.publicOrderPendingSubmission.items), original.items);
  assert.equal(restored.c.state.publicOrderPendingSubmission.note, original.note);
  restored.c.window.TableOrderCloud.submitOrder = first.c.window.TableOrderCloud.submitOrder;
  server.reconnect();
  await restored.c.submitOrder();

  assert.equal(server.requests.length, 2);
  assert.deepEqual(server.requests[1], original, 'the retry must use the exact original key and payload');
  assert.equal(server.ledger.size, 1, 'the retry must represent one logical order');
  assert.equal(restored.c.state.orders.length, 1);
  assert.equal(restored.c.state.orders[0].cloudId, 'order-a');
  assert.equal(JSON.parse(first.storage.get(restored.c.publicOrderTrackingStorageKey())).length, 1);
  assert.equal(first.storage.has(draftKey), false);
  assert.equal(restored.c.state.publicOrderPendingSubmission, undefined);
  assert.equal(restored.c.state.cart.length, 0);
});

test('storage failure prevents network dispatch', async () => {
  const { c } = fixture(); let requests = 0;
  c.sessionStorage.setItem = () => { throw new Error('quota'); };
  c.window.TableOrderCloud.submitOrder = async () => { requests++; return { id: 'order-a' }; };
  await c.submitOrder();
  assert.equal(requests, 0); assert.equal(c.state.orders.length, 0);
  assert.equal(c.publicOrderSubmissionInProgress, false);
});

test('tracking write failure after acknowledgement preserves the original draft through reload', async () => {
  const first = fixture();
  const trackingKey = first.c.publicOrderTrackingStorageKey();
  const save = first.c.sessionStorage.setItem;
  first.c.sessionStorage.setItem = (key, value) => {
    if (key === trackingKey) throw new Error('Synthetic quota exceeded');
    save(key, value);
  };
  const server = lostResponseServer(first.c);
  server.reconnect();
  await first.c.submitOrder();
  assert.equal(server.ledger.size, 1);
  assert.equal(first.c.state.cart.length, 1, 'the durable retry must survive an acknowledged order');
  assert.equal(first.c.publicOrderSubmissionInProgress, false);
  assert.equal(first.c.state.publicOrderPendingSubmission.idempotencyKey, server.requests[0].idempotencyKey);
  assert.match(first.c.messages.at(-1), /order was received.*tracking/i);

  const { c } = fixture(first.storage);
  c.restorePublicOrderDraft();
  c.window.TableOrderCloud.submitOrder = first.c.window.TableOrderCloud.submitOrder;
  await c.submitOrder();
  assert.equal(server.requests.length, 2);
  assert.deepEqual(server.requests[1], server.requests[0]);
  assert.equal(server.ledger.size, 1);
  assert.equal(c.state.cart.length, 0);
  assert.equal(c.state.orders.length, 1);
  assert.equal(JSON.parse(first.storage.get(trackingKey))[0].cloudId, 'order-a');
  assert.equal(first.storage.has(c.publicOrderDraftStorageKey()), false);
});

test('interruption after tracking persistence and before draft cleanup leaves one tracked order on replay', async () => {
  const first = fixture();
  let interruptedStorage;
  const save = first.c.sessionStorage.setItem;
  const trackingKey = first.c.publicOrderTrackingStorageKey();
  const draftKey = first.c.publicOrderDraftStorageKey();
  first.c.sessionStorage.setItem = (key, value) => {
    save(key, value);
    if (key === trackingKey) interruptedStorage = new Map(first.storage);
  };
  const server = lostResponseServer(first.c);
  server.reconnect();
  await first.c.submitOrder();
  assert.ok(interruptedStorage.has(draftKey));
  const { c } = fixture(interruptedStorage);
  c.restorePublicOrderDraft();
  assert.equal(c.state.orders.length, 1);
  c.window.TableOrderCloud.submitOrder = first.c.window.TableOrderCloud.submitOrder;
  await c.submitOrder();
  assert.equal(server.ledger.size, 1);
  assert.equal(c.state.orders.length, 1);
  assert.equal(JSON.parse(interruptedStorage.get(trackingKey)).length, 1);
  assert.equal(interruptedStorage.has(draftKey), false);
});

test('duplicate click while submission is unresolved dispatches once', async () => {
  const { c } = fixture(); let release; let requests = 0;
  c.window.TableOrderCloud.submitOrder = () => { requests++; return new Promise(resolve => { release = resolve; }); };
  const first = c.submitOrder(); await c.submitOrder();
  assert.equal(requests, 1); release({ id: 'order-a', number: 7 }); await first;
  assert.equal(c.state.orders.length, 1);
});

test('overlapping retries after a truncated acknowledgement and reload keep one logical order', async () => {
  const first = fixture();
  const requests = []; const orders = new Map();
  let releaseRetry;
  const submit = order => {
    requests.push(clone(order));
    if (!orders.has(order.idempotencyKey)) orders.set(order.idempotencyKey, { id: 'order-a', number: 7 });
    if (requests.length === 1) return Promise.resolve().then(() => JSON.parse('{"id":"order-a"'));
    assert.equal(requests.length, 2, 'overlapping retry actions must not dispatch a third request');
    return new Promise(resolve => { releaseRetry = () => resolve(orders.get(order.idempotencyKey)); });
  };
  first.c.window.TableOrderCloud.submitOrder = submit;
  await first.c.submitOrder();

  const original = requests[0];
  const saved = JSON.parse(first.storage.get(first.c.publicOrderDraftStorageKey()));
  assert.equal(original.idempotencyKey, saved.pendingSubmission.idempotencyKey);
  assert.deepEqual(original.items, saved.pendingSubmission.items);
  assert.equal(original.note, saved.pendingSubmission.note);
  assert.equal(orders.size, 1, 'the server committed the request before its acknowledgement was truncated');
  assert.equal(first.c.state.orders.length, 0);

  const { c } = fixture(first.storage);
  c.restorePublicOrderDraft();
  assert.equal(c.state.publicOrderPendingSubmission.idempotencyKey, original.idempotencyKey);
  c.window.TableOrderCloud.submitOrder = submit;
  const retry = c.submitOrder();
  await c.submitOrder();
  assert.equal(requests.length, 2, 'only one retry may be in flight');
  assert.deepEqual(requests[1], original, 'the retry keeps the original UUID and payload');
  assert.equal(c.publicOrderSubmissionInProgress, true);

  releaseRetry();
  await retry;
  assert.equal(orders.size, 1, 'both attempts resolve to one server order');
  assert.equal(c.state.orders.length, 1, 'reconciliation tracks the order once');
  assert.equal(c.state.orders[0].cloudId, 'order-a');
  assert.equal(JSON.parse(first.storage.get(c.publicOrderTrackingStorageKey())).length, 1);
  assert.equal(first.storage.has(c.publicOrderDraftStorageKey()), false);
  assert.equal(c.state.publicOrderPendingSubmission, undefined);
  assert.equal(c.state.cart.length, 0);
});

test('definitive post-idempotency validation denial unlocks the cart with a fresh UUID', async () => {
  for (const message of ['INVALID_ORDER_ITEM', 'INVALID_ORDER_OPTIONS', 'PUBLIC_ORDERING_UNAVAILABLE']) {
    const { c } = fixture(); const originalKey = c.publicOrderIdempotencyKey;
    c.window.TableOrderCloud.submitOrder = async () => { throw Object.assign(new Error(message), { status: 400, code: 'P0001' }); };
    await c.submitOrder();
    assert.equal(c.state.publicOrderPendingSubmission, undefined, message);
    assert.notEqual(c.publicOrderIdempotencyKey, originalKey);
    c.addToCart('ramen'); assert.equal(c.state.cart[0].quantity, 3);
  }
});

test('revocation, reused keys and validation-looking network errors retain the unresolved request', async () => {
  for (const error of [new Error('INVALID_ORDER_ITEM'), Object.assign(new Error('PUBLIC_TOKEN_NOT_FOUND'), { status: 400, code: 'P0001' }),
    Object.assign(new Error('IDEMPOTENCY_KEY_REUSED'), { status: 400, code: 'P0001' })]) {
    const { c } = fixture(); const originalKey = c.publicOrderIdempotencyKey;
    c.window.TableOrderCloud.submitOrder = async () => { throw error; };
    await c.submitOrder();
    assert.ok(c.state.publicOrderPendingSubmission); assert.equal(c.publicOrderIdempotencyKey, originalKey);
  }
});

test('50-line cart submits and replays its original UUID after a lost response and reload', async () => {
  const first = fixture();
  first.c.state.cart = Array.from({ length: 50 }, (_, i) => ({ id: `line-${i}`, itemId: `item-${i}`, quantity: 1, options: [] }));
  const server = lostResponseServer(first.c); const key = first.c.publicOrderIdempotencyKey;
  await first.c.submitOrder();
  assert.equal(server.requests[0].items.length, 50);
  const restored = fixture(first.storage); restored.c.restorePublicOrderDraft();
  restored.c.window.TableOrderCloud.submitOrder = first.c.window.TableOrderCloud.submitOrder;
  server.reconnect(); await restored.c.submitOrder();
  assert.equal(server.ledger.size, 1); assert.equal(server.requests.length, 2);
  assert.equal(server.requests[1].idempotencyKey, key);
  assert.equal(restored.c.state.orders.length, 1);
});

test('51-line cart is rejected before persistence/dispatch and stays editable with its original UUID', async () => {
  const { c, storage } = fixture(); let requests = 0;
  c.state.cart = Array.from({ length: 51 }, (_, i) => ({ id: `line-${i}`, itemId: `item-${i}`, quantity: 1, options: [] }));
  const key = c.publicOrderIdempotencyKey;
  c.window.TableOrderCloud.submitOrder = async () => { requests++; throw Object.assign(new Error('INVALID_ORDER_REQUEST'), { status: 400, code: 'P0001' }); };
  await c.submitOrder();
  assert.equal(requests, 0); assert.equal(c.state.publicOrderPendingSubmission, undefined);
  assert.equal(c.publicOrderIdempotencyKey, key);
  assert.match(c.messages.at(-1), /50.*line/i);
  c.addToCart('ramen'); assert.equal(c.state.cart.length, 52);
  assert.equal(JSON.parse(storage.get(c.publicOrderDraftStorageKey())).pendingSubmission, undefined);
});

test('legacy oversized pending request unlocks without dispatch or changing its UUID', async () => {
  const { c } = fixture(); let requests = 0;
  c.state.cart = Array.from({ length: 51 }, (_, i) => ({ id: `line-${i}`, itemId: `item-${i}`, quantity: 1, options: [] }));
  const key = c.publicOrderIdempotencyKey;
  c.state.publicOrderPendingSubmission = { idempotencyKey: key, items: c.state.cart.map(line => ({ itemId: line.itemId, quantity: 1, price: 10, basePrice: 10, options: [] })) };
  c.window.TableOrderCloud.submitOrder = async () => { requests++; throw new Error('must not dispatch'); };
  await c.submitOrder();
  assert.equal(requests, 0); assert.equal(c.state.publicOrderPendingSubmission, undefined);
  assert.equal(c.publicOrderIdempotencyKey, key);
});

test('oversized-cart validation does not depend on writable browser storage', async () => {
  const { c } = fixture(); let requests = 0;
  c.state.cart = Array.from({ length: 51 }, (_, i) => ({ id: `line-${i}`, itemId: `item-${i}`, quantity: 1, options: [] }));
  c.sessionStorage.setItem = () => { throw new Error('quota'); };
  c.window.TableOrderCloud.submitOrder = async () => { requests++; };
  await c.submitOrder();
  assert.equal(requests, 0); assert.match(c.messages.at(-1), /50.*line/i);
  assert.equal(c.state.publicOrderPendingSubmission, undefined);
});

// Accepted snapshot must replace the cart quote before any success presentation.
test('QR-C01 submit hydrates accepted line prices, options and zero totals before confirmation', async () => {
  for (const price of [15, 0]) {
    const {c}=fixture();
    c.window.TableOrderCloud.submitOrder=async()=>({id:'order-a',number:7,snapshot:{id:'order-a',items:[{menu_item_id:'menu-a',name:'Accepted ramen',unit_price:price,base_price:price,quantity:2,options:[{groupId:'size',choiceId:'large',price:2}]}]}});
    let displayed;
    c.showOrderSuccessModal=order=>{displayed=clone(order)};
    await c.submitOrder();
    assert.equal(displayed.total,price*2);
    assert.equal(displayed.items[0].price,price);
    assert.equal(displayed.items[0].name,'Accepted ramen');
    assert.equal(displayed.items[0].options[0].choiceId,'large');
    assert.equal(displayed.customerAmountsPending,false);
    assert.equal(c.state.cart.length,0);
  }
});
test('QR-C01 acknowledged submit without snapshot hides quote while preserving tracking',async()=>{
  const {c}=fixture(); c.window.TableOrderCloud.submitOrder=async()=>({id:'order-a',number:7,snapshot:null});
  await c.submitOrder();
  assert.equal(c.state.orders[0].customerAmountsPending,true);
  assert.equal(c.state.orders[0].cloudStatus,'synced');
  assert.equal(c.state.publicOrderPendingSubmission,undefined);
});

for (const area of ['app', 'restaurant', 'legacy-order', 'dashboard', 'kitchen', 'frontdesk', 'order']) {
  test(`P0 tokenless ${area} checkout preserves cart and never creates or confirms an order`, async () => {
    const { c, node } = fixture();
    c.APP_ROUTE = { area }; c.lockedTableToken = '';
    const cart = clone(c.state.cart); let requests = 0, confirmations = 0;
    c.window.TableOrderCloud.submitOrder = async () => { requests++; throw Error('token required'); };
    c.showOrderSuccessModal = () => { confirmations++; };
    await c.submitOrder();
    assert.deepEqual(clone(c.state.cart), cart);
    assert.equal(node('orderNote').value, 'Original note');
    assert.equal(c.state.orders.length, 0); assert.equal(requests, 0); assert.equal(confirmations, 0);
    assert.match(c.messages.at(-1), /QR.*staff|staff.*QR/i);
  });
}

test('P0 query/table token cannot authorize dashboard Customer checkout for staff', async () => {
  const { c } = fixture(); c.APP_ROUTE = { area: 'dashboard' }; c.staffUser = { role: 'owner' };
  let requests = 0;
  c.window.TableOrderCloud.submitOrder = async () => { requests++; return { id: 'order-a' }; };
  await c.submitOrder();
  assert.equal(requests, 0); assert.equal(c.state.orders.length, 0); assert.equal(c.state.cart.length, 1);
});

test('P0 tokenless review gives QR recovery instructions without opening confirmation', () => {
  const { c } = fixture(); c.APP_ROUTE = { area: 'app' }; c.lockedTableToken = '';
  let reviews = 0; c.renderReviewOrder = () => { reviews++; };
  vm.runInContext(source('openReviewOrder'), c); c.openReviewOrder();
  assert.equal(reviews, 0); assert.match(c.messages.at(-1), /QR.*staff|staff.*QR/i);
});

for (const reason of ['invalid token', 'expired token', 'revoked token', 'network', 'API', 'key reuse']) {
  test(`P0 ${reason} preserves cart, note and UUID without false confirmation`, async () => {
    const { c, node } = fixture(); const cart = clone(c.state.cart); const key = c.publicOrderIdempotencyKey;
    const message = reason.includes('token') ? 'PUBLIC_TOKEN_NOT_FOUND' : reason === 'key reuse' ? 'IDEMPOTENCY_KEY_REUSED' : reason;
    c.window.TableOrderCloud.submitOrder = async () => { throw Object.assign(Error(message), { status: reason === 'API' ? 503 : 400, code: 'P0001' }); };
    let confirmations = 0; c.showOrderSuccessModal = () => { confirmations++; };
    await c.submitOrder();
    assert.deepEqual(clone(c.state.cart), cart); assert.equal(node('orderNote').value, 'Original note');
    assert.equal(c.state.orders.length, 0); assert.equal(confirmations, 0); assert.equal(c.lastConfirmedOrderId, '');
    assert.equal(c.publicOrderIdempotencyKey, key); assert.ok(c.state.publicOrderPendingSubmission);
    if (reason.includes('token')) assert.match(c.messages.at(-1), /QR.*staff|staff.*QR/i);
    if (reason === 'key reuse') assert.match(c.messages.at(-1), /staff/i);
  });
}

test('P0 malformed acknowledgements cannot clear cart or confirm delivery', async () => {
  for (const result of [null, {}, { id: '' }, { id: '   ' }, { id: '\t\n' }, { id: 123 }]) {
    const { c } = fixture(); c.window.TableOrderCloud.submitOrder = async () => result;
    let confirmations = 0; c.showOrderSuccessModal = () => { confirmations++; };
    await c.submitOrder();
    assert.equal(c.state.cart.length, 1); assert.equal(c.state.orders.length, 0); assert.equal(confirmations, 0);
    assert.ok(c.state.publicOrderPendingSubmission);
  }
});

test('P0 staff with a valid QR uses acknowledged public ordering', async () => {
  const { c } = fixture(); c.staffUser = { role: 'staff' };
  c.window.TableOrderCloud.submitOrder = async () => ({ id: 'order-a', number: 7 });
  await c.submitOrder();
  assert.equal(c.state.orders[0].cloudId, 'order-a'); assert.equal(c.state.orders[0].cloudStatus, 'synced');
  assert.equal(c.state.cart.length, 0);
});
