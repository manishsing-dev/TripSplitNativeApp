import { allocateMinorUnits, calculateSplits, validateSplitInputs } from './expenseSplits';

describe('Expense Split Calculations (@tripsplit/domain)', () => {
  const members = [
    { userId: 'u1', displayName: 'Alice' },
    { userId: 'u2', displayName: 'Bob' },
    { userId: 'u3', displayName: 'Charlie' },
  ];

  describe('Equal Splits', () => {
    it('should split evenly when amount divides cleanly', () => {
      const result = calculateSplits({
        amountLocal: 90,
        exchangeRate: 1,
        splitMethod: 'equal',
        payerId: 'u1',
        memberIds: ['u1', 'u2', 'u3'],
        allTripMembers: members,
      });

      expect(result).toHaveLength(3);
      expect(result[0]?.amountLocal).toBe(30);
      expect(result[1]?.amountLocal).toBe(30);
      expect(result[2]?.amountLocal).toBe(30);
      expect(result.reduce((s, r) => s + r.amountLocal, 0)).toBe(90);
    });

    it('should allocate remainder cents safely to first members when dividing unevenly', () => {
      const result = calculateSplits({
        amountLocal: 100,
        exchangeRate: 1,
        splitMethod: 'equal',
        payerId: 'u1',
        memberIds: ['u1', 'u2', 'u3'],
        allTripMembers: members,
      });

      expect(result).toHaveLength(3);
      expect(result[0]?.amountLocal).toBe(33.34);
      expect(result[1]?.amountLocal).toBe(33.33);
      expect(result[2]?.amountLocal).toBe(33.33);
      const total = Number(
        (result[0]!.amountLocal + result[1]!.amountLocal + result[2]!.amountLocal).toFixed(2),
      );
      expect(total).toBe(100);
    });
  });

  describe('Percentage Splits', () => {
    it('should calculate percentage shares accurately', () => {
      const result = calculateSplits({
        amountLocal: 200,
        exchangeRate: 1.2,
        splitMethod: 'percentage',
        payerId: 'u1',
        members: [
          { userId: 'u1', displayName: 'Alice', percentage: 50 },
          { userId: 'u2', displayName: 'Bob', percentage: 30 },
          { userId: 'u3', displayName: 'Charlie', percentage: 20 },
        ],
      });

      expect(result[0]?.amountLocal).toBe(100);
      expect(result[0]?.amountBase).toBe(120);
      expect(result[1]?.amountLocal).toBe(60);
      expect(result[2]?.amountLocal).toBe(40);
    });

    it('should validate invalid percentages', () => {
      const invalid = validateSplitInputs({
        amountLocal: 100,
        splitMethod: 'percentage',
        members: [
          { userId: 'u1', displayName: 'Alice', percentage: 50 },
          { userId: 'u2', displayName: 'Bob', percentage: 40 },
        ],
      });

      expect(invalid.isValid).toBe(false);
      expect(invalid.error).toContain('Percentages must add up to 100%');
    });
  });

  describe('Shares Splits', () => {
    it('should divide amounts according to ratio of shares', () => {
      const result = calculateSplits({
        amountLocal: 150,
        exchangeRate: 1,
        splitMethod: 'shares',
        payerId: 'u1',
        members: [
          { userId: 'u1', displayName: 'Alice', shares: 3 },
          { userId: 'u2', displayName: 'Bob', shares: 2 },
        ],
      });

      expect(result[0]?.amountLocal).toBe(90);
      expect(result[1]?.amountLocal).toBe(60);
    });
  });

  describe('ARCH-03: Canonical minor-unit & FX parity vectors', () => {
    it('matches exact Hamilton-Hare allocation across fractional weights without float drift', () => {
      expect(allocateMinorUnits(10000, [33.33, 33.33, 33.34])).toEqual([3333, 3333, 3334]);
      expect(allocateMinorUnits(5, [1, 1, 1])).toEqual([2, 2, 1]);
      expect(allocateMinorUnits(1000, [1, 1, 1])).toEqual([334, 333, 333]);
    });

    it('matches zero-decimal (JPY), 3-decimal (KWD), and cross-currency ROUND_HALF_UP conversions', () => {
      const jpySplits = calculateSplits({
        amountLocal: 1000,
        exchangeRate: 1,
        localDecimals: 0,
        baseDecimals: 2,
        splitMethod: 'equal',
        payerId: 'u1',
        memberIds: ['u1', 'u2', 'u3'],
        allTripMembers: members,
      });
      expect(jpySplits.map((s) => s.amountLocal)).toEqual([334, 333, 333]);

      const kwdSplits = calculateSplits({
        amountLocal: 10,
        exchangeRate: 1,
        localDecimals: 3,
        baseDecimals: 3,
        splitMethod: 'equal',
        payerId: 'u1',
        memberIds: ['u1', 'u2', 'u3'],
        allTripMembers: members,
      });
      expect(kwdSplits.map((s) => s.amountLocal)).toEqual([3.334, 3.333, 3.333]);

      const fxSplits = calculateSplits({
        amountLocal: 100,
        exchangeRate: 83.575,
        localDecimals: 2,
        baseDecimals: 2,
        splitMethod: 'percentage',
        payerId: 'u1',
        members: [
          { userId: 'u1', displayName: 'Alice', percentage: 33.33 },
          { userId: 'u2', displayName: 'Bob', percentage: 33.33 },
          { userId: 'u3', displayName: 'Charlie', percentage: 33.34 },
        ],
      });
      expect(fxSplits.map((s) => s.amountLocal)).toEqual([33.33, 33.33, 33.34]);
      const baseSumMinor = fxSplits.reduce((sum, s) => sum + Math.round(s.amountBase * 100), 0);
      expect(baseSumMinor).toBe(835750);
    });
  });
});
