import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const source = readFileSync(new URL('../supabase-client.js', import.meta.url), 'utf8');
const order = { idempotencyKey: '10000000-1000-4000-8000-100000000001', items: [{ menuItemCloudId: 'menu-a', quantity: 2, options: [] }] };
function fixture(pathname, fetch) {
  const storage = new Map();
  const window = {
    TABLEORDER_SUPABASE: { url: 'http://127.0.0.1:1', publishableKey: 'public' },
    location: { pathname, search: '?token=untrusted&table=table-a' },
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) },
    addEventListener() {}
  };
  vm.runInNewContext(source, { window, fetch, URLSearchParams, URL, AbortController, AbortSignal, setTimeout, clearTimeout, console });
  return window.TableOrderCloud;
}
const reply = data => ({ ok: true, text: async () => JSON.stringify(data) });

for (const path of ['/', '/index.html', '/r/demo', '/order', '/order/demo/table-a', '/dashboard/demo', '/dashboard/demo/kitchen']) {
  test(`adapter rejects tokenless ${path} even with token query parameter`, async () => {
    let calls = 0; const api = fixture(path, async () => { calls++; return reply({ id: 'order-a' }); });
    await assert.rejects(api.submitOrder(order), /customer token/i); assert.equal(calls, 0);
  });
}

for (const result of [null, {}, { id: '' }, { id: '   ' }, { id: '\t\n' }, { id: 123 }]) {
  test(`adapter rejects malformed acknowledgement ${JSON.stringify(result)}`, async () => {
    const api = fixture('/order/token-a', async () => reply(result));
    await assert.rejects(api.submitOrder(order), /acknowledg|confirm/i);
  });
}

test('valid QR adapter sends canonical token, unchanged UUID and rich items; returns server acknowledgement', async () => {
  const calls = [];
  const api = fixture('/order/token-a', async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    return reply(url.endsWith('/submit_public_qr_order') ? { id: 'order-a', order_number: 7 } : { id: 'order-a', items: [] });
  });
  const result = await api.submitOrder(order);
  assert.equal(result.id, 'order-a'); assert.equal(result.number, 7);
  assert.equal(calls[0].body.p_token, 'token-a');
  assert.equal(calls[0].body.p_idempotency_key, '10000000-1000-4000-8000-100000000001');
  assert.deepEqual(calls[0].body.p_items, [{ menu_item_id: 'menu-a', quantity: 2, options: [] }]);
  assert.ok(calls[0].url.endsWith('/rpc/submit_public_qr_order'));
});

test('adapter propagates canonical token denial without a fallback write', async () => {
  let calls = 0;
  const api = fixture('/order/revoked-token', async () => {
    calls++;
    return { ok: false, status: 400, text: async () => JSON.stringify({ code: 'P0001', message: 'PUBLIC_TOKEN_NOT_FOUND' }) };
  });
  await assert.rejects(api.submitOrder(order), /PUBLIC_TOKEN_NOT_FOUND/); assert.equal(calls, 1);
});
