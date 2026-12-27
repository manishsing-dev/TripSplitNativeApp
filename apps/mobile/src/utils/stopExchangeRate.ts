/** A currency change invalidates a manual rate from a different pair. */
export function nextStopRateDraft(
  previousCurrency: string,
  nextCurrency: string,
  baseCurrency: string,
  previousRate: string,
): string {
  if (nextCurrency === baseCurrency) return '1.0';
  return previousCurrency === nextCurrency ? previousRate : '';
}

/** Same-currency stops always use 1; foreign currency requires explicit positive input. */
export function parseStopRate(
  currency: string,
  baseCurrency: string,
  raw: string,
): number | null {
  if (currency === baseCurrency) return 1;
  const text = raw.trim();
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) && value > 0 ? value : null;
}
