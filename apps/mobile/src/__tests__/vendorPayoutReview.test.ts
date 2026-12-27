import {
  formatRecordedMinor,
  reviewVendorPayoutResponse,
  vendorRecordedWallet,
  vendorReservationValues,
} from '../utils/vendorPayoutReview';
const fixture = {
  vendorAccountId: 'v-fixture',
  regionCode: 'IN',
  payoutAccount: {
    id: 'payout-fixture',
    vendorAccountId: 'v-fixture',
    payoutCurrency: 'KWD',
  },
  summary: {
    currency: 'KWD',
    walletBalanceMinor: '12345',
    pendingEscrowMinor: null,
    balanceEvidence: 'recorded_ledger_only',
    providerVerificationStatus: 'review_required',
    financialOperationsStatus: 'review_required',
    reservationValueBasis: 'recorded_reservation_prices_not_verified_payment',
    reservationValuesByCurrency: {
      completed: [
        { currency: 'JPY', currencyExponent: 0, amountMinor: 12345, count: 1 },
        { currency: 'KWD', currencyExponent: 3, amountMinor: 12345, count: 2 },
        {
          currency: 'XYZ',
          currencyExponent: null,
          amountMinor: null,
          count: 3,
        },
        { currency: null, currencyExponent: null, amountMinor: null, count: 1 },
      ],
      upcoming: [],
      month: [],
    },
  },
};
it('formats actual exponent without rounding huge recorded ledger minor amounts', () => {
  expect(formatRecordedMinor('12345', 'JPY')).toBe('JPY 12,345');
  expect(formatRecordedMinor('12345', 'KWD')).toBe('KWD 12.345');
  expect(formatRecordedMinor('900719925474099312345', 'INR')).toBe(
    'INR 9,007,199,254,740,993,123.45',
  );
  expect(formatRecordedMinor('-123', 'INR')).toBe('-INR 1.23');
  expect(formatRecordedMinor('0', 'KWD')).toBe('KWD 0.000');
  expect(formatRecordedMinor(null, 'KWD')).toBe('Unavailable');
  expect(formatRecordedMinor('123', 'XXX')).toBe('Unavailable');
  expect(formatRecordedMinor('12.3', 'JPY')).toBe('Unavailable');
  expect(formatRecordedMinor('123', 'JPY', 2)).toBe('Unavailable');
});
it('requires explicit current account and region, no legacy available payout inference', () => {
  expect(reviewVendorPayoutResponse(fixture, 'IN')?.vendorAccountId).toBe(
    'v-fixture',
  );
  expect(reviewVendorPayoutResponse(fixture, 'US')).toBeNull();
  expect(
    reviewVendorPayoutResponse({ ...fixture, payoutAccount: null }, 'IN'),
  ).toBeNull();
  expect(
    reviewVendorPayoutResponse(
      {
        ...fixture,
        payoutAccount: { ...fixture.payoutAccount, payoutCurrency: 'JPY' },
      },
      'IN',
    ),
  ).toBeNull();
  expect(
    reviewVendorPayoutResponse(
      {
        ...fixture,
        payoutAccount: { ...fixture.payoutAccount, payoutCurrency: ' kwd ' },
      },
      'IN',
    ),
  ).not.toBeNull();
  expect(
    reviewVendorPayoutResponse(
      { ...fixture, payoutAccount: { vendorAccountId: 'different' } },
      'IN',
    ),
  ).toBeNull();
  expect(vendorRecordedWallet(fixture, 'walletBalanceMinor')).toBe(
    'KWD 12.345',
  );
  expect(vendorRecordedWallet(fixture, 'pendingEscrowMinor')).toBe(
    'Unavailable',
  );
  expect(
    vendorRecordedWallet(
      { summary: { currency: 'INR', completedEarningsMinor: 1000 } },
      'walletBalanceMinor',
    ),
  ).toBe('Unavailable');
  expect(
    vendorRecordedWallet(
      {
        ...fixture,
        summary: { ...fixture.summary, balanceEvidence: undefined },
      },
      'walletBalanceMinor',
    ),
  ).toBe('Unavailable');
});
it('preserves independent known groups and explicitly unknown amounts; never nominal sums', () => {
  expect(vendorReservationValues(fixture, 'completed')).toBe(
    'JPY 12,345 · KWD 12.345 · XYZ amount unavailable (3) · Unknown currency amount unavailable (1)',
  );
  expect(vendorReservationValues(fixture, 'upcoming')).toBe(
    'No recorded reservations',
  );
  expect(
    vendorReservationValues(
      {
        ...fixture,
        summary: { ...fixture.summary, reservationValueBasis: undefined },
      },
      'completed',
    ),
  ).toBe('Unavailable');
});
