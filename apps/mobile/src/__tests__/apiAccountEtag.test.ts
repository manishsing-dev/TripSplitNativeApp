import { bindSyncAccount } from '../db/sessionEpoch';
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
