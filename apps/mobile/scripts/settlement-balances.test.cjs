const test = require('node:test');
const assert = require('node:assert/strict');
const {
  settlementBalances,
} = require('../src/formatters/settlementBalances.ts');

const usd = { currency: 'USD', totalReceivable: 10, totalOwed: 0 };
const inr = { currency: 'INR', totalReceivable: 0, totalOwed: 200 };
const transactions = [{ baseCurrency: 'USD' }, { baseCurrency: 'INR' }];

test('FIN-01 keeps the server currency groups intact', () => {
  const summary = {
    byCurrency: [usd, inr],
    totalOwed: null,
    totalReceivable: null,
  };
  assert.deepEqual(settlementBalances(summary, transactions), [usd, inr]);
  assert.deepEqual(settlementBalances({ byCurrency: [inr] }, transactions), [
    inr,
  ]);
  assert.deepEqual(settlementBalances({ byCurrency: [] }, []), []);
});

test('FIN-01 rejects mixed legacy aggregates and unknown amounts', () => {
  const totals = { totalOwed: 0, totalReceivable: 10 };
  assert.deepEqual(settlementBalances(totals, transactions), []);
  assert.deepEqual(settlementBalances({ ...usd, totalOwed: null }, []), []);
  assert.deepEqual(settlementBalances(totals, [transactions[0]]), [usd]);
  assert.deepEqual(settlementBalances(usd, []), [usd]);
});
