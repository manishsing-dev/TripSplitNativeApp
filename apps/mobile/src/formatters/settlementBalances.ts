type Balance = {
  currency: string;
  totalReceivable: number;
  totalOwed: number;
};

type Summary = {
  byCurrency?: Balance[];
  currency?: string | null;
  totalReceivable?: number | null;
  totalOwed?: number | null;
};

export function settlementBalances(
  summary: Summary,
  transactions: { baseCurrency?: string }[],
): Balance[] {
  if (Array.isArray(summary.byCurrency)) {
    return summary.byCurrency.filter(
      row =>
        row?.currency &&
        Number.isFinite(row.totalReceivable) &&
        Number.isFinite(row.totalOwed),
    );
  }

  // Older servers sent one aggregate even when it included several currencies.
  const currencies = new Set(transactions.map(tx => tx.baseCurrency));
  if (summary.currency) currencies.add(summary.currency);
  const [currency] = currencies;
  const { totalReceivable, totalOwed } = summary;
  if (
    currencies.size !== 1 ||
    !currency ||
    totalReceivable == null ||
    totalOwed == null ||
    !Number.isFinite(totalReceivable) ||
    !Number.isFinite(totalOwed)
  )
    return [];
  return [{ currency, totalReceivable, totalOwed }];
}
