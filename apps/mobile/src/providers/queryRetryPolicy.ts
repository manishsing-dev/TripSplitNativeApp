import { AccountSessionChangedError } from '../db/sessionEpoch';

/** The API transport owns its bounded retry budget. Do not multiply it at the
 * default query layer. Only an unrelated local query error may retry once. */
export function shouldRetryQuery(
  failureCount: number,
  error: unknown,
): boolean {
  const failure = error as {
    statusCode?: number;
    response?: { status?: number };
    code?: string;
    name?: string;
  } | null;
  const status = failure?.statusCode || failure?.response?.status;
  if (
    error instanceof AccountSessionChangedError ||
    status === 401 ||
    status === 403 ||
    failure?.code === 'NETWORK_OFFLINE' ||
    failure?.code === 'ERR_CANCELED' ||
    failure?.code === 'SESSION_CHANGED' ||
    failure?.name === 'ApiError'
  )
    return false;
  return failureCount < 1;
}
