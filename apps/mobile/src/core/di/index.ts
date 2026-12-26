export * from './container';
export * from './registerServices';
export * from './registerRepositories';
export * from './registerUseCases';

import { registerServices } from './registerServices';
import { registerRepositories } from './registerRepositories';
import { registerUseCases } from './registerUseCases';
import { type RuntimeConfig } from '../config/runtimeConfig';

export function initializeDI(config?: RuntimeConfig) {
  registerServices(config);
  registerRepositories();
  registerUseCases();
}
