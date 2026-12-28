const test = require('node:test');
const assert = require('node:assert/strict');
const {
  dashboardBalances,
  dashboardMoney,
} = require('../src/formatters/dashboardBalances.ts');

test('FIN-01 keeps opposite positions in distinct currencies', () => {
  const usd = {
    baseCurrency: 'USD',
    totalOwed: 5,
    totalLent: 0,
    netBalance: -5,
  };
  const eur = {
    baseCurrency: 'EUR',
    totalOwed: 0,
    totalLent: 5,
    netBalance: 5,
  };
  assert.deepEqual(
    dashboardBalances({ netBalance: null, byCurrency: [usd, eur] }),
    [usd, eur],
  );
  assert.deepEqual(dashboardBalances(usd), [usd]);
  assert.deepEqual(dashboardBalances({ ...usd, netBalance: null }), []);
  assert.deepEqual(dashboardBalances({ ...usd, byCurrency: [] }), []);
  assert.deepEqual(
    dashboardBalances({
      status: 'mixed',
      byCurrency: [usd, { ...eur, netBalance: null }],
    }),
    [],
  );
  assert.deepEqual(
    dashboardBalances({ status: 'mixed', byCurrency: [usd] }),
    [],
  );
  assert.deepEqual(dashboardBalances({ byCurrency: [usd, usd] }), []);
  assert.equal(dashboardMoney(0, 'USD'), 'USD 0');
  assert.equal(dashboardMoney(null, 'USD'), '—');
  assert.equal(dashboardMoney(1), '—');
});

test('FIN-01 friend and person balances retain direction and precision', () => {
  const { currencyLines } = require('../src/formatters/dashboardBalances.ts');
  const data = {
    netBalance: null,
    byCurrency: [
      { baseCurrency: 'KWD', netBalance: -0.001, settlementBalance: -0.001 },
      { baseCurrency: 'JPY', netBalance: 1, settlementBalance: 1 },
    ],
  };
  for (const key of ['netBalance', 'settlementBalance']) {
    assert.equal(currencyLines(data, key), 'KWD -0.001\nJPY 1');
    assert.equal(currencyLines({ baseCurrency: 'INR', [key]: null }, key), '—');
  }
});

test('FIN-01 report joins history by currency without reusing a different spending total', () => {
  const { spendingGroups } = require('../src/formatters/dashboardBalances.ts');
  const summary = { currency: 'KWD', overview: { totalSpent: 0.001 } };
  const months = [{ month: '2026-12', total: 5 }];
  assert.deepEqual(
    spendingGroups(
      { byCurrency: [summary] },
      { byCurrency: [{ currency: 'JPY', trends: months }] },
    ),
    [
      { currency: 'JPY', summary: undefined, months },
      { currency: 'KWD', summary, months: [] },
    ],
  );
});
