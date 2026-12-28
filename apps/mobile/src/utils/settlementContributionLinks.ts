import { verifiedSettlementExpenseTotal } from './settlementExplanation';
export type ContributionBreakdown = {
  total: number | null;
  rows: {
    id: string;
    title: string;
    category: string;
    amount: number | null;
    date: string | null;
    stopName: string;
  }[];
};
const exactId = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
export const exactHistoryAmount = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : null;

/** Render server-linked expense IDs only, never infer by matching participants or names. */
export function settlementContributionBreakdown(
  ids: unknown,
  expenses: readonly any[],
  stops: readonly any[],
  currency: unknown,
): ContributionBreakdown {
  if (
    !Array.isArray(ids) ||
    !Array.from(ids).every(exactId) ||
    new Set(ids).size !== ids.length
  )
    return { total: null, rows: [] };
  const byId = new Map<string, any>();
  const ambiguous = new Set<string>();
  for (const expense of expenses) {
    if (!expense || typeof expense !== 'object') continue;
    const id = expense._id ?? expense.id;
    if (
      !exactId(id) ||
      (expense._id !== undefined &&
        expense.id !== undefined &&
        expense._id !== expense.id)
    )
      continue;
    if (byId.has(id)) ambiguous.add(id);
    else byId.set(id, expense);
  }
  return {
    total: ids.length,
    rows: ids.flatMap(id => {
      const expense = byId.get(id);
      if (!expense || ambiguous.has(id)) return [];
      const stop = stops.find(
        item => (item?._id ?? item?.id) === expense.stopId,
      );
      return [
        {
          id,
          title: typeof expense.title === 'string' ? expense.title : 'Expense',
          category:
            typeof expense.category === 'string' ? expense.category : 'other',
          amount:
            verifiedSettlementExpenseTotal(expense, currency) !== null
              ? expense.amountBase
              : null,
          date:
            typeof expense.date === 'string' &&
            Number.isFinite(Date.parse(expense.date))
              ? expense.date
              : null,
          stopName: typeof stop?.name === 'string' ? stop.name : '',
        },
      ];
    }),
  };
}
export function contributionNotice(
  breakdown: ContributionBreakdown,
): string | null {
  return breakdown.total === null
    ? 'The server has not provided verified expense links for this transfer.'
    : breakdown.total === 0
      ? 'No expense links recorded for this transfer.'
      : breakdown.rows.length < breakdown.total
        ? `${breakdown.rows.length} of ${breakdown.total} linked expenses loaded. Some linked details are unavailable.`
        : null;
}
