export type VerifiedTokenPair = {
  accessToken: string;
  refreshToken: string;
  expiresAt?: string;
};

export function readVerifiedTokenPair(
  input: unknown,
): VerifiedTokenPair | null {
  if (!input || typeof input !== 'object') return null;
  const value = input as Partial<VerifiedTokenPair>;
  if (
    typeof value.accessToken !== 'string' ||
    !value.accessToken ||
    typeof value.refreshToken !== 'string' ||
    !value.refreshToken ||
    (value.expiresAt !== undefined && typeof value.expiresAt !== 'string')
  )
    return null;
  return {
    accessToken: value.accessToken,
    refreshToken: value.refreshToken,
    ...(value.expiresAt ? { expiresAt: value.expiresAt } : {}),
  };
}

/** Backend auth.controller refreshToken: {success:true,data:{tokens}}. */
export function readRefreshResponse(input: unknown): VerifiedTokenPair | null {
  if (!input || typeof input !== 'object') return null;
  const response = input as { success?: boolean; data?: { tokens?: unknown } };
  return response.success === true
    ? readVerifiedTokenPair(response.data?.tokens)
    : null;
}
