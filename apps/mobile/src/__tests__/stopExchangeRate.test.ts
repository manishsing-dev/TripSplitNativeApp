import { nextStopRateDraft, parseStopRate } from '../utils/stopExchangeRate';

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
    ])
      expect(parseStopRate('IDR', 'INR', raw)).toBeNull();
  });
});
