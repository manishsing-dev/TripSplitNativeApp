import { getSessionEpoch, onSyncAccountChange } from '../../db/sessionEpoch';
import axios, {
  AxiosInstance,
  AxiosRequestConfig,
  AxiosError,
  AxiosResponse,
} from 'axios';
import config from '../../config';
import { storage } from '../../utils/storage';
import { appLogger } from '../logger/appLogger';

interface CachedGetEntry {
  etag?: string;
  data: any;
  headers: Record<string, string>;
  status: number;
}

const MAX_GET_ETAG_CACHE_ENTRIES = 120;
const getEtagCache = new Map<string, CachedGetEntry>();
const pendingReads = new Set<AbortController>();

function hashScopeToken(raw: string): string {
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

export function clearApiEtagCache(): void {
  getEtagCache.clear();
  for (const read of pendingReads) read.abort();
  pendingReads.clear();
}
// Bind eviction and cancellation to the actual account boundary, not simply
// whichever sign-out/auth path happened to call a manual cache reset.
if (typeof onSyncAccountChange === 'function') {
  onSyncAccountChange(clearApiEtagCache);
}

function buildGetCacheKey(
  url: string,
  headers: Record<string, string>,
): string {
  const region =
    headers['X-Region-Code'] || headers['x-region-code'] || 'DEFAULT';
  const authHeader = readHeaderCaseInsensitive(headers, 'authorization');
  const authScope = authHeader ? hashScopeToken(authHeader) : 'anon';
  return `${getSessionEpoch()}:${authScope}:${region}:${url}`;
}

function readHeaderCaseInsensitive(
  headers: Record<string, any> | undefined,
  name: string,
): string | undefined {
  if (!headers) return undefined;
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target && v !== undefined && v !== null) {
      return String(v);
    }
  }
  return undefined;
}

function setCachedGetEntry(key: string, entry: CachedGetEntry): void {
  if (getEtagCache.has(key)) {
    getEtagCache.delete(key);
  } else if (getEtagCache.size >= MAX_GET_ETAG_CACHE_ENTRIES) {
    const oldestKey = getEtagCache.keys().next().value;
    if (oldestKey !== undefined) {
      getEtagCache.delete(oldestKey);
    }
  }
  getEtagCache.set(key, entry);
}

function isEmptyPayload(data: unknown): boolean {
  if (data === undefined || data === null || data === '') return true;
  if (
    typeof data === 'object' &&
    !Array.isArray(data) &&
    Object.keys(data as Record<string, unknown>).length === 0
  ) {
    return true;
  }
  return false;
}

export function clearApiResponseCache(): void {
  getEtagCache.clear();
}

/**
 * Native fetch()-backed Axios adapter for React Native (Android OkHttp / iOS NSURLSession).
 * Avoids axios XHR adapter issues on RN 0.86 while preserving interceptors, timeouts, and AxiosError shape.
 */
