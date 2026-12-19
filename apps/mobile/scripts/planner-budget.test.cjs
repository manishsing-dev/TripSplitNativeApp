const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(
  path.join(__dirname, '../src/components/trips/planner/budgetDisplay.ts'),
  'utf8',
);
const api = {};
new Function(
  'exports',
  ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2021,
      module: ts.ModuleKind.CommonJS,
    },
  }).outputText,
)(api);

test('QA-PLAN-003 uses normalized spend and preserves fractional money', () => {
  const overview = api.readBudget(
    { overview: { totalBudget: 100, totalSpent: 62.5, currency: 'USD' } },
    'USD',
  );
  const card = api.budgetDisplay(
    overview.totalBudget,
    overview.totalSpent,
    overview.currency,
  );
  assert.equal(card.utilization, 63);
  assert.equal(card.remaining, 37.5);
  assert.equal(
    card.amount(62.5),
    new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: 'USD',
    }).format(62.5),
  );
  assert.match(api.budgetDisplay(2, 1.234, 'KWD').amount(1.234), /234/);
  const over = api.budgetDisplay(100, 125, 'JPY');
  assert.equal(over.utilization, 125);
  assert.equal(over.progress, 100);
  assert.equal(over.remaining, -25);
});
test('does not reinterpret stale or missing analysis as zero spend', () => {
  assert.throws(() =>
    api.readBudget(
      { overview: { totalBudget: 100, totalSpent: 5000, currency: 'INR' } },
      'USD',
    ),
  );
  assert.throws(() => api.readBudget({}, 'USD'));
  assert.equal(api.budgetDisplay(100, null, 'USD').utilization, null);
  assert.equal(api.budgetDisplay(100, null, 'USD').remaining, null);
});
