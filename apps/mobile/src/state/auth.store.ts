import { create } from 'zustand';
import auth from '@react-native-firebase/auth';
import {
  GoogleSignin,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import { authApi, usersApi } from '@/services/api';
import { clearApiEtagCache } from '@/services/api/client';
import { biometricAuth } from '@/services/biometrics/biometricAuth';

import { bindSyncAccount, getSessionEpoch } from '../db/sessionEpoch';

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

const fetchAndApplyPreferences = async () => {
  try {
    const response = await usersApi.getPreferences();
    if (response.success && response.data) {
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
    try {
      set({ isLoading: true, error: null });
      const storedTokens = await storage.getTokens();

      if (storedTokens && storedTokens.accessToken) {
        const tokenPair: TokenPair = {
          accessToken: storedTokens.accessToken,
          refreshToken: storedTokens.refreshToken || '',
        };
        set({ tokens: tokenPair });

        try {
          const response = await authApi.getProfile();
          if (response.success && response.data?.user) {
            const hydrated = hydrateUserWithPersistedMode(response.data.user);
            storage.setObject('cached_user', hydrated);
            set({
              user: hydrated,
              isAuthenticated: true,
              isLoading: false,
              isInitialized: true,
            });
            fetchAndApplyPreferences();
            return;
          }
        } catch (profileError: any) {
          const status =
            profileError?.response?.status || profileError?.statusCode;
          if (status === 401 && storedTokens.refreshToken) {
            try {
              const refreshResponse = await authApi.refreshToken(
                storedTokens.refreshToken,
              );
              if (refreshResponse.success && refreshResponse.data) {
                await storage.saveTokens(refreshResponse.data);
                set({ tokens: refreshResponse.data });

                const profileResponse = await authApi.getProfile();
                if (profileResponse.success && profileResponse.data?.user) {
                  const hydrated = hydrateUserWithPersistedMode(
                    profileResponse.data.user,
                  );
                  storage.setObject('cached_user', hydrated);
                  set({
                    user: hydrated,
                    isAuthenticated: true,
                    isLoading: false,
                    isInitialized: true,
                  });
                  fetchAndApplyPreferences();
                  return;
                }
              }
            } catch (refreshErr: any) {
              const refreshStatus =
                refreshErr?.response?.status || refreshErr?.statusCode;
              if (refreshStatus === 401 || refreshStatus === 403) {
                await storage.clearTokens();
                storage.delete('cached_user');
              } else {
                const cachedUser = storage.getObject<IUser>('cached_user');
                if (cachedUser) {
                  set({
                    user: hydrateUserWithPersistedMode(cachedUser),
                    isAuthenticated: true,
                    isLoading: false,
                    isInitialized: true,
                  });
                  return;
                }
              }
            }
          } else {
            const cachedUser = storage.getObject<IUser>('cached_user');
            if (cachedUser) {
              set({
                user: hydrateUserWithPersistedMode(cachedUser),
                isAuthenticated: true,
                isLoading: false,
                isInitialized: true,
              });
              return;
            }
          }
        }
      }

      set({
        user: null,
        tokens: null,
        isAuthenticated: false,
        isLoading: false,
        isInitialized: true,
      });
    } catch {
      set({
        isLoading: false,
        isInitialized: true,
        error: 'Failed to initialize auth',
      });
    }
  },

  loginWithEmail: async (email: string, password: string) => {
    try {
      set({ isLoading: true, error: null });

      const userCredential = await auth().signInWithEmailAndPassword(
        email,
        password,
      );
      try {
        await userCredential.user.reload();
      } catch {}

      if (!userCredential.user.emailVerified) {
        try {
          await userCredential.user.sendEmailVerification();
        } catch {}
        await auth().signOut();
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

      const response = await authApi.login(idToken);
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
        bindSyncAccount(null, true);
        const loginEpoch = getSessionEpoch();
        storage.delete('cached_user');
        await storage.saveTokens(tokens);
        if (loginEpoch !== getSessionEpoch())
          throw new Error('Sign-in superseded');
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

    try {
      set({ isLoading: true, error: null });
      const response = await authApi.verify2FALogin({
        pending2faToken: challenge.token,
        code,
        isBackupCode: options?.isBackupCode,
      });

      if (!response.success || !response.data?.user || !response.data?.tokens) {
        throw new Error(response.message || 'Two-factor verification failed.');
      }

      const { user, tokens, usedBackupCode, backupCodesRemaining } =
        response.data;
      const hydrated = hydrateUserWithPersistedMode(user);
      bindSyncAccount(null, true);
      const loginEpoch = getSessionEpoch();
      storage.delete('cached_user');
      await storage.saveTokens(tokens);
      if (loginEpoch !== getSessionEpoch())
        throw new Error('Sign-in superseded');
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
      const normalized = normalizeApiError(error);
      set({
        isLoading: false,
        error: normalized.message,
      });
      throw error;
    }
  },

  cancelPendingTwoFactor: () => {
    set({ pending2fa: null, error: null, isLoading: false });
  },

  registerWithEmail: async (
    email: string,
    password: string,
    displayName: string,
    phoneNumber: string,
  ) => {
    let createdFirebaseUser: any = null;
    try {
      set({ isLoading: true, error: null });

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
      createdFirebaseUser = userCredential.user;
      const idToken = await createdFirebaseUser.getIdToken(true);

      const response = await authApi.register(idToken, {
        displayName,
        phoneNumber: phoneNumber || undefined,
      });

      if (!response.success) {
        throw new Error(response.message || 'Registration failed');
      }

      try {
        await createdFirebaseUser.sendEmailVerification();
      } catch {}

      await auth().signOut();

      set({
        user: null,
        tokens: null,
        firebaseUser: null,
        isAuthenticated: false,
        isLoading: false,
      });
    } catch (error: any) {
      if (createdFirebaseUser) {
        await createdFirebaseUser.delete().catch(() => {});
      }
      const normalized = normalizeApiError(error);
      set({
        isLoading: false,
        error: normalized.message,
      });
      throw error;
    }
  },

  loginWithGoogle: async () => {
    try {
      set({ isLoading: true, error: null });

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
      const idToken =
        (signInResult as any)?.data?.idToken ||
        (signInResult as any)?.idToken ||
        googleTokens?.idToken;
      const accessToken = googleTokens?.accessToken || undefined;

      if (!idToken) {
        throw new Error('Google Sign-In failed to return a valid ID token.');
      }

      const googleCredential = auth.GoogleAuthProvider.credential(
        idToken,
        accessToken,
      );
      const userCredential =
        await auth().signInWithCredential(googleCredential);
      const firebaseUser = userCredential.user;

      const firebaseIdToken = await firebaseUser.getIdToken(true);

      let response: any;
      try {
        response = await authApi.login(firebaseIdToken);
      } catch (loginError: any) {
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
        bindSyncAccount(null, true);
        const loginEpoch = getSessionEpoch();
        storage.delete('cached_user');
        await storage.saveTokens(tokens);
        if (loginEpoch !== getSessionEpoch())
          throw new Error('Sign-in superseded');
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
      set({
        isLoading: false,
        error: error.message || 'Google login failed. Please try again.',
      });
      throw error;
    }
  },

  loginWithGoogleIdToken: async (idToken: string) => {
    try {
      set({ isLoading: true, error: null });

      const googleTokens =
        typeof GoogleSignin.getTokens === 'function'
          ? await GoogleSignin.getTokens().catch(() => null)
          : null;
      const googleCredential = auth.GoogleAuthProvider.credential(
        idToken,
        googleTokens?.accessToken || undefined,
      );
      const userCredential =
        await auth().signInWithCredential(googleCredential);
      const firebaseUser = userCredential.user;
      const firebaseIdToken = await firebaseUser.getIdToken(true);

      let response: any;
      try {
        response = await authApi.login(firebaseIdToken);
      } catch (loginError: any) {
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
        bindSyncAccount(null, true);
        const loginEpoch = getSessionEpoch();
        storage.delete('cached_user');
        await storage.saveTokens(tokens);
        if (loginEpoch !== getSessionEpoch())
          throw new Error('Sign-in superseded');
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
      set({
        isLoading: false,
        error: error.message || 'Google login failed.',
      });
      throw error;
    }
  },

  logout: async () => {
    bindSyncAccount(null, true);
    const logoutEpoch = getSessionEpoch();
    set({ isLoading: true });
    const { tokens } = get();

    await Promise.allSettled([
      tokens?.refreshToken
        ? authApi.logout(tokens.refreshToken)
        : Promise.resolve(),
      auth().signOut(),
    ]);

    if (logoutEpoch !== getSessionEpoch()) return;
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
      if (logoutEpoch !== getSessionEpoch()) return;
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
    bindSyncAccount(null, true);
    const logoutEpoch = getSessionEpoch();
    set({ isLoading: true });

    await Promise.allSettled([authApi.logoutAll(), auth().signOut()]);

    if (logoutEpoch !== getSessionEpoch()) return;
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
      if (logoutEpoch !== getSessionEpoch()) return;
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
      const response = await authApi.changePassword({
        idToken,
        newPassword,
        signOutOtherDevices,
      });

      if (!response.success || !response.data?.user) {
        throw new Error(response.message || 'Failed to update password.');
      }

      if (response.data.tokens) {
        await storage.saveTokens(response.data.tokens);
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

      await biometricAuth.disableForSecurityChange('password_changed');

      set({
        user: updatedUser,
        firebaseUser: auth().currentUser || get().firebaseUser,
        isLoading: false,
      });
    } catch (error: any) {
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
      let response: any;
      try {
        response = await authApi.setPassword({
          idToken,
          newPassword: password,
          signOutOtherDevices,
        });
      } catch (apiErr: any) {
        const normalized = normalizeApiError(apiErr);
        if (normalized.code === 'REAUTH_REQUIRED' && !options?.forceReauth) {
          idToken = await getFreshToken(true);
          response = await authApi.setPassword({
            idToken,
            newPassword: password,
            signOutOtherDevices,
          });
        } else {
          throw apiErr;
        }
      }

      if (!response.success || !response.data?.user) {
        throw new Error(response.message || 'Failed to set password.');
      }

      if (response.data.tokens) {
        await storage.saveTokens(response.data.tokens);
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

      await biometricAuth.disableForSecurityChange('password_changed');

      set({
        user: updatedUser,
        firebaseUser: auth().currentUser,
        isLoading: false,
      });
    } catch (error: any) {
      const normalized = normalizeApiError(error);
      set({
        isLoading: false,
        error: normalized.message,
      });
      throw error;
    }
  },

  updateProfile: async (data: Partial<IUser>) => {
    try {
      const response = await authApi.updateProfile(data);
      if (response.success && response.data?.user) {
        storage.setObject('cached_user', response.data.user);
        set({ user: response.data.user });
      }
    } catch (error: any) {
      set({ error: error.message });
      throw error;
    }
  },

  switchActiveMode: async (mode: UserActiveMode) => {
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
    try {
      const response = await authApi.getProfile();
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
    try {
      const response = await authApi.setUpiId(upiId);
      if (response.success && response.data?.user) {
        set({ user: response.data.user });
      }
    } catch (error: any) {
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
  if (owner === offlineOwner(previous) && state.tokens === previous.tokens)
    return;
  bindSyncAccount(owner);
  if (offlineOwner(previous) && owner !== offlineOwner(previous))
    notifySessionReset();
});

export default useAuthStore;
