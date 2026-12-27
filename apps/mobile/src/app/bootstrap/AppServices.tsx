import React, {
  createContext,
  useContext,
  useMemo,
  type PropsWithChildren,
} from 'react';
import type { AuthRepository, SessionRepository } from '@tripsplit/domain';
import { createAuthRepository } from '@/features/authentication/infrastructure/authRepository';
import { HttpClient } from '@/core/network/HttpClient';
import { EnvironmentContext } from './EnvironmentLoader';
import type { RuntimeConfig } from '@/core/config/runtimeConfig';
import { EncryptedSessionRepository } from '@/core/storage/EncryptedSessionRepository';
import { refreshStoredSession } from '../../features/authentication/application/refreshStoredSession';

export type AppServices = Readonly<{
  authRepository: AuthRepository;
  httpClient: HttpClient;
  sessionRepository: SessionRepository;
}>;

const AppServicesContext = createContext<AppServices | null>(null);

function createServices(runtimeConfig: RuntimeConfig): AppServices {
  const sessionRepository = new EncryptedSessionRepository();
  const publicHttpClient = new HttpClient({
    baseUrl: runtimeConfig.apiBaseUrl,
  });
  const authRepository = createAuthRepository(publicHttpClient);
  const httpClient = new HttpClient({
    baseUrl: runtimeConfig.apiBaseUrl,
    tokenProvider: {
      async clear() {
        // refreshStoredSession already clears a confirmed current denial;
        // a null result means no remaining session to clear. Never erase a
        // newer session while the HTTP client completes an older request.
      },
      async getAccessToken() {
        return (await sessionRepository.read())?.tokens.accessToken ?? null;
      },
      async refreshAccessToken() {
        return refreshStoredSession(authRepository, sessionRepository);
      },
    },
  });
  return {
    authRepository,
    httpClient,
    sessionRepository,
  };
}

export function AppServicesProvider({ children }: PropsWithChildren) {
  const runtimeConfig = useContext(EnvironmentContext);
  const services = useMemo(() => {
    if (!runtimeConfig) throw new Error('Application configuration is missing');
    return createServices(runtimeConfig);
  }, [runtimeConfig]);
  return (
    <AppServicesContext.Provider value={services}>
      {children}
    </AppServicesContext.Provider>
  );
}

export function useAppServices(): AppServices {
  const services = useContext(AppServicesContext);
  if (services === null) {
    throw new Error('useAppServices must be used below AppServicesProvider.');
  }
  return services;
}
