import { bindSyncAccount, getSessionEpoch } from '../db/sessionEpoch';
import { useAuthStore } from '../state/auth.store';
import { storage } from '../core/storage';
import { createAuthRepository } from '../features/authentication/infrastructure/authRepository';
import { refreshStoredSession } from '../features/authentication/application/refreshStoredSession';
import { type HttpClient } from '../core/network/HttpClient';

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockFirebaseSignIn = jest.fn();
let mockStored: {
  accessToken: string;
  refreshToken?: string;
  ownerId?: string;
  refreshAttempted?: boolean;
} | null;
const mockCache = new Map<string, any>();
jest.mock('@react-native-firebase/auth', () => ({
  __esModule: true,
  default: Object.assign(
    () => ({
      currentUser: null,
      signInWithEmailAndPassword: mockFirebaseSignIn,
      signOut: jest.fn(async () => {}),
    }),
    {
      GoogleAuthProvider: { credential: jest.fn() },
      EmailAuthProvider: { credential: jest.fn() },
    },
  ),
}));
jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: { configure: jest.fn() },
  statusCodes: {},
}));
jest.mock('../services/api/client', () => {
  class MockApiError extends Error {
    statusCode: number;
    code: string;
    constructor(message: string, statusCode: number, code: string) {
      super(message);
      this.statusCode = statusCode;
      this.code = code;
    }
  }
  return {
    __esModule: true,
    default: {
      get: (...args: any[]) => mockGet(...args),
      post: (...args: any[]) => mockPost(...args),
      refreshStoredSession: async (
        expectedAccessToken: string,
        epoch: number,
      ) => {
        const { getSessionEpoch } = require('../db/sessionEpoch');
        const { storage } = require('../core/storage');
        const {
          readRefreshResponse,
        } = require('../services/api/refreshTokenContract');
        const stored = await storage.getTokens();
        if (
          getSessionEpoch() !== epoch ||
          stored?.accessToken !== expectedAccessToken
        )
          throw new MockApiError('Session changed', 409, 'SESSION_CHANGED');
        const response = await mockPost('/auth/refresh-token', {
          refreshToken: stored.refreshToken,
        });
        if (getSessionEpoch() !== epoch)
          throw new MockApiError('Session changed', 409, 'SESSION_CHANGED');
        const tokens = readRefreshResponse(response);
        if (!tokens)
          throw new MockApiError(
            'Invalid session refresh response',
            502,
            'INVALID_REFRESH',
          );
        await storage.saveTokens({
          ...tokens,
          ...(stored.ownerId ? { ownerId: stored.ownerId } : {}),
        });
        return tokens;
      },
    },
    ApiError: MockApiError,
    clearApiEtagCache: jest.fn(),
  };
});
jest.mock('../services/api', () => ({
  authApi: require('../services/api/auth.api').authApi,
  usersApi: { getPreferences: jest.fn(async () => ({ success: false })) },
}));
jest.mock('../core/storage', () => ({
  storage: {
    saveTokens: jest.fn(async tokens => {
      mockStored = tokens;
    }),
    getTokens: jest.fn(async () => mockStored),
    clearTokens: jest.fn(async () => {
      mockStored = null;
    }),
    setObject: jest.fn((key, value) => mockCache.set(key, value)),
    getObject: jest.fn(key => mockCache.get(key)),
    delete: jest.fn(key => mockCache.delete(key)),
    clearCachedData: jest.fn(async () => mockCache.clear()),
  },
}));
jest.mock('../config', () => ({ config: {} }));
jest.mock('../services/biometrics/biometricAuth', () => ({
  biometricAuth: { disableForSecurityChange: jest.fn(async () => {}) },
}));
jest.mock('../state/theme.store', () => ({
  useThemeStore: { getState: () => ({ hydrateFromBackend: jest.fn() }) },
}));
jest.mock('../utils/modePersistence', () => ({
  readPersistedActiveMode: jest.fn(() => null),
  writePersistedActiveMode: jest.fn(),
  clearPersistedActiveMode: jest.fn(),
}));
jest.mock('../services/logger/appLogger', () => ({
  appLogger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  },
}));

