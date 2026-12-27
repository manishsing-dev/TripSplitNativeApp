import { exactMinorV1 } from './exactExpenseV1';
import { expenseCurrencyExponent } from '../expenseFxReview';

/** Only accept supported, explicit currencies and exact finite major amounts. */
export function verifiedSnapshotMinor(
  amount: unknown,
  currency: unknown,
): { currency: string; minor: number; amount: number } | null {
  if (typeof currency !== 'string' || typeof amount !== 'number') return null;
  const code = currency.toUpperCase();
  const decimals = expenseCurrencyExponent(code);
  if (decimals === null) return null;
  const minor = exactMinorV1(amount, decimals);
  return minor === null ? null : { currency: code, minor, amount };
}
