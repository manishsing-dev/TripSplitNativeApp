import type {
  ILocalDatabase,
  LocalExpense,
  LocalSettlement,
} from './database.interface';
import { sanitizeOfflineSettlementRecord } from '../utils/offlineSettlementPrivacy';
import { revokedTripError, tripRevocationKey } from './tripRevocation';

let account: string | null = null;
let accountAliases = new Set<string>();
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
/** Only the authenticated, canonical offline account binding may scope private caches. */
export const getSyncAccountId = () => account;
export const getSyncAccountAliases = (): ReadonlySet<string> =>
  new Set(accountAliases);
const detach = new Set<() => void>();

export function onSyncAccountChange(listener: () => void) {
  detach.add(listener);
  return () => {
    detach.delete(listener);
  };
}

export function bindSyncAccount(
  id: string | null,
  force = false,
  verifiedAliases?: readonly string[],
) {
  const next = new Set(
    id
      ? [
          id,
          ...(verifiedAliases ?? (id === account ? accountAliases : [])),
        ].filter(
          alias =>
            typeof alias === 'string' &&
            Boolean(alias) &&
            alias.trim() === alias,
        )
      : [],
  );
  if (
    id === account &&
    !force &&
    next.size === accountAliases.size &&
    [...next].every(alias => accountAliases.has(alias))
  )
    return;
  account = id;
  accountAliases = next;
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

// All application reads use this account-scoped facade. Retained conflicted
// drafts are not authorized trip/member/expense/settlement snapshots.
async function isRevoked(db: Adapter, id: unknown): Promise<boolean> {
  if (typeof id !== 'string' || !id) return false;
  if (await db.getSyncMetadata(tripRevocationKey(id))) return true;
  const canonical = await db.getCanonicalTripId(id);
  return !!(
    canonical &&
    canonical !== id &&
    (await db.getSyncMetadata(tripRevocationKey(canonical)))
  );
}

async function assertTripAuthorized(db: Adapter, id: unknown) {
  if (await isRevoked(db, id)) throw revokedTripError();
}

async function guardedOperation(
  db: Adapter,
  key: PropertyKey,
  args: unknown[],
) {
  const first = args[0] as any;
  if (
    [
      'getTripById',
      'getTripMembers',
      'getExpenses',
      'getSettlement',
      'getCanonicalTripId',
      'findExpenseByReceiptHash',
      'saveTripMembers',
    ].includes(String(key))
  ) {
    await assertTripAuthorized(db, first);
  }
  if (
    key === 'getSyncMetadata' &&
    typeof first === 'string' &&
    first.startsWith('plan_')
  )
    await assertTripAuthorized(db, first.slice(5));
  if (key === 'saveTrip' || key === 'applyAuthoritativeTripSnapshot')
    await assertTripAuthorized(db, first?.id);
  if (
    key === 'saveExpense' ||
    key === 'saveSettlement' ||
    key === 'applyAuthoritativeExpenseSnapshot'
  )
    await assertTripAuthorized(db, first?.tripId);
  if (key === 'saveSettlement')
    args = [sanitizeOfflineSettlementRecord(first), ...args.slice(1)];
  if (key === 'saveTrips') {
    for (const trip of first || []) await assertTripAuthorized(db, trip.id);
  }
  if (key === 'getExpenseSplits') {
    const expense = await db.getExpenseById(first);
    await assertTripAuthorized(db, expense?.tripId);
  }
  const result = await Reflect.apply(Reflect.get(db, key), db, args);
  if (key === 'getTrips' || key === 'getExpensesByStop') {
    if (!Array.isArray(result))
      throw new Error('Local database returned an invalid row list');
    const allowed = [];
    for (const row of result) {
      if (!(await isRevoked(db, key === 'getTrips' ? row.id : row.tripId)))
        allowed.push(row);
    }
    return allowed;
  }
  if (key === 'getExpenseById')
    await assertTripAuthorized(db, (result as LocalExpense | null)?.tripId);
  if (
    key === 'getSyncMetadata' &&
    typeof first === 'string' &&
    first.startsWith('plan_')
  )
    await assertTripAuthorized(db, first.slice(5));
  if (
    [
      'getTripById',
      'getTripMembers',
      'getExpenses',
      'getSettlement',
      'getCanonicalTripId',
      'findExpenseByReceiptHash',
    ].includes(String(key))
  )
    await assertTripAuthorized(db, first);
  if (key === 'getExpenseSplits') {
    const expense = await db.getExpenseById(first);
    await assertTripAuthorized(db, expense?.tripId);
  }
  if (key === 'getSettlement' && result)
    return sanitizeOfflineSettlementRecord(result as LocalSettlement);
  return result;
}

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
          if (
            key === 'applyAuthoritativeTripSnapshot' ||
            key === 'applyAuthoritativeExpenseSnapshot'
          ) {
            const callerGuard = args[2];
            args = [
              args[0],
              args[1],
              () => {
                assertSessionEpoch(started);
                if (typeof callerGuard === 'function') callerGuard();
              },
            ];
          }
          const result = await guardedOperation(lease.db, key, args);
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
