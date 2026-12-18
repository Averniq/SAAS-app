// Synthetic fixture adapter only. Actual database aggregation is tested separately.
export function installPaymentSummaryMock(context, getRows) {
  context.window.TableOrderCloud.getAuthoritativeOrderPaymentSummaries = async (ids, restaurantId) => {
    const rows = await getRows();
    return Promise.all(ids.map(async orderId => {
      const operations = (await context.window.TableOrderCloud.listAuthoritativePaymentOperations(orderId, restaurantId)).filter(entry => entry.orderId === orderId);
      const row = rows.find(entry => entry.cloudId === orderId);
      if (!row || !Number.isFinite(row.total)) throw new Error('Missing synthetic authoritative order total');
      const totalCents = Math.round(row.total * 100);
      const paidCents = operations.reduce((sum, entry) => sum + entry.amountCents, 0);
      return { restaurantId, orderId, totalCents, paidCents, remainingCents: totalCents - paidCents,
        paymentStatus: paidCents === totalCents && totalCents > 0 ? 'paid' : paidCents > 0 ? 'partial' : 'unpaid', operationCount: operations.length };
    }));
  };
}
