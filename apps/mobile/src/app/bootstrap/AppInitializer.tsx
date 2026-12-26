import React, { useCallback, useContext, useEffect, useState } from 'react';
import { EnvironmentContext } from './EnvironmentLoader';
import { StartupStatus } from './StartupStatus';

function InitializedServices() {
  const { ServiceRegistry } =
    require('./ServiceRegistry') as typeof import('./ServiceRegistry');
  return <ServiceRegistry />;
}

export function AppInitializer() {
  const config = useContext(EnvironmentContext);
  const [initialized, setInitialized] = useState(false);
  const [error, setError] = useState(false);

  const initialize = useCallback(() => {
    try {
      setError(false);
      if (!config) throw new Error('Application configuration is missing');
      const { initializeDI } =
        require('../../core/di') as typeof import('../../core/di');
      initializeDI(config);
      setInitialized(true);
    } catch {
      setInitialized(false);
      setError(true);
    }
  }, [config]);

  useEffect(() => {
    initialize();
  }, [initialize]);

  if (error) {
    return (
      <StartupStatus
        title="Startup error"
        description="Application services could not initialize. Try again."
        onRetry={initialize}
      />
    );
  }
  if (!initialized) return <StartupStatus title="Starting the app…" />;
  return <InitializedServices />;
}
