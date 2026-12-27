import {
  normalizeReviewedPhone,
  reviewContactChallenge,
  confirmedContactChallenge,
} from '../utils/vendorContactChallenge';
it('verifies target and channel without exposing server dev codes', () => {
  const now = 1000,
    phone = '+919123456780';
  expect(normalizeReviewedPhone('+91 91234-56780')).toBe(phone);
  expect(normalizeReviewedPhone('9123456780')).toBeNull();
  const response = {
    success: true,
    data: {
      sent: true,
      phone,
      channel: 'sms',
      expiresInSeconds: 600,
      devOtp: '000000',
    },
  };
  const challenge = reviewContactChallenge(response, 'sms', phone, now);
  expect(challenge).toEqual({ channel: 'sms', phone, expiresAt: 601000 });
  expect(JSON.stringify(challenge)).not.toContain('000000');
  expect(reviewContactChallenge(response, 'email', null, now)).toBeNull();
  expect(
    reviewContactChallenge(response, 'sms', '+911234567890', now),
  ).toBeNull();
  expect(
    reviewContactChallenge(
      { success: true, data: { ...response.data, sent: false } },
      'sms',
      phone,
      now,
    ),
  ).toBeNull();
  expect(
    confirmedContactChallenge(
      { success: true, data: { verified: true, channel: 'sms', phone } },
      challenge!,
    ),
  ).toBe(true);
  expect(
    confirmedContactChallenge(
      { success: true, data: { verified: false, channel: 'sms', phone } },
      challenge!,
    ),
  ).toBe(false);
  expect(
    confirmedContactChallenge(
      { success: true, data: { verified: true, channel: 'email', phone } },
      challenge!,
    ),
  ).toBe(false);
});
