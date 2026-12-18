// src/db/index.web.ts
import { ILocalDatabase } from './database.interface';
import { WebDatabaseAdapter } from './web.adapter';

import { scopedDatabase } from './sessionEpoch';

const instance = scopedDatabase(name => new WebDatabaseAdapter(name));

export function getLocalDatabase(): ILocalDatabase {
  return instance;
}

export * from './database.interface';
