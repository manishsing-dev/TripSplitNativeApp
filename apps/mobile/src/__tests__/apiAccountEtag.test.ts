import { bindSyncAccount, getSessionEpoch } from '../db/sessionEpoch';
import axios from 'axios';
import { storage } from '../utils/storage';
import apiClient, {
  clearApiEtagCache,
  reactNativeFetchAdapter,
} from '../services/api/client';

jest.mock('../config', () => ({
  __esModule: true,
  default: {
    API_URL: 'https://staging-fixture.example.test/api/v1',
    API_TIMEOUT: 5000,
  },
}));
jest.mock('../utils/storage', () => ({
  storage: {
    getTokens: jest.fn(async () => ({
      accessToken: 'synthetic-same-token',
      refreshToken: 'synthetic-refresh',
    })),
    saveTokens: jest.fn(async () => {}),
    beginTokenRefresh: jest.fn(async () => 'started'),
    commitTokenRefresh: jest.fn(async () => true),
  },
}));
jest.mock('../services/logger/appLogger', () => ({
  appLogger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock('../services/network/networkState', () => ({
  networkStateService: { getStatus: () => ({ isOnline: true }) },
}));

const endpoint = '/private/report';
const fakeResponse = (status: number, body: any, etag = '"fixture-etag"') =>
  ({
    status,
    statusText: status === 304 ? 'Not Modified' : 'OK',
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
    headers: {
      forEach: (cb: (value: string, name: string) => void) => cb(etag, 'etag'),
    },
  }) as unknown as Response;
const internal = (apiClient as any).client;
const oldAdapter = internal.defaults.adapter;
beforeEach(() => {
  bindSyncAccount('alice', true);
  clearApiEtagCache();
  internal.defaults.adapter = reactNativeFetchAdapter;
});
afterEach(() => {
  bindSyncAccount(null);
  internal.defaults.adapter = oldAdapter;
  jest.restoreAllMocks();
});

it('hydrates same-account conditional response but never hydrates a delayed old-account 304 at the same URL', async () => {
  const alice = { success: true, data: { owner: 'alice-fixture' } };
  const bob = { success: true, data: { owner: 'bob-fixture' } };
  let late!: (value: Response) => void;
  let started!: () => void;
  const oldStarted = new Promise<void>(resolve => {
    started = resolve;
  });
  const request = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(fakeResponse(200, alice))
    .mockResolvedValueOnce(fakeResponse(304, undefined))
    .mockImplementationOnce(() => {
      started();
      return new Promise(resolve => {
        late = resolve;
      });
    })
    .mockResolvedValueOnce(fakeResponse(200, bob))
    .mockResolvedValueOnce(fakeResponse(304, undefined));
  expect(await apiClient.get(endpoint)).toEqual(alice);
  expect(await apiClient.get(endpoint)).toEqual(alice);
  expect(request.mock.calls[1][1]?.headers).toHaveProperty(
    'If-None-Match',
    '"fixture-etag"',
  );
  const pending = apiClient.get(endpoint);
  // Attach rejection handling before intentionally racing account switch.
  const failed = expect(pending).rejects.toMatchObject({
    code: 'SESSION_CHANGED',
  });
  await oldStarted;
  bindSyncAccount('bob');
  expect(await apiClient.get(endpoint)).toEqual(bob);
  expect(request.mock.calls[3][1]?.headers).not.toHaveProperty('If-None-Match');
  late(fakeResponse(304, undefined));
  await failed;
  expect(await apiClient.get(endpoint)).toEqual(bob);
});

it('rejects unmatched body-only 304 on a new account but preserves explicit raw cache status', async () => {
  const request = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(fakeResponse(200, { owner: 'alice-fixture' }))
    .mockResolvedValueOnce(fakeResponse(304, undefined))
    .mockResolvedValueOnce(fakeResponse(304, undefined));
  await apiClient.get(endpoint);
  bindSyncAccount('bob');
  await expect(apiClient.get(endpoint)).rejects.toMatchObject({
    code: 'CACHE_MISS',
  });
  const raw = await apiClient.getRaw(endpoint);
  expect(raw.status).toBe(304);
  expect(raw.data).toEqual({});
  expect(request.mock.calls[1][1]?.headers).not.toHaveProperty('If-None-Match');
});

it('does not convert a strict fresh-membership request or skip-ETag 304 into cached proof', async () => {
  jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(fakeResponse(200, { owner: 'alice-fixture' }))
    .mockResolvedValueOnce(fakeResponse(304, undefined));
  await apiClient.get(endpoint);
  await expect(
    apiClient.getRaw(endpoint, {
      validateStatus: status => status === 200,
      ...{ _skipEtagCache: true },
    }),
  ).rejects.toMatchObject({ statusCode: 304 });
});

it('rejects delayed expired-socket refresh from old account before any token write', async () => {
  let finish!: (response: any) => void;
  let started!: () => void;
  const waiting = new Promise<void>(resolve => {
    started = resolve;
  });
  jest.spyOn(axios, 'post').mockImplementationOnce(() => {
    started();
    return new Promise(resolve => {
      finish = resolve;
    });
  });
  jest.mocked(storage.commitTokenRefresh).mockClear();
  const pending = apiClient.refreshSocketSession(
    'synthetic-same-token',
    getSessionEpoch(),
  );
  const rejected = expect(pending).rejects.toMatchObject({
    code: 'SESSION_CHANGED',
  });
  await waiting;
  bindSyncAccount('bob');
  finish({
    data: {
      success: true,
      data: {
        tokens: {
          accessToken: 'old-account-fresh',
          refreshToken: 'old-account-refresh',
        },
      },
    },
  });
  await rejected;
  expect(storage.commitTokenRefresh).not.toHaveBeenCalled();
});

it('shares one valid same-account expiry refresh and refuses an obsolete expected token', async () => {
  jest.mocked(storage.commitTokenRefresh).mockClear();
  const post = jest.spyOn(axios, 'post').mockResolvedValue({
    data: {
      success: true,
      data: {
        tokens: {
          accessToken: 'new-fixture',
          refreshToken: 'new-fixture-refresh',
        },
      },
    },
  });
  const epoch = getSessionEpoch();
  expect(await apiClient.refreshSocketSession('not-current', epoch)).toBe(
    false,
  );
  expect(post).not.toHaveBeenCalled();
  await expect(
    Promise.all([
      apiClient.refreshSocketSession('synthetic-same-token', epoch),
      apiClient.refreshSocketSession('synthetic-same-token', epoch),
    ]),
  ).resolves.toEqual([true, true]);
  expect(post).toHaveBeenCalledTimes(1);
  expect(storage.commitTokenRefresh).toHaveBeenCalledTimes(1);
});

it('does not transmit an already canceled read', async () => {
  const caller = new AbortController();
  caller.abort();
  const fetchRequest = jest.spyOn(globalThis, 'fetch');
  await expect(
    reactNativeFetchAdapter({
      url: 'https://fixture.example.test/canceled',
      signal: caller.signal,
    }),
  ).rejects.toMatchObject({ code: 'ERR_CANCELED' });
  expect(fetchRequest).not.toHaveBeenCalled();
});

it('physically aborts a superseded native read and never retries or caches late response', async () => {
  const caller = new AbortController();
  let release!: (value: Response) => void;
  let entered!: () => void;
  const started = new Promise<void>(resolve => {
    entered = resolve;
  });
  let nativeSignal: AbortSignal | null | undefined;
  const mock = jest
    .spyOn(globalThis, 'fetch')
    .mockImplementationOnce((_url, options) => {
      nativeSignal = options?.signal;
      entered();
      return new Promise(resolve => {
        release = resolve;
      });
    })
    .mockResolvedValueOnce(fakeResponse(200, { fresh: true }));
  const read = apiClient.get(endpoint, { signal: caller.signal });
  const rejected = expect(read).rejects.toMatchObject({ code: 'ERR_CANCELED' });
  await started;
  caller.abort();
  expect(nativeSignal?.aborted).toBe(true);
  release(fakeResponse(200, { stale: true }));
  await rejected;
  expect(mock).toHaveBeenCalledTimes(1);
  expect(await apiClient.get(endpoint)).toEqual({ fresh: true });
  expect(mock.mock.calls[1][1]?.headers).not.toHaveProperty('If-None-Match');
});

it('late native response after timeout must not become successful cache proof', async () => {
  let release!: (value: Response) => void;
  let nativeSignal: AbortSignal | null | undefined;
  const mock = jest
    .spyOn(globalThis, 'fetch')
    .mockImplementationOnce((_url, options) => {
      nativeSignal = options?.signal;
      return new Promise(resolve => {
        release = resolve;
      });
    })
    .mockResolvedValueOnce(fakeResponse(200, { fresh: true }));
  const read = reactNativeFetchAdapter({
    url: 'https://fixture.example.test/late',
    timeout: 5,
  });
  const rejected = expect(read).rejects.toMatchObject({ code: 'ECONNABORTED' });
  await new Promise(resolve => setTimeout(resolve, 20));
  expect(nativeSignal?.aborted).toBe(true);
  release(fakeResponse(200, { stale: true }));
  await rejected;
  expect(
    (
      await reactNativeFetchAdapter({
        url: 'https://fixture.example.test/late',
      })
    ).data,
  ).toEqual({ fresh: true });
  expect(mock.mock.calls[1][1]?.headers).not.toHaveProperty('If-None-Match');
});

it('ordinary failed read uses one transport retry then surfaces failure', async () => {
  const request = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(
      fakeResponse(503, { message: 'fixture temporarily unavailable' }),
    );
  await expect(apiClient.get(endpoint)).rejects.toMatchObject({
    statusCode: 503,
  });
  expect(request).toHaveBeenCalledTimes(2);
});
