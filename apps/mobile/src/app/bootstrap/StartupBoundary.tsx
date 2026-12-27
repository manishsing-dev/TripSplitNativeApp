import React, { Component, type PropsWithChildren } from 'react';
import { StartupStatus } from './StartupStatus';

/** This is intentionally outside all providers and has no analytics, DI,
 * theme, navigation, storage, or network dependency. */
export class StartupBoundary extends Component<
  PropsWithChildren,
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch() {
    if (__DEV__) console.warn('Application startup failed');
  }

  override render() {
    if (this.state.failed) {
      return (
        <StartupStatus
          title="Unable to start the app"
          description="Try again. If the error persists, restart the app or check this build."
          onRetry={() => this.setState({ failed: false })}
        />
      );
    }
    return this.props.children;
  }
}
