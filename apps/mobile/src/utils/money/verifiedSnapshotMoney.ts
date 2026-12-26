import { exactMinorV1 } from './exactExpenseV1';
import { CURRENCY_CONFIGS } from './money.types';

/** Only accept supported, explicit currencies and exact finite major amounts. */
export function verifiedSnapshotMinor(
  amount: unknown,
  currency: unknown,
): { currency: string; minor: number; amount: number } | null {
  if (typeof currency !== 'string' || typeof amount !== 'number') return null;
  const code = currency.toUpperCase();
  if (!Object.prototype.hasOwnProperty.call(CURRENCY_CONFIGS, code))
    return null;
  const minor = exactMinorV1(amount, CURRENCY_CONFIGS[code]!.decimals);
  return minor === null ? null : { currency: code, minor, amount };
}
