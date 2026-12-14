import assert from 'node:assert/strict';

// The caller owns a disposable PostgreSQL gateway, loopback HTTP proxy and isolated Chrome profile.
export async function verifyCommittedResponseLoss({client, requests, sql, tenant, droppedOrder, restart}) {
  await client.send('Page.enable');
  async function reload() {
    const {frameTree} = await client.send('Page.getFrameTree');
    const previous = frameTree.frame.loaderId;
    await client.send('Page.reload', {ignoreCache:true});
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const {frameTree: current} = await client.send('Page.getFrameTree');
      if (current.frame.loaderId !== previous) return;
      await new Promise(resolve => setTimeout(resolve, 40));
    }
    throw Error('Browser did not load a new document');
  }
  const counts = () => JSON.parse(sql(`select json_build_array(
    (select count(*) from public.orders where restaurant_id='${tenant}'),
    (select count(*) from public.public_qr_order_operations where restaurant_id='${tenant}'))`));
  assert.match(tenant, /^[0-9a-f-]{36}$/);
  const before = counts();
  await client.wait('document.querySelector("[data-add]:not(:disabled)")', 'available menu item');
  await client.evaluate('document.querySelector("[data-add]:not(:disabled)").click()');
  await client.evaluate('if (document.querySelector("#optionModal").open) document.querySelector("#confirmOptions").click()');
  const review = async () => {
    await client.wait('!document.querySelector("#submitOrder").disabled', 'cart ready');
    await client.evaluate('document.querySelector("#submitOrder").click()');
    await client.wait('document.querySelector("#reviewOrderModal").open', 'order review open');
    await client.evaluate('document.querySelector("#confirmReviewOrder").click()');
  };
  await review();
  await client.wait('!publicOrderSubmissionInProgress && !!state.publicOrderPendingSubmission', 'retryable submission');
  assert.match(droppedOrder() ?? '', /^[0-9a-f-]{36}$/, 'proxy observed an accepted upstream order before truncation');
  assert.deepEqual(counts(), before.map(n => n + 1));
  assert.equal(requests.length, 1);
  assert.ok(await client.evaluate('state.cart.length > 0 && state.orders.every(o => !o.customerTracked)'));

  if (restart) {
    client = await restart(client);
    await client.send('Page.enable');
  } else {
    await reload();
  }
  await client.wait('typeof state !== "undefined" && !!state.publicOrderPendingSubmission && !document.querySelector("#submitOrder").disabled', 'original pending order restored after reload');
  assert.equal(await client.evaluate('state.publicOrderPendingSubmission.idempotencyKey'), requests[0].key);
  await review();
  await client.wait('!publicOrderSubmissionInProgress && !state.publicOrderPendingSubmission && state.cart.length === 0 && state.orders.some(o => o.customerTracked)', 'accepted replay tracked');
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[1], requests[0], 'same immutable request, including key and payload');
  assert.deepEqual(counts(), before.map(n => n + 1), 'retry creates neither a second order nor another operation');
  const id = droppedOrder();
  assert.equal(await client.evaluate('state.orders.find(o => o.customerTracked).cloudId'), id);
  await reload();
  await client.wait(`typeof state !== "undefined" && state.orders.some(o => o.customerTracked && o.cloudId === ${JSON.stringify(id)})`, 'tracking survives another browser reload');
  assert.equal(requests.length, 2);
}
