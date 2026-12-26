/** Expense analytics are one authorized server snapshot. Do not rebuild a
 * trip aggregate from nominal local amounts or an incomplete cached page. */
export interface TripSpendRow {
  _id: string;
  totalBase: number;
  count: number;
}

export interface TripSpendReport {
  baseCurrency: string;
  baseCurrencyExponent: 0 | 2 | 3;
  overall: { totalSpent: number; totalExpenses: number };
  byCategory: TripSpendRow[];
  dailyTrend: TripSpendRow[];
}

const asMinor = (amount: unknown, exponent: number) => {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0)
    return null;
  const scale = 10 ** exponent;
  const minor = Math.round(amount * scale);
  return Number.isSafeInteger(minor) && minor / scale === amount ? minor : null;
};

export function verifiedTripSpendReport(data: any): TripSpendReport | null {
  if (
    !data ||
    typeof data.baseCurrency !== 'string' ||
    !/^[A-Z]{3}$/.test(data.baseCurrency) ||
    ![0, 2, 3].includes(data.baseCurrencyExponent) ||
    !Number.isSafeInteger(data.overall?.totalExpenses) ||
    data.overall.totalExpenses < 0
  )
    return null;
  const exponent = data.baseCurrencyExponent;
  const totalMinor = asMinor(data.overall.totalSpent, exponent);
  const totalExpenses = data.overall.totalExpenses;
  if (totalMinor === null || (totalExpenses === 0 && totalMinor !== 0))
    return null;

  const parseRows = (rows: unknown): TripSpendRow[] | null => {
    if (!Array.isArray(rows)) return null;
    const ids = new Set<string>();
    let sum = 0;
    let count = 0;
    const verified: TripSpendRow[] = [];
    for (const row of rows) {
      const minor = asMinor(row?.totalBase, exponent);
      if (
        typeof row?._id !== 'string' ||
        !row._id.trim() ||
        ids.has(row._id) ||
        minor === null ||
        !Number.isSafeInteger(row.count) ||
        row.count <= 0
      )
        return null;
      ids.add(row._id);
      sum += minor;
      count += row.count;
      if (!Number.isSafeInteger(sum) || !Number.isSafeInteger(count))
        return null;
      verified.push({
        _id: row._id,
        totalBase: row.totalBase,
        count: row.count,
      });
    }
    return sum === totalMinor && count === totalExpenses ? verified : null;
  };

  const byCategory = parseRows(data.byCategory);
  const dailyTrend = parseRows(data.dailyTrend);
  if (!byCategory || !dailyTrend) return null;
  return {
    baseCurrency: data.baseCurrency,
    baseCurrencyExponent: exponent,
    overall: { totalSpent: data.overall.totalSpent, totalExpenses },
    byCategory,
    dailyTrend,
  };
}

export const tripSpendAmount = (report: TripSpendReport, amount: number) =>
  report.baseCurrency +
  ' ' +
  amount.toLocaleString('en-IN', {
    minimumFractionDigits: report.baseCurrencyExponent,
    maximumFractionDigits: report.baseCurrencyExponent,
  });
