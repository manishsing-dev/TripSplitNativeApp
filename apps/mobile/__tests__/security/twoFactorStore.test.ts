import auth from '@react-native-firebase/auth';
import { GoogleSignin } from '@react-native-google-signin/google-signin';

import { authApi } from '../../src/services/api';
import { storage } from '../../src/core/storage';
import { useAuthStore } from '../../src/state/auth.store';

jest.mock('@react-native-firebase/auth', () => {
  const signInWithEmailAndPassword = jest.fn();
  const signInWithCredential = jest.fn();
  const fn: any = jest.fn(() => ({
    currentUser: null,
    signInWithEmailAndPassword,
    signInWithCredential,
  }));
  fn.GoogleAuthProvider = {
    credential: jest.fn((t: string) => ({
      providerId: 'google.com',
      token: t,
    })),
  };
  fn.EmailAuthProvider = {
    credential: jest.fn((e: string, p: string) => ({
      providerId: 'password',
      email: e,
      password: p,
    })),
  };
  return { __esModule: true, default: fn };
});

jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: jest.fn(),
    hasPlayServices: jest.fn(async () => true),
    signIn: jest.fn(),
  },
  statusCodes: { SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED' },
}));

jest.mock('../../src/core/storage', () => ({
  storage: {
    saveTokens: jest.fn(async () => undefined),
    getTokens: jest.fn(async () => null),
    clearTokens: jest.fn(async () => undefined),
    clearCachedData: jest.fn(async () => undefined),
    setObject: jest.fn(),
    getObject: jest.fn(() => null),
    setString: jest.fn(),
    getString: jest.fn(() => undefined),
    setNumber: jest.fn(),
    getNumber: jest.fn(() => undefined),
    setBoolean: jest.fn(),
    getBoolean: jest.fn(() => undefined),
    delete: jest.fn(),
  },
}));

jest.mock('../../src/utils/storage', () => ({
  storage: {
    setString: jest.fn(),
    getString: jest.fn(() => undefined),
    setNumber: jest.fn(),
    getNumber: jest.fn(() => undefined),
    setBoolean: jest.fn(),
    getBoolean: jest.fn(() => undefined),
    setObject: jest.fn(),
    getObject: jest.fn(() => null),
    delete: jest.fn(),
  },
}));

jest.mock('../../src/services/api', () => ({
  authApi: {
    login: jest.fn(),
    register: jest.fn(),
    verify2FALogin: jest.fn(),
    getPreferences: jest.fn(async () => ({ success: false })),
  },
  usersApi: {},
}));

jest.mock('../../src/services/biometrics/biometricAuth', () => ({
  biometricAuth: {
    isEnabled: jest.fn(() => false),
    disableForSecurityChange: jest.fn(async () => undefined),
  },
}));

jest.mock('../../src/services/logger/appLogger', () => ({
  appLogger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  },
}));

jest.mock('../../src/utils/modePersistence', () => ({
  readPersistedActiveMode: jest.fn(() => null),
  writePersistedActiveMode: jest.fn(),
  clearPersistedActiveMode: jest.fn(),
}));

describe('P1c: useAuthStore Two-Factor Login & Re-Auth Transitions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({
      user: null,
      tokens: null,
      firebaseUser: null,
      pending2fa: null,
      isAuthenticated: false,
      isLoading: false,
      error: null,
    });
  });

  it('stores pending2fa without authenticating when loginWithEmail receives requires2FA', async () => {
    const mockFbUser = {
      uid: 'fb-1',
      email: 'alice@tripsplit.app',
      emailVerified: true,
      reload: jest.fn(async () => undefined),
      getIdToken: jest.fn(async () => 'firebase-id-token'),
    };
    (auth() as any).signInWithEmailAndPassword.mockResolvedValue({
      user: mockFbUser,
    });
    (authApi.login as jest.Mock).mockResolvedValue({
      success: true,
      data: {
        requires2FA: true,
        pending2faToken: 'pending-2fa-jwt',
      },
    });

    await useAuthStore
      .getState()
      .loginWithEmail('alice@tripsplit.app', 'Password1!');

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(state.tokens).toBeNull();
    expect(state.pending2fa).toMatchObject({
      token: 'pending-2fa-jwt',
      email: 'alice@tripsplit.app',
      method: 'password',
    });
    expect(storage.saveTokens).not.toHaveBeenCalled();
  });

  it('stores pending2fa on Google login and completes session after verifyTwoFactorLogin', async () => {
    const mockFbUser = {
      uid: 'fb-google-1',
      email: 'bob@tripsplit.app',
      displayName: 'Bob',
      getIdToken: jest.fn(async () => 'firebase-google-token'),
    };
    (GoogleSignin.signIn as jest.Mock).mockResolvedValue({
      data: { idToken: 'google-oauth-token' },
    });
    (auth() as any).signInWithCredential.mockResolvedValue({
      user: mockFbUser,
    });
    (authApi.login as jest.Mock).mockResolvedValue({
      success: true,
      data: {
        requires2FA: true,
        pending2faToken: 'pending-google-2fa',
      },
    });

    await useAuthStore.getState().loginWithGoogle();

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().pending2fa?.token).toBe(
      'pending-google-2fa',
    );
    expect(storage.saveTokens).not.toHaveBeenCalled();

    (authApi.verify2FALogin as jest.Mock).mockResolvedValue({
      success: true,
      data: {
        user: {
          _id: 'u-bob',
          email: 'bob@tripsplit.app',
          displayName: 'Bob',
          role: 'user',
          roles: ['customer'],
          activeMode: 'customer',
          hasPassword: false,
          twoFactorEnabled: true,
          twoFactorBackupCodesRemaining: 9,
        },
        tokens: {
          accessToken: 'real-access-jwt',
          refreshToken: 'real-refresh-jwt',
        },
        usedBackupCode: true,
        backupCodesRemaining: 9,
      },
    });

    const result = await useAuthStore
      .getState()
      .verifyTwoFactorLogin('ABCD-1234', { isBackupCode: true });

    expect(authApi.verify2FALogin).toHaveBeenCalledWith({
      pending2faToken: 'pending-google-2fa',
      code: 'ABCD-1234',
      isBackupCode: true,
    });
    expect(storage.saveTokens).toHaveBeenCalledWith({
      accessToken: 'real-access-jwt',
      refreshToken: 'real-refresh-jwt',
      ownerId: 'u-bob',
    });
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().pending2fa).toBeNull();
    expect(result.usedBackupCode).toBe(true);
    expect(result.backupCodesRemaining).toBe(9);
  });
});
