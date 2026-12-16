import React from 'react';
import { AppBootstrap } from './AppBootstrap';
import { ErrorBoundary } from '../../components/ui/ErrorBoundary';

/** The sole native root: providers are composed inside AppBootstrap. */
export function AppRoot() {
  return (
    <ErrorBoundary>
      <AppBootstrap />
    </ErrorBoundary>
  );
}