export async function reactNativeFetchAdapter(
  reqConfig: AxiosRequestConfig,
): Promise<AxiosResponse> {
  const epoch = requestEpoch(reqConfig);
  assertApiSession(epoch);
  const fullUrl = axios.getUri(reqConfig);
  const method = (reqConfig.method ?? 'GET').toUpperCase();
  const timeoutMs = reqConfig.timeout ?? 45000;

  const headers: Record<string, string> = {};
  const rawHeaders =
    reqConfig.headers && typeof (reqConfig.headers as any).toJSON === 'function'
      ? (reqConfig.headers as any).toJSON()
      : (reqConfig.headers as Record<string, any> | undefined);

  if (rawHeaders) {
    for (const [key, val] of Object.entries(rawHeaders)) {
      if (val !== undefined && val !== null) {
        headers[key] = String(val);
      }
    }
  }

  const binary = reqConfig.responseType === 'blob';
  const cacheKey =
    method === 'GET' && !binary && !(reqConfig as any)._skipEtagCache
      ? buildGetCacheKey(fullUrl, headers)
      : null;
  if (
    cacheKey &&
    !readHeaderCaseInsensitive(headers, 'If-None-Match') &&
    !(reqConfig as any)._skipEtagCache
  ) {
    const cached = getEtagCache.get(cacheKey);
    if (cached?.etag) {
      headers['If-None-Match'] = cached.etag;
    }
  }

  let body: any = undefined;
  if (reqConfig.data !== undefined && !['GET', 'HEAD'].includes(method)) {
    if (typeof FormData !== 'undefined' && reqConfig.data instanceof FormData) {
      body = reqConfig.data;
      delete headers['Content-Type'];
      delete headers['content-type'];
    } else if (typeof reqConfig.data === 'string') {
      body = reqConfig.data;
    } else {
      body = JSON.stringify(reqConfig.data);
    }
  }

  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  if (method === 'GET' && controller) pendingReads.add(controller);
  let timedOut = false;
  const timer =
    controller && timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  try {
    const res = await fetch(fullUrl, {
      method,
      headers,
      body,
      signal: controller?.signal,
    });

    const blob =
      binary && res.status >= 200 && res.status < 300
        ? await res.blob()
        : undefined;
    const rawText = blob ? '' : await res.text();
    assertApiSession(epoch);
    if (controller?.signal.aborted && !timedOut) {
      throw new AxiosError(
        'Read canceled',
        AxiosError.ERR_CANCELED,
        reqConfig as any,
      );
    }
    let parsedData: any = rawText;
    if (rawText) {
      try {
        parsedData = JSON.parse(rawText);
      } catch {
        parsedData = rawText;
      }
    } else {
      parsedData = blob ?? {};
    }

    const resHeaders: Record<string, string> = {};
    try {
      res.headers?.forEach?.((value: string, key: string) => {
        resHeaders[key] = value;
      });
    } catch {
      // Ignore header iteration quirks in RN fetch polyfills
    }

    if (cacheKey && res.status >= 200 && res.status < 300) {
      const responseEtag = readHeaderCaseInsensitive(resHeaders, 'etag');
      if (responseEtag) {
        setCachedGetEntry(cacheKey, {
          etag: responseEtag,
          data: parsedData,
          headers: resHeaders,
          status: res.status,
        });
      }
    }

    if (cacheKey && res.status === 304) {
      const cached = getEtagCache.get(cacheKey);
      if (cached && isEmptyPayload(parsedData)) {
        parsedData = cached.data;
      }
    }

    const axiosRes: AxiosResponse = {
      data: parsedData,
      status: res.status,
      statusText: res.statusText || '',
      headers: resHeaders,
      config: reqConfig as any,
      request: null,
    };

    const isValidStatus =
      typeof reqConfig.validateStatus === 'function'
        ? reqConfig.validateStatus(res.status)
        : (res.status >= 200 && res.status < 300) ||
          (method === 'GET' && res.status === 304);

    if (!isValidStatus) {
      throw new AxiosError(
        `Request failed with status code ${res.status}`,
        res.status >= 500
          ? AxiosError.ERR_BAD_RESPONSE
          : AxiosError.ERR_BAD_REQUEST,
        reqConfig as any,
        null,
        axiosRes,
      );
    }

    return axiosRes;
  } catch (err: any) {
    assertApiSession(epoch);
    if (controller?.signal.aborted && !timedOut) {
      throw new AxiosError(
        'Read canceled',
        AxiosError.ERR_CANCELED,
        reqConfig as any,
      );
    }
    if (err instanceof AxiosError) {
      throw err;
    }
    if (timedOut || err?.name === 'AbortError') {
      throw new AxiosError(
        `timeout of ${timeoutMs}ms exceeded`,
        AxiosError.ECONNABORTED,
        reqConfig as any,
      );
    }
    throw new AxiosError(
      `${err?.message || 'Network Error'} [${method} ${fullUrl}]`,
      AxiosError.ERR_NETWORK,
      reqConfig as any,
    );
  } finally {
    if (controller) pendingReads.delete(controller);
    if (timer) clearTimeout(timer);
  }
}

// Stamp at invocation, before Axios schedules asynchronous request interceptors.
function sessionConfig(config: AxiosRequestConfig | undefined, epoch: number) {
  // Axios merges its default 2xx validateStatus even when the caller omitted
  // one. Stamp the caller's intent before merging; strict fresh-membership
  // checks retain their explicit 200-only validator.
  return {
    ...config,
    _sessionEpoch: epoch,
    _allowNotModified: config?.validateStatus === undefined,
  };
}

function requestEpoch(config?: AxiosRequestConfig) {
  return (
    (config as (AxiosRequestConfig & { _sessionEpoch?: number }) | undefined)
      ?._sessionEpoch ?? getSessionEpoch()
  );
}

