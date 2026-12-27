export type ContactChannel = 'sms' | 'email';
export type ContactChallenge = {
  channel: ContactChannel;
  phone?: string;
  expiresAt: number;
};
export const normalizeReviewedPhone = (phone: string) => {
  const value = phone.trim().replace(/[\s()-]/g, '');
  return /^\+[1-9]\d{7,14}$/.test(value) ? value : null;
};

/** Never store or surface a development OTP supplied by a server response. */
export function reviewContactChallenge(
  response: unknown,
  channel: ContactChannel,
  phone: string | null,
  now: number,
): ContactChallenge | null {
  const root = response as { success?: unknown; data?: any } | null;
  const data = root?.data;
  if (
    root?.success !== true ||
    data?.sent !== true ||
    data.channel !== channel ||
    !Number.isSafeInteger(data.expiresInSeconds) ||
    data.expiresInSeconds <= 0 ||
    data.expiresInSeconds > 3600
  )
    return null;
  if (
    channel === 'sms' &&
    (!phone ||
      typeof data.phone !== 'string' ||
      normalizeReviewedPhone(data.phone) !== phone)
  )
    return null;
  return {
    channel,
    ...(channel === 'sms' ? { phone: phone! } : {}),
    expiresAt: now + data.expiresInSeconds * 1000,
  };
}
export function confirmedContactChallenge(
  response: unknown,
  challenge: ContactChallenge,
) {
  const root = response as { success?: unknown; data?: any } | null;
  const data = root?.data;
  return (
    root?.success === true &&
    data?.verified === true &&
    data.channel === challenge.channel &&
    (challenge.channel !== 'sms' ||
      (typeof data.phone === 'string' &&
        normalizeReviewedPhone(data.phone) === challenge.phone))
  );
}
