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

/** The server accepts exact supported decimal rates, never fallback parity. */
export function stopCurrencyCode(code: unknown): string | null {
  return typeof code === 'string' && /^[A-Z]{3}$/.test(code) ? code : null;
}

export function explicitStopRate(
  currency: unknown,
  baseCurrency: unknown,
  rate?: unknown,
): number | null {
  if (!stopCurrencyCode(currency) || !stopCurrencyCode(baseCurrency))
    return null;
  if (currency === baseCurrency)
    return rate === undefined || rate === 1 ? 1 : null;
  if (
    typeof rate !== 'number' ||
    !Number.isFinite(rate) ||
    rate <= 0 ||
    rate >= 1e10 ||
    Math.round(rate * 1e8) / 1e8 !== rate
  )
    return null;
  return rate;
}

/** Same-currency stops always use 1; foreign currency needs explicit input. */
export function parseStopRate(
  currency: string,
  baseCurrency: string,
  raw: string,
): number | null {
  const text = raw.trim();
  if (!text) return explicitStopRate(currency, baseCurrency);
  if (!/^(?:\d+(?:\.\d{1,8})?|\.\d{1,8})$/.test(text)) return null;
  return explicitStopRate(currency, baseCurrency, Number(text));
}

/** Legacy foreign parity carries no provenance. Leave the edit field blank
 * and ask the user to review it. Avoid exponential notation on small rates. */
export function reviewedStopRateDraft(
  currency: unknown,
  baseCurrency: unknown,
  rate: unknown,
): string {
  const value = explicitStopRate(currency, baseCurrency, rate);
  if (value === null || (currency !== baseCurrency && value === 1)) return '';
  return value.toFixed(8).replace(/0+$/, '').replace(/\.$/, '');
}
