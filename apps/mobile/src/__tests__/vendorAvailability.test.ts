import {
  availabilityOverrideInput,
  availabilityRulePrice,
  savedRulesOnDay,
} from '../utils/vendorAvailability';
import type {
  BusinessService,
  ServiceAvailabilityOverride,
} from '../types/local.types';
const room = (currency: 'JPY' | 'KWD' | 'INR') =>
  ({
    id: currency,
    businessId: 'synthetic',
    currency,
    basePriceMinor: 1000,
    priceMinor: 1000,
    totalInventory: 4,
  }) as BusinessService;
const rule = (id: string, serviceId: string | null, minor = 12500) =>
  ({
    id,
    businessId: 'synthetic',
    serviceId,
    startDate: '2026-12-20T00:00:00Z',
    endDate: '2026-12-22T00:00:00Z',
    isBlocked: false,
    priceOverrideMinor: minor,
  }) as ServiceAvailabilityOverride;
it('uses exact JPY and KWD exponent and no currency fallback', () => {
  expect(availabilityOverrideInput('1375', '4', room('JPY'))).toEqual({
    priceOverrideMinor: 1375,
    unitsAvailableOverride: 4,
  });
  expect(availabilityOverrideInput('1.375', '0', room('KWD'))).toEqual({
    priceOverrideMinor: 1375,
    unitsAvailableOverride: 0,
  });
  expect(availabilityOverrideInput('1.375', '', room('JPY'))).toBeNull();
  expect(availabilityOverrideInput('12', '', undefined)).toBeNull();
  expect(
    availabilityOverrideInput('12', '', { ...room('JPY'), currency: 'XXX' }),
  ).toBeNull();
});
it('rejects malformed, fractional, negative, and over-capacity units', () => {
  for (const x of ['1.5', '2abc', '-1', '5', '1e1', 'Infinity'])
    expect(availabilityOverrideInput('', x, room('INR'))).toBeNull();
});
it('does not declare a winner where multiple service and whole-business rules overlap', () => {
  const all = [
    rule('a', null),
    rule('b', 'JPY'),
    rule('c', 'KWD'),
    { ...rule('cross', 'JPY'), businessId: 'other' },
  ];
  expect(
    savedRulesOnDay(all, '2026-12-21', 'synthetic', 'JPY').map(x => x.id),
  ).toEqual(['a', 'b']);
  expect(savedRulesOnDay(all, '2026-12-22', 'synthetic', 'JPY')).toEqual([]);
  expect(availabilityRulePrice(all[0], [room('JPY'), room('KWD')])).toBe(
    'Rate needs review',
  );
  expect(availabilityRulePrice(all[1], [room('JPY')])).toBe('JPY 12500');
  expect(availabilityRulePrice(all[2], [room('KWD')])).toBe('KWD 12.500');
});
