import React from 'react';
import { ProviderComposer } from './ProviderComposer';

/** DI is initialized upstream. FeatureFlagProvider refreshes asynchronously
 * from safe defaults; a public config outage must not block the native shell. */
export function ServiceRegistry() {
  return <ProviderComposer />;
}
