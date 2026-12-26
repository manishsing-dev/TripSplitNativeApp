import {
  explicitStopRate,
  nextStopRateDraft,
  parseStopRate,
  reviewedStopRateDraft,
} from '../utils/stopExchangeRate';

describe('WAK-FX-STOP-001 explicit rates', () => {
  it('requires explicit rate for foreign currency and never carries over another pair', () => {
    expect(nextStopRateDraft('INR', 'IDR', 'INR', '1.0')).toBe('');
    expect(nextStopRateDraft('IDR', 'USD', 'INR', '0.005')).toBe('');
    expect(nextStopRateDraft('IDR', 'IDR', 'INR', '0.005')).toBe('0.005');
    expect(nextStopRateDraft('IDR', 'INR', 'INR', '0.005')).toBe('1.0');
    expect(parseStopRate('USD', 'USD', '')).toBe(1);
    expect(parseStopRate('IDR', 'INR', '0.005')).toBe(0.005);
    expect(parseStopRate('IDR', 'INR', '1')).toBe(1);
    for (const raw of [
      '',
      '0',
      '-1',
      '1e-2',
      '1xyz',
      'NaN',
      'Infinity',
      '1.2.3',
      '0.000000001',
      '10000000000',
    ])
      expect(parseStopRate('IDR', 'INR', raw)).toBeNull();
  });
});

it('validates exact same-currency identity and persisted rate precision', () => {
  expect(explicitStopRate('INR', 'INR')).toBe(1);
  expect(explicitStopRate('INR', 'INR', 0)).toBeNull();
  expect(explicitStopRate('INR', 'INR', 2)).toBeNull();
  expect(explicitStopRate('IDR', 'INR')).toBeNull();
  expect(explicitStopRate('IDR', 'INR', 0.005)).toBe(0.005);
  expect(explicitStopRate('IDR', 'INR', 0.00000001)).toBe(0.00000001);
  expect(explicitStopRate('IDR', 'INR', 0.000000001)).toBeNull();
  expect(explicitStopRate('IDR', 'INR', 10000000000)).toBeNull();
});

it('requires fresh explicit review of foreign parity and formats tiny verified rates', () => {
  expect(reviewedStopRateDraft('INR', 'INR', 1)).toBe('1');
  expect(reviewedStopRateDraft('IDR', 'INR', 1)).toBe('');
  expect(reviewedStopRateDraft('IDR', 'INR', 0.00000001)).toBe('0.00000001');
  expect(reviewedStopRateDraft('IDR', 'INR', null)).toBe('');
});
