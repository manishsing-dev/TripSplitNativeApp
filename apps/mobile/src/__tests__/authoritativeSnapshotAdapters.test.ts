import type {
  ILocalDatabase,
  LocalExpense,
  LocalSplit,
  LocalTrip,
  LocalTripMember,
} from '../db/database.interface';
import { bindSyncAccount, scopedDatabase } from '../db/sessionEpoch';
import { tripRevocationKey } from '../db/tripRevocation';

// Actual disposable in-memory SQLite, not a production/local device file.
// Inject at SQL boundaries to exercise ROLLBACK and statement serialization
// through both platform adapter implementations.
let mockInterruption:
  ((name: string, sql: string, args: any[]) => void | Promise<void>) | null =
  null;
const mockEvents: Array<{ name: string; sql: string }> = [];
jest.mock('../shims/expo-sqlite', () => {
  const { DatabaseSync } = require('node:sqlite');
  const params = (args: any[]) =>
    (args.length === 1 && Array.isArray(args[0]) ? args[0] : args).map(
      (v: any) => (v === undefined ? null : v),
    );
  return {
    openDatabaseAsync: async (name: string) => {
      const db = new DatabaseSync(':memory:');
      return {
        execAsync: async (sql: string) => {
          mockEvents.push({ name, sql });
          db.exec(sql);
        },
        runAsync: async (sql: string, ...args: any[]) => {
          const p = params(args);
          mockEvents.push({ name, sql });
          if (mockInterruption) await mockInterruption(name, sql, p);
          const result = db.prepare(sql).run(...p);
          return {
            changes: Number(result.changes),
            lastInsertRowId: Number(result.lastInsertRowid),
          };
        },
        getFirstAsync: async (sql: string, ...args: any[]) =>
          db.prepare(sql).get(...params(args)) ?? null,
        getAllAsync: async (sql: string, ...args: any[]) =>
          db.prepare(sql).all(...params(args)),
        closeAsync: async () => db.close(),
      };
    },
  };
});

const mockStorage = {
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
};
jest.mock('../shims/async-storage', () => ({
  __esModule: true,
  default: mockStorage,
}));

const Generic = require('../db/sqlite.adapter.ts').SQLiteDatabaseAdapter;
const Native = require('../db/sqlite.adapter.native.ts').SQLiteDatabaseAdapter;
const Web = require('../db/web.adapter').WebDatabaseAdapter;
type Closeable = ILocalDatabase & { close?: () => Promise<void> };
const time = '2026-12-27T02:00:00.000Z';
const trip = (
  id: string,
  title = 'Original trip',
  status: LocalTrip['syncStatus'] = 'SYNCED',
): LocalTrip => ({
  id,
  title,
  startDate: time,
  endDate: time,
  status: 'active',
  baseCurrency: 'KWD',
  totalBudgetMinor: 10000,
  totalSpentMinor: 1234,
  rawJson: '{}',
  syncStatus: status,
  updatedAt: time,
});
const member = (
  tripId: string,
  userId: string,
  paid: number,
  owes: number,
): LocalTripMember => ({
  tripId,
  userId,
  displayName: userId,
  role: userId === 'self' ? 'owner' : 'member',
  isActive: true,
  totalPaidMinor: paid,
  totalOwesMinor: owes,
});
const expense = (
  id: string,
  tripId: string,
  minor = 1234,
  status: LocalExpense['syncStatus'] = 'SYNCED',
): LocalExpense => ({
  id,
  tripId,
  stopId: 'stop-fixture',
  clientOperationId: 'op-' + id,
  title: 'Original expense',
  category: 'food',
  amountMinor: minor,
  currency: 'KWD',
  amountBaseMinor: minor,
  baseCurrency: 'KWD',
  exchangeRateUsed: 1,
  paidBy: 'self',
  paidByName: 'Self',
  splitMethod: 'equal',
  date: time,
  isSettled: false,
  isArchived: false,
  syncStatus: status,
  createdAt: time,
  updatedAt: time,
  rawJson: '{}',
});
const split = (
  expenseId: string,
  userId: string,
  minor: number,
): LocalSplit => ({
  id: `synthetic:${expenseId}:${userId}`,
  expenseId,
  userId,
  displayName: userId,
  amountMinor: minor,
  amountBaseMinor: minor,
  isPaid: userId === 'self',
});
const initialMembers = (id: string) => [
  member(id, 'self', 1234, 617),
  member(id, 'other', 0, 617),
];
const initialSplits = (id: string) => [
  split(id, 'self', 617),
  split(id, 'other', 617),
];
const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>(r => {
    resolve = r;
  });
  return { promise, resolve };
};

