export interface DashboardBalance {
  baseCurrency: string;
  totalOwed: number;
  totalLent: number;
  netBalance: number;
}

export function dashboardBalances(value: unknown): DashboardBalance[] {
  if (!value || typeof value !== 'object') return [];
  const rows = 'byCurrency' in value ? value.byCurrency : [value];
  if (!Array.isArray(rows) || rows.length === 0) return [];
  // A malformed denomination must not silently disappear and turn a mixed
  // account into a seemingly complete single-currency balance.
  const verified = rows.every(
    row =>
      typeof row?.baseCurrency === 'string' &&
      /^[A-Z]{3}$/.test(row.baseCurrency) &&
      Number.isFinite(row.totalOwed) &&
      Number.isFinite(row.totalLent) &&
      Number.isFinite(row.netBalance),
  );
  if (
    !verified ||
    new Set(rows.map(row => row.baseCurrency)).size !== rows.length
  )
    return [];
  if ('status' in value && value.status === 'mixed' && rows.length < 2)
    return [];
  return rows;
}

export function dashboardMoney(amount: number, currency?: string): string {
  if (!currency || !Number.isFinite(amount)) return '—';
  return (
    currency +
    ' ' +
    amount.toLocaleString('en-IN', { maximumFractionDigits: 3 })
  );
}

type BalanceField =
  | 'netBalance'
  | 'settlementBalance'
  | 'youOwe'
  | 'theyOwe'
  | 'expensesTogether';

export function currencyLines(value: unknown, field: BalanceField): string {
  if (!value || typeof value !== 'object') return '—';
  const groups = 'byCurrency' in value ? value.byCurrency : [value];
  if (!Array.isArray(groups)) return '—';
  return (
    groups
      .filter(
        row =>
          /^[A-Z]{3}$/.test(row?.baseCurrency) && Number.isFinite(row[field]),
      )
      .map(row => dashboardMoney(row[field], row.baseCurrency))
      .join('\n') || '—'
  );
}

type SpendingGroup = {
  currency: string;
  overview: {
    totalSpent: number;
    averageDaily: number;
    transactionCount: number;
  };
  categoryDistribution?: { category: string; amount: number }[];
  paymentMethods?: { method: string; amount: number }[];
};
type TrendGroup = {
  currency: string;
  trends: { month: string; total: number }[];
};

export function spendingGroups(analytics: unknown, trends: unknown) {
  function groups<T extends { currency: string }>(value: unknown): T[] {
    if (!value || typeof value !== 'object') return [];
    const rows = 'byCurrency' in value ? value.byCurrency : [value];
    return Array.isArray(rows)
      ? rows.filter(row => /^[A-Z]{3}$/.test(row?.currency))
      : [];
  }
  const spend = groups<SpendingGroup>(analytics);
  const history = groups<TrendGroup>(trends);
  const codes = new Set([...spend, ...history].map(row => row.currency));
  return Array.from(codes)
    .sort()
    .map(currency => ({
      currency,
      summary: spend.find(row => row.currency === currency),
      months: history.find(row => row.currency === currency)?.trends ?? [],
    }));
}
