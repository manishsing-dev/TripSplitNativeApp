/** Account session recovery is deliberately stricter than a generic HTTP 401.
 * Role/feature authorization errors must not sign out a valid user; explicit
 * backend JWT expiry/revocation applies even on vendor/admin routes. */
export const REAUTH_MESSAGE = 'Your session expired. Please sign in again.';
export const RENEWAL_UNKNOWN_MESSAGE =
  'Your session could not be renewed safely. Please sign in again.';
type Denial = { status?: number; code?: string; message?: string };
const authAction =
  /\/auth\/(?:login|register|refresh-token|logout(?:-all)?|send-password-reset|send-verification-email|verify-2fa(?:-login)?|2fa\/verify-login)(?:\/|$)/i;
export function isSessionEndpoint(path: string) {
  return authAction.test(path.split(/[?#]/, 1)[0]);
}
export function classifyAccessDenial(
  path: string,
  denial: Denial,
  hasAccessToken: boolean,
  retried = false,
): 'ignore' | 'refresh' | 'expire' {
  if (!hasAccessToken || denial.status !== 401 || isSessionEndpoint(path))
    return 'ignore';
  const message = String(denial.message || '').toLowerCase();
  const code = String(denial.code || '').toUpperCase();
  if (
    code === 'SESSION_REVOKED' ||
    code === 'ACCOUNT_DEACTIVATED' ||
    /session (?:has been )?revoked|account (?:is |has been )?(?:deactivated|no longer active)|user no longer exists|account not found or has been deactivated/.test(
      message,
    )
  )
    return 'expire';
  const explicit =
    !/firebase (?:id )?token/.test(message) &&
    ([
      'TOKEN_EXPIRED',
      'ACCESS_TOKEN_EXPIRED',
      'INVALID_TOKEN',
      'SESSION_EXPIRED',
    ].includes(code) ||
      /(?:access |authentication )?token (?:has |is )?expired|jwt expired|invalid token\. please login again|invalid authentication token|invalid token type\. use access token|token verification failed/.test(
        message,
      ));
  const roleScoped =
    /vendor|admin|business|\/auth\/me\/(?:password|2fa)(?:\/|$)/i.test(
      path.split(/[?#]/, 1)[0],
    );
  if (roleScoped && !explicit) return 'ignore';
  return retried ? 'expire' : 'refresh';
}
export function sessionTransportDenial(error: unknown): Denial {
  const e = error as {
    statusCode?: number;
    code?: string;
    message?: string;
    response?: {
      status?: number;
      data?: {
        code?: string;
        message?: string;
        error?: { code?: string; message?: string };
      };
    };
  } | null;
  const payload = e?.response?.data;
  return {
    status: e?.response?.status ?? e?.statusCode,
    code: payload?.code ?? payload?.error?.code ?? e?.code,
    message: payload?.message ?? payload?.error?.message ?? e?.message,
  };
}
/** JWT decode only predicts when to attempt renewal; never authorizes data. */
export function tokenLooksExpired(token: string, now = Date.now()): boolean {
  try {
    const payload = token.split('.')[1];
    if (!payload || typeof globalThis.atob !== 'function') return false;
    const base = payload
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(payload.length / 4) * 4, '=');
    const value = JSON.parse(globalThis.atob(base));
    return (
      typeof value.exp === 'number' &&
      Number.isFinite(value.exp) &&
      value.exp * 1000 <= now
    );
  } catch {
    return false;
  }
}
