import {
  reviewServiceListingPrice,
  reviewBusinessListingPrice,
  formatListingPrice,
  formatListingShare,
  listingPriceMatchesBucket,
  sortListingPricesWithinCurrency,
} from '../utils/listingPrice';

const service = (
  currency: string | undefined,
  minor: number,
  priceUnit = 'night',
): any => ({
  id: 'service-fixture',
  currency,
  basePriceMinor: minor,
  priceMinor: minor,
  priceUnit,
});
const business = (
  id: string,
  currency: string | undefined,
  minor: number,
) => ({
  id,
  businessName: id,
  currency,
  priceMinor: minor,
});
it.each([
  ['JPY', 12345, 'JPY 12,345'],
  ['KWD', 12345, 'KWD 12.345'],
  ['INR', 12345, 'INR 123.45'],
])(
  'uses actual %s source exponent and exact minor amount',
  (currency, minor, text) => {
    expect(
      formatListingPrice(
        reviewServiceListingPrice(service(currency as string, minor as number)),
      ),
    ).toBe(text);
    expect(
      formatListingPrice(
        reviewBusinessListingPrice(
          business('a', currency as string, minor as number),
        ),
      ),
    ).toBe(text);
  },
);
it('unknown or conflicting service denomination and mixed business service minima are unavailable', () => {
  expect(reviewServiceListingPrice(service(undefined, 12345))).toBeNull();
  expect(reviewServiceListingPrice(service('XXX', 12345))).toBeNull();
  expect(reviewServiceListingPrice(service('INR', -1))).toBeNull();
  expect(reviewServiceListingPrice(service('INR', 0))).toBeNull();
  expect(
    reviewServiceListingPrice({ ...service('INR', 12345), priceMinor: 12500 }),
  ).toBeNull();
  const mixed = {
    id: 'mixed',
    services: [service('JPY', 120), service('KWD', 1000)],
  };
  expect(reviewBusinessListingPrice(mixed as any)).toBeNull();
  expect(
    reviewBusinessListingPrice({
      ...mixed,
      priceMinor: 120,
      currency: 'JPY',
    } as any),
  ).toBeNull();
  expect(
    reviewBusinessListingPrice({
      services: [service('INR', 1000), service(undefined, 2000)],
    } as any),
  ).toBeNull();
  expect(
    reviewBusinessListingPrice({
      services: [service('INR', 1000, 'night'), service('INR', 2000, 'person')],
    } as any),
  ).toBeNull();
  expect(
    reviewBusinessListingPrice({
      services: [service('KWD', 12345), service('KWD', 1000)],
    } as any),
  ).toMatchObject({ currency: 'KWD', minor: 1000, major: 1, unit: 'night' });
});
it('exact per-person range preserves all minor units rather than double rounding', () => {
  expect(
    formatListingShare(reviewServiceListingPrice(service('JPY', 101)), 2),
  ).toBe('JPY 50 – JPY 51');
  expect(
    formatListingShare(reviewServiceListingPrice(service('KWD', 1001)), 2),
  ).toBe('KWD 0.500 – KWD 0.501');
  expect(
    formatListingShare(reviewServiceListingPrice(service('INR', 400000)), 4),
  ).toBe('INR 1,000.00');
});
it('budget bounds only compare exact known same currency and reject unavailable/missing/invalid bounds', () => {
  const jpy = reviewServiceListingPrice(service('JPY', 1500));
  const kwd = reviewServiceListingPrice(service('KWD', 1500));
  const bucket = { minMinor: 1000, maxMinor: 2000 };
  expect(listingPriceMatchesBucket(jpy, 'JPY', bucket)).toBe(true);
  expect(listingPriceMatchesBucket(kwd, 'JPY', bucket)).toBe(false);
  expect(listingPriceMatchesBucket(jpy, undefined, bucket)).toBe(false);
  expect(listingPriceMatchesBucket(null, 'JPY', bucket)).toBe(false);
  expect(
    listingPriceMatchesBucket(jpy, 'JPY', { minMinor: 2000, maxMinor: 1000 }),
  ).toBe(false);
  expect(listingPriceMatchesBucket(jpy, 'JPY', {})).toBe(false);
});
it('price sort preserves positions across mixed and unknown currencies while sorting same-currency rows', () => {
  const rows = [
    business('j-high', 'JPY', 5000),
    business('k-low', 'KWD', 1000),
    business('unknown', undefined, 1),
    business('i-high', 'INR', 20000),
    business('j-low', 'JPY', 100),
    business('k-high', 'KWD', 9999),
    business('i-low', 'INR', 1000),
  ];
  const asc = sortListingPricesWithinCurrency(
    rows,
    row => reviewBusinessListingPrice(row),
    true,
  );
  expect(asc.map(r => r.id)).toEqual([
    'j-low',
    'k-low',
    'unknown',
    'i-low',
    'j-high',
    'k-high',
    'i-high',
  ]);
  const desc = sortListingPricesWithinCurrency(
    rows,
    row => reviewBusinessListingPrice(row),
    false,
  );
  expect(desc.map(r => r.id)).toEqual([
    'j-high',
    'k-high',
    'unknown',
    'i-high',
    'j-low',
    'k-low',
    'i-low',
  ]);
  expect(rows[0].id).toBe('j-high');
});
