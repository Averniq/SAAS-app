import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { cleanupLocalGate, runLocalGate } from '../scripts/run-local-supabase-integration-gate.mjs';

const reconciliation = await readFile(new URL('../scripts/reconcile-restaurant.sql', import.meta.url), 'utf8');

async function exerciseRestaurant({ api, sql, state, expiredOwnerToken }) {
  const { owner, kitchen, cashier, restaurantId, tables, item } = state;
  const rpc = (name, body, token, signal) => api(`/rest/v1/rpc/${name}`, {
    method: 'POST', body, token, signal: signal ?? AbortSignal.timeout(10_000),
  });
  const success = async response => {
    const { status, data } = await response;
    assert.equal(status, 200, 'Unexpected local RPC status');
    return data;
  };
  const payment = (orderId, amount, reference, key, token = cashier.token) => rpc('record_authoritative_payment', {
    p_restaurant_id: restaurantId, p_order_id: orderId, p_amount_cents: amount,
    p_method: 'Card', p_reference: reference, p_note: '', p_idempotency_key: key,
  }, token);
  const transition = (orderId, action, token = kitchen.token, reason = null) => rpc('update_restaurant_order_status', {
    p_restaurant_id: restaurantId, p_order_id: orderId, p_action: action, p_cancellation_reason: reason,
  }, token);
  const issueBody = { p_restaurant_id: restaurantId, p_table_id: tables[0], p_expires_at: null };
  assert.equal((await rpc('issue_public_qr_table_token', issueBody, expiredOwnerToken)).status, 401);
  console.log('PASS expired owner authorization rejected before privileged QR issuance');
  const qrTokens = await Promise.all(tables.slice(0, 2).map(table => success(rpc('issue_public_qr_table_token', {
    p_restaurant_id: restaurantId, p_table_id: table, p_expires_at: null,
  }, owner.token))));
  const ownerRpc = (name, body) => success(rpc(name, body, owner.token));
  const printer = await ownerRpc('save_kitchen_printer', {
    p_restaurant_id: restaurantId, p_printer_id: null,
    p_config: { name: 'Synthetic Kitchen', ip: '10.0.2.2', port: 19140, auto_print: true, destination: 'Kitchen' },
  });
  await ownerRpc('set_kitchen_print_control', { p_restaurant_id: restaurantId, p_enabled: true, p_allow_test_orders: false });
  const submit = (token, key, signal) => rpc('submit_public_qr_order', {
    p_token: token, p_items: [{ menu_item_id: item, quantity: 1, options: [] }],
    p_customer_name: 'Synthetic service', p_note: '', p_idempotency_key: key,
  }, undefined, signal);
  let completed = 0;
  for (const [service, count] of [['quiet', 1], ['lunch', 6], ['dinner', 12]]) {
    const orders = await Promise.all(Array.from({ length: count }, async (_, index) => {
      const token = qrTokens[index % qrTokens.length].token;
      const key = randomUUID();
      const [order, replay] = await Promise.all([success(submit(token, key)), success(submit(token, key))]);
      assert.equal(order.id, replay.id);
      assert.notEqual(order.idempotent_replay, replay.idempotent_replay);
      return order.id;
    }));
    assert.equal(new Set(orders).size, count);
    const totalByOrder = JSON.parse(await sql(`select json_object_agg(id,round(total*100)) from public.orders where id in (${orders.map(id => `'${id}'`).join(',')});`));
    await Promise.all(orders.map(async (id, index) => {
      assert.equal((await success(transition(id, 'Preparing'))).status, 'preparing');
      assert.equal((await success(transition(id, 'Ready'))).status, 'ready');
      assert.equal((await success(transition(id, 'Served'))).status, 'completed');
      const key = randomUUID();
      const reference = `synthetic-${service}-${index}`;
      const [paid, replay] = await Promise.all([
        success(payment(id, totalByOrder[id], reference, key)), success(payment(id, totalByOrder[id], reference, key)),
      ]);
      assert.equal(paid.payment_id, replay.payment_id);
      assert.notEqual(paid.idempotent_replay, replay.idempotent_replay);
      assert.equal(paid.remaining_cents, 0);
      assert.equal(paid.payment_status, 'paid');
      const overpayment = await payment(id, 1, reference, randomUUID());
      assert.ok(overpayment.status >= 400);
      assert.equal(overpayment.data.message, 'PAYMENT_EXCEEDS_REMAINING_BALANCE');
    }));
    completed += orders.length;
    console.log(`PASS ${service} service: ${orders.length} distinct orders, completed and settled exactly once`);
  }

  const token = qrTokens[0].token;
  const interruptedKey = randomUUID();
  await assert.rejects(submit(token, interruptedKey, AbortSignal.abort()), { name: 'AbortError' });
  const opened = await success(submit(token, interruptedKey));
  assert.equal(opened.idempotent_replay, false);
  assert.equal((await success(submit(token, interruptedKey))).id, opened.id);
  const premature = await transition(opened.id, 'Served');
  assert.equal(premature.data.message, 'INVALID_KITCHEN_TRANSITION');
  console.log('PASS aborted customer request followed by exactly one successful order, with invalid Kitchen transition denied');

  await sql(`create function public.operational_fixture_reject_payment() returns trigger language plpgsql as $$ begin raise exception 'SYNTHETIC_DB_FAILURE'; end $$;
    create trigger operational_fixture_reject_payment before update on public.orders for each row when (new.id = '${opened.id}') execute function public.operational_fixture_reject_payment();`);
  const cents = Number(await sql(`select round(total*100) from public.orders where id='${opened.id}';`));
  const retryKey = randomUUID();
  const failure = await payment(opened.id, cents, 'synthetic-db-failure', retryKey);
  assert.equal(failure.data.message, 'SYNTHETIC_DB_FAILURE');
  assert.equal((await sql(`select count(*) from public.payment_operations where order_id='${opened.id}';`)).trim(), '0');
  await sql('drop trigger operational_fixture_reject_payment on public.orders; drop function public.operational_fixture_reject_payment();');
  assert.equal((await success(payment(opened.id, cents, 'synthetic-db-failure', retryKey))).paid_cents, cents);
  assert.equal((await transition(opened.id, 'Cancelled', owner.token, 'Synthetic paid cancellation')).data.message, 'PAID_ORDER_CANNOT_BE_CANCELLED');
  console.log('PASS database rejection rolled back ledger write and same-key retry settled exactly once');

  const inspect = async () => Object.assign({}, ...(await sql(reconciliation)).trim().split(/\r?\n/).map(JSON.parse));
  const clean = await inspect();
  assert.ok(clean.orders_inspected >= completed + 1);
  assert.equal(clean.canonical_violations, 0);
  assert.equal(clean.printing_inspected, true);
  assert.equal(clean.duplicate_print_outcomes, 0);
  console.log(`PASS aggregate reconciliation on ${clean.orders_inspected} orders, including quiet, lunch and dinner`);

  const partial = await success(submit(token, randomUUID()));
  assert.equal((await success(payment(partial.id, 1, 'synthetic-partial', randomUUID()))).payment_status, 'partial');
  const ledgerRows = () => sql(`select row_to_json(p) from public.payment_operations p where order_id='${partial.id}';`);
  const beforeCancel = await ledgerRows();
  const cancellation = await success(transition(partial.id, 'Cancelled', owner.token, 'Synthetic partially settled cancellation'));
  assert.equal(cancellation.status, 'cancelled');
  assert.equal(await ledgerRows(), beforeCancel);
  assert.equal((await inspect()).cancelled_orders_with_ledger, 1);
  const balance = await payment(partial.id, 1, 'synthetic-blocked', randomUUID());
  assert.equal(balance.data.message, 'PAYMENT_NOT_ALLOWED_FOR_TERMINAL_ORDER');
  console.log('PASS accepted partially settled cancellation preserves immutable ledger and denies new payment');

  assert.equal(Number(await sql(`select count(*) from public.kitchen_print_jobs where printer_id='${printer.id}' and kind='automatic';`)), completed + 2);
  const deviceSecret = randomBytes(32).toString('hex');
  const pairing = await ownerRpc('begin_kitchen_print_pairing', {
    p_restaurant_id: restaurantId, p_device_name: 'Synthetic tablet', p_secret_hash: createHash('sha256').update(deviceSecret).digest('hex'),
  });
  await ownerRpc('approve_kitchen_print_pairing', { p_pairing_id: pairing.id, p_printer_ids: [printer.id] });
  const device = await ownerRpc('activate_kitchen_print_pairing', { p_pairing_id: pairing.id, p_secret: deviceSecret });
  const proof = { p_device_id: device.deviceId, p_device_secret: deviceSecret };
  const claim = () => ownerRpc('claim_kitchen_printer_job', proof);
  const first = await claim();
  assert.ok(first?.jobId);
  const attempt = { ...proof, p_job_id: first.jobId, p_claim_token: first.claimToken, p_attempt_id: randomUUID() };
  await ownerRpc('begin_kitchen_print_attempt', { ...attempt, p_config_revision: first.configRevision });
  // Simulate the print worker disappearing after dispatch began without waiting for the wall clock.
  await sql(`update public.kitchen_print_jobs set lease_expires_at=clock_timestamp()-interval '1 second' where id='${first.jobId}';`);
  assert.equal((await inspect()).expired_print_leases, 1);
  assert.equal(await claim(), null);
  const finish = () => ownerRpc('finish_kitchen_print_attempt', { ...attempt, p_outcome: 'uncertain', p_error_code: 'SYNTHETIC_ACK_LOSS' });
  assert.equal((await finish()).state, 'uncertain');
  assert.equal((await finish()).state, 'uncertain');
  const printing = await inspect();
  assert.equal(printing.print_jobs_awaiting_attention, 1);
  assert.equal(printing.duplicate_print_outcomes, 0);
  await ownerRpc('resolve_kitchen_print_uncertainty', { p_job_id: first.jobId, p_resolution: 'agent_stopped', p_reason: 'Synthetic HTTP only' });
  const second = await claim();
  assert.ok(second?.jobId);
  assert.notEqual(second.jobId, first.jobId);
  console.log(`PASS ${completed + 2} automatic jobs; expired dispatch quarantined, duplicate acknowledgement harmless, next job eligible after resolution`);

  await sql(`update public.orders set total=total+1 where id='${opened.id}';`);
  const anomaly = await inspect();
  assert.equal(anomaly.canonical_qr_total_mismatches, 1);
  assert.equal(anomaly.ledger_paid_marker_mismatches, 1);
  assert.ok(anomaly.canonical_violations > 0);
  console.log('PASS injected canonical cents mismatch and paid-marker mismatch detected');

  await sql(`update public.public_qr_order_operations as selected
    set table_id=other.table_id, token_id=other.id
    from public.public_order_tokens as other
    where selected.order_id='${opened.id}' and other.restaurant_id=selected.restaurant_id
      and other.table_id='${tables[1]}' and other.revoked_at is null;`);
  assert.equal((await inspect()).invalid_qr_order_links, 1);
  console.log('PASS cross-table QR operation mismatch within the same tenant detected');
}

process.env.AVENIQ_KITCHEN_PRINT_CANDIDATES = '1';
try {
  await runLocalGate({ afterApiVerification: exerciseRestaurant });
} finally {
  await cleanupLocalGate();
}
