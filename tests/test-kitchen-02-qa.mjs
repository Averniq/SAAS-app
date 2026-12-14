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

function fixture(rows, { role = 'kitchen', rpcMissing = false, operationCount = 0, timeoutMs = null, cap = 500 } = {}) {
  const requests = [];
  let offline=false, orderHold=null; let timerCallback;
  let failLaterPage = false;
  let financialFailure = false;
  let databaseError = false;
  let stallSummary = false;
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
  const session = { access_token: 'fake-local-token', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: uuid(9002) } };
  const window = {
    TABLEORDER_SUPABASE: { url: 'https://local.example.invalid', publishableKey: 'fake-local-key' },
    location: { pathname: '/dashboard/test/frontdesk', search: '', hash: '' },
    localStorage: { getItem: key => key === 'aveniq-owner-session' ? JSON.stringify(session) : null }
  };
  vm.runInContext(client, vm.createContext({ window, URL, URLSearchParams, AbortController, setTimeout, clearTimeout, AbortSignal: abortSignal, fetch: async (address, options) => {
    const url = new URL(address); const q = url.searchParams;
    requests.push({ url, options });
    assert.equal(options.headers.Authorization, 'Bearer fake-local-token');
    let result;
    if (url.pathname === '/rest/v1/orders') {
      if(offline)throw new Error('QA synthetic offline');
      if(orderHold)await orderHold;
      assert.equal(q.get('restaurant_id'), `eq.${tenant}`);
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
      result = selected.slice(0, Math.min(Number(q.get('limit')) || 500,cap));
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
        return { restaurant_id: tenant, order_id: orderId, total_cents: total,
          paid_cents: operationCount, remaining_cents: total - operationCount,
          payment_status: operationCount === total && total > 0 ? 'paid' : operationCount > 0 ? 'partial' : 'unpaid', operation_count: operationCount };
      }));
    } else if (url.pathname.endsWith('/update_restaurant_order_status')) {
      const body=JSON.parse(options.body);assert.equal(body.p_restaurant_id,tenant);
      const target=rows.find(r=>r.id===body.p_order_id);assert.ok(target);
      target.status=({Preparing:'preparing',Ready:'ready',Served:'completed'})[body.p_action];result={};
    } else if (url.pathname.endsWith('/record_authoritative_payment')) {
      result = { payment_id: uuid(20000), amount_cents: 1000, paid_cents: 1000,
        remaining_cents: 0, payment_status: 'paid', idempotent_replay: false };
    } else throw new Error(`Unexpected request: ${url.pathname}`);
    return { ok: true, text: async () => JSON.stringify(result) };
  } }));
  const profile = { id: uuid(9002), restaurantId: tenant, role };
  const c = vm.createContext({
    window, document: { getElementById: node }, state: { orders: [] }, staffUser: profile,
    selectedFrontTableId: table, paymentFinancialContext: null, paymentSubmissionInProgress: false,
    paymentSubmissionGeneration: 0, cloudSyncBusy: false, cloudSyncInitialized: false,
    knownCloudOrderIds: new Set(), lastCloudSyncAt: null, soundEnabled: false,
    highlightedKitchenOrderIds: new Set(), kitchenStatusUpdateIds: new Set(),
    localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value) },
    isAuthenticatedDashboardRoute: () => true, allTables: () => [{ id: table, cloudId: table, name: 'Table 1' }],
    restaurant: () => ({ name: 'Test Restaurant' }), dateLabel: String, escapeHtml: String,
    optionSummary: () => '', money: n => `$${n.toFixed(2)}`, subtotalBeforeTax: n => n, taxIncludedIn: () => 0,
    createPublicOrderIdempotencyKey: randomUUID, kitchenOrderAlertKey: order => order.id,
    saveState() {}, render() {}, renderReports() {}, setCloudSyncStatus() {}, cloudSyncSummary() {},
    showKitchenNewOrderAlert() {}, showOrderToast: message => c.messages.push(message), messages: [],
    console: { warn: (...args) => c.warnings.push(args.join(' ')) }, warnings: []
  });
  window.clearInterval=()=>{};window.setInterval=(callback,ms)=>{c.intervalMs=ms;timerCallback=callback;return 1;};c.cloudSyncTimer=null;
  const names = ['startCloudOrderSync','stopCloudOrderSync','updateOrderStatus','openOrdersForTable', 'tableTotal', 'orderLineTotal', 'orderSubtotal', 'orderTax', 'orderTotal',
    'paymentAmountCents', 'canRecordAuthoritativePayment', 'kitchenActionsFor', 'createPaymentAttempt',
    'paymentContextIsCurrent', 'preservedCustomerOrders', 'beginPaymentFinancialSession',
    'readPaymentFinancialRecords', 'persistPaymentFinancialState', 'restoreOrderFinancialState',
    'applyAuthoritativePaymentOperations', 'applyAuthoritativePaymentSummaries', 'cloudOrderToLocal', 'syncCloudOrders', 'markOrdersPaid',
    'renderKitchen', 'renderFrontDesk', 'renderInvoice'];
  vm.runInContext(names.map(extract).join('\n'), c);
  c.beginPaymentFinancialSession(profile);
  const writer=window.TableOrderCloud.updateOrderStatus;window.TableOrderCloud.updateOrderStatus=(id,status)=>writer(id,status,tenant);
  return {c,node,requests,tick:()=>timerCallback(),setOffline:value=>{offline=value;},pauseOrders:()=>{let release;orderHold=new Promise(r=>{release=r;});return ()=>{orderHold=null;release();};},failNextPage: () => { failLaterPage = true; },
    setFinancialFailure: value => { financialFailure = value; },
    setDatabaseError: value => { databaseError = value; },
    setStallSummary: value => { stallSummary = value; }, deadlines,
    setRpcMissing: value => { rpcMissing = value; },
    setOperationCount: value => { operationCount = value; },
    changeSummary: fn => { changeSummary = fn; } };
}


