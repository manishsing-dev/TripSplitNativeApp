import { CURRENCY_CONFIGS } from './money/money.types';
import { explicitStopRate } from './stopExchangeRate';

export interface ExpectedStopRate {
  localCurrency: string;
  baseCurrency: string;
  exchangeRate: number;
}

/** Explicit native legacy exponents that agree with the backend. Do not
 * reinterpret old raw rows for currencies historically written as cents. */
const verifiedTwoDecimal = new Set(['CHF', 'SAR', 'MYR', 'IDR', 'PHP']);
export function expenseCurrencyExponent(currency: unknown): number | null {
  if (typeof currency !== 'string') return null;
  if (Object.prototype.hasOwnProperty.call(CURRENCY_CONFIGS, currency))
    return CURRENCY_CONFIGS[currency]!.decimals;
  return verifiedTwoDecimal.has(currency) ? 2 : null;
}

export function validatedExpenseFx(value: unknown): ExpectedStopRate | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<ExpectedStopRate>;
  if (
    expenseCurrencyExponent(v.localCurrency) === null ||
    expenseCurrencyExponent(v.baseCurrency) === null ||
    typeof v.exchangeRate !== 'number'
  )
    return null;
  const exchangeRate = explicitStopRate(
    v.localCurrency,
    v.baseCurrency,
    v.exchangeRate,
  );
  return exchangeRate === null
    ? null
    : {
        localCurrency: v.localCurrency!,
        baseCurrency: v.baseCurrency!,
        exchangeRate,
      };
}

export function sameExpenseFx(
  a: ExpectedStopRate,
  b: ExpectedStopRate,
): boolean {
  return (
    a.localCurrency === b.localCurrency &&
    a.baseCurrency === b.baseCurrency &&
    a.exchangeRate === b.exchangeRate
  );
}

export function expenseStopReview(
  baseCurrency: unknown,
  stop:
    { currency?: unknown; currentExchangeRate?: unknown } | null | undefined,
  reviewedForeignParity = false,
): ExpectedStopRate | null {
  if (!stop) return null;
  const review = validatedExpenseFx({
    localCurrency: stop.currency,
    baseCurrency,
    exchangeRate: stop.currentExchangeRate,
  });
  if (!review) return null;
  if (
    review.localCurrency !== review.baseCurrency &&
    review.exchangeRate === 1 &&
    !reviewedForeignParity
  )
    return null;
  return review;
}

/** Legacy foreign parity has no historical rate provenance. A new explicit
 * stop review must never be applied to an already recorded expense. */
export function historicalExpenseFx(
  localCurrency: unknown,
  baseCurrency: unknown,
  rate: unknown,
): ExpectedStopRate | null {
  return expenseStopReview(baseCurrency, {
    currency: localCurrency,
    currentExchangeRate: rate,
  });
}

export const expenseRateReviewError = () =>
  Object.assign(
    new Error(
      'Review the selected stop currency and exchange rate before saving this expense.',
    ),
    { statusCode: 409, code: 'EXPENSE_RATE_REVIEW_REQUIRED' },
  );

/** Convert positive minor units using exact decimal ROUND_HALF_UP, matching
 * the backend Money value object. Reject totals outside safe local integers. */
export function reviewedBaseMinor(
  amountMinor: number,
  review: ExpectedStopRate,
): number {
  const valid = validatedExpenseFx(review);
  if (!valid || !Number.isSafeInteger(amountMinor) || amountMinor <= 0)
    throw expenseRateReviewError();

  const localExponent = expenseCurrencyExponent(valid.localCurrency)!;
  const baseExponent = expenseCurrencyExponent(valid.baseCurrency)!;
  const [mantissa, e = '0'] = valid.exchangeRate
    .toString()
    .toLowerCase()
    .split('e');
  const [integer, fraction = ''] = mantissa!.split('.');
  const digits = BigInt(integer! + fraction);
  const scale = fraction.length - Number(e);
  const rateNumerator = scale < 0 ? digits * 10n ** BigInt(-scale) : digits;
  const rateDenominator = scale > 0 ? 10n ** BigInt(scale) : 1n;
  const numerator =
    BigInt(amountMinor) * rateNumerator * 10n ** BigInt(baseExponent);
  const denominator = rateDenominator * 10n ** BigInt(localExponent);
  const rounded = (numerator * 2n + denominator) / (denominator * 2n);
  if (rounded > BigInt(Number.MAX_SAFE_INTEGER)) throw expenseRateReviewError();
  return Number(rounded);
}

export const expenseRateReviewCode = 'EXPENSE_RATE_REVIEW_REQUIRED';
export function isExpenseRateReviewError(error: any): boolean {
  const status = error?.statusCode ?? error?.response?.status;
  const code =
    error?.code ??
    error?.response?.data?.code ??
    error?.response?.data?.error?.code;
  return (
    status === 409 &&
    (code === expenseRateReviewCode || code === 'INVALID_STOP_EXCHANGE_RATE')
  );
}
export function requiresExpenseRateReview(item: {
  lastError?: string | null;
}): boolean {
  return item.lastError?.startsWith(expenseRateReviewCode + ':') === true;
}

export function reviewedExpenseAcknowledged(
  expense: any,
  review: ExpectedStopRate,
  expectedAmount: number,
): boolean {
  const actual = validatedExpenseFx({
    localCurrency: expense?.localCurrency,
    baseCurrency: expense?.baseCurrency,
    exchangeRate: expense?.exchangeRateUsed,
  });
  if (
    !actual ||
    !sameExpenseFx(actual, review) ||
    typeof (expense._id || expense.id) !== 'string' ||
    !(expense._id || expense.id) ||
    expense.amountLocal !== expectedAmount
  )
    return false;
  const localExp = expenseCurrencyExponent(review.localCurrency)!;
  const baseExp = expenseCurrencyExponent(review.baseCurrency)!;
  const minor = Math.round(expectedAmount * 10 ** localExp);
  if (minor / 10 ** localExp !== expectedAmount) return false;
  try {
    return (
      expense.amountBase === reviewedBaseMinor(minor, review) / 10 ** baseExp
    );
  } catch {
    return false;
  }
}

/** Current direct /expenses contract accepts canonical 24-hex stop IDs.
 * Local UUIDs await remapping; a future backend dual-ID revision can extend this. */
export function isExpenseServerStopId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value);
}
