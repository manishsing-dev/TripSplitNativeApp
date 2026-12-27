import {
  parseVendorServiceMinor,
  savedVendorServicePrice,
  vendorServicePriceInput,
  reviewVendorPriceUpdate,
  verifyDraftVendorPrice,
} from '../utils/vendorServicePrice';
import { businessServiceFormSchema } from '../utils/businessValidation';

it.each([
  ['JPY', '123', 123],
  ['KWD', '12.345', 12345],
  ['INR', '12.34', 1234],
  ['INR', '0', 0],
  ['KWD', '0.000', 0],
])('writes exact %s entered amount', (code, raw, expected) => {
  expect(parseVendorServiceMinor(raw, code)).toBe(expected);
});
it.each([
  ['JPY', '1.2'],
  ['KWD', '1.2345'],
  ['INR', ''],
  ['INR', '1e2'],
  ['INR', '-4'],
  ['INR', '2a'],
  ['INR', '21474836.48'],
  ['XXX', '12'],
  ['', '12'],
])('rejects unknown or invalid %s %s rather than coercing', (code, raw) => {
  expect(parseVendorServiceMinor(raw, code)).toBeNull();
});
it('preserves exact existing denomination and omits unchanged or unknown amount from nonprice patch', () => {
  const row = { basePriceMinor: 12345, currency: 'KWD' };
  expect(vendorServicePriceInput(row)).toBe('12.345');
  const saved = savedVendorServicePrice(row);
  expect(reviewVendorPriceUpdate(saved, '12.345')).toEqual({ valid: true });
  expect(reviewVendorPriceUpdate(saved, '12.346')).toEqual({
    valid: true,
    basePriceMinor: 12346,
  });
  expect(reviewVendorPriceUpdate(saved, '12.3456')).toEqual({ valid: false });
  expect(
    savedVendorServicePrice({
      basePriceMinor: 12345,
      priceMinor: 12346,
      currency: 'KWD',
    }),
  ).toBeNull();
  expect(
    savedVendorServicePrice({ basePriceMinor: 1, currency: 'XXX' }),
  ).toBeNull();
  expect(reviewVendorPriceUpdate(null, '')).toEqual({ valid: true });
  expect(reviewVendorPriceUpdate(null, '12')).toEqual({ valid: false });
  expect(vendorServicePriceInput({ basePriceMinor: 0, currency: 'INR' })).toBe(
    '0.00',
  );
});
it('never silently reinterprets a legacy draft or moved region', () => {
  expect(
    verifyDraftVendorPrice({
      price: '12.345',
      currency: 'KWD',
      priceMinor: 12345,
    }),
  ).toBe(true);
  expect(
    verifyDraftVendorPrice({
      price: '12.345',
      currency: 'INR',
      priceMinor: 12345,
    }),
  ).toBe(false);
  expect(verifyDraftVendorPrice({ price: '12', priceMinor: 1200 })).toBe(false);
  expect(
    verifyDraftVendorPrice({ price: '0', currency: 'JPY', priceMinor: 0 }),
  ).toBe(true);
  expect(
    businessServiceFormSchema.safeParse({
      serviceName: 'Test service',
      priceMinor: 123,
    }).success,
  ).toBe(false);
});
