import { create } from 'zustand';
import auth from '@react-native-firebase/auth';
import {
  GoogleSignin,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import { authApi, usersApi } from '@/services/api';
import apiClient, { ApiError, clearApiEtagCache } from '@/services/api/client';
import { readVerifiedTokenPair } from '../services/api/refreshTokenContract';
import {
  classifyAccessDenial,
  sessionTransportDenial,
  REAUTH_MESSAGE,
  RENEWAL_UNKNOWN_MESSAGE,
} from '../services/api/authSessionFailure';
import { isTransientOfflineError } from '../utils/networkErrors';
import { biometricAuth } from '@/services/biometrics/biometricAuth';

import {
  AccountSessionChangedError,
  assertSessionEpoch,
  bindSyncAccount,
  getSessionEpoch,
} from '../db/sessionEpoch';

const sessionResetListeners = new Set<() => void>();
export function registerSessionResetListener(listener: () => void): () => void {
  sessionResetListeners.add(listener);
  return () => {
    sessionResetListeners.delete(listener);
  };
}
function notifySessionReset(): void {
  clearApiEtagCache();
  sessionResetListeners.forEach(fn => {
    try {
      fn();
    } catch {}
  });
}
import { storage } from '@/core/storage';
import { IUser, CanonicalUserRole, UserActiveMode } from '@/types/user.types';
import { TokenPair } from '@/types/auth.types';
import { config } from '@/config';
import { useThemeStore } from './theme.store';
import { validateRegistrationAntiSpam } from '@/utils/antiSpam';
import { normalizeApiError } from '@/utils/error';
import { appLogger } from '@/services/logger/appLogger';

import {
  getUserRoles,
  getUserActiveMode,
  isAdminUser,
  resolveStartupActiveMode,
} from '@/utils/roleHelpers';
import {
  readPersistedActiveMode,
  writePersistedActiveMode,
  clearPersistedActiveMode,
} from '@/utils/modePersistence';

export { getUserRoles, getUserActiveMode, isAdminUser };

function hydrateUserWithPersistedMode(user: IUser): IUser {
  const persisted = readPersistedActiveMode();
  const resolved = resolveStartupActiveMode(user, persisted);
  if (resolved !== user.activeMode) {
    return { ...user, activeMode: resolved };
  }
  return user;
}

let googleSignInConfigured = false;
function ensureGoogleSignInConfigured(): void {
  if (googleSignInConfigured) return;
  try {
    GoogleSignin.configure({
      webClientId:
        config.GOOGLE_WEB_CLIENT_ID ||
        '160556151707-fec35bma6jit6l91d6r3k7fimsuoer39.apps.googleusercontent.com',
      offlineAccess: false,
    });
    googleSignInConfigured = true;
  } catch (e) {
    console.warn('GoogleSignin configure warning:', e);
  }
}
ensureGoogleSignInConfigured();

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out. Please try again.`));
    }, ms);
    promise.then(
      val => {
        clearTimeout(timer);
        resolve(val);
      },
      err => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

// A new auth intent supersedes older initialization/sign-in work immediately,
// before the first await. The session epoch also cancels account-bound reads.
let authIntentGeneration = 0;
type AuthIntent = { generation: number; epoch: number };
function beginAuthIntent(invalidate = false): AuthIntent {
  const generation = ++authIntentGeneration;
  if (invalidate) bindSyncAccount(null, true);
  return { generation, epoch: getSessionEpoch() };
}
function isCurrentIntent(intent: AuthIntent) {
  return (
    intent.generation === authIntentGeneration &&
    intent.epoch === getSessionEpoch()
  );
}
function assertAuthIntent(intent: AuthIntent) {
  if (!isCurrentIntent(intent)) throw new AccountSessionChangedError();
}
function verifiedOwner(user: IUser | null | undefined): string {
  const owner = user?._id || (user as any)?.id;
  if (typeof owner !== 'string' || !owner)
    throw new ApiError('Invalid account identity', 403, 'INVALID_ACCOUNT');
  return owner;
}
function isAuthDenied(error: any) {
  return [401, 403].includes(error?.statusCode ?? error?.response?.status);
}
function isStartupOffline(error: any) {
  const status = error?.statusCode ?? error?.response?.status;
  if (typeof status === 'number' && status !== 0) return false;
  return (
    isTransientOfflineError(error) &&
    (status === 0 ||
      !!error?.isAxiosError ||
      [
        'NETWORK_OFFLINE',
        'NETWORK_ERROR',
        'TIMEOUT',
        'ECONNABORTED',
        'ERR_NETWORK',
      ].includes(error?.code) ||
      /offline|network error/i.test(String(error?.message || '')))
  );
}

const fetchAndApplyPreferences = async () => {
  const epoch = getSessionEpoch();
  try {
    const response = await usersApi.getPreferences();
    if (epoch === getSessionEpoch() && response.success && response.data) {
      const prefs = (response.data as any).preferences || response.data;
      if (prefs.appearance || prefs.theme) {
        useThemeStore
          .getState()
          .hydrateFromBackend(prefs.appearance, prefs.theme);
      }
    }
  } catch {
    // Keep current local appearance if preferences read fails
  }
};

export interface Pending2FAChallenge {
  token: string;
  email?: string;
  method: 'password' | 'google';
  firebaseUser?: any;
}

const reauthenticateFirebaseWithPassword = async (
  targetEmail: string,
  password: string,
): Promise<string> => {
  const currentUser = auth().currentUser;
  let activeUser = currentUser;

  if (
    currentUser &&
    currentUser.email &&
    currentUser.email.toLowerCase() === targetEmail.toLowerCase()
  ) {
    const credential = auth.EmailAuthProvider.credential(targetEmail, password);
    try {
      const res = await currentUser.reauthenticateWithCredential(credential);
      activeUser = res.user || currentUser;
    } catch (reauthErr: any) {
      if (
        reauthErr?.code === 'auth/no-current-user' ||
        reauthErr?.code === 'auth/user-token-expired'
      ) {
        const signInRes = await auth().signInWithEmailAndPassword(
          targetEmail,
          password,
        );
        activeUser = signInRes.user;
      } else {
        throw reauthErr;
      }
    }
  } else {
    const signInRes = await auth().signInWithEmailAndPassword(
      targetEmail,
      password,
    );
    activeUser = signInRes.user;
  }

  if (!activeUser) {
    throw new Error('Could not verify your current password.');
  }

  return await activeUser.getIdToken(true);
};

export interface AuthStore {
  user: IUser | null;
  tokens: TokenPair | null;
  firebaseUser: any | null;
  pending2fa: Pending2FAChallenge | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isInitialized: boolean;
  error: string | null;

  initialize: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  verifyTwoFactorLogin: (
    code: string,
    options?: { isBackupCode?: boolean },
  ) => Promise<{
    user: IUser;
    usedBackupCode: boolean;
    backupCodesRemaining: number;
  }>;
  cancelPendingTwoFactor: () => void;
  registerWithEmail: (
    email: string,
    password: string,
    displayName: string,
    phoneNumber: string,
  ) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  loginWithGoogleIdToken: (idToken: string) => Promise<void>;
  logout: () => Promise<void>;
  expireSession: (
    expectedAccessToken: string,
    epoch: number,
    message?: string,
  ) => boolean;
  logoutAll: () => Promise<void>;
  forgotPassword: (email: string) => Promise<void>;
  changePassword: (
    currentPassword: string,
    newPassword: string,
    options?: { signOutOtherDevices?: boolean },
  ) => Promise<void>;
  setPassword: (
    password: string,
    options?: { signOutOtherDevices?: boolean; forceReauth?: boolean },
  ) => Promise<void>;
  reauthenticateWithGoogle: () => Promise<string>;
  reauthenticateForSensitiveAction: (password?: string) => Promise<string>;
  updateProfile: (data: Partial<IUser>) => Promise<void>;
  switchActiveMode: (mode: UserActiveMode) => Promise<IUser | null>;
  refreshProfile: () => Promise<IUser | null>;
  setUpiId: (upiId: string) => Promise<void>;
  verifyUpi: () => Promise<boolean>;
  clearError: () => void;
  setUser: (user: IUser | null) => void;
  resendVerificationEmail: (email?: string) => Promise<void>;
  reloadFirebaseUser: () => Promise<void>;
}

export const useAuthStore = create<AuthStore>((set, get) => ({
  user: null,
  tokens: null,
  firebaseUser: null,
  pending2fa: null,
  isAuthenticated: false,
  isLoading: true,
  isInitialized: false,
  error: null,

  initialize: async () => {
    const intent = beginAuthIntent();
    const finishSignedOut = (error = null as string | null) => {
      if (!isCurrentIntent(intent)) return;
      set({
        user: null,
        tokens: null,
        isAuthenticated: false,
        isLoading: false,
        isInitialized: true,
        error,
      });
    };
    const clearDenied = async () => {
      assertAuthIntent(intent);
      await storage.clearTokens();
      assertAuthIntent(intent);
      storage.delete('cached_user');
    };
    const establishVerifiedProfile = async (user: IUser) => {
      const ownerId = verifiedOwner(user);
      const latest = await storage.getTokens();
      assertAuthIntent(intent);
      if (
        !latest?.accessToken ||
        (latest.ownerId && latest.ownerId !== ownerId) ||
        get().tokens?.accessToken !== latest.accessToken
      )
        throw new ApiError(
          'Account credentials do not match',
          403,
          'ACCOUNT_MISMATCH',
        );
      // Legacy ownerless secure credentials are bound only by a successful
      // member's own server profile, never by the global cached user.
      if (!latest.ownerId) {
        await storage.saveTokens({ ...latest, ownerId });
        assertAuthIntent(intent);
      }
      const hydrated = hydrateUserWithPersistedMode(user);
      storage.setObject('cached_user', hydrated);
      set({
        user: hydrated,
        tokens: {
          accessToken: latest.accessToken,
          refreshToken: latest.refreshToken || '',
        },
        isAuthenticated: true,
        isLoading: false,
        isInitialized: true,
        error: null,
      });
      fetchAndApplyPreferences();
    };
    const restoreOwnedOfflineProfile = async (ownerId?: string) => {
      if (!ownerId) return false;
      const latest = await storage.getTokens();
      assertAuthIntent(intent);
      const cached = storage.getObject<IUser>('cached_user');
      if (
        !latest?.accessToken ||
        latest.ownerId !== ownerId ||
        !cached ||
        (cached._id || (cached as any).id) !== ownerId ||
        get().tokens?.accessToken !== latest.accessToken
      )
        return false;
      set({
        user: hydrateUserWithPersistedMode(cached),
        tokens: {
          accessToken: latest.accessToken,
          refreshToken: latest.refreshToken || '',
        },
        isAuthenticated: true,
        isLoading: false,
        isInitialized: true,
        error: null,
      });
      return true;
    };

    try {
      set({ isLoading: true, error: null });
      const stored = await withTimeout(
        storage.getTokens(),
        5000,
        'Sign-in credential check',
      );
      assertAuthIntent(intent);
      if (!stored?.accessToken) {
        finishSignedOut();
        return;
      }
      set({
        tokens: {
          accessToken: stored.accessToken,
          refreshToken: stored.refreshToken || '',
        },
      });
      if (stored.refreshAttempted === true) {
        get().expireSession(
          stored.accessToken,
          intent.epoch,
          RENEWAL_UNKNOWN_MESSAGE,
        );
        return;
      }
      try {
        const response = await authApi.getProfile(true);
        assertAuthIntent(intent);
        if (!response.success || !response.data?.user)
          throw new ApiError('Invalid account profile', 502, 'INVALID_PROFILE');
        await establishVerifiedProfile(response.data.user);
        return;
      } catch (profileError: any) {
        assertAuthIntent(intent);
        const status =
          profileError?.statusCode ?? profileError?.response?.status;
        if (
          status === 401 &&
          classifyAccessDenial(
            '/auth/me',
            sessionTransportDenial(profileError),
            true,
          ) === 'expire'
        ) {
          get().expireSession(stored.accessToken, intent.epoch, REAUTH_MESSAGE);
          return;
        }
        if (status === 401 && stored.refreshToken) {
          try {
            const tokens = await apiClient.refreshStoredSession(
              stored.accessToken,
              intent.epoch,
            );
            assertAuthIntent(intent);
            set({ tokens });
            const profileResponse = await authApi.getProfile(true);
            assertAuthIntent(intent);
            if (!profileResponse.success || !profileResponse.data?.user)
              throw new ApiError(
                'Invalid account profile',
                502,
                'INVALID_PROFILE',
              );
            await establishVerifiedProfile(profileResponse.data.user);
            return;
          } catch (refreshError: any) {
            assertAuthIntent(intent);
            if (isAuthDenied(refreshError)) await clearDenied();
            // Once the server denied the profile, a failed refresh cannot
            // turn that denial into an authenticated cached session, even on
            // a subsequent offline restart. Keep tokens for an online retry.
            else storage.delete('cached_user');
          }
        } else if (isAuthDenied(profileError)) await clearDenied();
        else if (
          isStartupOffline(profileError) &&
          (await restoreOwnedOfflineProfile(stored.ownerId))
        )
          return;
      }
      finishSignedOut(REAUTH_MESSAGE);
    } catch {
      finishSignedOut('Failed to initialize auth');
    }
  },

  loginWithEmail: async (email: string, password: string) => {
    const intent = beginAuthIntent(true);
    try {
      set({
        user: null,
        tokens: null,
        isAuthenticated: false,
        isLoading: true,
        error: null,
      });

      const userCredential = await auth().signInWithEmailAndPassword(
        email,
        password,
      );
      assertAuthIntent(intent);
      try {
        await userCredential.user.reload();
      } catch {}
      assertAuthIntent(intent);

      if (!userCredential.user.emailVerified) {
        try {
          await userCredential.user.sendEmailVerification();
        } catch {}
        assertAuthIntent(intent);
        await auth().signOut();
        assertAuthIntent(intent);
        set({
          user: null,
          tokens: null,
          firebaseUser: null,
          isAuthenticated: false,
          isLoading: false,
        });
        const verifyErr: any = new Error(
          'Please verify your email address before logging in. We have sent a fresh verification link to your inbox.',
        );
        verifyErr.code = 'EMAIL_NOT_VERIFIED';
        verifyErr.email = email;
        throw verifyErr;
      }

      const idToken = await userCredential.user.getIdToken(true);
      assertAuthIntent(intent);

      const response = await authApi.login(idToken);
      assertAuthIntent(intent);
      if (response.success && response.data) {
        if (response.data.requires2FA && response.data.pending2faToken) {
          set({
            pending2fa: {
              token: response.data.pending2faToken,
              email: userCredential.user.email || email,
              method: 'password',
              firebaseUser: userCredential.user,
            },
            user: null,
            tokens: null,
            isAuthenticated: false,
            isLoading: false,
            error: null,
          });
          return;
        }
        const { user, tokens } = response.data;
        if (!user || !tokens) {
          throw new Error(response.message || 'Login failed');
        }
        const hydrated = hydrateUserWithPersistedMode(user);
        assertAuthIntent(intent);
        if (!readVerifiedTokenPair(tokens))
          throw new Error('Invalid sign-in credentials');
        storage.delete('cached_user');
        await storage.saveTokens({
          ...tokens,
          ownerId: verifiedOwner(hydrated),
        });
        assertAuthIntent(intent);
        storage.setObject('cached_user', hydrated);

        set({
          user: hydrated,
          tokens,
          firebaseUser: userCredential.user,
          pending2fa: null,
          isAuthenticated: true,
          isLoading: false,
        });
        fetchAndApplyPreferences();
      } else {
        throw new Error(response.message || 'Login failed');
      }
    } catch (error: any) {
      if (!isCurrentIntent(intent)) throw error;
      const normalized = normalizeApiError(error);
      set({
        isLoading: false,
        error: normalized.message,
      });
      throw error;
    }
  },

  verifyTwoFactorLogin: async (
    code: string,
    options?: { isBackupCode?: boolean },
  ) => {
    const challenge = get().pending2fa;
    if (!challenge?.token) {
      throw new Error('Two-factor session expired. Please sign in again.');
    }

    const intent = beginAuthIntent(true);
    try {
      set({ isLoading: true, error: null });
      const response = await authApi.verify2FALogin({
        pending2faToken: challenge.token,
        code,
        isBackupCode: options?.isBackupCode,
      });

      assertAuthIntent(intent);
      if (!response.success || !response.data?.user || !response.data?.tokens) {
        throw new Error(response.message || 'Two-factor verification failed.');
      }

      const { user, tokens, usedBackupCode, backupCodesRemaining } =
        response.data;
      const hydrated = hydrateUserWithPersistedMode(user);
      assertAuthIntent(intent);
      if (!readVerifiedTokenPair(tokens))
        throw new Error('Invalid sign-in credentials');
      storage.delete('cached_user');
      await storage.saveTokens({ ...tokens, ownerId: verifiedOwner(hydrated) });
      assertAuthIntent(intent);
      storage.setObject('cached_user', hydrated);

      set({
        user: hydrated,
        tokens,
        firebaseUser: challenge.firebaseUser ?? get().firebaseUser,
        pending2fa: null,
        isAuthenticated: true,
        isLoading: false,
        error: null,
      });
      fetchAndApplyPreferences();

      return {
        user: hydrated,
        usedBackupCode: Boolean(usedBackupCode),
        backupCodesRemaining:
          typeof backupCodesRemaining === 'number'
            ? backupCodesRemaining
            : (hydrated.twoFactorBackupCodesRemaining ?? 0),
      };
    } catch (error: any) {
      if (!isCurrentIntent(intent)) throw error;
      const normalized = normalizeApiError(error);
      set({
        isLoading: false,
        error: normalized.message,
      });
      throw error;
    }
  },

  cancelPendingTwoFactor: () => {
    beginAuthIntent(true);
    set({ pending2fa: null, error: null, isLoading: false });
  },

  registerWithEmail: async (
    email: string,
    password: string,
    displayName: string,
    phoneNumber: string,
  ) => {
    let createdFirebaseUser: any = null;
    const intent = beginAuthIntent(true);
    try {
      set({
        user: null,
        tokens: null,
        isAuthenticated: false,
        isLoading: true,
        error: null,
      });

      const antiSpam = validateRegistrationAntiSpam(
        email,
        displayName,
        password,
      );
      if (!antiSpam.valid) {
        throw new Error(
          antiSpam.error || 'Registration failed anti-spam validation.',
        );
      }

      const userCredential = await auth().createUserWithEmailAndPassword(
        email,
        password,
      );
      assertAuthIntent(intent);
      createdFirebaseUser = userCredential.user;
      const idToken = await createdFirebaseUser.getIdToken(true);
      assertAuthIntent(intent);

      const response = await authApi.register(idToken, {
        displayName,
        phoneNumber: phoneNumber || undefined,
      });

      assertAuthIntent(intent);
      if (!response.success) {
        throw new Error(response.message || 'Registration failed');
      }

      try {
        await createdFirebaseUser.sendEmailVerification();
      } catch {}

      assertAuthIntent(intent);
      await auth().signOut();
      assertAuthIntent(intent);

      set({
        user: null,
        tokens: null,
        firebaseUser: null,
        isAuthenticated: false,
        isLoading: false,
      });
    } catch (error: any) {
      if (!isCurrentIntent(intent)) throw error;
      if (createdFirebaseUser) {
        await createdFirebaseUser.delete().catch(() => {});
      }
      if (!isCurrentIntent(intent)) throw error;
      const normalized = normalizeApiError(error);
      set({
        isLoading: false,
        error: normalized.message,
      });
      throw error;
    }
  },

  loginWithGoogle: async () => {
    const intent = beginAuthIntent(true);
    try {
      set({
        user: null,
        tokens: null,
        isAuthenticated: false,
        isLoading: true,
        error: null,
      });

      ensureGoogleSignInConfigured();
      await withTimeout(
        GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true }),
        8000,
        'Google Play Services check',
      );
      assertAuthIntent(intent);
      const signInResult = await withTimeout(
        GoogleSignin.signIn(),
        60000,
        'Google Sign-In',
      );
      assertAuthIntent(intent);
      const googleTokens =
        typeof GoogleSignin.getTokens === 'function'
          ? await withTimeout(
              GoogleSignin.getTokens(),
              8000,
              'Google token fetch',
            ).catch(() => null)
          : null;
      const idToken =
        (signInResult as any)?.data?.idToken ||
        (signInResult as any)?.idToken ||
        googleTokens?.idToken;
      const accessToken = googleTokens?.accessToken || undefined;

      if (!idToken) {
        throw new Error('Google Sign-In failed to return a valid ID token.');
      }

      assertAuthIntent(intent);
      const googleCredential = auth.GoogleAuthProvider.credential(
        idToken,
        accessToken,
      );
      const userCredential =
        await auth().signInWithCredential(googleCredential);
      assertAuthIntent(intent);
      const firebaseUser = userCredential.user;

      const firebaseIdToken = await firebaseUser.getIdToken(true);

      assertAuthIntent(intent);
      let response: any;
      try {
        response = await authApi.login(firebaseIdToken);
      } catch (loginError: any) {
        assertAuthIntent(intent);
        if (
          loginError?.response?.status === 404 ||
          loginError.message?.includes('No account found')
        ) {
          response = await authApi.register(firebaseIdToken, {
            displayName: firebaseUser.displayName || 'Traveler',
          });
        } else {
          throw loginError;
        }
      }

      assertAuthIntent(intent);
      if (response.success && response.data) {
        if (response.data.requires2FA && response.data.pending2faToken) {
          set({
            pending2fa: {
              token: response.data.pending2faToken,
              email: firebaseUser.email || undefined,
              method: 'google',
              firebaseUser,
            },
            user: null,
            tokens: null,
            isAuthenticated: false,
            isLoading: false,
            error: null,
          });
          return;
        }
        const { user, tokens } = response.data;
        if (!user || !tokens) {
          throw new Error(response.message || 'Google login failed');
        }
        const hydrated = hydrateUserWithPersistedMode(user);
        assertAuthIntent(intent);
        if (!readVerifiedTokenPair(tokens))
          throw new Error('Invalid sign-in credentials');
        storage.delete('cached_user');
        await storage.saveTokens({
          ...tokens,
          ownerId: verifiedOwner(hydrated),
        });
        assertAuthIntent(intent);
        storage.setObject('cached_user', hydrated);

        set({
          user: hydrated,
          tokens,
          firebaseUser,
          pending2fa: null,
          isAuthenticated: true,
          isLoading: false,
        });
        fetchAndApplyPreferences();
      } else {
        throw new Error(response.message || 'Google login failed');
      }
    } catch (error: any) {
      if (!isCurrentIntent(intent)) throw error;
      set({
        isLoading: false,
        error: error.message || 'Google login failed. Please try again.',
      });
      throw error;
    }
  },

  loginWithGoogleIdToken: async (idToken: string) => {
    const intent = beginAuthIntent(true);
    try {
      set({
        user: null,
        tokens: null,
        isAuthenticated: false,
        isLoading: true,
        error: null,
      });

      assertAuthIntent(intent);
      const googleTokens =
        typeof GoogleSignin.getTokens === 'function'
          ? await GoogleSignin.getTokens().catch(() => null)
          : null;
      assertAuthIntent(intent);
      const googleCredential = auth.GoogleAuthProvider.credential(
        idToken,
        googleTokens?.accessToken || undefined,
      );
      const userCredential =
        await auth().signInWithCredential(googleCredential);
      assertAuthIntent(intent);
      const firebaseUser = userCredential.user;
      const firebaseIdToken = await firebaseUser.getIdToken(true);

      assertAuthIntent(intent);
      let response: any;
      try {
        response = await authApi.login(firebaseIdToken);
      } catch (loginError: any) {
        assertAuthIntent(intent);
        if (
          loginError?.response?.status === 404 ||
          loginError.message?.includes('No account found')
        ) {
          response = await authApi.register(firebaseIdToken, {
            displayName: firebaseUser.displayName || 'Traveler',
          });
        } else {
          throw loginError;
        }
      }

      assertAuthIntent(intent);
      if (response.success && response.data) {
        if (response.data.requires2FA && response.data.pending2faToken) {
          set({
            pending2fa: {
              token: response.data.pending2faToken,
              email: firebaseUser.email || undefined,
              method: 'google',
              firebaseUser,
            },
            user: null,
            tokens: null,
            isAuthenticated: false,
            isLoading: false,
            error: null,
          });
          return;
        }
        const { user, tokens } = response.data;
        if (!user || !tokens) {
          throw new Error(response.message || 'Google login failed');
        }
        const hydrated = hydrateUserWithPersistedMode(user);
        assertAuthIntent(intent);
        if (!readVerifiedTokenPair(tokens))
          throw new Error('Invalid sign-in credentials');
        storage.delete('cached_user');
        await storage.saveTokens({
          ...tokens,
          ownerId: verifiedOwner(hydrated),
        });
        assertAuthIntent(intent);
        storage.setObject('cached_user', hydrated);

        set({
          user: hydrated,
          tokens,
          firebaseUser,
          pending2fa: null,
          isAuthenticated: true,
          isLoading: false,
        });
        fetchAndApplyPreferences();
      } else {
        throw new Error(response.message || 'Google login failed');
      }
    } catch (error: any) {
      if (!isCurrentIntent(intent)) throw error;
      set({
        isLoading: false,
        error: error.message || 'Google login failed.',
      });
      throw error;
    }
  },

  /** Local-first terminal recovery. The server already rejected this session,
   * so no expired-token logout request is needed and a slow network or native
   * signOut cannot block routing. Serialize secure credential cleanup before
   * any later login write; reject stale responses for replaced accounts. */
  expireSession: (expectedAccessToken, epoch, message = REAUTH_MESSAGE) => {
    const previous = get();
    if (
      epoch !== getSessionEpoch() ||
      !expectedAccessToken ||
      previous.tokens?.accessToken !== expectedAccessToken
    )
      return false;
    beginAuthIntent(true);
    // These operations enqueue/synchronously clear old credentials and private
    // caches before the sign-in screen can accept a new account.
    try {
      clearPersistedActiveMode();
    } catch {}
    try {
      storage.delete('cached_user');
    } catch {}
    try {
      storage.clearTokens().catch(() => {});
    } catch {}
    try {
      storage.clearCachedData().catch(() => {});
    } catch {}
    try {
      biometricAuth.disableForSecurityChange('logout').catch(() => {});
    } catch {}
    set({
      user: null,
      tokens: null,
      firebaseUser: null,
      pending2fa: null,
      isAuthenticated: false,
      isLoading: false,
      isInitialized: true,
      error: message,
    });
    if (!previous.isAuthenticated) notifySessionReset();
    return true;
  },

  logout: async () => {
    const intent = beginAuthIntent(true);
    set({ isLoading: true });
    const { tokens } = get();

    await Promise.allSettled([
      tokens?.refreshToken
        ? authApi.logout(tokens.refreshToken)
        : Promise.resolve(),
      auth().signOut(),
    ]);

    if (!isCurrentIntent(intent)) return;
    try {
      clearPersistedActiveMode();
      clearApiEtagCache();
      await Promise.all([
        storage.clearTokens(),
        storage.clearCachedData(),
        biometricAuth.disableForSecurityChange('logout'),
      ]);
    } catch (e) {
      console.error('Failed to clear storage:', e);
    } finally {
      if (!isCurrentIntent(intent)) return;
      set({
        user: null,
        tokens: null,
        firebaseUser: null,
        pending2fa: null,
        isAuthenticated: false,
        isLoading: false,
        error: null,
      });
    }
  },

  logoutAll: async () => {
    const intent = beginAuthIntent(true);
    set({ isLoading: true });

    await Promise.allSettled([authApi.logoutAll(), auth().signOut()]);

    if (!isCurrentIntent(intent)) return;
    try {
      clearPersistedActiveMode();
      clearApiEtagCache();
      await Promise.all([
        storage.clearTokens(),
        storage.clearCachedData(),
        biometricAuth.disableForSecurityChange('logout'),
      ]);
    } catch (e) {
      console.error('Failed to clear tokens:', e);
    } finally {
      if (!isCurrentIntent(intent)) return;
      set({
        user: null,
        tokens: null,
        firebaseUser: null,
        pending2fa: null,
        isAuthenticated: false,
        isLoading: false,
        error: null,
      });
    }
  },

  forgotPassword: async (email: string) => {
    try {
      set({ isLoading: true, error: null });
      const res = await authApi.forgotPassword(email);
      if (!res.success) {
        throw new Error(res.message || 'Failed to request password reset.');
      }
      await auth().sendPasswordResetEmail(email);
      set({ isLoading: false });
    } catch (error: any) {
      set({
        isLoading: false,
        error: error.message || 'Failed to send reset email.',
      });
      throw error;
    }
  },

  reauthenticateWithGoogle: async () => {
    try {
      ensureGoogleSignInConfigured();
      await withTimeout(
        GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true }),
        8000,
        'Google Play Services check',
      );
      const signInResult = await withTimeout(
        GoogleSignin.signIn(),
        60000,
        'Google Sign-In',
      );
      const googleTokens =
        typeof GoogleSignin.getTokens === 'function'
          ? await withTimeout(
              GoogleSignin.getTokens(),
              8000,
              'Google token fetch',
            ).catch(() => null)
          : null;
      const googleIdToken =
        (signInResult as any)?.data?.idToken ||
        (signInResult as any)?.idToken ||
        googleTokens?.idToken;
      if (!googleIdToken) {
        throw new Error(
          'Google verification did not return an identity token.',
        );
      }

      const credential = auth.GoogleAuthProvider.credential(
        googleIdToken,
        googleTokens?.accessToken || undefined,
      );
      const currentUser = auth().currentUser;
      let authenticatedUser: any = null;

      if (currentUser) {
        try {
          const res =
            await currentUser.reauthenticateWithCredential(credential);
          authenticatedUser = res.user || currentUser;
        } catch (reauthErr: any) {
          if (reauthErr?.code === 'auth/user-mismatch') {
            const mismatched = new Error(
              'The selected Google account does not match your signed-in account.',
            ) as Error & { code?: string };
            mismatched.code = 'auth/user-mismatch';
            throw mismatched;
          }
          const signInRes = await auth().signInWithCredential(credential);
          authenticatedUser = signInRes.user;
        }
      } else {
        const signInRes = await auth().signInWithCredential(credential);
        authenticatedUser = signInRes.user;
      }

      if (!authenticatedUser) {
        throw new Error('Could not complete Google identity verification.');
      }
      set({ firebaseUser: authenticatedUser });
      return await authenticatedUser.getIdToken(true);
    } catch (error: any) {
      if (
        error?.code === statusCodes.SIGN_IN_CANCELLED ||
        error?.message?.toLowerCase().includes('cancelled')
      ) {
        const cancelled = new Error(
          'Verification cancelled. Please verify your identity to continue.',
        ) as Error & { code?: string };
        cancelled.code = 'REAUTH_CANCELLED';
        throw cancelled;
      }
      throw error;
    }
  },

  reauthenticateForSensitiveAction: async (password?: string) => {
    const targetEmail = auth().currentUser?.email || get().user?.email;
    if (password && password.trim()) {
      if (!targetEmail) {
        throw new Error('No email address found for your account.');
      }
      return await reauthenticateFirebaseWithPassword(targetEmail, password);
    }
    return await get().reauthenticateWithGoogle();
  },

  changePassword: async (
    currentPassword: string,
    newPassword: string,
    options?: { signOutOtherDevices?: boolean },
  ) => {
    const epoch = getSessionEpoch();
    try {
      set({ isLoading: true, error: null });
      const signOutOtherDevices = options?.signOutOtherDevices !== false;
      const targetEmail = auth().currentUser?.email || get().user?.email;

      if (!targetEmail) {
        throw new Error('No email address found for your account.');
      }
      if (currentPassword === newPassword) {
        const sameErr = new Error(
          'New password must be different from your current password.',
        ) as Error & { code?: string };
        sameErr.code = 'SAME_PASSWORD';
        throw sameErr;
      }

      const idToken = await reauthenticateFirebaseWithPassword(
        targetEmail,
        currentPassword,
      );
      assertSessionEpoch(epoch);
      const response = await authApi.changePassword({
        idToken,
        newPassword,
        signOutOtherDevices,
      });

      assertSessionEpoch(epoch);
      if (!response.success || !response.data?.user) {
        throw new Error(response.message || 'Failed to update password.');
      }

      if (verifiedOwner(response.data.user) !== verifiedOwner(get().user))
        throw new ApiError(
          'Account credentials do not match',
          403,
          'ACCOUNT_MISMATCH',
        );
      if (response.data.tokens) {
        await storage.saveTokens({
          ...response.data.tokens,
          ownerId: verifiedOwner(response.data.user),
        });
        assertSessionEpoch(epoch);
        set({ tokens: response.data.tokens });
      }

      const updatedUser = hydrateUserWithPersistedMode({
        ...response.data.user,
        hasPassword: true,
      });
      storage.setObject('cached_user', updatedUser);
      storage.delete(`skipped_password_${updatedUser._id}`);

      try {
        await auth().currentUser?.reload();
      } catch {}

      assertSessionEpoch(epoch);
      await biometricAuth.disableForSecurityChange('password_changed');
      assertSessionEpoch(epoch);

      set({
        user: updatedUser,
        firebaseUser: auth().currentUser || get().firebaseUser,
        isLoading: false,
      });
    } catch (error: any) {
      if (epoch !== getSessionEpoch()) throw error;
      const normalized = normalizeApiError(error);
      set({
        isLoading: false,
        error: normalized.message,
      });
      throw error;
    }
  },

  setPassword: async (
    password: string,
    options?: { signOutOtherDevices?: boolean; forceReauth?: boolean },
  ) => {
    const epoch = getSessionEpoch();
    try {
      set({ isLoading: true, error: null });
      const signOutOtherDevices = options?.signOutOtherDevices !== false;

      const getFreshToken = async (forceReauth: boolean): Promise<string> => {
        const currentUser = auth().currentUser;
        if (!forceReauth && currentUser) {
          try {
            const tokenResult = await currentUser.getIdTokenResult();
            const authTimeMs = tokenResult?.authTime
              ? Date.parse(tokenResult.authTime)
              : 0;
            if (
              Number.isFinite(authTimeMs) &&
              Date.now() - authTimeMs <= 4 * 60 * 1000
            ) {
              return await currentUser.getIdToken(true);
            }
          } catch {}
        }
        return await get().reauthenticateWithGoogle();
      };

      let idToken = await getFreshToken(Boolean(options?.forceReauth));
      assertSessionEpoch(epoch);
      let response: any;
      try {
        response = await authApi.setPassword({
          idToken,
          newPassword: password,
          signOutOtherDevices,
        });
      } catch (apiErr: any) {
        assertSessionEpoch(epoch);
        const normalized = normalizeApiError(apiErr);
        if (normalized.code === 'REAUTH_REQUIRED' && !options?.forceReauth) {
          idToken = await getFreshToken(true);
          assertSessionEpoch(epoch);
          response = await authApi.setPassword({
            idToken,
            newPassword: password,
            signOutOtherDevices,
          });
        } else {
          throw apiErr;
        }
      }

      assertSessionEpoch(epoch);
      if (!response.success || !response.data?.user) {
        throw new Error(response.message || 'Failed to set password.');
      }

      if (verifiedOwner(response.data.user) !== verifiedOwner(get().user))
        throw new ApiError(
          'Account credentials do not match',
          403,
          'ACCOUNT_MISMATCH',
        );
      if (response.data.tokens) {
        await storage.saveTokens({
          ...response.data.tokens,
          ownerId: verifiedOwner(response.data.user),
        });
        assertSessionEpoch(epoch);
        set({ tokens: response.data.tokens });
      }

      const updatedUser = hydrateUserWithPersistedMode({
        ...response.data.user,
        hasPassword: true,
      });
      storage.setObject('cached_user', updatedUser);
      const userKey = updatedUser._id || updatedUser.firebaseUid;
      if (userKey) {
        storage.delete(`skipped_password_${userKey}`);
      }

      const activeFbUser = auth().currentUser;
      if (activeFbUser) {
        try {
          await activeFbUser.reload();
        } catch {}
      }

      assertSessionEpoch(epoch);
      await biometricAuth.disableForSecurityChange('password_changed');
      assertSessionEpoch(epoch);

      set({
        user: updatedUser,
        firebaseUser: auth().currentUser,
        isLoading: false,
      });
    } catch (error: any) {
      if (epoch !== getSessionEpoch()) throw error;
      const normalized = normalizeApiError(error);
      set({
        isLoading: false,
        error: normalized.message,
      });
      throw error;
    }
  },

  updateProfile: async (data: Partial<IUser>) => {
    const epoch = getSessionEpoch();
    try {
      const response = await authApi.updateProfile(data);
      assertSessionEpoch(epoch);
      if (response.success && response.data?.user) {
        storage.setObject('cached_user', response.data.user);
        set({ user: response.data.user });
      }
    } catch (error: any) {
      if (epoch !== getSessionEpoch()) throw error;
      set({ error: error.message });
      throw error;
    }
  },

  switchActiveMode: async (mode: UserActiveMode) => {
    const epoch = getSessionEpoch();
    appLogger.info('AUTH', `Switching active mode -> ${mode}`);
    const previousUser = get().user;
    if (previousUser) {
      const optimisticUser: IUser = { ...previousUser, activeMode: mode };
      writePersistedActiveMode(mode);
      storage.setObject('cached_user', optimisticUser);
      set({ user: optimisticUser, error: null });
    }

    try {
      const response = await authApi.switchActiveMode(mode);
      assertSessionEpoch(epoch);
      if (response.success && response.data?.user) {
        const updatedUser = response.data.user;
        const confirmedMode = updatedUser.activeMode || mode;
        writePersistedActiveMode(confirmedMode);
        storage.setObject('cached_user', updatedUser);
        set({ user: updatedUser });
        appLogger.info('AUTH', `Switched active mode to ${confirmedMode}`, {
          roles: updatedUser.roles,
        });
        return updatedUser;
      }
      return get().user;
    } catch (error: any) {
      if (epoch !== getSessionEpoch()) throw error;
      if (previousUser) {
        const fallbackMode = previousUser.activeMode || 'customer';
        writePersistedActiveMode(fallbackMode);
        storage.setObject('cached_user', previousUser);
        set({ user: previousUser });
      }
      const normalized = normalizeApiError(error);
      appLogger.warn(
        'AUTH',
        `Mode switch failed [${normalized.code}]: ${normalized.message}`,
      );
      set({ error: normalized.message });
      throw error;
    }
  },

  refreshProfile: async () => {
    const epoch = getSessionEpoch();
    try {
      const response = await authApi.getProfile();
      assertSessionEpoch(epoch);
      if (response.success && response.data?.user) {
        storage.setObject('cached_user', response.data.user);
        set({ user: response.data.user });
        return response.data.user;
      }
      return null;
    } catch {
      return null;
    }
  },

  setUpiId: async (upiId: string) => {
    const epoch = getSessionEpoch();
    try {
      const response = await authApi.setUpiId(upiId);
      assertSessionEpoch(epoch);
      if (response.success && response.data?.user) {
        set({ user: response.data.user });
      }
    } catch (error: any) {
      if (epoch !== getSessionEpoch()) throw error;
      set({ error: error.message });
      throw error;
    }
  },

  verifyUpi: async () => {
    try {
      const response = await authApi.verifyUpi();
      if (response.success) {
        const profileResponse = await authApi.getProfile();
        if (profileResponse.success && profileResponse.data?.user) {
          set({ user: profileResponse.data.user });
        }
        return response.data?.upiVerified || false;
      }
      return false;
    } catch (error: any) {
      set({ error: error.message });
      throw error;
    }
  },

  clearError: () => set({ error: null }),
  setUser: (user: IUser | null) => set({ user, isAuthenticated: !!user }),

  resendVerificationEmail: async (email?: string) => {
    const targetEmail =
      email ||
      auth().currentUser?.email ||
      get().firebaseUser?.email ||
      get().user?.email;
    if (!targetEmail) {
      throw new Error(
        'No active user account or email found to send verification link.',
      );
    }

    try {
      await authApi.sendVerificationEmail(targetEmail);
    } catch (backendErr) {
      const currentUser = auth().currentUser;
      if (currentUser) {
        await currentUser.sendEmailVerification();
      } else {
        throw backendErr;
      }
    }
  },

  reloadFirebaseUser: async () => {
    const currentUser = auth().currentUser;
    if (currentUser) {
      await currentUser.reload();
      set({ firebaseUser: auth().currentUser });
    }
  },
}));

function offlineOwner(state: ReturnType<typeof useAuthStore.getState>) {
  const user = state.user as { _id?: string; id?: string } | null;
  return state.isAuthenticated ? user?._id || user?.id || null : null;
}

useAuthStore.subscribe((state, previous) => {
  const owner = offlineOwner(state);
  if (
    owner === offlineOwner(previous) &&
    state.tokens === previous.tokens &&
    state.user?.firebaseUid === previous.user?.firebaseUid
  )
    return;
  bindSyncAccount(
    owner,
    false,
    owner && state.user?.firebaseUid ? [state.user.firebaseUid] : [],
  );
  if (offlineOwner(previous) && owner !== offlineOwner(previous))
    notifySessionReset();
});

export default useAuthStore;
