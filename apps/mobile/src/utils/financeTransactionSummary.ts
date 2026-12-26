export const financeTotalFields = [
  'totalExpense',
  'totalIncome',
  'netAmount',
  'totalLent',
  'totalBorrowed',
  'totalRepaid',
] as const;

type TotalField = (typeof financeTotalFields)[number];
export type FinanceTotals = Record<TotalField, number>;
export type FinanceNullableTotals = Record<TotalField, number | null>;

export interface FinanceTransactionSummary extends FinanceNullableTotals {
  baseCurrency: string;
  byCurrency: Record<string, FinanceTotals>;
  normalization?: {
    status: 'empty' | 'single_currency' | 'converted' | 'unavailable';
    baseCurrency: string;
    source?: 'frankfurter' | 'cache';
    rateDate?: string;
    fetchedAt?: string;
    rates?: Record<string, number>;
    reason?: 'missing_or_stale_fx';
  };
}

export interface FinanceTransactionsPage {
  transactions: any[];
  pagination?: { page: number; hasMore: boolean; total?: number };
  summary?: FinanceTransactionSummary;
}

export type FinanceSummaryGroup = FinanceTotals & { currency: string };
export interface FinanceSummaryView {
  groups: FinanceSummaryGroup[];
  note: string | null;
}

export const currencyCode = (value: unknown): string | null =>
  typeof value === 'string' && /^[A-Za-z]{3}$/.test(value)
    ? value.toUpperCase()
    : null;

function readTotals(value: unknown): FinanceTotals | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  if (
    financeTotalFields.some(
      field =>
        typeof record[field] !== 'number' || !Number.isFinite(record[field]),
    )
  )
    return null;
  return Object.fromEntries(
    financeTotalFields.map(field => [field, record[field]]),
  ) as FinanceTotals;
}

function unavailable(groups: FinanceSummaryGroup[] = []): FinanceSummaryView {
  return {
    groups,
    note: groups.length
      ? 'Combined total unavailable. Original currency totals are shown separately.'
      : 'Transaction totals unavailable.',
  };
}

/** Full filtered server summary, never a nominal sum of loaded rows. Legacy mixed scalars are not trustworthy. */
export function financeSummaryView(value: unknown): FinanceSummaryView {
  if (!value || typeof value !== 'object') return unavailable();
  const summary = value as Partial<FinanceTransactionSummary>;
  const base = currencyCode(summary.baseCurrency);
  const groupRecord = summary.byCurrency;
  if (
    !groupRecord ||
    typeof groupRecord !== 'object' ||
    Array.isArray(groupRecord)
  )
    return unavailable();
  const groups: FinanceSummaryGroup[] = [];
  const seen = new Set<string>();
  for (const [key, raw] of Object.entries(groupRecord)) {
    const currency = currencyCode(key);
    const totals = readTotals(raw);
    if (!currency || seen.has(currency) || !totals) return unavailable();
    seen.add(currency);
    groups.push({ currency, ...totals });
  }
  groups.sort((a, b) => a.currency.localeCompare(b.currency));
  const normalization = summary.normalization;
  const status = normalization?.status;
  const combined = readTotals(summary);
  const matchingBase =
    base && currencyCode(normalization?.baseCurrency) === base;
  if (
    !groups.length &&
    base &&
    combined &&
    (!normalization || (status === 'empty' && matchingBase)) &&
    financeTotalFields.every(field => combined[field] === 0)
  ) {
    return { groups: [{ currency: base, ...combined }], note: null };
  }
  if (groups.length === 1 && (!normalization || status === 'single_currency')) {
    if (normalization && (!matchingBase || groups[0]!.currency !== base))
      return unavailable(groups);
    return { groups, note: null };
  }
  if (
    status === 'converted' &&
    matchingBase &&
    combined &&
    groups.length > 1 &&
    (normalization?.source === 'frankfurter' ||
      normalization?.source === 'cache') &&
    typeof normalization.rateDate === 'string' &&
    Number.isFinite(Date.parse(normalization.rateDate)) &&
    groups.every(
      group =>
        Number.isFinite(normalization.rates?.[group.currency]) &&
        normalization.rates![group.currency]! > 0,
    )
  ) {
    return {
      groups: [{ currency: base, ...combined }],
      note: `Converted to ${base} using verified exchange rates dated ${normalization.rateDate.slice(0, 10)}.`,
    };
  }
  return unavailable(groups);
}

export function formatFinanceAmount(
  amount: unknown,
  currency: unknown,
): string {
  const code = currencyCode(currency);
  if (typeof amount !== 'number' || !Number.isFinite(amount) || !code)
    return 'Unavailable';
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: code,
      currencyDisplay: 'code',
    }).format(amount);
  } catch {
    return 'Unavailable';
  }
}

/** Group only loaded spending by explicit denomination, visibly not the full date range. */
export function loadedFinanceSpending(
  rows: readonly {
    type: string;
    amount?: unknown;
    myShare?: unknown;
    currency?: unknown;
    localCurrency?: unknown;
  }[],
): string | null {
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (
      !['expense', 'regular', 'trip_expense', 'settlement_paid'].includes(
        row.type,
      )
    )
      continue;
    const currency = currencyCode(row.currency ?? row.localCurrency);
    const amount =
      row.type === 'trip_expense' ? (row.myShare ?? row.amount) : row.amount;
    if (!currency || typeof amount !== 'number' || !Number.isFinite(amount))
      return null;
    const total = (totals.get(currency) ?? 0) + amount;
    if (!Number.isFinite(total)) return null;
    totals.set(currency, total);
  }
  if (!totals.size) return '';
  return [...totals.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, amount]) => formatFinanceAmount(amount, currency))
    .join(' · ');
}
