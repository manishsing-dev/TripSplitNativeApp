export type SplitMethod = 'equal' | 'percentage' | 'exact' | 'shares' | 'personal';

export interface SplitMemberInput {
  userId: string;
  displayName: string;
  percentage?: number;
  amountLocal?: number;
  shares?: number;
}

export interface CalculatedSplit {
  userId: string;
  displayName: string;
  amountLocal: number;
  amountBase: number;
  percentage?: number;
  shares?: number;
  isPaid: boolean;
}

export interface SplitCalculationParams {
  amountLocal: number;
  exchangeRate: number; // local to base currency multiplier
  localDecimals?: number;
  baseDecimals?: number;
  splitMethod: SplitMethod;
  payerId: string;
  memberIds?: string[];
  members?: SplitMemberInput[];
  allTripMembers?: { userId: string; displayName: string }[];
}

type ParsedDecimal = { coeff: bigint; scale: number };

function parseFiniteDecimal(value: number): ParsedDecimal {
  const str = value.toString().trim();
  const [mantissa = '0', expStr] = str.split(/[eE]/);
  const exp = expStr ? Number.parseInt(expStr, 10) : 0;
  const neg = mantissa.startsWith('-');
  const unsigned = neg ? mantissa.slice(1) : mantissa;
  const [intPart = '0', fracPart = ''] = unsigned.split('.');
  const digits = `${intPart}${fracPart}`.replace(/^0+(?=\d)/, '') || '0';
  const rawScale = fracPart.length - exp;
  if (rawScale < 0) {
    const padded = `${digits}${'0'.repeat(-rawScale)}`;
    return { coeff: BigInt(neg ? `-${padded}` : padded), scale: 0 };
  }
  return { coeff: BigInt(neg ? `-${digits}` : digits), scale: rawScale };
}

function pow10BigInt(exp: number): bigint {
  return exp <= 0 ? BigInt(1) : BigInt(`1${'0'.repeat(exp)}`);
}

function roundHalfUpMajorToMinor(amountMajor: number, decimals: number): number {
  if (!Number.isFinite(amountMajor)) return 0;
  const { coeff, scale } = parseFiniteDecimal(amountMajor);
  if (coeff <= BigInt(0)) return 0;
  const targetScaleDiff = decimals - scale;
  if (targetScaleDiff >= 0) {
    return Number(coeff * pow10BigInt(targetScaleDiff));
  }
  const denom = pow10BigInt(-targetScaleDiff);
  const q = coeff / denom;
  const r = coeff % denom;
  return Number(r * BigInt(2) >= denom ? q + BigInt(1) : q);
}

function convertMinorHalfUp(
  localMinor: number,
  localDecimals: number,
  exchangeRate: number,
  baseDecimals: number,
): number {
  if (!Number.isFinite(exchangeRate) || exchangeRate <= 0 || localMinor <= 0) return 0;
  const parsedRate = parseFiniteDecimal(exchangeRate);
  const numerator = BigInt(localMinor) * parsedRate.coeff * pow10BigInt(baseDecimals);
  const denom = pow10BigInt(localDecimals + parsedRate.scale);
  const q = numerator / denom;
  const r = numerator % denom;
  return Number(r * BigInt(2) >= denom ? q + BigInt(1) : q);
}

/** Allocate minor units by largest remainder using exact decimal scaling (matches Decimal backend). */
export function allocateMinorUnits(total: number, weights: number[]): number[] {
  if (
    !Number.isSafeInteger(total) ||
    total < 0 ||
    weights.length === 0 ||
    weights.some((weight) => !Number.isFinite(weight) || weight < 0)
  ) {
    return weights.map(() => 0);
  }
  const parsed = weights.map(parseFiniteDecimal);
  const maxScale = parsed.reduce((max, p) => (p.scale > max ? p.scale : max), 0);
  const scaledWeights = parsed.map((p) => p.coeff * pow10BigInt(maxScale - p.scale));
  const sum = scaledWeights.reduce((acc, w) => acc + w, BigInt(0));
  if (sum <= BigInt(0)) return weights.map(() => 0);

  const totalBig = BigInt(total);
  const entries = scaledWeights.map((weight, index) => {
    const product = totalBig * weight;
    return {
      index,
      amount: Number(product / sum),
      remainder: product % sum,
    };
  });
  const remaining = total - entries.reduce((acc, entry) => acc + entry.amount, 0);
  const order = [...entries].sort((a, b) => {
    if (b.remainder > a.remainder) return 1;
    if (b.remainder < a.remainder) return -1;
    return a.index - b.index;
  });
  for (let i = 0; i < remaining; i++) order[i % order.length]!.amount++;
  return entries.map((entry) => entry.amount);
}

/**
 * Calculates local and base amounts for each participant based on the selected split method.
 */
