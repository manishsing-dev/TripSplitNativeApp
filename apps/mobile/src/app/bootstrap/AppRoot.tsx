import React from 'react';
import { StartupBoundary } from './StartupBoundary';

/** Require the bootstrap graph inside the provider-free error boundary, so
 * native import/initialization errors also have a usable recovery screen. */
function BootstrapContent() {
  const { AppBootstrap } =
    require('./AppBootstrap') as typeof import('./AppBootstrap');
  return <AppBootstrap />;
}

/** The sole native root: providers are composed inside AppBootstrap. */
export function AppRoot() {
  return (
    <StartupBoundary>
      <BootstrapContent />
    </StartupBoundary>
  );
}
