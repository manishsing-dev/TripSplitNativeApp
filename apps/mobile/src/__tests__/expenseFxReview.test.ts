import {
  expenseStopReview,
  historicalExpenseFx,
  reviewedBaseMinor,
  reviewedExpenseAcknowledged,
  validatedExpenseFx,
  isExpenseRateReviewError,
} from '../utils/expenseFxReview';

const idr = { localCurrency: 'IDR', baseCurrency: 'INR', exchangeRate: 0.005 };
it('does not infer a foreign 1:1 rate, unknown precision or missing stop', () => {
  expect(expenseStopReview('INR', null)).toBeNull();
  expect(
    expenseStopReview('INR', { currency: 'IDR', currentExchangeRate: 1 }),
  ).toBeNull();
  expect(
    expenseStopReview('INR', { currency: 'IDR', currentExchangeRate: 1 }, true),
  ).toEqual({
    localCurrency: 'IDR',
    baseCurrency: 'INR',
    exchangeRate: 1,
  });
  expect(historicalExpenseFx('IDR', 'INR', 1)).toBeNull();
  expect(
    expenseStopReview('INR', { currency: 'IDR', currentExchangeRate: 0 }),
  ).toBeNull();
  expect(
    expenseStopReview('INR', { currency: 'INR', currentExchangeRate: 2 }),
  ).toBeNull();
  expect(
    validatedExpenseFx({
      localCurrency: 'ZZZ',
      baseCurrency: 'INR',
      exchangeRate: 1,
    }),
  ).toBeNull();
});
it('matches exact backend half-up and keeps original currency conversion', () => {
  expect(reviewedBaseMinor(2_000_000, idr)).toBe(10_000); // IDR 20,000 → INR 100
  expect(reviewedBaseMinor(1_000_000, idr)).toBe(5_000); // original 0.005
  expect(reviewedBaseMinor(1_000_000, { ...idr, exchangeRate: 0.006 })).toBe(
    6_000,
  );
  expect(
    reviewedBaseMinor(100, {
      localCurrency: 'INR',
      baseCurrency: 'KWD',
      exchangeRate: 0.0005,
    }),
  ).toBe(1);
  expect(
    reviewedBaseMinor(1, {
      localCurrency: 'JPY',
      baseCurrency: 'INR',
      exchangeRate: 0.005,
    }),
  ).toBe(1);
  expect(
    reviewedBaseMinor(1, {
      localCurrency: 'JPY',
      baseCurrency: 'INR',
      exchangeRate: 0.00000001,
    }),
  ).toBe(0);
  expect(() =>
    reviewedBaseMinor(Number.MAX_SAFE_INTEGER, {
      localCurrency: 'JPY',
      baseCurrency: 'KWD',
      exchangeRate: 1000,
    }),
  ).toThrow();
});
it('requires acknowledgement of the exact reviewed pair, amount and identity', () => {
  const ack = {
    _id: 'server',
    localCurrency: 'IDR',
    baseCurrency: 'INR',
    exchangeRateUsed: 0.005,
    amountLocal: 20000,
    amountBase: 100,
  };
  expect(reviewedExpenseAcknowledged(ack, idr, 20000)).toBe(true);
  expect(
    reviewedExpenseAcknowledged({ ...ack, amountBase: 120 }, idr, 20000),
  ).toBe(false);
  expect(
    reviewedExpenseAcknowledged(
      { ...ack, exchangeRateUsed: 0.006 },
      idr,
      20000,
    ),
  ).toBe(false);
  expect(
    reviewedExpenseAcknowledged({ ...ack, _id: undefined }, idr, 20000),
  ).toBe(false);
});

it('classifies only reviewed rate 409 as manual; adapter 503 remains uncertain and unrelated 409 is not rate conflict', () => {
  for (const code of [
    'EXPENSE_RATE_REVIEW_REQUIRED',
    'INVALID_STOP_EXCHANGE_RATE',
  ]) {
    expect(isExpenseRateReviewError({ statusCode: 409, code })).toBe(true);
    expect(isExpenseRateReviewError({ statusCode: 503, code })).toBe(false);
  }
  expect(
    isExpenseRateReviewError({
      response: {
        status: 409,
        data: { error: { code: 'INVALID_STOP_EXCHANGE_RATE' } },
      },
    }),
  ).toBe(true);
  expect(
    isExpenseRateReviewError({ statusCode: 409, code: 'OTHER_CONFLICT' }),
  ).toBe(false);
});
