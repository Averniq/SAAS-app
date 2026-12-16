import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { projectCosts } from '../scripts/model-venue-costs.mjs';
const sample = () => JSON.parse(readFileSync(new URL('../docs/project-management/atlas-2026-11-30/cost-assumptions.json', import.meta.url)));
test('unknown prices remain visible while unused services cost zero', () => {
  const result = projectCosts(sample(), 10);
  assert.equal(result.orders, 30000);
  assert.equal(result.total, null);
  assert.equal(result.breakdown.realtimeEvents.cost, 0);
  assert.ok(result.unknownRates.includes('platformBase'));
});
test('shared allowance, percentage fees, fixed costs and labour aggregate once', () => {
  const c = sample();
  for (const term of Object.values(c.prices)) term.rate = 0;
  c.prices.platformBase.rate = 100;
  c.prices.supportHours.rate = 2;
  c.prices.processedValue.rate = 0.01;
  c.prices.providerTransactions = {included: 2000, rate: 1};
  const result = projectCosts(c, 2);
  assert.equal(result.breakdown.providerTransactions.cost, 1600);
  assert.equal(result.total, 100 + 12 + 1080 + 1600);
  assert.equal(result.costPerVenue, result.total / 2);
  assert.equal(result.costPerOrder, result.total / 6000);
});
test('closed venue volumes do not divide by zero or charge per order', () => {
  const c = sample();
  c.workload.ordersPerVenueDay = 0;
  for (const term of Object.values(c.prices)) term.rate = 0;
  assert.equal(projectCosts(c, 1).costPerOrder, null);
  assert.equal(projectCosts(c, 1).total, 0);
});
test('rejects missing, negative, nonfinite and impossible assumptions', () => {
  assert.throws(() => projectCosts(sample(), 1.5));
  const c = sample();
  c.workload.providerPaymentShare = 2;
  assert.throws(() => projectCosts(c, 1));
  c.workload.providerPaymentShare = 0;
  c.prices.supportHours.rate = -1;
  assert.throws(() => projectCosts(c, 1));
  c.prices.supportHours.rate = 1;
  c.workload.days = Infinity;
  assert.throws(() => projectCosts(c, 1));
});
test('rejects totals outside the representable range', () => {
  const c = sample();
  for (const term of Object.values(c.prices)) term.rate = 0;
  c.prices.platformBase.rate = 1e308;
  c.prices.monitoring.rate = 1e308;
  assert.throws(() => projectCosts(c, 1), /numeric range/);
});
