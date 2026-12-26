import type { ILocalDatabase } from './database.interface';

let account: string | null = null;
let epoch = 0;
export const getSessionEpoch = () => epoch;
export class AccountSessionChangedError extends Error {
  constructor() {
    super('Offline account changed');
    this.name = 'AccountSessionChangedError';
  }
}
export function assertSessionEpoch(started: number): void {
  if (started !== epoch) throw new AccountSessionChangedError();
}
export const hasSyncAccount = () => account !== null;
const detach = new Set<() => void>();

export function onSyncAccountChange(listener: () => void) {
  detach.add(listener);
  return () => {
    detach.delete(listener);
  };
}

export function bindSyncAccount(id: string | null, force = false) {
  if (id === account && !force) return;
  account = id;
  epoch++;
  detach.forEach(release => release());
}

// Keep canonical server IDs compatible with existing native databases.
// Never adopt a shared file or a legacy lossy (truncated or sanitized) name.
function filename(id: string) {
  if (/^[a-z0-9-]{1,47}$/.test(id)) return 'tripsplit_' + id + '.db';
  const hex = encodeURIComponent(id).replace(/%([0-9A-F]{2})|./g, (c, byte) =>
    byte ? byte.toLowerCase() : c.charCodeAt(0).toString(16).padStart(2, '0'),
  );
  if (hex.length > 220) throw new Error('Invalid offline account identifier');
  return 'tripsplit.v2.' + hex + '.db';
}

type Adapter = ILocalDatabase & { close?: () => Promise<void> };

// Repositories retain this facade. Each operation leases an immutable adapter
// until completion, even if logout races with migration or a queued write.
export function scopedDatabase(
  create: (name: string) => Adapter,
): ILocalDatabase {
  let current: { db: Adapter; active: number } | undefined;
  function release(lease: typeof current) {
    if (lease && lease !== current && !lease.active) {
      void lease.db.close?.().catch(() => {});
    }
  }
  detach.add(() => {
    const old = current;
    current = undefined;
    release(old);
  });
  return new Proxy({} as ILocalDatabase, {
    get(_, key) {
      if (key === 'then') return undefined;
      if (key === 'switchAccount')
        return async (id: string | null) => bindSyncAccount(id);
      return async (...args: unknown[]) => {
        if (!account) {
          if (key === 'initialize') return;
          throw new Error('Offline storage requires an account');
        }
        const started = epoch;
        const lease = (current ??= {
          db: create(filename(account)),
          active: 0,
        });
        lease.active++;
        try {
          const result = await Reflect.apply(
            Reflect.get(lease.db, key),
            lease.db,
            args,
          );
          assertSessionEpoch(started);
          return result;
        } finally {
          lease.active--;
          release(lease);
        }
      };
    },
  });
}
