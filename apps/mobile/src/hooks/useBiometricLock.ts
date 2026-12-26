import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import auth from '@react-native-firebase/auth';
import {
  biometricAuth,
  type BiometricAuthStatus,
} from '../services/biometrics/biometricAuth';
import { SecureStorage } from '../core/storage';
import { useAuthStore } from '../stores/auth.store';
import { normalizeApiError } from '../utils/error';
import { showToast } from '../utils/toast';

/**
 * Controls cold-launch & background-resume biometric locking over the authenticated navigator.
 * Unlocks session credentials from Keychain, handles BIOMETRY_CURRENT_SET invalidation gracefully,
 * and supports password/sign-out fallback on cancel or lockout.
 */
export function useBiometricLock(
  isAuthenticated: boolean,
  isInitialized: boolean,
) {
  const initialLocked =
    isAuthenticated && isInitialized && biometricAuth.isEnabled();
  const [isLocked, setIsLocked] = useState(initialLocked);
  const [isChecking, setIsChecking] = useState(false);
  const [isLockReady, setIsLockReady] = useState(
    !isAuthenticated || !biometricAuth.isEnabled(),
  );
  const [status, setStatus] = useState<BiometricAuthStatus | 'idle'>('idle');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [biometryLabel, setBiometryLabel] = useState<string>('Biometrics');

  const backgroundedAt = useRef<number | null>(null);
  const hasEnteredBackground = useRef(false);
  const isPromptingRef = useRef(false);
  const mounted = useRef(true);

  const lockIfConfigured = useCallback(async () => {
    if (!isAuthenticated || !biometricAuth.isEnabled()) {
      if (mounted.current) {
        setIsLocked(false);
        setIsLockReady(true);
        setStatus('idle');
        setStatusMessage(null);
      }
      return;
    }

    const caps = await biometricAuth.getCapabilities();
    if (mounted.current) {
      setBiometryLabel(caps.label);
    }

    if (!caps.available) {
      await biometricAuth.disableForSecurityChange('biometrics_invalidated');
      if (mounted.current) {
        setStatus('biometrics_changed');
        setStatusMessage(
          'Biometrics changed or unavailable. Please sign in with your password.',
        );
        setIsLocked(true);
        setIsChecking(false);
        setIsLockReady(true);
      }
      return;
    }

    if (mounted.current) {
      setIsLocked(true);
      setIsChecking(false);
      setIsLockReady(true);
    }
  }, [isAuthenticated]);

  const unlock = useCallback(async () => {
    if (isPromptingRef.current) {
      return false;
    }
    if (!biometricAuth.isEnabled()) {
      if (mounted.current) {
        setIsLocked(false);
        setStatus('idle');
        setStatusMessage(null);
      }
      return true;
    }

    isPromptingRef.current = true;
    if (mounted.current) {
      setIsChecking(true);
      setStatus('idle');
      setStatusMessage(null);
    }

    const result = await biometricAuth.authenticateWithResult();
    isPromptingRef.current = false;

    if (result.success) {
      // Restore session tokens from biometric-gated Keychain if primary storage was cleared
      if (
        result.session?.accessToken &&
        result.session.accessToken !== 'biometric-session-verified'
      ) {
        const existingTokens = await SecureStorage.getTokens();
        if (!existingTokens?.accessToken) {
          await SecureStorage.saveTokens({
            accessToken: result.session.accessToken,
            refreshToken: result.session.refreshToken,
            ...(result.session.userId
              ? { ownerId: result.session.userId }
              : {}),
          });
        }
      }
      if (mounted.current) {
        setIsChecking(false);
        setIsLocked(false);
        setStatus('success');
        setStatusMessage(null);
      }
      return true;
    }

    if (mounted.current) {
      setIsChecking(false);
      setIsLocked(true);
      setStatus(result.status);
      setStatusMessage(
        result.status === 'biometrics_changed'
          ? 'Biometrics changed, please sign in with your password.'
          : result.message || 'Biometric unlock failed.',
      );
    }
    return false;
  }, []);

  const unlockWithPassword = useCallback(
    async (password: string): Promise<boolean> => {
      const state = useAuthStore.getState();
      const targetEmail = auth().currentUser?.email || state.user?.email;
      if (!targetEmail) {
        setStatus('failed');
        setStatusMessage('No email found. Please sign in again.');
        return false;
      }
      if (!password) {
        setStatus('failed');
        setStatusMessage('Enter your password to unlock.');
        return false;
      }

      setIsChecking(true);
      setStatusMessage(null);
      try {
        const currentUser = auth().currentUser;
        if (
          currentUser &&
          currentUser.email &&
          currentUser.email.toLowerCase() === targetEmail.toLowerCase()
        ) {
          const cred = auth.EmailAuthProvider.credential(targetEmail, password);
          try {
            await currentUser.reauthenticateWithCredential(cred);
          } catch (reauthErr: any) {
            if (
              reauthErr?.code === 'auth/no-current-user' ||
              reauthErr?.code === 'auth/user-token-expired'
            ) {
              await auth().signInWithEmailAndPassword(targetEmail, password);
            } else {
              throw reauthErr;
            }
          }
        } else {
          await auth().signInWithEmailAndPassword(targetEmail, password);
        }

        if (mounted.current) {
          setIsChecking(false);
          setIsLocked(false);
          setStatus('success');
          setStatusMessage(null);
        }
        return true;
      } catch (err: unknown) {
        const normalized = normalizeApiError(err);
        if (mounted.current) {
          setIsChecking(false);
          setStatus('failed');
          setStatusMessage(normalized.message);
        }
        return false;
      }
    },
    [],
  );

  const signOutToPasswordLogin = useCallback(async () => {
    const reason = status === 'biometrics_changed';
    if (reason) {
      showToast.warning(
        'Biometrics Changed',
        'Biometrics changed on this device. Please sign in with your password.',
      );
    }
    await useAuthStore.getState().logout();
    if (mounted.current) {
      setIsLocked(false);
    }
  }, [status]);

  useEffect(() => {
    mounted.current = true;
    if (isInitialized) {
      void lockIfConfigured();
    }
    return () => {
      mounted.current = false;
    };
  }, [isInitialized, lockIfConfigured]);

  useEffect(() => {
    const subscription = AppState.addEventListener(
      'change',
      (nextState: AppStateStatus) => {
        if (nextState === 'background') {
          if (!isPromptingRef.current) {
            hasEnteredBackground.current = true;
            backgroundedAt.current = Date.now();
          }
          return;
        }
        if (
          nextState === 'active' &&
          hasEnteredBackground.current &&
          backgroundedAt.current !== null &&
          !isPromptingRef.current
        ) {
          const wasAwayFor = Date.now() - backgroundedAt.current;
          backgroundedAt.current = null;
          hasEnteredBackground.current = false;
          const timeoutMs = biometricAuth.getLockTimeoutMs();
          if (wasAwayFor >= timeoutMs) {
            void lockIfConfigured();
          }
        }
      },
    );
    return () => subscription.remove();
  }, [lockIfConfigured]);

  return {
    isLocked,
    isChecking,
    isLockReady,
    status,
    statusMessage,
    biometryLabel,
    unlock,
    unlockWithPassword,
    signOutToPasswordLogin,
  };
}