function assertApiSession(epoch: number) {
  if (getSessionEpoch() !== epoch) {
    throw new ApiError(
      'Request canceled because the session changed',
      409,
      'SESSION_CHANGED',
    );
  }
}

// Lazy getter to avoid circular dependency: client.ts ↔ auth.store.ts ↔ api/index.ts
const getAuthStore = () => require('../../stores/auth.store').useAuthStore;
// Lazy getter to avoid circular dependency: client.ts ↔ networkState.ts ↔ syncEngine.ts ↔ client.ts
const getNetworkStateService = () => {
  try {
    return require('../network/networkState').networkStateService;
  } catch {
    return null;
  }
};

// ============================================================
// Types
// ============================================================

export interface ApiResponse<T = any> {
  invitations?: any;
  invitation?: any;
  success: boolean;
  message?: string;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: any;
  };
  timestamp: string;
}

export interface PaginatedResponse<T> {
  data?: T[];
  expenses?: T[];
  notifications?: T[];
  receipts?: T[];
  trips?: T[];
  users?: T[];
  totalAmount?: number;
  pagination: {
    total: number;
    page: number;
    limit: number;
    pages: number;
    hasMore?: boolean;
  };
}

export class ApiError extends Error {
  statusCode: number;
  code: string;
  details?: any;

  constructor(
    message: string,
    statusCode: number,
    code: string,
    details?: any,
  ) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

// ============================================================
// API Client
// ============================================================

class ApiClient {
  private client: AxiosInstance;
  private refreshEpoch = -1;
  private refreshPromise: Promise<string> | null = null;
  private readonly maxTransientRetries = 2;
  private activeRegionCode: 'IN' | 'EU' | 'US' | 'SEA' = 'IN';

  public setRegionCode(regionCode: 'IN' | 'EU' | 'US' | 'SEA'): void {
    this.activeRegionCode = regionCode;
  }

  public getRegionCode(): 'IN' | 'EU' | 'US' | 'SEA' {
    return this.activeRegionCode;
  }

  constructor() {
    const isJest =
      typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);

    this.client = axios.create({
      baseURL: config.API_URL,
      timeout: config.API_TIMEOUT,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      ...(!isJest ? { adapter: reactNativeFetchAdapter } : {}),
    });

    this.setupInterceptors();
  }

  private isRetryableTransientError(
    error: AxiosError,
    reqConfig?: AxiosRequestConfig & { _retryCount?: number },
  ): boolean {
    if (
      !reqConfig ||
      (reqConfig as AxiosRequestConfig & { _skipTransientRetry?: boolean })
        ._skipTransientRetry
    )
      return false;
    const attempt = reqConfig._retryCount ?? 0;
    if (attempt >= this.maxTransientRetries) return false;
    if (
      (error as any)?.code === 'NETWORK_OFFLINE' ||
      error.code === 'ERR_CANCELED'
    ) {
      return false;
    }

    const method = (reqConfig.method ?? 'GET').toUpperCase();
    const hasIdempotencyKey = Boolean(
      reqConfig.headers &&
      (reqConfig.headers['Idempotency-Key'] ||
        reqConfig.headers['idempotency-key']),
    );
    const isSafeMethod = ['GET', 'HEAD', 'OPTIONS'].includes(method);
    if (!isSafeMethod && !hasIdempotencyKey) return false;

    const status = error.response?.status;
    if (!status) return true; // network timeout / socket reset
    return [408, 429, 500, 502, 503, 504].includes(status);
  }

  private reportTelemetryIfFatal(
    apiError: ApiError,
    method: string,
    path: string,
  ): void {
    if (apiError.statusCode > 0 && apiError.statusCode < 500) return;
    if (apiError.code === 'NETWORK_OFFLINE' || path.includes('/dev/logs'))
      return;
    try {
      const crashlytics = require('@react-native-firebase/crashlytics').default;
      if (typeof crashlytics === 'function') {
        const instance = crashlytics();
        instance?.log?.(
          `[API] ${method} ${path} -> ${apiError.statusCode} [${apiError.code}]`,
        );
        instance?.recordError?.(apiError);
      }
    } catch {
      // Crashlytics unavailable in Jest / web environments
    }
  }

  // ============================================================
  // Interceptors
  // ============================================================