const user = (id: string) => ({
  _id: id,
  firebaseUid: id + '-fb',
  email: id + '@example.test',
  displayName: id,
  role: 'user',
  roles: ['customer'],
  activeMode: 'customer',
});
const tokens = (id: string) => ({
  accessToken: id + '-fixture-a',
  refreshToken: id + '-fixture-r',
});
const profile = (id: string) => ({ success: true, data: { user: user(id) } });
const refresh = (id: string) => ({
  success: true,
  data: { tokens: tokens(id) },
});
const login = (id: string) => ({
  success: true,
  data: { user: user(id), tokens: tokens(id) },
});
const httpError = (statusCode: number) =>
  Object.assign(new Error('fixture response'), { statusCode });
const offline = Object.assign(new Error('Network Error'), {
  code: 'NETWORK_OFFLINE',
});
const firebase = (id: string) => ({
  user: {
    emailVerified: true,
    email: id + '@example.test',
    reload: jest.fn(async () => {}),
    getIdToken: jest.fn(async () => id + '-firebase-fixture'),
  },
});

beforeEach(() => {
  jest.clearAllMocks();
  mockGet.mockReset();
  mockPost.mockReset();
  mockFirebaseSignIn.mockReset();
  mockStored = { ...tokens('old'), ownerId: 'alice' };
  mockCache.clear();
  mockCache.set('cached_user', user('alice'));
  useAuthStore.setState({
    user: null,
    tokens: null,
    firebaseUser: null,
    pending2fa: null,
    isAuthenticated: false,
    isLoading: false,
    isInitialized: false,
    error: null,
  });
  bindSyncAccount(null, true);
});
afterEach(() => bindSyncAccount(null, true));

it('startup parses actual backend nested refresh, persists verified owner, and authenticates only on fresh profile', async () => {
  mockGet
    .mockRejectedValueOnce(httpError(401))
    .mockResolvedValueOnce(profile('alice'));
  mockPost.mockResolvedValueOnce(refresh('renewed'));
  await useAuthStore.getState().initialize();
  expect(mockPost).toHaveBeenCalledWith('/auth/refresh-token', {
    refreshToken: 'old-fixture-r',
  });
  expect(storage.saveTokens).toHaveBeenCalledWith({
    ...tokens('renewed'),
    ownerId: 'alice',
  });
  expect(useAuthStore.getState()).toMatchObject({
    user: { _id: 'alice' },
    tokens: tokens('renewed'),
    isAuthenticated: true,
    isInitialized: true,
  });
});
it('malformed refresh cannot write credentials or hydrate an owner-matching cached identity', async () => {
  mockGet.mockRejectedValueOnce(httpError(401));
  mockPost.mockResolvedValueOnce({
    success: true,
    data: { tokens: { accessToken: 'malformed' } },
  });
  await useAuthStore.getState().initialize();
  expect(storage.saveTokens).not.toHaveBeenCalled();
  expect(useAuthStore.getState()).toMatchObject({
    user: null,
    tokens: null,
    isAuthenticated: false,
    isInitialized: true,
  });
});
it('401 profile denial followed by offline refresh cannot hydrate cache', async () => {
  mockGet.mockRejectedValueOnce(httpError(401));
  mockPost.mockRejectedValueOnce(offline);
  await useAuthStore.getState().initialize();
  expect(storage.saveTokens).not.toHaveBeenCalled();
  expect(useAuthStore.getState().isAuthenticated).toBe(false);
  mockGet.mockRejectedValueOnce(offline);
  await useAuthStore.getState().initialize();
  expect(useAuthStore.getState().isAuthenticated).toBe(false);
});
it('403 profile denial never authenticates cached identity or attempts refresh', async () => {
  mockGet.mockRejectedValueOnce(httpError(403));
  await useAuthStore.getState().initialize();
  expect(mockPost).not.toHaveBeenCalled();
  expect(storage.clearTokens).toHaveBeenCalledTimes(1);
  expect(storage.delete).toHaveBeenCalledWith('cached_user');
  expect(useAuthStore.getState().isAuthenticated).toBe(false);
});
it.each([
  ['alice', 'alice', true],
  ['alice', 'bob', false],
  [undefined, 'alice', false],
])(
  'offline startup requires owner-bound credentials (%s) and cached user (%s)',
  async (ownerId, cachedId, expected) => {
    mockStored = { ...tokens('old'), ...(ownerId ? { ownerId } : {}) };
    mockCache.set('cached_user', user(cachedId as string));
    mockGet.mockRejectedValueOnce(offline);
    await useAuthStore.getState().initialize();
    expect(useAuthStore.getState().isAuthenticated).toBe(expected);
    expect(storage.saveTokens).not.toHaveBeenCalled();
  },
);
it('legacy ownerless token is migrated only from a confirmed online account profile', async () => {
  mockStored = tokens('old');
  mockGet.mockResolvedValueOnce(profile('alice'));
  await useAuthStore.getState().initialize();
  expect(storage.saveTokens).toHaveBeenCalledWith({
    ...tokens('old'),
    ownerId: 'alice',
  });
  expect(useAuthStore.getState().isAuthenticated).toBe(true);
});