beforeEach(() => {
  mockInterruption = null;
  mockEvents.length = 0;
});
afterEach(() => {
  mockInterruption = null;
  bindSyncAccount(null);
});

describe.each([
  ['generic', Generic],
  ['native', Native],
])('%s actual disposable SQLite authoritative snapshots', (label, Adapter) => {
  let db: Closeable;
  beforeEach(() => {
    db = new Adapter('synthetic-' + label);
  });
  afterEach(async () => {
    await db.close?.();
  });

  it('replaces only complete clean child snapshots and treats explicit known zero empty splits as a real empty list', async () => {
    expect(
      await db.applyAuthoritativeTripSnapshot(trip('t1'), initialMembers('t1')),
    ).toBe('applied');
    expect(
      await db.applyAuthoritativeTripSnapshot(trip('t2'), initialMembers('t2')),
    ).toBe('applied');
    expect(
      await db.applyAuthoritativeTripSnapshot(
        { ...trip('t1', 'Revised trip'), totalSpentMinor: 0 },
        [member('t1', 'self', 0, 0)],
      ),
    ).toBe('applied');
    expect((await db.getTripMembers('t1')).map(m => m.userId)).toEqual([
      'self',
    ]);
    expect(await db.getTripById('t1')).toMatchObject({
      title: 'Revised trip',
      syncStatus: 'SYNCED',
    });
    expect((await db.getTripMembers('t2')).map(m => m.userId).sort()).toEqual([
      'other',
      'self',
    ]);
    expect(
      await db.applyAuthoritativeExpenseSnapshot(
        expense('e1', 't1'),
        initialSplits('e1'),
      ),
    ).toBe('applied');
    expect(
      await db.applyAuthoritativeExpenseSnapshot(
        expense('e2', 't2'),
        initialSplits('e2'),
      ),
    ).toBe('applied');
    expect(
      await db.applyAuthoritativeExpenseSnapshot(expense('e1', 't1', 1000), [
        split('e1', 'self', 1000),
      ]),
    ).toBe('applied');
    expect(await db.getExpenseSplits('e1')).toEqual([
      expect.objectContaining({
        userId: 'self',
        amountMinor: 1000,
        amountBaseMinor: 1000,
      }),
    ]);
    expect(
      await db.applyAuthoritativeExpenseSnapshot(expense('e1', 't1', 0), []),
    ).toBe('applied');
    expect(await db.getExpenseSplits('e1')).toEqual([]);
    expect(await db.getExpenseById('e1')).toMatchObject({
      amountMinor: 0,
      amountBaseMinor: 0,
    });
    expect(await db.getExpenseSplits('e2')).toHaveLength(2);
  });

  it('preserves dirty expense/parent snapshots and pending queue receipts under the same transaction lock', async () => {
    await db.applyAuthoritativeTripSnapshot(trip('t1'), initialMembers('t1'));
    await db.applyAuthoritativeExpenseSnapshot(
      expense('e1', 't1'),
      initialSplits('e1'),
    );
    await db.saveExpense(expense('e1', 't1', 1500, 'PENDING'), [
      split('e1', 'self', 1500),
    ]);
    expect(
      await db.applyAuthoritativeExpenseSnapshot(
        expense('e1', 't1'),
        initialSplits('e1'),
      ),
    ).toBe('protected');
    expect(await db.getExpenseById('e1')).toMatchObject({
      syncStatus: 'PENDING',
      amountMinor: 1500,
    });
    expect(await db.getExpenseSplits('e1')).toEqual([
      expect.objectContaining({ userId: 'self', amountMinor: 1500 }),
    ]);
    expect(
      await db.applyAuthoritativeTripSnapshot(
        trip('t1', 'Should not overwrite'),
        [member('t1', 'self', 0, 0)],
      ),
    ).toBe('protected');
    expect(await db.getTripById('t1')).toMatchObject({
      title: 'Original trip',
    });
    expect(await db.getTripMembers('t1')).toHaveLength(2);
    await db.applyAuthoritativeTripSnapshot(trip('t2'), initialMembers('t2'));
    await db.applyAuthoritativeExpenseSnapshot(
      expense('e2', 't2'),
      initialSplits('e2'),
    );
    const pending = await db.enqueueSync({
      clientOperationId: 'pending-e2',
      entityType: 'expense',
      entityId: 'e2',
      parentId: 't2',
      operationType: 'UPDATE',
      payloadJson: '{}',
    });
    expect(
      await db.applyAuthoritativeExpenseSnapshot(expense('e2', 't2', 2000), [
        split('e2', 'self', 2000),
      ]),
    ).toBe('protected');
    expect(
      await db.applyAuthoritativeTripSnapshot(
        trip('t2', 'Would erase rollup'),
        [member('t2', 'self', 0, 0)],
      ),
    ).toBe('protected');
    expect(await db.getExpenseById('e2')).toMatchObject({ amountMinor: 1234 });
    expect((await db.getPendingSyncQueue(true)).map(x => x.id)).toContain(
      pending.id,
    );
  });

  it('rolls back the whole parent and children on synthetic member and split write failure', async () => {
    await db.applyAuthoritativeTripSnapshot(trip('t1'), initialMembers('t1'));
    await db.applyAuthoritativeExpenseSnapshot(
      expense('e1', 't1'),
      initialSplits('e1'),
    );
    mockInterruption = (_name, sql, args) => {
      if (sql.startsWith('INSERT INTO trip_members') && args[1] === 'fail-user')
        throw new Error('synthetic member write failure');
      if (
        sql.startsWith('INSERT INTO expense_splits') &&
        args[2] === 'fail-user'
      )
        throw new Error('synthetic split write failure');
    };
    await expect(
      db.applyAuthoritativeTripSnapshot(trip('t1', 'Failed parent'), [
        member('t1', 'fail-user', 1, 1),
      ]),
    ).rejects.toThrow('synthetic member');
    expect(await db.getTripById('t1')).toMatchObject({
      title: 'Original trip',
    });
    expect((await db.getTripMembers('t1')).map(m => m.userId).sort()).toEqual([
      'other',
      'self',
    ]);
    await expect(
      db.applyAuthoritativeExpenseSnapshot(expense('e1', 't1', 2000), [
        split('e1', 'fail-user', 2000),
      ]),
    ).rejects.toThrow('synthetic split');
    expect(await db.getExpenseById('e1')).toMatchObject({ amountMinor: 1234 });
    expect((await db.getExpenseSplits('e1')).map(s => s.userId).sort()).toEqual(
      ['other', 'self'],
    );
    expect(mockEvents.filter(e => e.sql === 'ROLLBACK')).toHaveLength(2);
  });

  it('does not absorb unrelated reads/writes into a failing snapshot transaction', async () => {
    await db.applyAuthoritativeTripSnapshot(trip('t1'), initialMembers('t1'));
    await db.applyAuthoritativeExpenseSnapshot(
      expense('e1', 't1'),
      initialSplits('e1'),
    );
    const entered = deferred(),
      release = deferred();
    mockInterruption = async (_name, sql, args) => {
      if (
        sql.startsWith('INSERT INTO expense_splits') &&
        args[2] === 'fail-user'
      ) {
        entered.resolve();
        await release.promise;
        throw new Error('synthetic paused failure');
      }
    };
    const failing = db
      .applyAuthoritativeExpenseSnapshot(expense('e1', 't1', 2000), [
        split('e1', 'fail-user', 2000),
      ])
      .catch(e => e);
    await entered.promise;
    let otherDone = false,
      readDone = false;
    const unrelated = db.saveTrip(trip('t2')).then(() => {
      otherDone = true;
    });
    const read = db.getExpenseSplits('e1').then(rows => {
      readDone = true;
      return rows;
    });
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    expect(otherDone).toBe(false);
    expect(readDone).toBe(false);
    release.resolve();
    expect(await failing).toBeInstanceOf(Error);
    await unrelated;
    expect(await read).toHaveLength(2);
    expect(await db.getTripById('t2')).toMatchObject({ id: 't2' });
    expect(await db.getExpenseById('e1')).toMatchObject({ amountMinor: 1234 });
  });

  it('rejects revoked, missing-split, and malformed total snapshots without modifying physical clean cache', async () => {
    await db.applyAuthoritativeTripSnapshot(trip('t1'), initialMembers('t1'));
    await db.applyAuthoritativeExpenseSnapshot(
      expense('e1', 't1'),
      initialSplits('e1'),
    );
    await expect(
      db.applyAuthoritativeExpenseSnapshot(expense('e1', 't1'), []),
    ).rejects.toThrow('split totals unavailable');
    await expect(
      db.applyAuthoritativeExpenseSnapshot(
        expense('e1', 't1'),
        undefined as any,
      ),
    ).rejects.toThrow('split snapshot unavailable');
    await db.setSyncMetadata(
      tripRevocationKey('t1'),
      JSON.stringify({ expenseIds: ['e1'] }),
    );
    await expect(
      db.applyAuthoritativeExpenseSnapshot(expense('e1', 't1', 1000), [
        split('e1', 'self', 1000),
      ]),
    ).rejects.toThrow('revoked');
    await expect(
      db.applyAuthoritativeTripSnapshot(
        trip('t1', 'Revoked'),
        initialMembers('t1'),
      ),
    ).rejects.toThrow('revoked');
    expect(await db.getExpenseById('e1')).toMatchObject({ amountMinor: 1234 });
    expect(await db.getExpenseSplits('e1')).toHaveLength(2);
    expect(await db.getTripMembers('t1')).toHaveLength(2);
  });
});