  private setupInterceptors(): void {
    // ── REQUEST INTERCEPTOR ──────────────────────────────────
    this.client.interceptors.request.use(
      async axiosConfig => {
        const epoch = requestEpoch(axiosConfig);
        assertApiSession(epoch);
        const isJest =
          typeof process !== 'undefined' &&
          Boolean(process.env?.JEST_WORKER_ID);
        if (!isJest && typeof fetch === 'function') {
          axiosConfig.adapter = reactNativeFetchAdapter;
        }

        const url = axiosConfig.url ?? '';
        const method = (axiosConfig.method ?? 'GET').toUpperCase();
        const requestId = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(
          /[xy]/g,
          c => {
            const r = (Math.random() * 16) | 0;
            const v = c === 'x' ? r : (r & 0x3) | 0x8;
            return v.toString(16);
          },
        );
        (axiosConfig as any)._reqStartedAt = Date.now();
        (axiosConfig as any)._requestId = requestId;
        axiosConfig.headers['X-Request-Id'] = requestId;

        // Safeguard 4: Only attach default X-Region-Code if caller did not explicitly specify one
        if (
          !axiosConfig.headers['X-Region-Code'] &&
          !axiosConfig.headers['x-region-code']
        ) {
          axiosConfig.headers['X-Region-Code'] = this.activeRegionCode;
        }

        // Guard against undefined/null path parameters leaked into URLs (e.g. /users/undefined)
        if (url.includes('/undefined') || url.includes('/null')) {
          appLogger.error(
            'API',
            `Blocked malformed URL: ${method} ${url}`,
            undefined,
            requestId,
          );
          return Promise.reject(
            new ApiError(
              `Blocked malformed request to ${url}`,
              400,
              'INVALID_URL',
            ),
          );
        }

        // Fail fast if known to be offline — prevents 45-second UI freeze
        const netService = getNetworkStateService();
        if (netService && !netService.getStatus().isOnline) {
          appLogger.warn(
            'API',
            `Offline abort: ${method} ${url}`,
            undefined,
            requestId,
          );
          return Promise.reject(
            new ApiError('Device is currently offline', 0, 'NETWORK_OFFLINE'),
          );
        }

        // Allow HTTP 304 Not Modified for GET requests so cached ETag responses never throw
        if (method === 'GET' && (axiosConfig as any)._allowNotModified) {
          axiosConfig.validateStatus = status =>
            (status >= 200 && status < 300) || status === 304;
        }

        // Respect configured API_TIMEOUT (45s for Render cold starts) unless explicitly overridden
        if (!axiosConfig.timeout) {
          axiosConfig.timeout = config.API_TIMEOUT || 45000;
        }

        // Attach token if available
        const tokens = await storage.getTokens();
        assertApiSession(epoch);
        if (tokens?.accessToken) {
          axiosConfig.headers.Authorization = `Bearer ${tokens.accessToken}`;
        }

        // Attach Idempotency-Key for mutations if not present
        if (
          ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) &&
          !axiosConfig.headers['Idempotency-Key']
        ) {
          axiosConfig.headers['Idempotency-Key'] =
            'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
              const r = (Math.random() * 16) | 0;
              const v = c === 'x' ? r : (r & 0x3) | 0x8;
              return v.toString(16);
            });
        }

