import { getCurrencyConfig } from './money/money';

export function formatVerifiedReportMoney(
  amount: unknown,
  code: unknown,
): string | null {
  if (
    typeof amount !== 'number' ||
    !Number.isFinite(amount) ||
    typeof code !== 'string' ||
    !/^[A-Z]{3}$/.test(code)
  )
    return null;
  const decimals = getCurrencyConfig(code).decimals;
  return (
    code +
    ' ' +
    amount.toLocaleString('en-IN', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })
  );
}

/** Do not relabel a foreign local amount as the trip's base currency or
 * derive an exchange rate from an absent conversion. Zero is a real value. */
export function expenseReportMoney(expense: any, tripCurrency: string) {
  const local = formatVerifiedReportMoney(
    expense?.amountLocal,
    expense?.localCurrency,
  );
  const base =
    expense?.baseCurrency === tripCurrency
      ? formatVerifiedReportMoney(expense?.amountBase, expense?.baseCurrency)
      : null;
  return {
    primary: local ?? base ?? 'Amount unavailable',
    secondary:
      local && expense.localCurrency !== tripCurrency && base ? base : null,
  };
}

export function recentExpensePanelState(query: {
  isLoading?: boolean;
  isFetching?: boolean;
  isError?: boolean;
  isPlaceholderData?: boolean;
  data?: { pages?: Array<{ expenses?: any[]; offlineSnapshot?: boolean }> };
}) {
  const page = query.data?.pages?.[0];
  if (query.isError || query.isPlaceholderData) return 'unavailable';
  if (!page || (query.isFetching && page.expenses?.length === 0))
    return query.isLoading || query.isFetching ? 'loading' : 'unavailable';
  if (!Array.isArray(page.expenses)) return 'unavailable';
  if (page.offlineSnapshot) return 'offline';
  return page.expenses.length ? 'ready' : 'empty';
}

/** A selected-date response is never substituted with yearly/all-time data.
 * Known zero remains zero; mixed currency evidence means the aggregate is not verified. */
export function selectedRangeSummary(data: any) {
  const summary = data?.summary;
  if (
    !summary ||
    !Number.isFinite(summary.totalSpent) ||
    !Number.isFinite(summary.totalExpenses) ||
    summary.totalExpenses < 0 ||
    !formatVerifiedReportMoney(summary.totalSpent, summary.baseCurrency)
  )
    return null;
  const currencies = new Set<string>([summary.baseCurrency]);
  for (const row of [
    ...(Array.isArray(data.tripBreakdown) ? data.tripBreakdown : []),
    ...(Array.isArray(data.categories) ? data.categories : []),
  ]) {
    const code = row?.baseCurrency || row?.currency;
    if (typeof code === 'string' && /^[A-Z]{3}$/.test(code))
      currencies.add(code);
  }
  if (currencies.size > 1) return null;
  return {
    totalSpent: summary.totalSpent as number,
    totalExpenses: summary.totalExpenses as number,
    currency: summary.baseCurrency as string,
    averagePerDay: Number.isFinite(summary.averagePerDay)
      ? (summary.averagePerDay as number)
      : null,
  };
}