export function calculateSplits(params: SplitCalculationParams): CalculatedSplit[] {
  const {
    amountLocal,
    exchangeRate = 1,
    localDecimals = 2,
    baseDecimals = 2,
    splitMethod,
    payerId,
    memberIds = [],
    members = [],
    allTripMembers = [],
  } = params;

  if (amountLocal <= 0) return [];

  const localFactor = 10 ** localDecimals;
  const baseFactor = 10 ** baseDecimals;
  const roundLocal = (value: number) => roundHalfUpMajorToMinor(value, localDecimals) / localFactor;
  const convertMinorToBase = (minorLocal: number) =>
    convertMinorHalfUp(minorLocal, localDecimals, exchangeRate, baseDecimals);

  const totalMinor = roundHalfUpMajorToMinor(amountLocal, localDecimals);
  const calculate = (): CalculatedSplit[] => {
    switch (splitMethod) {
      case 'personal': {
        const payer = allTripMembers.find((m) => m.userId === payerId) || {
          userId: payerId,
          displayName: 'Payer',
        };
        const base = convertMinorToBase(totalMinor) / baseFactor;
        return [
          {
            userId: payer.userId,
            displayName: payer.displayName,
            amountLocal,
            amountBase: base,
            isPaid: true,
          },
        ];
      }

      case 'equal': {
        if (memberIds.length === 0) return [];
        const uniqueIds = [...new Set(memberIds)];
        const amounts = allocateMinorUnits(
          totalMinor,
          uniqueIds.map(() => 1),
        );

        return uniqueIds.map((uid, index) => {
          const memberObj = allTripMembers.find((m) => m.userId === uid);
          const displayName = memberObj?.displayName || 'Member';
          const minorLocal = amounts[index]!;
          const itemLocal = minorLocal / localFactor;
          const itemBase = convertMinorToBase(minorLocal) / baseFactor;

          return {
            userId: uid,
            displayName,
            amountLocal: itemLocal,
            amountBase: itemBase,
            isPaid: uid === payerId,
          };
        });
      }

      case 'percentage': {
        if (members.length === 0) return [];
        const weights = members.map((m) => m.percentage || 0);
        const valid =
          Math.abs(weights.reduce((a, b) => a + b, 0) - 100) <= 0.01 &&
          weights.every((weight) => weight >= 0);
        const amounts = valid
          ? allocateMinorUnits(totalMinor, weights)
          : weights.map((weight) => Math.round((totalMinor * weight) / 100));
        return members.map((m, index) => {
          const pct = m.percentage || 0;
          const minorLocal = amounts[index]!;
          const itemLocal = minorLocal / localFactor;
          const itemBase = convertMinorToBase(minorLocal) / baseFactor;

          return {
            userId: m.userId,
            displayName: m.displayName,
            percentage: pct,
            amountLocal: itemLocal,
            amountBase: itemBase,
            isPaid: m.userId === payerId,
          };
        });
      }

      case 'exact': {
        if (members.length === 0) return [];
        return members.map((m) => {
          const minorLocal = roundHalfUpMajorToMinor(m.amountLocal || 0, localDecimals);
          const itemLocal = roundLocal(m.amountLocal || 0);
          const itemBase = convertMinorToBase(minorLocal) / baseFactor;

          return {
            userId: m.userId,
            displayName: m.displayName,
            amountLocal: itemLocal,
            amountBase: itemBase,
            isPaid: m.userId === payerId,
          };
        });
      }

      case 'shares': {
        if (members.length === 0) return [];
        const totalShares = members.reduce(
          (sum, m) => sum + (m.shares && m.shares > 0 ? m.shares : 1),
          0,
        );
        if (totalShares <= 0) return [];

        const amounts = allocateMinorUnits(
          totalMinor,
          members.map((m) => (m.shares && m.shares > 0 ? m.shares : 1)),
        );
        return members.map((m, index) => {
          const s = m.shares && m.shares > 0 ? m.shares : 1;
          const minorLocal = amounts[index]!;
          const itemLocal = minorLocal / localFactor;
          const itemBase = convertMinorToBase(minorLocal) / baseFactor;

          return {
            userId: m.userId,
            displayName: m.displayName,
            shares: s,
            amountLocal: itemLocal,
            amountBase: itemBase,
            isPaid: m.userId === payerId,
          };
        });
      }

      default:
        return [];
    }
  };
  const splits = calculate();
  const localAmounts = splits.map((split) =>
    roundHalfUpMajorToMinor(split.amountLocal, localDecimals),
  );
  if (localAmounts.reduce((a, b) => a + b, 0) !== totalMinor) return splits;
  const totalBaseMinor = convertMinorToBase(totalMinor);
  const baseAmounts = allocateMinorUnits(totalBaseMinor, localAmounts);
  return splits.map((split, index) => ({ ...split, amountBase: baseAmounts[index]! / baseFactor }));
}

/**
 * Validates whether custom percentage or exact splits equal total required amount.
 */
export function validateSplitInputs(params: {
  amountLocal: number;
  splitMethod: SplitMethod;
  members?: SplitMemberInput[];
}): { isValid: boolean; error?: string } {
  const { amountLocal, splitMethod, members = [] } = params;

  if (amountLocal <= 0) {
    return { isValid: false, error: 'Expense amount must be greater than zero.' };
  }

  if (splitMethod === 'percentage') {
    const totalPercentage = members.reduce((sum, m) => sum + (m.percentage || 0), 0);
    if (Math.abs(totalPercentage - 100) > 0.01) {
      return {
        isValid: false,
        error: `Percentages must add up to 100% (currently ${totalPercentage}%).`,
      };
    }
  }

  if (splitMethod === 'exact') {
    const totalExact = members.reduce(
      (sum, m) => sum + Math.round(((m.amountLocal || 0) + Number.EPSILON) * 100),
      0,
    );
    if (totalExact !== Math.round((amountLocal + Number.EPSILON) * 100)) {
      return {
        isValid: false,
        error: `Exact amounts must equal total expense amount (${amountLocal}).`,
      };
    }
  }

  return { isValid: true };
}