        return axiosConfig;
      },
      error => Promise.reject(error),
    );

    // ── RESPONSE INTERCEPTOR ─────────────────────────────────
    this.client.interceptors.response.use(
      response => {
        assertApiSession(requestEpoch(response.config));
        const reqUrl = response.config.url ?? '';
        const method = (response.config.method ?? 'GET').toUpperCase();

        if (
          method === 'GET' &&
          response.config.responseType !== 'blob' &&
          !(response.config as any)._skipEtagCache
        ) {
          const fullUrl = this.client.getUri(response.config);
          const rawReqHeaders = response.config.headers as
            Record<string, any> | undefined;
          const reqHeaders: Record<string, string> = {};
          if (rawReqHeaders) {
            for (const [k, v] of Object.entries(rawReqHeaders)) {
              if (v !== undefined && v !== null) reqHeaders[k] = String(v);
            }
          }
          const cacheKey = buildGetCacheKey(fullUrl, reqHeaders);
          if (response.status >= 200 && response.status < 300) {
            const etag = readHeaderCaseInsensitive(
              response.headers as Record<string, any> | undefined,
              'etag',
            );
            if (etag && !isEmptyPayload(response.data)) {
              setCachedGetEntry(cacheKey, {
                etag,
                data: response.data,
                headers: (response.headers as Record<string, string>) || {},
                status: response.status,
              });
            }
          } else if (response.status === 304) {
            const cached = getEtagCache.get(cacheKey);
            if (cached && isEmptyPayload(response.data)) {
              response.data = cached.data;
            }
          }
        }

        if (!reqUrl.includes('/dev/logs')) {
          const startedAt = (response.config as any)._reqStartedAt;
          const durationMs =
            typeof startedAt === 'number' ? Date.now() - startedAt : undefined;
          const reqId = (response.config as any)._requestId;
          appLogger.info(
            'API',
            `${method} ${reqUrl} -> ${response.status}${durationMs != null ? ` (${durationMs}ms)` : ''}`,
            { baseURL: response.config.baseURL },
            reqId,
          );
        }
        return response;
      },
      async (error: AxiosError) => {
        const epoch = requestEpoch(error.config);
        assertApiSession(epoch);
        if (error instanceof ApiError) {
          return Promise.reject(error);
        }

        const originalRequest = error.config as
          | (AxiosRequestConfig & { _retry?: boolean; _retryCount?: number })
          | undefined;

        if (this.isRetryableTransientError(error, originalRequest)) {
          const nextAttempt = (originalRequest!._retryCount ?? 0) + 1;
          originalRequest!._retryCount = nextAttempt;
          const backoffMs =
            350 * Math.pow(2, nextAttempt - 1) +
            Math.floor(Math.random() * 140);
          appLogger.warn(
            'API',
            `Transient failure on ${(originalRequest?.method ?? 'GET').toUpperCase()} ${originalRequest?.url ?? ''}, retrying (${nextAttempt}/${this.maxTransientRetries})`,
            { status: error.response?.status, backoffMs },
            (originalRequest as any)?._requestId,
          );
          await new Promise<void>(resolve =>
            setTimeout(() => resolve(), backoffMs),
          );
          assertApiSession(epoch);
          return this.client(originalRequest!);
        }

        // Routes where a 401 means "no account/role" rather than "session expired"
        // — logging out here would incorrectly kick the user to the login screen
        const requestUrl =
          `${originalRequest?.baseURL ?? ''}${originalRequest?.url ?? ''}`.toLowerCase();
        const isRoleScoped =
          requestUrl.includes('vendor') ||
          requestUrl.includes('admin') ||
          requestUrl.includes('business');

        // Handle 401 Unauthorized — attempt token refresh
        if (error.response?.status === 401 && originalRequest) {
          // For vendor/admin scoped endpoints, don't try to refresh or logout —
          // the user simply doesn't have that role or business account on the backend yet.
          if (isRoleScoped) {
            return Promise.reject(this.normalizeError(error));
          }

          if (!originalRequest._retry) {
            originalRequest._retry = true;
            try {
              const newAccessToken = await this.refreshAccessToken();
              assertApiSession(epoch);
              if (originalRequest.headers) {
                originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
              }
              return this.client(originalRequest);
            } catch (refreshError) {
              assertApiSession(epoch);
              getAuthStore().getState().logout();
              return Promise.reject(refreshError);
            }
          } else {
            // Already retried with fresh token; reject without killing global session
            return Promise.reject(this.normalizeError(error));
          }
        }

        const apiError = this.normalizeError(error);
        const rawPath = originalRequest?.url ?? '';
        const method = (originalRequest?.method ?? 'GET').toUpperCase();
        if (!rawPath.includes('/dev/logs')) {
          const reqId = (originalRequest as any)?._requestId;
          const startedAt = (originalRequest as any)?._reqStartedAt;
          const durationMs =
            typeof startedAt === 'number' ? Date.now() - startedAt : undefined;
          appLogger.error(
            'API',
            `${method} ${rawPath} FAILED -> ${apiError.statusCode} [${apiError.code}]: ${apiError.message}`,
            {
              durationMs,
              baseURL: originalRequest?.baseURL,
              rawCode: (error as any)?.code,
              rawMessage: (error as any)?.message,
            },
            reqId,
          );
        }
        this.reportTelemetryIfFatal(apiError, method, rawPath);
        return Promise.reject(apiError);
      },
    );
  }

  // ============================================================
  // Token Refresh
  // ============================================================

  /** Socket expiry uses the same epoch-scoped single-flight refresh as
   * ordinary HTTP, never an independent token write. */
  public async refreshSocketSession(
    expectedAccessToken: string,
    epoch: number,
  ): Promise<boolean> {
    assertApiSession(epoch);
    const stored = await storage.getTokens();
    assertApiSession(epoch);
    if (!stored?.refreshToken || stored.accessToken !== expectedAccessToken)
      return false;
    await this.refreshAccessToken(expectedAccessToken);
    assertApiSession(epoch);
    return true;
  }

  private async refreshAccessToken(
    expectedAccessToken?: string,
  ): Promise<string> {
    // Deduplicate concurrent refresh attempts
    const epoch = getSessionEpoch();
    if (this.refreshPromise && this.refreshEpoch === epoch) {
      return this.refreshPromise;
    }

    this.refreshEpoch = epoch;
    this.refreshPromise = (async () => {
      try {
        const tokens = await storage.getTokens();
        assertApiSession(epoch);
        if (!tokens?.refreshToken) {
          throw new Error('No refresh token available');
        }
        if (expectedAccessToken && tokens.accessToken !== expectedAccessToken)
          return tokens.accessToken;

        const isJest =
          typeof process !== 'undefined' &&
          Boolean(process.env?.JEST_WORKER_ID);
        const response = await axios.post<ApiResponse>(
          `${config.API_URL}/auth/refresh-token`,
          { refreshToken: tokens.refreshToken },
          !isJest ? { adapter: reactNativeFetchAdapter } : undefined,
        );

        const newTokens = response.data.data?.tokens;
        if (
          !newTokens ||
          typeof newTokens.accessToken !== 'string' ||
          !newTokens.accessToken ||
          typeof newTokens.refreshToken !== 'string' ||
          !newTokens.refreshToken
        )
          throw new Error('No valid token pair in response');

        assertApiSession(epoch);
        await storage.saveTokens({
          ...newTokens,
          ...(tokens.ownerId ? { ownerId: tokens.ownerId } : {}),
        });
        assertApiSession(epoch);
        try {
          getAuthStore().setState({ tokens: newTokens });
        } catch {
          // Ignore if auth store is not yet initialized
        }
        return newTokens.accessToken;
      } finally {
        if (epoch === this.refreshEpoch) this.refreshPromise = null;
      }
    })();

    return this.refreshPromise;
  }

  // ============================================================
  // Error Normalization
  // ============================================================

  private normalizeError(error: any): ApiError {
    if (error instanceof ApiError) {
      return error;
    }

    if (error?.code === 'NETWORK_OFFLINE') {
      return new ApiError(
        error.message || 'Device is currently offline',
        0,
        'NETWORK_OFFLINE',
      );
    }

    if (error.response?.data) {
      const data = error.response.data as any;
      const errData = data.error;

      // Backend might send { message: "...", errors: [{ field, message }] } or { error: "..." } or { error: { message: "..." } }
      const rawErrors = Array.isArray(data.errors) ? data.errors : undefined;
      const firstValidationMsg =
        rawErrors && rawErrors.length > 0
          ? rawErrors
              .map((e: any) =>
                typeof e === 'string'
                  ? e
                  : e?.field && e?.message
                    ? `${e.field}: ${e.message}`
                    : e?.message,
              )
              .filter(Boolean)
              .join('; ')
          : undefined;

      let message =
        firstValidationMsg ||
        data.message ||
        (typeof errData === 'string' ? errData : errData?.message);

      if (!message) {
        // If it's a string (like HTML page), just show a snippet of it
        if (typeof data === 'string') {
          message = data.length > 100 ? data.substring(0, 100) + '...' : data;
        } else {
          // Otherwise stringify the object so we can debug it
          message = JSON.stringify(data);
        }
      }

      const code =
        data.code ||
        (typeof errData === 'object' ? errData?.code : undefined) ||
        (error.response.status === 400 && rawErrors
          ? 'VALIDATION_ERROR'
          : 'UNKNOWN_ERROR');
      const details =
        data.details ||
        (rawErrors ? { errors: rawErrors } : undefined) ||
        (typeof errData === 'object' ? errData?.details : undefined) ||
        undefined;

      return new ApiError(message, error.response.status, code, details);
    }

    if (error.code === 'ECONNABORTED') {
      return new ApiError('Request timed out', 408, 'TIMEOUT');
    }

    if (!error.response) {
      const detail = error?.message ? ` (${error.message})` : '';
      return new ApiError(
        `Network error — please check your connection${detail}`,
        0,
        'NETWORK_ERROR',
      );
    }

    return new ApiError('An unexpected error occurred', 500, 'INTERNAL_ERROR');
  }

  // ============================================================
  // HTTP Methods
  // ============================================================

  async get<T = any>(url: string, config?: AxiosRequestConfig): Promise<T> {
    const epoch = getSessionEpoch();
    const response = await this.client.get<T>(
      url,
      sessionConfig(config, epoch),
    );
    assertApiSession(epoch);
    if (response.status === 304 && isEmptyPayload(response.data)) {
      throw new ApiError('Cached response unavailable', 502, 'CACHE_MISS');
    }
    return response.data;
  }

  async getRaw<T = any>(
    url: string,
    config?: AxiosRequestConfig,
  ): Promise<AxiosResponse<T>> {
    const epoch = getSessionEpoch();
    const response = await this.client.get<T>(
      url,
      sessionConfig(config, epoch),
    );
    assertApiSession(epoch);
    return response;
  }

  async post<T = any>(
    url: string,
    data?: any,
    config?: AxiosRequestConfig,
  ): Promise<T> {
    const epoch = getSessionEpoch();
    const response = await this.client.post<T>(
      url,
      data,
      sessionConfig(config, epoch),
    );
    assertApiSession(epoch);
    return response.data;
  }

  async patch<T = any>(
    url: string,
    data?: any,
    config?: AxiosRequestConfig,
  ): Promise<T> {
    const epoch = getSessionEpoch();
    const response = await this.client.patch<T>(
      url,
      data,
      sessionConfig(config, epoch),
    );
    assertApiSession(epoch);
    return response.data;
  }

  async put<T = any>(
    url: string,
    data?: any,
    config?: AxiosRequestConfig,
  ): Promise<T> {
    const epoch = getSessionEpoch();
    const response = await this.client.put<T>(
      url,
      data,
      sessionConfig(config, epoch),
    );
    assertApiSession(epoch);
    return response.data;
  }

  async delete<T = any>(url: string, config?: AxiosRequestConfig): Promise<T> {
    const epoch = getSessionEpoch();
    const response = await this.client.delete<T>(
      url,
      sessionConfig(config, epoch),
    );
    assertApiSession(epoch);
    return response.data;
  }

  // ============================================================
  // Multipart Upload
  // ============================================================

  async upload<T = any>(
    url: string,
    formData: FormData,
    onProgress?: (progress: number) => void,
  ): Promise<T> {
    const epoch = getSessionEpoch();
    const tokens = await storage.getTokens();
    assertApiSession(epoch);
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };

    if (tokens?.accessToken) {
      headers['Authorization'] = `Bearer ${tokens.accessToken}`;
    }

    headers['Idempotency-Key'] = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(
      /[xy]/g,
      function (c) {
        const r = (Math.random() * 16) | 0,
          v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      },
    );

    let response = await fetch(`${config.API_URL}${url}`, {
      method: 'POST',
      headers,
      body: formData,
    });

    assertApiSession(epoch);
    if (response.status === 401) {
      try {
        const newAccessToken = await this.refreshAccessToken();
        assertApiSession(epoch);
        headers['Authorization'] = `Bearer ${newAccessToken}`;
        response = await fetch(`${config.API_URL}${url}`, {
          method: 'POST',
          headers,
          body: formData,
        });
      } catch {
        assertApiSession(epoch);
        getAuthStore().getState().logout();
        throw new ApiError(
          'Session expired. Please log in again.',
          401,
          'UNAUTHORIZED',
        );
      }
    }

    const rawText = await response.text();
    assertApiSession(epoch);
    let data: any;
    try {
      data = JSON.parse(rawText);
    } catch {
      data = {
        message: rawText || `Upload failed with HTTP ${response.status}`,
      };
    }

    if (!response.ok) {
      throw new ApiError(
        data?.message || data?.error?.message || 'Upload failed',
        response.status,
        data?.error?.code || 'UPLOAD_ERROR',
        data,
      );
    }

    if (onProgress) {
      onProgress(100);
    }

    return data as T;
  }
}

// ============================================================
// Singleton Export
// ============================================================

export const apiClient = new ApiClient();
export default apiClient;