it('actual native old-account lease rolls back before commit and cannot write same-ID new account', async () => {
  const db = scopedDatabase(name => new Native(name));
  bindSyncAccount('alice', true);
  await db.applyAuthoritativeTripSnapshot(trip('t1'), initialMembers('t1'));
  await db.applyAuthoritativeExpenseSnapshot(
    expense('e1', 't1'),
    initialSplits('e1'),
  );
  const entered = deferred(),
    release = deferred();
  mockInterruption = async (name, sql, args) => {
    if (
      name.includes('alice') &&
      sql.startsWith('INSERT INTO expense_splits') &&
      args[2] === 'paused-alice'
    ) {
      entered.resolve();
      await release.promise;
    }
  };
  const old = db
    .applyAuthoritativeExpenseSnapshot(expense('e1', 't1', 2000), [
      split('e1', 'paused-alice', 2000),
    ])
    .catch(e => e);
  await entered.promise;
  bindSyncAccount('bob', true);
  await db.applyAuthoritativeTripSnapshot(trip('t1', 'Bob trip'), [
    member('t1', 'bob', 777, 777),
  ]);
  await db.applyAuthoritativeExpenseSnapshot(expense('e1', 't1', 777), [
    split('e1', 'bob', 777),
  ]);
  release.resolve();
  expect(await old).toBeInstanceOf(Error);
  expect(
    mockEvents.some(e => e.name.includes('alice') && e.sql === 'ROLLBACK'),
  ).toBe(true);
  expect(await db.getTripById('t1')).toMatchObject({ title: 'Bob trip' });
  expect(await db.getExpenseById('e1')).toMatchObject({ amountMinor: 777 });
  expect(await db.getExpenseSplits('e1')).toEqual([
    expect.objectContaining({ userId: 'bob', amountMinor: 777 }),
  ]);
});

it('web independent storage maps explicitly refuse atomic authoritative apply without any partial write', async () => {
  const db = new Web('synthetic-web') as ILocalDatabase;
  await expect(
    db.applyAuthoritativeTripSnapshot(trip('t1'), initialMembers('t1')),
  ).rejects.toThrow('unavailable on this platform');
  await expect(
    db.applyAuthoritativeExpenseSnapshot(
      expense('e1', 't1'),
      initialSplits('e1'),
    ),
  ).rejects.toThrow('unavailable on this platform');
  expect(mockStorage.setItem).not.toHaveBeenCalled();
});
