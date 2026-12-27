import { serverCurrencyExponent } from './bookingSnapshotMoney';
import { exactMinorV1 } from './money/exactExpenseV1';
import type {
  BlueprintBudgetBenchmark,
  CloneBlueprintInput,
  CloneBlueprintPreview,
} from '../types/community.types';

/** Published blueprint amounts are explicitly LEGACY HUNDREDTHS of a major
 * unit in the backend, including JPY/KWD. They are not ISO currency minors. */
const safeMinor = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

function exactMoneyLabel(minor: bigint, exponent: number, currency: string) {
  const scale = BigInt(10 ** exponent);
  const whole = Number(minor / scale).toLocaleString('en-IN');
  const fraction = exponent
    ? '.' + (minor % scale).toString().padStart(exponent, '0')
    : '';
  return `${currency} ${whole}${fraction}`;
}

export function formatTemplateHundredths(value: unknown, currency: unknown) {
  if (
    !safeMinor(value) ||
    serverCurrencyExponent(currency) === null ||
    typeof currency !== 'string'
  )
    return 'Estimate unavailable';
  return exactMoneyLabel(BigInt(value), 2, currency);
}

/** Actual reviewed copy totals and live service prices use the supported
 * ISO currency exponent; never apply the legacy template scale to them. */
export function formatCommunityMinor(value: unknown, currency: unknown) {
  const exponent = serverCurrencyExponent(currency);
  if (!safeMinor(value) || exponent === null || typeof currency !== 'string')
    return 'Amount unavailable';
  return exactMoneyLabel(BigInt(value), exponent, currency);
}

const maxMinor = BigInt(Number.MAX_SAFE_INTEGER);
const roundDivide = (value: bigint, divisor: bigint) =>
  (value * 2n + divisor) / (divisor * 2n);
export function roundedCommunityShare(
  minor: number,
  groupSize: number,
): number | null {
  if (
    !safeMinor(minor) ||
    !Number.isSafeInteger(groupSize) ||
    groupSize < 1 ||
    groupSize > 50
  )
    return null;
  return Number(roundDivide(BigInt(minor), BigInt(groupSize)));
}

export function computeCloneBudgetEstimate(
  benchmarks: BlueprintBudgetBenchmark[] | undefined,
  groupSize: number,
  durationDays: number,
  currency: unknown,
): { estimatedTotalMinor: number; estimatedPerPersonMinor: number } | null {
  const exponent = serverCurrencyExponent(currency);
  if (
    exponent === null ||
    !Array.isArray(benchmarks) ||
    !Number.isSafeInteger(groupSize) ||
    groupSize < 1 ||
    groupSize > 50 ||
    !Number.isSafeInteger(durationDays) ||
    durationDays < 1
  )
    return null;
  let total = 0n;
  const nights = Math.max(1, durationDays - 1);
  for (const row of benchmarks) {
    if (
      !safeMinor(row?.estimatedMinor) ||
      !['PER_PERSON', 'PER_NIGHT', 'PER_GROUP'].includes(row.costBasis)
    )
      return null;
    const factor =
      row.costBasis === 'PER_PERSON'
        ? groupSize
        : row.costBasis === 'PER_NIGHT'
          ? nights
          : 1;
    const legacy = BigInt(row.estimatedMinor) * BigInt(factor);
    // Match backend convertEstimate's per-benchmark rounding to the original
    // currency's actual minor exponent. No FX rate is guessed.
    const target = roundDivide(legacy * BigInt(10 ** exponent), 100n);
    total += target;
    if (total > maxMinor) return null;
  }
  return {
    estimatedTotalMinor: Number(total),
    estimatedPerPersonMinor: Number(roundDivide(total, BigInt(groupSize))),
  };
}

const iso = (value: unknown): string | null => {
  if (typeof value !== 'string' || !value) return null;
  const d = new Date(value);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
};
const count = (value: unknown): value is number => safeMinor(value);
export const validClonePreviewId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
export const validCloneOperationId = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(
    value,
  );
export function validCloneSelection(input: CloneBlueprintInput) {
  return (
    serverCurrencyExponent(input.targetCurrency) !== null &&
    Number.isSafeInteger(input.groupSize) &&
    input.groupSize >= 1 &&
    input.groupSize <= 50 &&
    iso(input.startDate) !== null &&
    typeof input.includeBudgetExpenses === 'boolean'
  );
}
export function reviewedClonePreview(
  raw: unknown,
  input: CloneBlueprintInput,
): (CloneBlueprintPreview & { totalBudgetMinor: number }) | null {
  if (
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    !validCloneSelection(input)
  )
    return null;
  const row = raw as Record<string, unknown>;
  const exponent = serverCurrencyExponent(row.currency);
  const startDate = iso(row.startDate),
    requestedStart = iso(input.startDate),
    endDate = iso(row.endDate);
  if (
    !validClonePreviewId(row.previewId) ||
    typeof row.title !== 'string' ||
    !row.title.trim() ||
    exponent === null ||
    row.currency !== input.targetCurrency ||
    row.groupSize !== input.groupSize ||
    !startDate ||
    startDate !== requestedStart ||
    !endDate ||
    endDate < startDate ||
    typeof row.totalBudget !== 'number' ||
    !count(row.expenseCount) ||
    !count(row.dayCount) ||
    !count(row.activityCount) ||
    (input.includeBudgetExpenses === false && row.expenseCount !== 0)
  )
    return null;
  const totalBudgetMinor = exactMinorV1(row.totalBudget, exponent);
  if (totalBudgetMinor === null) return null;
  return {
    previewId: row.previewId,
    title: row.title,
    currency: row.currency as string,
    groupSize: input.groupSize,
    startDate,
    endDate,
    totalBudget: row.totalBudget,
    totalBudgetMinor,
    expenseCount: row.expenseCount,
    dayCount: row.dayCount,
    activityCount: row.activityCount,
  };
}