const turn=()=>new Promise(setImmediate);
const settle=async f=>{for(let n=0;n<100&&f.c.cloudSyncBusy;n++)await turn();assert.equal(f.c.cloudSyncBusy,false);};
const orderReads=f=>f.requests.filter(r=>r.url.pathname.endsWith('/orders'));
const summaryReads=f=>f.requests.filter(r=>r.url.pathname.endsWith('/get_authoritative_order_payment_summaries'));

test('independent Kitchen-02: Kitchen role excludes history and summaries while polling every three seconds',async()=>{
 const f=fixture([row(1),row(2,'cancelled',true)]);f.c.startCloudOrderSync();await settle(f);
 assert.equal(f.c.intervalMs,3000);assert.equal(f.c.state.orders.length,1);
 assert.ok(orderReads(f).every(r=>r.url.searchParams.has('or')));assert.equal(summaryReads(f).length,0);
 const before=f.requests.length;await f.tick();assert.equal(f.requests.length,before+2);
});

test('independent Kitchen-02: empty board polls and later discovers a new order',async()=>{
 const rows=[];const f=fixture(rows);await f.c.syncCloudOrders();assert.equal(orderReads(f).length,1);
 assert.match(f.node('kitchenBoard').innerHTML,/No active kitchen orders/);rows.push(row(1));
 await f.c.syncCloudOrders();assert.match(f.node('kitchenBoard').innerHTML,/Order #1/);
});

test('independent Kitchen-02: all 603 active orders survive 650 newer historical rows and a 137-row server cap',async()=>{
 const f=fixture([...Array.from({length:603},(_,n)=>row(n+1)),...Array.from({length:650},(_,n)=>row(n+2000,'cancelled',true))],{cap:137});
 assert.equal(await f.c.syncCloudOrders(),true);assert.equal(f.c.state.orders.length,603);assert.equal(orderReads(f).length,6);
 assert.equal((f.node('kitchenBoard').innerHTML.match(/<article /g)||[]).length,603);
});

test('independent Kitchen-02: later-page failure preserves prior complete board',async()=>{
 const rows=Array.from({length:603},(_,n)=>row(n+1));const f=fixture(rows);await f.c.syncCloudOrders();const before=f.node('kitchenBoard').innerHTML;
 rows[0].status='ready';f.failNextPage();assert.equal(await f.c.syncCloudOrders(),false);
 assert.equal(f.node('kitchenBoard').innerHTML,before);assert.equal(f.c.state.orders.length,603);
});

for(const role of ['owner','manager'])test(`independent Kitchen-02: ${role} retains full reads and 100/100/50 batched payment summaries`,async()=>{
 const f=fixture([...Array.from({length:249},(_,n)=>row(n+1)),row(2000,'cancelled',true)],{role});
 assert.equal(await f.c.syncCloudOrders(),true);assert.equal(f.c.state.orders.length,250);
 assert.equal(orderReads(f).filter(r=>!r.url.searchParams.has('or')).length,1);
 assert.deepEqual(summaryReads(f).map(r=>JSON.parse(r.options.body).p_order_ids.length),[100,100,50]);
 assert.equal(f.requests.filter(r=>r.url.pathname.endsWith('/list_authoritative_payment_operations')).length,0);
});

test('independent Kitchen-02: default client mode still includes history',async()=>{
 const f=fixture([row(1),row(2,'cancelled',true)]);const result=await f.c.window.TableOrderCloud.loadOrders(tenant);
 assert.equal(result.length,2);assert.equal(orderReads(f).filter(r=>!r.url.searchParams.has('or')).length,1);
});

test('independent Kitchen-02: stalled summary does not hold three-second operational timer and unchanged batches coalesce',async()=>{
 const rows=[row(1)];const f=fixture(rows,{role:'owner'});await f.c.syncCloudOrders();
 let resolveSummary,reads=0;const pending=new Promise(r=>{resolveSummary=r;});
 f.c.window.TableOrderCloud.getAuthoritativeOrderPaymentSummaries=()=>{reads++;return pending;};
 let callback;f.c.window.setInterval=(fn,ms)=>{assert.equal(ms,3000);callback=fn;return 1;};
 f.c.startCloudOrderSync();await turn();await settle(f);const before=orderReads(f).length;
 rows[0].status='ready';const refresh=callback();await turn();
 assert.equal(f.c.cloudSyncBusy,false);assert.equal(orderReads(f).length,before+3);
 assert.equal(f.c.state.orders[0].status,'Ready');assert.equal(reads,1);assert.equal(f.node('markPaid').disabled,true);
 resolveSummary([{restaurantId:tenant,orderId:uuid(1),totalCents:1000,paidCents:0,remainingCents:1000,paymentStatus:'unpaid',operationCount:0}]);
 await refresh;await turn();assert.equal(f.c.state.orders[0].status,'Ready');assert.equal(f.node('markPaid').disabled,false);
});

test('independent Kitchen-02: pending operational response is discarded after logout',async()=>{
 const f=fixture([row(1)]);await f.c.syncCloudOrders();const release=f.pauseOrders();const pending=f.c.syncCloudOrders();await turn();
 f.c.stopCloudOrderSync();f.c.staffUser=null;release();assert.equal(await pending,false);assert.equal(f.c.state.orders.length,0);
});

test('independent Kitchen-02: pending summary cannot hydrate a replacement session',async()=>{
 const f=fixture([row(1)],{role:'manager'});await f.c.syncCloudOrders();let resolveSummary;
 f.c.window.TableOrderCloud.getAuthoritativeOrderPaymentSummaries=()=>new Promise(r=>{resolveSummary=r;});
 const pending=f.c.syncCloudOrders();await turn();f.c.stopCloudOrderSync();
 f.c.staffUser={id:uuid(9998),restaurantId:uuid(9997),role:'kitchen'};f.c.beginPaymentFinancialSession(f.c.staffUser);
 resolveSummary([{restaurantId:tenant,orderId:uuid(1),totalCents:1000,paidCents:1000,remainingCents:0,paymentStatus:'paid',operationCount:1}]);
 assert.equal(await pending,false);assert.equal(f.c.state.orders.length,0);assert.equal(f.c.paymentFinancialContext.restaurantId,uuid(9997));
});

test('independent Kitchen-02: actual status action refresh and two-device reconnect preserve current Kitchen state',async()=>{
 const rows=[row(1)];const a=fixture(rows),b=fixture(rows);await a.c.syncCloudOrders();await b.c.syncCloudOrders();
 b.setOffline(true);await a.c.updateOrderStatus(a.c.state.orders[0].id,'Preparing');await settle(a);
 assert.equal(rows[0].status,'preparing');assert.equal(await b.c.syncCloudOrders(),false);assert.equal(b.c.state.orders[0].status,'New');
 rows.push(row(2));rows[0].note='Updated allergy';b.setOffline(false);await a.c.syncCloudOrders();await b.c.syncCloudOrders();
 assert.equal(a.node('kitchenBoard').innerHTML,b.node('kitchenBoard').innerHTML);assert.match(b.node('kitchenBoard').innerHTML,/Updated allergy/);
 await a.c.updateOrderStatus(a.c.state.orders.find(o=>o.cloudId===uuid(1)).id,'Ready');await settle(a);
 await a.c.updateOrderStatus(a.c.state.orders.find(o=>o.cloudId===uuid(1)).id,'Served');await settle(a);await b.c.syncCloudOrders();
 assert.equal(a.node('kitchenBoard').innerHTML,b.node('kitchenBoard').innerHTML);assert.doesNotMatch(b.node('kitchenBoard').innerHTML,/Order #1<\/p>/);
 assert.ok(orderReads(a).every(r=>r.url.searchParams.has('or')));assert.equal(summaryReads(a).length,0);
});
