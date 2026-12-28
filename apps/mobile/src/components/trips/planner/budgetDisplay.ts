import { parseBudgetSpendingPace } from '../../../utils/budgetSpendingPace';

export function readBudget(data: unknown, currency: string, tripId?: string) {
  const overview = (
    data as {
      overview?: {
        totalBudget: number;
        totalSpent: number;
        currency: string;
      };
    } | null
  )?.overview;
  if (
    !overview ||
    overview.currency !== currency ||
    !Number.isFinite(overview.totalBudget) ||
    !Number.isFinite(overview.totalSpent)
  ) {
    throw new Error('Budget analysis unavailable');
  }
  const spendingPace = tripId
    ? parseBudgetSpendingPace(
        (data as { spendingPace?: unknown })?.spendingPace,
        {
          tripId,
          currency,
          utcDay: new Date().toISOString().slice(0, 10),
        },
      )
    : undefined;
  return { ...overview, ...(tripId ? { spendingPace } : {}) };
}

export function budgetDisplay(
  total: number,
  spent: number | null,
  currency: string,
) {
  const formatter = new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
  });
  const amount = (value: number | null) =>
    value == null ? '—' : formatter.format(value);
  const utilization =
    spent == null || total <= 0 ? null : Math.round(100 * (spent / total));
  return {
    amount,
    remaining: spent == null ? null : total - spent,
    utilization,
    progress: Math.min(100, Math.max(0, utilization ?? 0)),
    isOverBudget: spent !== null && spent > total,
  };
}
