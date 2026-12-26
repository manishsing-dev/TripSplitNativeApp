import React, { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppState, AppStateStatus, Platform } from 'react-native';
import { showToast } from '../utils/toast';
import { normalizeApiError } from '../utils/error';
import { AccountSessionChangedError } from '../db/sessionEpoch';

// ============================================================
// Query Client Configuration
// ============================================================

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      networkMode: 'offlineFirst', // Always execute queryFn so local SQLite/cache fallbacks run immediately
      staleTime: 1000 * 60 * 2, // 2 minutes default stale time — prevents refetches on opening dropdowns/modals
      gcTime: 1000 * 60 * 30, // 30 minutes garbage collection
      retry: (failureCount, error: any) => {
        const status = error?.statusCode || error?.response?.status;
        if (
          error instanceof AccountSessionChangedError ||
          status === 401 ||
          status === 403 ||
          error?.code === 'NETWORK_OFFLINE'
        )
          return false;
        return failureCount < 2;
      },
      retryDelay: attemptIndex => Math.min(1000 * 2 ** attemptIndex, 10000),
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      refetchOnMount: false, // Do not immediately refetch fresh data on mounting modals/sheets
    },
    mutations: {
      networkMode: 'offlineFirst', // Allow mutations to execute offline without pausing indefinitely
      retry: (failureCount, error: any) => {
        // Never automatically retry 4xx client errors (validation, forbidden, duplicates, plan limits)
        const status = error?.statusCode || error?.response?.status;
        if (status && status >= 400 && status < 500) return false;
        if (error?.code === 'NETWORK_OFFLINE') return false;
        // Only retry 5xx network or server hiccups once
        return failureCount < 1;
      },
      onError: (
        error: any,
        _variables: unknown,
        _context: unknown,
        mutation?: any,
      ) => {
        // Allow mutations with custom error modals or inline field errors to opt out of global toasts
        if (mutation?.meta?.skipGlobalToast) {
          return;
        }

        console.error('Mutation error:', error);
        const normalized = normalizeApiError(error);

        // Suppress toast for 401 unauthorized because auth interceptor already triggers refresh/logout
        if (normalized.status === 401) {
          return;
        }

        showToast.fromError(error);
      },
    },
  },
});

// ============================================================
// App State Handler — Refetch on foreground
// ============================================================

AppState.addEventListener('change', (state: AppStateStatus) => {
  if (state === 'active' && Platform.OS !== 'web') {
    const isAuthenticated = (() => {
      try {
        // Lazy require avoids pulling native/firebase modules when importing QueryProvider in tests
        return Boolean(
          require('../stores/auth.store').useAuthStore.getState()
            .isAuthenticated,
        );
      } catch {
        return true;
      }
    })();
    if (isAuthenticated) {
      // Only refetch active, stale queries on foreground resume
      queryClient.refetchQueries({
        type: 'active',
        stale: true,
      });
    }
  }
});

// ============================================================
// Provider Component
// ============================================================

interface QueryProviderProps {
  children: React.ReactNode;
}

export function QueryProvider({ children }: QueryProviderProps) {
  useEffect(() => {
    try {
      const { registerSessionResetListener } = require('../stores/auth.store');
      if (typeof registerSessionResetListener === 'function') {
        return registerSessionResetListener(() => {
          queryClient.clear();
        });
      }
    } catch {
      // Ignore if auth store cannot be loaded in isolated test environments
    }
    return undefined;
  }, []);

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

export { queryClient };