it('delayed old startup refresh cannot write after newer account sign-in', async () => {
  let resolveOld!: (value: any) => void;
  let started!: () => void;
  const began = new Promise<void>(resolve => {
    started = resolve;
  });
  mockGet.mockRejectedValueOnce(httpError(401));
  mockPost.mockImplementation((path: string) => {
    if (path === '/auth/refresh-token') {
      started();
      return new Promise(resolve => {
        resolveOld = resolve;
      });
    }
    return Promise.resolve(login('bob'));
  });
  const old = useAuthStore.getState().initialize();
  await began;
  mockFirebaseSignIn.mockResolvedValueOnce(firebase('bob'));
  await useAuthStore.getState().loginWithEmail('bob@example.test', 'synthetic');
  resolveOld(refresh('stale'));
  await old;
  expect(storage.saveTokens).toHaveBeenCalledTimes(1);
  expect(storage.saveTokens).toHaveBeenCalledWith({
    ...tokens('bob'),
    ownerId: 'bob',
  });
  expect(useAuthStore.getState()).toMatchObject({
    user: { _id: 'bob' },
    tokens: tokens('bob'),
    isAuthenticated: true,
  });
  expect(mockCache.get('cached_user')._id).toBe('bob');
});

it('delayed old profile 403 after new login may not clear new credentials', async () => {
  let rejectOld!: (error: any) => void;
  let started!: () => void;
  const began = new Promise<void>(resolve => {
    started = resolve;
  });
  mockGet.mockImplementationOnce(() => {
    started();
    return new Promise((_resolve, reject) => {
      rejectOld = reject;
    });
  });
  const old = useAuthStore.getState().initialize();
  await began;
  mockFirebaseSignIn.mockResolvedValueOnce(firebase('bob'));
  mockPost.mockResolvedValueOnce(login('bob'));
  await useAuthStore.getState().loginWithEmail('bob@example.test', 'synthetic');
  rejectOld(httpError(403));
  await old;
  expect(storage.clearTokens).not.toHaveBeenCalled();
  expect(useAuthStore.getState().user?._id).toBe('bob');
});

it('latest sign-in intent wins even if an older Firebase sign-in resolves afterwards', async () => {
  let resolveOld!: (value: any) => void;
  mockFirebaseSignIn
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolveOld = resolve;
        }),
    )
    .mockResolvedValueOnce(firebase('bob'));
  const old = useAuthStore
    .getState()
    .loginWithEmail('alice@example.test', 'synthetic');
  const rejected = expect(old).rejects.toThrow('Offline account changed');
  mockPost.mockResolvedValueOnce(login('bob'));
  await useAuthStore.getState().loginWithEmail('bob@example.test', 'synthetic');
  resolveOld(firebase('alice'));
  await rejected;
  expect(mockPost).toHaveBeenCalledTimes(1);
  expect(storage.saveTokens).toHaveBeenCalledTimes(1);
  expect(useAuthStore.getState().user?._id).toBe('bob');
});

