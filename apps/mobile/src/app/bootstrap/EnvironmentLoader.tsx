import React, { useCallback, useEffect, useState } from 'react';
import {
  createRuntimeConfig,
  type RuntimeConfig,
} from '../../core/config/runtimeConfig';
import { StartupStatus } from './StartupStatus';

export const EnvironmentContext = React.createContext<RuntimeConfig | null>(
  null,
);

function ValidatedInitializer() {
  const { AppInitializer } =
    require('./AppInitializer') as typeof import('./AppInitializer');
  return <AppInitializer />;
}

export function EnvironmentLoader() {
  const [config, setConfig] = useState<RuntimeConfig | null>(null);
  const [error, setError] = useState(false);
  const loadConfig = useCallback(() => {
    try {
      setError(false);
      setConfig(createRuntimeConfig());
    } catch {
      setConfig(null);
      setError(true);
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  if (error) {
    return (
      <StartupStatus
        title="Configuration error"
        description="This build's environment or API endpoint is invalid. Check its configuration and retry."
        onRetry={loadConfig}
      />
    );
  }
  if (!config) return <StartupStatus title="Checking app configuration…" />;

  return (
    <EnvironmentContext.Provider value={config}>
      <ValidatedInitializer />
    </EnvironmentContext.Provider>
  );
}
