import {
  bookingSnapshotMoney,
  formatBookingSnapshotMoney,
  bookingExpenseDraftParams,
  bookingExpenseDraftFromParams,
  bookingExpenseDraftAmount,
  visibleBookingTrips,
} from '../utils/bookingSnapshotMoney';

it.each([
  ['JPY', 20000, 20000, 'JPY 20,000'],
  ['KWD', 1234, 1.234, 'KWD 1.234'],
  ['INR', 1234, 12.34, 'INR 12.34'],
  ['IDR', 2000000, 20000, 'IDR 20,000.00'],
  ['VND', 15000, 15000, 'VND 15,000'],
  ['BHD', 1234, 1.234, 'BHD 1.234'],
])(
  'decodes saved %s minor amount using backend exponent',
  (currency, minor, major, label) => {
    expect(bookingSnapshotMoney(minor, currency)).toMatchObject({
      currency,
      minor,
      major,
    });
    expect(formatBookingSnapshotMoney(minor, currency)).toBe(label);
  },
);
it('does not invent denomination, unsupported exponent or zero for missing saved amounts', () => {
  for (const currency of [undefined, null, '', 'ZZZ']) {
    expect(bookingSnapshotMoney(1234, currency)).toBeNull();
    expect(formatBookingSnapshotMoney(1234, currency)).toBe(
      'Amount unavailable',
    );
  }
  for (const minor of [undefined, null, -1, 0.5, Infinity, 2147483648]) {
    expect(bookingSnapshotMoney(minor, 'INR')).toBeNull();
  }
  expect(formatBookingSnapshotMoney(0, 'JPY')).toBe('JPY 0');
  expect(bookingExpenseDraftAmount(bookingSnapshotMoney(0, 'JPY'), 'JPY')).toBe(
    '',
  );
  expect(bookingExpenseDraftParams(1234, undefined)).toEqual({
    bookingDraft: 'true',
  });
});
it('passes authoritative source pair and only prefills an exact matching selected stop', () => {
  const params = bookingExpenseDraftParams(2000000, 'IDR');
  expect(params).toEqual({
    bookingDraft: 'true',
    bookingCurrency: 'IDR',
    bookingAmountMinor: '2000000',
  });
  const snapshot = bookingExpenseDraftFromParams('2000000', 'IDR');
  expect(bookingExpenseDraftAmount(snapshot, 'INR')).toBe('');
  expect(bookingExpenseDraftAmount(snapshot, 'IDR')).toBe('20000.00');
  expect(bookingExpenseDraftFromParams('2e6', 'IDR')).toBeNull();
  expect(bookingExpenseDraftFromParams('2000000', undefined)).toBeNull();
});
it('uses all authorized pages, excluding archived/invalid or duplicate trip IDs', () => {
  expect(
    visibleBookingTrips({
      pages: [
        { trips: [{ _id: 'a' }, { _id: 'archived', isArchived: true }] },
        { trips: [{ id: 'b' }, { _id: 'a' }, { _id: 123 }] },
      ],
    }),
  ).toEqual([{ _id: 'a' }, { id: 'b' }]);
});
