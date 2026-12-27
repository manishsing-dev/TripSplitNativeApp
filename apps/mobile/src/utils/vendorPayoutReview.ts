import { serverCurrencyExponent } from './bookingSnapshotMoney';

export const payoutUnavailable = 'Unavailable';
const object = (v: unknown): Record<string, any> | null =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, any>)
    : null;
const id = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.trim() === v;
export function formatRecordedMinor(
  value: unknown,
  currency: unknown,
  reportedExponent?: unknown,
): string {
  const exponent = serverCurrencyExponent(currency);
  if (
    exponent === null ||
    (reportedExponent !== undefined && reportedExponent !== exponent)
  )
    return payoutUnavailable;
  const raw =
    typeof value === 'number' && Number.isSafeInteger(value)
      ? String(value)
      : typeof value === 'string'
        ? value
        : '';
  if (!/^-?(?:0|[1-9]\d*)$/.test(raw)) return payoutUnavailable;
  const negative = raw[0] === '-';
  const digits = (negative ? raw.slice(1) : raw).padStart(exponent + 1, '0');
  const whole = (exponent ? digits.slice(0, -exponent) : digits).replace(
    /\B(?=(\d{3})+(?!\d))/g,
    ',',
  );
  return `${negative ? '-' : ''}${currency} ${whole}${exponent ? '.' + digits.slice(-exponent) : ''}`;
}
export function reviewVendorPayoutResponse(value: unknown, region?: string) {
  const row = object(value),
    summary = object(row?.summary);
  if (
    !row ||
    !summary ||
    !id(row.vendorAccountId) ||
    !id(row.regionCode) ||
    (region !== undefined && row.regionCode !== region)
  )
    return null;
  if (
    row.payoutAccount != null &&
    (!object(row.payoutAccount) ||
      row.payoutAccount.vendorAccountId !== row.vendorAccountId)
  )
    return null;
  const account = object(row.payoutAccount);
  const normalized =
    typeof account?.payoutCurrency === 'string'
      ? account.payoutCurrency.trim().toUpperCase()
      : null;
  const actualCurrency =
    serverCurrencyExponent(normalized) === null ? null : normalized;
  if (summary.currency !== actualCurrency) return null;
  if (
    actualCurrency === null &&
    (summary.walletBalanceMinor !== null || summary.pendingEscrowMinor !== null)
  )
    return null;
  if (
    summary.providerVerificationStatus !== 'review_required' ||
    summary.financialOperationsStatus !== 'review_required' ||
    summary.balanceEvidence !== 'recorded_ledger_only'
  )
    return null;
  return { row, summary, vendorAccountId: row.vendorAccountId };
}
export function vendorRecordedWallet(
  value: unknown,
  key: 'walletBalanceMinor' | 'pendingEscrowMinor',
): string {
  const proof = reviewVendorPayoutResponse(value);
  if (!proof) return payoutUnavailable;
  return formatRecordedMinor(
    proof.summary[key],
    proof.summary.currency,
    proof.summary.currencyExponent,
  );
}
export function vendorReservationValues(
  value: unknown,
  kind: 'completed' | 'upcoming' | 'month',
): string {
  const proof = reviewVendorPayoutResponse(value);
  if (
    !proof ||
    proof.summary.reservationValueBasis !==
      'recorded_reservation_prices_not_verified_payment'
  )
    return payoutUnavailable;
  const groups = proof.summary.reservationValuesByCurrency?.[kind];
  if (!Array.isArray(groups)) return payoutUnavailable;
  const seen = new Set<string>();
  const amounts: string[] = [];
  for (const group of groups) {
    if (!object(group) || !Number.isSafeInteger(group.count) || group.count < 1)
      return payoutUnavailable;
    const code = group.currency;
    const key =
      code === null
        ? '<unknown>'
        : id(code) && /^[A-Z]{3}$/.test(code)
          ? code
          : '';
    if (!key || seen.has(key)) return payoutUnavailable;
    seen.add(key);
    if (group.currencyExponent === null && group.amountMinor === null) {
      amounts.push(
        `${code ?? 'Unknown currency'} amount unavailable (${group.count})`,
      );
      continue;
    }
    if (!Number.isSafeInteger(group.amountMinor) || group.amountMinor < 0)
      return payoutUnavailable;
    const amount = formatRecordedMinor(
      group.amountMinor,
      code,
      group.currencyExponent,
    );
    if (amount === payoutUnavailable) return payoutUnavailable;
    amounts.push(amount);
  }
  return amounts.length ? amounts.join(' · ') : 'No recorded reservations';
}
