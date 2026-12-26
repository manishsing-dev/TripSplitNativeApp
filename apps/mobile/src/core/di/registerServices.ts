import { DIContainer } from './container';
import { DefaultFeatureFlagService } from '../feature-flags/FeatureFlagService';
import { HttpClient } from '../network/HttpClient';
import {
  createRuntimeConfig,
  type RuntimeConfig,
} from '../config/runtimeConfig';

export function registerServices(
  config: RuntimeConfig = createRuntimeConfig(),
) {
  DIContainer.register('FeatureFlagService', new DefaultFeatureFlagService());

  DIContainer.register(
    'HttpClient',
    new HttpClient({
      baseUrl: config.apiBaseUrl,
    }),
  );
}
