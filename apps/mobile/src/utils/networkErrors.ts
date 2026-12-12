/**
 * Shared network error classifiers used by offline-first hooks and SyncEngine.
 */
export function isTransientOfflineError(error: any): boolean {
  if (!error) return false;
  if (
    error.code === 'NETWORK_OFFLINE' ||
    error.code === 'NETWORK_ERROR' ||
    error.code === 'TIMEOUT' ||
    error.code === 'ECONNABORTED' ||
    error.code === 'ERR_NETWORK'
  ) {
    return true;
  }
  const msg = String(error.message || '').toLowerCase();
  if (msg.includes('offline') || msg.includes('network error')) {
    return true;
  }
  const status = error.statusCode ?? error.response?.status;
  if (typeof status === 'number') {
    return status === 0;
  }
  return !error.response;
}

export function isHttpNotFoundError(error: any): boolean {
  const status = error?.statusCode ?? error?.response?.status;
  return status === 404;
}
