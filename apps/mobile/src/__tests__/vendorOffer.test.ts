import {
  offerDateLabel,
  offerDisplayState,
  validateOfferForm,
} from '../utils/vendorOffer';
const now = Date.parse('2026-12-27T12:00:00Z');
it('blocks malformed, negative, missing and excessive percentage values', () => {
  for (const value of [
    '',
    '0',
    '-10',
    '150',
    '20oops',
    'Infinity',
    '1e2',
    '2.3.4',
    '0.001',
    '12.345',
  ])
    expect(validateOfferForm('Weekend offer', 'PERCENTAGE', value).valid).toBe(
      false,
    );
  expect(validateOfferForm('Weekend offer', 'PERCENTAGE', '100').amount).toBe(
    100,
  );
  expect(validateOfferForm('Weekend offer', 'PERCENTAGE', '12.5').amount).toBe(
    12.5,
  );
  expect(validateOfferForm('x', 'PERCENTAGE', '10').valid).toBe(false);
});
it('does not send an invalid zero or an old percentage when creating special perks', () => {
  expect(validateOfferForm('Free breakfast', 'SPECIAL', '150')).toEqual({
    titleError: undefined,
    valueError: undefined,
    amount: undefined,
    valid: true,
  });
  expect(validateOfferForm('Flat offer', 'FIXED', '1375.50').amount).toBe(
    1375.5,
  );
  expect(validateOfferForm('Flat offer', 'FIXED', '10abc').valid).toBe(false);
});
it('distinguishes scheduled, active, paused, expired and invalid timestamps', () => {
  expect(
    offerDisplayState(
      { status: 'active', startAt: '2026-12-28T12:00:00Z' },
      now,
    ),
  ).toBe('SCHEDULED');
  expect(
    offerDisplayState({ status: 'active', endAt: '2026-12-27T12:00:00Z' }, now),
  ).toBe('EXPIRED');
  expect(
    offerDisplayState({ status: 'active', endAt: '2026-12-28T12:00:00Z' }, now),
  ).toBe('ACTIVE');
  expect(offerDisplayState({ status: 'inactive' }, now)).toBe('PAUSED');
  expect(offerDisplayState({ status: 'expired' }, now)).toBe('EXPIRED');
  expect(offerDisplayState({ status: 'active', endAt: 'invalid' }, now)).toBe(
    'UNKNOWN',
  );
  expect(offerDateLabel('2026-12-28T17:30:00+05:30')).toBe(
    '2026-12-28 12:00 UTC',
  );
});