it('modern refresh repository accepts the exact nested response and rejects malformed or superseded data before session writes', async () => {
  const initial = {
    user: { id: 'alice', displayName: 'Alice', email: 'alice@example.test' },
    tokens: tokens('old'),
  } as any;
  const repo = {
    read: jest.fn(async () => initial),
    write: jest.fn(async () => {}),
    clear: jest.fn(async () => {}),
  };
  const request = jest
    .fn()
    .mockResolvedValueOnce(refresh('modern'))
    .mockResolvedValueOnce({
      success: true,
      data: { tokens: { accessToken: 'broken' } },
    });
  const auth = createAuthRepository({ request } as unknown as HttpClient);
  await expect(refreshStoredSession(auth, repo)).resolves.toBe(
    'modern-fixture-a',
  );
  expect(repo.write).toHaveBeenCalledWith({
    ...initial,
    tokens: tokens('modern'),
  });
  repo.write.mockClear();
  await expect(refreshStoredSession(auth, repo)).rejects.toThrow(
    'Invalid session refresh response',
  );
  expect(repo.write).not.toHaveBeenCalled();
  expect(repo.clear).not.toHaveBeenCalled();

  let finish!: (value: any) => void;
  let started!: () => void;
  const began = new Promise<void>(resolve => {
    started = resolve;
  });
  request.mockImplementationOnce(() => {
    started();
    return new Promise(resolve => {
      finish = resolve;
    });
  });
  const pending = refreshStoredSession(auth, repo);
  const rejected = expect(pending).rejects.toThrow('Offline account changed');
  await began;
  bindSyncAccount('bob');
  finish(refresh('stale'));
  await rejected;
  expect(repo.write).not.toHaveBeenCalled();
  expect(repo.clear).not.toHaveBeenCalled();
});

it('expired current session locally signs out immediately, clears account data and does not call remote logout', async () => {
  mockGet.mockResolvedValueOnce(profile('alice'));
  await useAuthStore.getState().initialize();
  const epoch = getSessionEpoch(),
    current = useAuthStore.getState().tokens!.accessToken;
  mockPost.mockClear();
  const result = useAuthStore
    .getState()
    .expireSession(current, epoch, 'Please sign in again');
  expect(result).toBe(true);
  expect(useAuthStore.getState()).toMatchObject({
    user: null,
    tokens: null,
    isAuthenticated: false,
    isInitialized: true,
    isLoading: false,
    error: 'Please sign in again',
  });
  expect(storage.clearTokens).toHaveBeenCalledTimes(1);
  expect(storage.clearCachedData).toHaveBeenCalledTimes(1);
  expect(mockPost).not.toHaveBeenCalled();
  expect(getSessionEpoch()).not.toBe(epoch);
});
it('stale terminal response cannot clear credentials of a newly signed-in account', async () => {
  mockGet.mockResolvedValueOnce(profile('alice'));
  await useAuthStore.getState().initialize();
  const epoch = getSessionEpoch(),
    old = useAuthStore.getState().tokens!.accessToken;
  mockFirebaseSignIn.mockResolvedValueOnce(firebase('bob'));
  mockPost.mockResolvedValueOnce(login('bob'));
  await useAuthStore.getState().loginWithEmail('bob@example.test', 'synthetic');
  const state = useAuthStore.getState();
  expect(state.expireSession(old, epoch, 'Old expiry')).toBe(false);
  expect(state.user?._id).toBe('bob');
  expect(state.isAuthenticated).toBe(true);
  expect(storage.clearTokens).not.toHaveBeenCalled();
});
it('uncertain persisted rotating refresh routes to sign-in on startup without replaying the old token', async () => {
  mockStored = { ...tokens('old'), ownerId: 'alice', refreshAttempted: true };
  await useAuthStore.getState().initialize();
  expect(useAuthStore.getState()).toMatchObject({
    isAuthenticated: false,
    isInitialized: true,
    user: null,
    tokens: null,
  });
  expect(useAuthStore.getState().error).toContain('renewed safely');
  expect(mockGet).not.toHaveBeenCalled();
  expect(mockPost).not.toHaveBeenCalled();
});
it('explicit revocation at startup never attempts refresh and routes to re-login', async () => {
  mockGet.mockRejectedValueOnce(
    Object.assign(
      new Error('Session has been revoked. Please sign in again.'),
      { statusCode: 401, code: 'SESSION_REVOKED' },
    ),
  );
  await useAuthStore.getState().initialize();
  expect(mockPost).not.toHaveBeenCalled();
  expect(useAuthStore.getState()).toMatchObject({
    isAuthenticated: false,
    isInitialized: true,
    user: null,
  });
  expect(useAuthStore.getState().error).toContain('sign in again');
});
