// src/db/index.ts
import { ILocalDatabase } from './database.interface';
import { SQLiteDatabaseAdapter } from './sqlite.adapter';

import { scopedDatabase } from './sessionEpoch';

const instance = scopedDatabase(name => new SQLiteDatabaseAdapter(name));

export function getLocalDatabase(): ILocalDatabase {
  return instance;
}

export * from './database.interface';
