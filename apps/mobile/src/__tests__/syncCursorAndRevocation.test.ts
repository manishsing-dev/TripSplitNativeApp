const mockPost = jest.fn();
let mockEpoch = 1;

jest.mock('../db/sessionEpoch', () => ({
  getSessionEpoch: () => mockEpoch,
  hasSyncAccount: () => true,
  getSyncAccountId: () => 'self',
}));
jest.mock('../services/api/client', () => ({
  __esModule: true,
  default: {
    post: (...args: any[]) => mockPost(...args),
  },
}));

const mockMetadata = new Map<string, string>();
const mockDb = {
  getSyncMetadata: jest.fn(
    async (key: string) => mockMetadata.get(key) ?? null,
  ),
  setSyncMetadata: jest.fn(async (key: string, val: string) => {
    mockMetadata.set(key, val);
  }),
  saveTrip: jest.fn(async (_trip: any) => {}),
  applyAuthoritativeTripSnapshot: jest.fn(
    async (trip: any, _members: any[], guard?: () => void) => {
      guard?.();
      await mockDb.saveTrip(trip);
      guard?.();
      return 'applied';
    },
  ),
  deleteTrip: jest.fn(async () => {}),
  getExpenses: jest.fn(async () => [] as any[]),
  getExpenseById: jest.fn(async () => null),
  saveExpense: jest.fn(async (_expense: any) => {}),
  applyAuthoritativeExpenseSnapshot: jest.fn(
    async (expense: any, _splits: any[], guard?: () => void) => {
      guard?.();
      await mockDb.saveExpense(expense);
      guard?.();
      return 'applied';
    },
  ),
  updateExpense: jest.fn(async () => {}),
  deleteExpense: jest.fn(async () => {}),
  saveSettlement: jest.fn(async () => {}),
  getPendingSyncQueue: jest.fn(async () => [] as any[]),
  getConflictSyncQueue: jest.fn(async () => [] as any[]),
  updateSyncQueueItem: jest.fn(async () => {}),
};

jest.mock('../db', () => ({
  getLocalDatabase: () => mockDb,
}));

jest.mock('../providers/QueryProvider', () => ({
  queryClient: {
    invalidateQueries: jest.fn(),
    cancelQueries: jest.fn(async () => {}),
    resetQueries: jest.fn(async () => {}),
  },
}));

jest.mock('./syncQueue', () => ({ syncQueue: {} }), { virtual: true });
jest.mock('../sync/syncQueue', () => ({ syncQueue: {} }));
jest.mock('../services/widget/widgetService', () => ({
  widgetService: { updateAllWidgets: jest.fn(async () => {}) },
}));

jest.mock('../sync/conflictResolver', () => ({
  ConflictResolver: {
    evaluateExpenseConflict: () => ({ resolution: 'USE_SERVER' }),
  },
}));

import { SyncEngine, SYNC_PULL_ACTION_MAX_SLICES } from '../sync/syncEngine';
import {
  syncPullContinuationKey,
  readSyncPullContinuation,
} from '../db/syncPullContinuation';
import { notifyTripRevocation, tripRevocationKey } from '../db/tripRevocation';

const fixtureDate = '2026-12-17T01:00:00.000Z';
const fixtureTrip = (value: Record<string, any>) => ({
  title: 'Synthetic trip',
  status: 'active',
  baseCurrency: 'INR',
  startDate: fixtureDate,
  endDate: fixtureDate,
  updatedAt: fixtureDate,
  totalSpentBase: 0,
  members: [
    {
      userId: 'self',
      displayName: 'Synthetic self',
      role: 'owner',
      isActive: true,
      totalPaidBase: 0,
      totalOwesBase: 0,
    },
  ],
  memberCount: 1,
  ...value,
});
const fixtureExpense = (value: Record<string, any>) => {
  const result = {
    title: 'Synthetic expense',
    category: 'food',
    stopId: 'stop-fixture',
    amountLocal: 1,
    amountBase: 1,
    localCurrency: 'INR',
    baseCurrency: 'INR',
    exchangeRateUsed: 1,
    date: fixtureDate,
    createdAt: fixtureDate,
    updatedAt: fixtureDate,
    paidBy: 'self',
    paidByName: 'Synthetic self',
    splitMethod: 'personal',
    isSettled: true,
    isArchived: false,
    ...value,
  };
  return {
    splits: [
      {
        userId: 'self',
        displayName: 'Synthetic self',
        amountLocal: result.amountLocal,
        amountBase: result.amountBase,
        isPaid: true,
      },
    ],
    ...result,
  };
};

describe('BE-QA-008, BE-QA-010 & BE-QA-011: Mobile SyncEngine Cursors, Pagination & Revocation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockMetadata.clear();
    mockPost.mockReset();
    mockEpoch = 1;
  });

  it('offline sync settlement snapshots never persist any participant UPI link, preserving ledger review identity', async () => {
    const engine = new SyncEngine();
    const transaction = {
      _id: 'txn-fixture',
      from: 'alice',
      to: 'bob',
      amountBase: 10,
      claimId: 'claim_fixture',
      upiDeepLink: 'upi://pay?pa=fixture%40upi',
    };
    mockPost.mockResolvedValueOnce({
      success: true,
      data: {
        serverTimestamp: '2026-12-17T02:00:00.000Z',
        trips: [],
        expenses: [],
        settlements: [
          {
            _id: 'settlement-fixture',
            tripId: 'trip_A',
            transactions: [transaction],
            netBalances: {},
            isFullySettled: false,
          },
        ],
        revokedTripIds: [],
        hasMore: false,
        nextCursor: null,
      },
    });
    await engine.pullRemoteChanges();
    const saved = mockDb.saveSettlement.mock.calls.at(-1) as any;
    expect(saved).toBeTruthy();
    expect(JSON.parse(saved[0].transactionsJson)).toEqual([
      {
        _id: 'txn-fixture',
        from: 'alice',
        to: 'bob',
        amountBase: 10,
        claimId: 'claim_fixture',
      },
    ]);
    expect(transaction.upiDeepLink).toBeTruthy();
  });

  it('BE-QA-008: trip-scoped pull updates only per-trip cursor without advancing global last_sync_timestamp', async () => {
    mockMetadata.set('last_sync_timestamp', '2026-12-17T01:00:00.000Z');
    const engine = new SyncEngine();

    mockPost.mockResolvedValueOnce({
      success: true,
      data: {
        serverTimestamp: '2026-12-17T02:00:00.000Z',
        trips: [
          fixtureTrip({
            _id: 'trip_A',
            title: 'Trip A',
            status: 'active',
            baseCurrency: 'INR',
          }),
        ],
        expenses: [],
        settlements: [],
        revokedTripIds: [],
        hasMore: false,
        nextCursor: null,
      },
    });

    await engine.pullRemoteChanges('trip_A');
    expect(mockPost).toHaveBeenCalledWith('/sync/pull', {
      sinceTimestamp: '1970-01-01T00:00:00.000Z',
      tripId: 'trip_A',
      limit: 100,
    });

    expect(mockMetadata.get('last_sync_timestamp_trip_trip_A')).toBe(
      '2026-12-17T02:00:00.000Z',
    );
    expect(mockMetadata.get('last_sync_timestamp')).toBe(
      '2026-12-17T01:00:00.000Z',
    );

    mockPost.mockResolvedValueOnce({
      success: true,
      data: {
        serverTimestamp: '2026-12-17T02:05:00.000Z',
        trips: [
          fixtureTrip({
            _id: 'trip_B',
            title: 'Trip B Modified',
            status: 'active',
            baseCurrency: 'INR',
          }),
        ],
        expenses: [],
        settlements: [],
        revokedTripIds: [],
        hasMore: false,
        nextCursor: null,
      },
    });

    const globalPull = await engine.pullRemoteChanges();
    expect(globalPull.errors).toEqual([]);
    expect(mockDb.saveTrip).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'trip_B', title: 'Trip B Modified' }),
    );
    expect(mockPost).toHaveBeenLastCalledWith('/sync/pull', {
      sinceTimestamp: '2026-12-17T01:00:00.000Z',
      tripId: undefined,
      limit: 100,
    });
    expect(mockMetadata.get('last_sync_timestamp')).toBe(
      '2026-12-17T02:05:00.000Z',
    );
  });

  it('BE-QA-010: consumes paginated pull pages and preserves old cursor if a later page fails', async () => {
    mockMetadata.set('last_sync_timestamp', '2026-12-17T01:00:00.000Z');
    const engine = new SyncEngine();

    mockPost
      .mockResolvedValueOnce({
        success: true,
        data: {
          serverTimestamp: '2026-12-17T03:00:00.000Z',
          trips: [],
          expenses: [
            fixtureExpense({
              _id: 'exp_1',
              tripId: 't1',
              title: 'P1',
              category: 'food',
              amountLocal: 10,
              amountBase: 10,
              date: '2026-12-17',
              createdAt: '2026-12-17',
            }),
          ],
          settlements: [],
          revokedTripIds: [],
          hasMore: true,
          nextCursor: '100',
        },
      })
      .mockRejectedValueOnce(new Error('Network interrupted on page 2'));

    const res = await engine.pullRemoteChanges();
    expect(res.errors[0]).toContain('Network interrupted on page 2');
    expect(mockMetadata.get('last_sync_timestamp')).toBe(
      '2026-12-17T01:00:00.000Z',
    );
  });

  it('BE-QA-011: removes synced revoked trips while flagging pending local ops as CONFLICT instead of erasing user writes', async () => {
    const engine = new SyncEngine();

    // Case 1: Clean revoked trip (no pending local ops) -> deleted locally
    mockDb.getExpenses.mockResolvedValueOnce([
      { id: 'exp_synced', tripId: 'trip_revoked_clean', syncStatus: 'SYNCED' },
    ]);
    mockDb.getPendingSyncQueue.mockResolvedValueOnce([]);
    mockPost.mockResolvedValueOnce({
      success: true,
      data: {
        serverTimestamp: '2026-12-17T04:00:00.000Z',
        trips: [],
        expenses: [],
        settlements: [],
        revokedTripIds: ['trip_revoked_clean'],
        hasMore: false,
        nextCursor: null,
      },
    });

    await engine.pullRemoteChanges();
    expect(mockDb.deleteExpense).toHaveBeenCalledWith('exp_synced', false);
    expect(mockDb.deleteTrip).toHaveBeenCalledWith('trip_revoked_clean');
    expect(mockMetadata.has(tripRevocationKey('trip_revoked_clean'))).toBe(
      true,
    );

    // Case 2: Revoked trip WITH unsynced local expense -> flags CONFLICT and preserves unsynced expense
    jest.clearAllMocks();
    mockDb.getExpenses.mockResolvedValueOnce([
      {
        id: 'exp_pending_local',
        tripId: 'trip_revoked_dirty',
        syncStatus: 'PENDING',
      },
    ]);
    mockDb.getPendingSyncQueue.mockResolvedValueOnce([
      {
        id: 'q1',
        parentId: 'trip_revoked_dirty',
        entityId: 'exp_pending_local',
        entityType: 'expense',
        status: 'PENDING',
      },
    ]);
    mockPost.mockResolvedValueOnce({
      success: true,
      data: {
        serverTimestamp: '2026-12-17T04:05:00.000Z',
        trips: [],
        expenses: [],
        settlements: [],
        revokedTripIds: ['trip_revoked_dirty'],
        hasMore: false,
        nextCursor: null,
      },
    });

    await engine.pullRemoteChanges();
    expect(mockDb.updateSyncQueueItem).toHaveBeenCalledWith('q1', {
      status: 'CONFLICT',
      lastError: 'Trip membership was revoked on the server',
    });
    expect(mockDb.deleteExpense).not.toHaveBeenCalled();
    expect(mockDb.deleteTrip).not.toHaveBeenCalled();
    expect(mockMetadata.has(tripRevocationKey('trip_revoked_dirty'))).toBe(
      true,
    );
  });
  it('revocation wins over same and later page rows; a failed durable write never advances cursor', async () => {
    const engine = new SyncEngine();
    const row = {
      success: true,
      data: {
        serverTimestamp: '2026-12-18T00:00:00.000Z',
        trips: [{ _id: 'revoked', title: 'Stale' }],
        expenses: [{ _id: 'stale', tripId: 'revoked' }],
        settlements: [{ tripId: 'revoked' }],
        revokedTripIds: ['revoked'],
        hasMore: false,
        nextCursor: null,
      },
    };
    mockMetadata.set('last_sync_timestamp', '2026-12-17T00:00:00.000Z');
    mockDb.setSyncMetadata.mockRejectedValueOnce(new Error('disk unavailable'));
    mockPost.mockResolvedValueOnce(row);
    expect((await engine.pullRemoteChanges()).errors).toContain(
      'disk unavailable',
    );
    expect(mockMetadata.get('last_sync_timestamp')).toBe(
      '2026-12-17T00:00:00.000Z',
    );
    expect(mockDb.saveTrip).not.toHaveBeenCalled();

    mockPost.mockResolvedValueOnce(row);
    await engine.pullRemoteChanges();
    expect(mockMetadata.has(tripRevocationKey('revoked'))).toBe(true);
    expect(mockDb.saveTrip).not.toHaveBeenCalled();
    expect(mockDb.saveExpense).not.toHaveBeenCalled();
    expect(mockDb.saveSettlement).not.toHaveBeenCalled();

    mockPost.mockResolvedValueOnce({
      success: true,
      data: { ...row.data, revokedTripIds: [] },
    });
    await engine.pullRemoteChanges();
    expect(mockDb.saveTrip).not.toHaveBeenCalled();
    expect(mockDb.saveExpense).not.toHaveBeenCalled();
    expect(mockDb.saveSettlement).not.toHaveBeenCalled();
  });

  const watermark = '2026-12-17T01:00:00.000Z';
  const snapshot = '2026-12-17T03:00:00.000Z';
  const page = (data: Record<string, any> = {}) => ({
    success: true,
    data: {
      serverTimestamp: snapshot,
      trips: [],
      expenses: [],
      settlements: [],
      revokedTripIds: [],
      hasMore: false,
      nextCursor: null,
      ...data,
      ...(Array.isArray(data.trips)
        ? { trips: data.trips.map((t: any) => fixtureTrip(t)) }
        : {}),
      ...(Array.isArray(data.expenses)
        ? { expenses: data.expenses.map((e: any) => fixtureExpense(e)) }
        : {}),
    },
  });
  it('consumes 205 expense rows across fixed snapshot pages, retaining original scoped watermark', async () => {
    mockMetadata.set('last_sync_timestamp', '2026-12-17T02:00:00.000Z');
    mockMetadata.set('last_sync_timestamp_trip_t1', watermark);
    const rows = (start: number, count: number) =>
      Array.from({ length: count }, (_, i) => ({
        _id: `expense-${start + i}`,
        tripId: 't1',
        title: 'Fixture',
        amountLocal: 1,
        amountBase: 1,
        baseCurrency: 'INR',
        date: '2026-12-17',
        createdAt: watermark,
      }));
    mockPost
      .mockResolvedValueOnce(
        page({ expenses: rows(0, 100), hasMore: true, nextCursor: 'opaque-a' }),
      )
      .mockResolvedValueOnce(
        page({
          expenses: rows(100, 100),
          hasMore: true,
          nextCursor: 'opaque-b',
        }),
      )
      .mockResolvedValueOnce(page({ expenses: rows(200, 5) }));
    const r = await new SyncEngine().pullRemoteChanges('t1');
    expect(r).toEqual({ pulledCount: 205, errors: [] });
    expect(mockDb.saveExpense).toHaveBeenCalledTimes(205);
    expect(mockPost.mock.calls.map(([, p]) => p.sinceTimestamp)).toEqual([
      watermark,
      watermark,
      watermark,
    ]);
    expect(mockPost.mock.calls.map(([, p]) => p.cursor)).toEqual([
      undefined,
      'opaque-a',
      'opaque-b',
    ]);
    expect(mockMetadata.get('last_sync_timestamp_trip_t1')).toBe(snapshot);
    expect(mockMetadata.get('last_sync_timestamp')).toBe(
      '2026-12-17T02:00:00.000Z',
    );
  });
  it.each([
    { hasMore: true, nextCursor: null },
    { hasMore: true, nextCursor: '' },
    { hasMore: true, nextCursor: 123 },
    { hasMore: undefined },
    { nextCursor: 'unexpected' },
    { serverTimestamp: 'invalid' },
    { serverTimestamp: '2026-12-16T00:00:00.000Z' },
    { expenses: undefined },
    { revokedTripIds: [null] },
    { trips: [{}] },
    { expenses: [{ _id: 'missing-trip' }] },
    { settlements: [{}] },
  ])(
    'rejects malformed page %j without applying or checkpointing',
    async data => {
      mockMetadata.set('last_sync_timestamp', watermark);
      mockPost.mockResolvedValueOnce(page(data));
      expect(
        (await new SyncEngine().pullRemoteChanges()).errors,
      ).not.toHaveLength(0);
      expect(mockDb.setSyncMetadata).not.toHaveBeenCalled();
      expect(mockDb.saveTrip).not.toHaveBeenCalled();
      expect(mockDb.saveExpense).not.toHaveBeenCalled();
      expect(mockDb.saveSettlement).not.toHaveBeenCalled();
    },
  );
  it.each([
    { hasMore: true, nextCursor: 'again' },
    { serverTimestamp: '2026-12-17T03:01:00.000Z' },
  ])(
    'rejects duplicate cursor or a moving snapshot on a later page: %j',
    async data => {
      mockMetadata.set('last_sync_timestamp', watermark);
      mockPost
        .mockResolvedValueOnce(page({ hasMore: true, nextCursor: 'again' }))
        .mockResolvedValueOnce(page(data));
      expect(
        (await new SyncEngine().pullRemoteChanges()).errors,
      ).not.toHaveLength(0);
      expect(mockMetadata.get('last_sync_timestamp')).toBe(watermark);
      expect(mockPost).toHaveBeenCalledTimes(2);
    },
  );
  it('stops at 200 incomplete pages, resumes exact opaque cursor on next engine run, and commits only terminal snapshot', async () => {
    mockMetadata.set('last_sync_timestamp', watermark);
    let n = 0;
    mockPost.mockImplementation(async () =>
      page({ hasMore: true, nextCursor: `opaque-${++n}` }),
    );
    expect((await new SyncEngine().pullRemoteChanges()).errors[0]).toContain(
      'page limit',
    );
    expect(mockPost).toHaveBeenCalledTimes(200);
    expect(mockMetadata.get('last_sync_timestamp')).toBe(watermark);
    expect(
      readSyncPullContinuation(
        mockMetadata.get(syncPullContinuationKey())!,
        undefined,
        watermark,
      ),
    ).toMatchObject({
      originalSince: watermark,
      fixedUpper: snapshot,
      nextCursor: 'opaque-200',
    });
    mockPost.mockClear();
    mockPost.mockImplementation(async () => {
      n++;
      return n === 205
        ? page()
        : page({ hasMore: true, nextCursor: `opaque-${n}` });
    });
    expect((await new SyncEngine().pullRemoteChanges()).errors).toEqual([]);
    expect(mockPost).toHaveBeenCalledTimes(5);
    expect(mockPost.mock.calls[0][1]).toMatchObject({
      sinceTimestamp: watermark,
      cursor: 'opaque-200',
    });
    expect(mockMetadata.get('last_sync_timestamp')).toBe(snapshot);
    expect(mockMetadata.get(syncPullContinuationKey())).toBe('');
  });
  it('allows an explicit terminal page 200 during a new traversal', async () => {
    mockMetadata.set('last_sync_timestamp', watermark);
    let n = 0;
    mockPost.mockImplementation(async () =>
      ++n === 200 ? page() : page({ hasMore: true, nextCursor: `opaque-${n}` }),
    );
    expect((await new SyncEngine().pullRemoteChanges()).errors).toEqual([]);
    expect(mockPost).toHaveBeenCalledTimes(200);
    expect(mockMetadata.get('last_sync_timestamp')).toBe(snapshot);
    expect(mockMetadata.get(syncPullContinuationKey())).toBe('');
  });
  const continuation = (scope?: string, cursor = 'saved-cursor') =>
    JSON.stringify({
      version: 1,
      scopeTripId: scope ?? null,
      originalSince: watermark,
      fixedUpper: snapshot,
      nextCursor: cursor,
      seenCursors: [cursor],
    });
  it('crash before progress persistence replays the applied page from old lower, while interruption after persistence resumes it', async () => {
    mockMetadata.set('last_sync_timestamp', watermark);
    const row = {
      _id: 'e',
      tripId: 't',
      amountLocal: 1,
      localCurrency: 'INR',
      baseCurrency: 'INR',
      updatedAt: watermark,
      createdAt: watermark,
    };
    mockDb.setSyncMetadata.mockRejectedValueOnce(new Error('disk unavailable'));
    mockPost.mockResolvedValueOnce(
      page({ expenses: [row], hasMore: true, nextCursor: 'after-e' }),
    );
    expect((await new SyncEngine().pullRemoteChanges()).errors).toContain(
      'disk unavailable',
    );
    expect(mockDb.saveExpense).toHaveBeenCalledTimes(1);
    expect(mockMetadata.get(syncPullContinuationKey())).toBeUndefined();
    expect(mockMetadata.get('last_sync_timestamp')).toBe(watermark);
    mockPost
      .mockResolvedValueOnce(
        page({ expenses: [row], hasMore: true, nextCursor: 'after-e' }),
      )
      .mockRejectedValueOnce(new Error('Network interrupted'));
    expect((await new SyncEngine().pullRemoteChanges()).errors).toContain(
      'Network interrupted',
    );
    expect(mockDb.saveExpense).toHaveBeenCalledTimes(2);
    expect(mockDb.saveExpense.mock.calls[0]).toEqual(
      mockDb.saveExpense.mock.calls[1],
    );
    expect(mockPost.mock.calls[1][1].cursor).toBeUndefined();
    expect(
      JSON.parse(mockMetadata.get(syncPullContinuationKey())!).nextCursor,
    ).toBe('after-e');
    mockPost.mockResolvedValueOnce(page());
    expect((await new SyncEngine().pullRemoteChanges()).errors).toEqual([]);
    expect(mockPost.mock.calls.at(-1)?.[1]).toMatchObject({
      cursor: 'after-e',
      sinceTimestamp: watermark,
    });
    expect(mockMetadata.get('last_sync_timestamp')).toBe(snapshot);
  });
  it('terminal watermark survives cleanup interruption; stale progress cannot resume when originalSince mismatches', async () => {
    mockMetadata.set('last_sync_timestamp', watermark);
    mockMetadata.set(syncPullContinuationKey(), continuation());
    mockDb.setSyncMetadata
      .mockImplementationOnce(async (key, val) => {
        mockMetadata.set(key, val);
      })
      .mockRejectedValueOnce(new Error('cleanup unavailable'));
    mockPost.mockResolvedValueOnce(page());
    expect((await new SyncEngine().pullRemoteChanges()).errors).toContain(
      'cleanup unavailable',
    );
    expect(mockMetadata.get('last_sync_timestamp')).toBe(snapshot);
    expect(mockMetadata.get(syncPullContinuationKey())).toBe(continuation());
    mockPost.mockResolvedValueOnce(
      page({ serverTimestamp: '2026-12-17T04:00:00.000Z' }),
    );
    expect((await new SyncEngine().pullRemoteChanges()).errors).toEqual([]);
    expect(mockPost.mock.calls.at(-1)?.[1]).toEqual({
      sinceTimestamp: snapshot,
      tripId: undefined,
      limit: 100,
    });
    expect(mockMetadata.get(syncPullContinuationKey())).toBe('');
  });
  it('expired/tampered signed cursor 400 clears only same scope; 503 or transient outage keeps progress', async () => {
    mockMetadata.set('last_sync_timestamp_trip_t1', watermark);
    mockMetadata.set(syncPullContinuationKey('t1'), continuation('t1'));
    mockMetadata.set(syncPullContinuationKey(), continuation());
    mockPost.mockRejectedValueOnce(
      Object.assign(new Error('Signing unavailable'), {
        statusCode: 503,
        code: 'SYNC_CURSOR_UNAVAILABLE',
      }),
    );
    expect((await new SyncEngine().pullRemoteChanges('t1')).errors).toContain(
      'Signing unavailable',
    );
    expect(mockMetadata.get(syncPullContinuationKey('t1'))).toBe(
      continuation('t1'),
    );
    mockPost.mockRejectedValueOnce(
      Object.assign(new Error('Invalid cursor'), {
        statusCode: 400,
        code: 'SYNC_CURSOR_INVALID',
      }),
    );
    expect((await new SyncEngine().pullRemoteChanges('t1')).errors).toContain(
      'Invalid cursor',
    );
    expect(mockPost).toHaveBeenCalledTimes(2);
    expect(mockMetadata.get(syncPullContinuationKey('t1'))).toBe('');
    expect(mockMetadata.get(syncPullContinuationKey())).toBe(continuation());
    expect(mockMetadata.get('last_sync_timestamp_trip_t1')).toBe(watermark);
    mockPost.mockResolvedValueOnce(page());
    expect((await new SyncEngine().pullRemoteChanges('t1')).errors).toEqual([]);
    expect(mockPost.mock.calls.at(-1)?.[1]).toEqual({
      sinceTimestamp: watermark,
      tripId: 't1',
      limit: 100,
    });
  });
  it('rejects wrong scope/malformed local progress and repeated earlier signed token across runs', async () => {
    mockMetadata.set('last_sync_timestamp_trip_t1', watermark);
    mockMetadata.set(syncPullContinuationKey('t1'), continuation('other'));
    mockPost
      .mockResolvedValueOnce(page({ hasMore: true, nextCursor: 'fresh-1' }))
      .mockRejectedValueOnce(new Error('offline'));
    expect((await new SyncEngine().pullRemoteChanges('t1')).errors).toContain(
      'offline',
    );
    expect(mockPost.mock.calls[0][1].cursor).toBeUndefined();
    // Resume from fresh-1, apply fresh-2, then reject a cycle back to fresh-1.
    mockPost
      .mockResolvedValueOnce(page({ hasMore: true, nextCursor: 'fresh-2' }))
      .mockResolvedValueOnce(page({ hasMore: true, nextCursor: 'fresh-1' }));
    expect(
      (await new SyncEngine().pullRemoteChanges('t1')).errors[0],
    ).toContain('Invalid');
    expect(mockMetadata.get(syncPullContinuationKey('t1'))).toBe('');
    expect(mockMetadata.get('last_sync_timestamp_trip_t1')).toBe(watermark);
  });
  it('durable revocation clears global and affected scoped continuation without clearing unrelated scopes', async () => {
    mockMetadata.set('last_sync_timestamp_trip_t1', watermark);
    mockMetadata.set(syncPullContinuationKey('t1'), continuation('t1'));
    mockMetadata.set(syncPullContinuationKey('t2'), continuation('t2'));
    mockMetadata.set(syncPullContinuationKey(), continuation());
    mockPost.mockResolvedValueOnce(page({ revokedTripIds: ['t1'] }));
    expect((await new SyncEngine().pullRemoteChanges('t1')).errors).toEqual([]);
    expect(mockMetadata.get(syncPullContinuationKey('t1'))).toBe('');
    expect(mockMetadata.get(syncPullContinuationKey())).toBe('');
    expect(mockMetadata.get(syncPullContinuationKey('t2'))).toBe(
      continuation('t2'),
    );
    expect(mockMetadata.has(tripRevocationKey('t1'))).toBe(true);
    expect(mockMetadata.get('last_sync_timestamp_trip_t1')).toBe(snapshot);
  });
  it('account-specific database metadata never resumes another account same scope token', async () => {
    const alice = new Map<string, string>([
      [syncPullContinuationKey('t1'), continuation('t1')],
      ['last_sync_timestamp_trip_t1', watermark],
    ]);
    const bob = new Map<string, string>([
      ['last_sync_timestamp_trip_t1', watermark],
    ]);
    let active = alice;
    mockDb.getSyncMetadata.mockImplementation(
      async key => active.get(key) ?? null,
    );
    mockDb.setSyncMetadata.mockImplementation(async (key, val) => {
      active.set(key, val);
    });
    let finish!: (value: any) => void;
    let started!: () => void;
    const began = new Promise<void>(resolve => {
      started = resolve;
    });
    mockPost.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finish = resolve;
          started();
        }),
    );
    const pending = new SyncEngine().pullRemoteChanges('t1');
    await began;
    expect(mockPost.mock.calls[0][1].cursor).toBe('saved-cursor');
    mockEpoch++;
    active = bob;
    finish(page({ hasMore: true, nextCursor: 'alice-next' }));
    await expect(pending).rejects.toThrow('account changed');
    expect(bob.has(syncPullContinuationKey('t1'))).toBe(false);
    mockPost.mockResolvedValueOnce(page());
    expect((await new SyncEngine().pullRemoteChanges('t1')).errors).toEqual([]);
    expect(mockPost.mock.calls.at(-1)?.[1].cursor).toBeUndefined();
    expect(alice.get(syncPullContinuationKey('t1'))).toBe(continuation('t1'));
    mockDb.getSyncMetadata.mockImplementation(
      async key => mockMetadata.get(key) ?? null,
    );
    mockDb.setSyncMetadata.mockImplementation(async (key, val) => {
      mockMetadata.set(key, val);
    });
  });
  it('refuses unrelated scoped rows and a missing sync endpoint without global fallback', async () => {
    mockMetadata.set('last_sync_timestamp_trip_t1', watermark);
    mockPost.mockResolvedValueOnce(page({ trips: [{ _id: 'other' }] }));
    expect(
      (await new SyncEngine().pullRemoteChanges('t1')).errors,
    ).not.toHaveLength(0);
    mockPost.mockRejectedValueOnce(
      Object.assign(new Error('not found'), { statusCode: 404 }),
    );
    expect((await new SyncEngine().pullRemoteChanges('t1')).errors).toEqual([
      'not found',
    ]);
    expect(mockMetadata.get('last_sync_timestamp_trip_t1')).toBe(watermark);
    expect(mockDb.saveTrip).not.toHaveBeenCalled();
  });
  it('old account or membership response cannot apply rows or checkpoint after switch', async () => {
    let finish!: (value: any) => void;
    mockPost.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finish = resolve;
        }),
    );
    const pending = new SyncEngine().pullRemoteChanges();
    while (!finish) await Promise.resolve();
    mockEpoch++;
    finish(page({ trips: [{ _id: 'old-account' }] }));
    await expect(pending).rejects.toThrow('account changed');
    expect(mockDb.saveTrip).not.toHaveBeenCalled();
    expect(mockDb.setSyncMetadata).not.toHaveBeenCalled();
    mockPost.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finish = resolve;
        }),
    );
    const previousFinish = finish;
    const pending2 = new SyncEngine().pullRemoteChanges();
    while (finish === previousFinish) await Promise.resolve();
    notifyTripRevocation();
    finish(page({ trips: [{ _id: 'old-membership' }] }));
    expect((await pending2).errors[0]).toContain('membership changed');
    expect(mockDb.saveTrip).not.toHaveBeenCalled();
    expect(mockDb.setSyncMetadata).not.toHaveBeenCalled();
  });
  const volumeRows = (start: number, count: number, trip = 't1') =>
    Array.from({ length: count }, (_, offset) => ({
      _id: `volume-exp-${start + offset}`,
      tripId: trip,
      stopId: 'synthetic-stop',
      title: 'Synthetic volume row',
      amountLocal: 1,
      amountBase: 1,
      localCurrency: 'INR',
      baseCurrency: 'INR',
      exchangeRateUsed: 1,
      updatedAt: watermark,
      createdAt: watermark,
      date: '2026-12-17',
    }));
  const stopIdleTimer = (engine: SyncEngine) => {
    const timer = (engine as any).idleNotifyTimer;
    if (timer) clearTimeout(timer);
  };
  const pushOnce = (engine: SyncEngine) =>
    jest
      .spyOn(engine, 'pushPendingChanges')
      .mockResolvedValue({ pushedCount: 0, conflicts: 0, errors: [] });

  it.each([100, 1000, 10000])(
    'consumes %i synthetic initial rows with bounded exact pages and terminal-only global checkpoint',
    async size => {
      let cursor = 0;
      mockPost.mockImplementation(async (_route, req) => {
        expect(req.limit).toBe(100);
        expect(req.sinceTimestamp).toBe('1970-01-01T00:00:00.000Z');
        expect(mockMetadata.has('last_sync_timestamp')).toBe(false);
        expect(req.cursor).toBe(cursor === 0 ? undefined : `initial-${cursor}`);
        const rows = volumeRows(cursor, Math.min(100, size - cursor));
        cursor += rows.length;
        return page({
          expenses: rows,
          hasMore: cursor < size,
          nextCursor: cursor < size ? `initial-${cursor}` : null,
        });
      });
      const result = await new SyncEngine().pullRemoteChanges();
      expect(result).toEqual({ pulledCount: size, errors: [] });
      expect(mockPost).toHaveBeenCalledTimes(Math.ceil(size / 100));
      expect(mockDb.saveExpense).toHaveBeenCalledTimes(size);
      expect(
        new Set(mockDb.saveExpense.mock.calls.map(([row]) => row.id)).size,
      ).toBe(size);
      expect(mockMetadata.get('last_sync_timestamp')).toBe(snapshot);
    },
    30000,
  );

  it.each([100, 1000, 10000])(
    'consumes %i synthetic incremental scoped rows without advancing unrelated global checkpoint',
    async size => {
      mockMetadata.set('last_sync_timestamp_trip_t1', watermark);
      mockMetadata.set('last_sync_timestamp', '2026-12-17T01:00:00.000Z');
      let cursor = 0;
      mockPost.mockImplementation(async (_route, req) => {
        expect(req.limit).toBe(100);
        expect(req.tripId).toBe('t1');
        expect(req.sinceTimestamp).toBe(watermark);
        expect(mockMetadata.get('last_sync_timestamp_trip_t1')).toBe(watermark);
        expect(req.cursor).toBe(
          cursor === 0 ? undefined : `incremental-${cursor}`,
        );
        const rows = volumeRows(cursor, Math.min(100, size - cursor));
        cursor += rows.length;
        return page({
          expenses: rows,
          hasMore: cursor < size,
          nextCursor: cursor < size ? `incremental-${cursor}` : null,
        });
      });
      const result = await new SyncEngine().pullRemoteChanges('t1');
      expect(result).toEqual({ pulledCount: size, errors: [] });
      expect(mockPost).toHaveBeenCalledTimes(Math.ceil(size / 100));
      expect(
        new Set(mockDb.saveExpense.mock.calls.map(([row]) => row.id)).size,
      ).toBe(size);
      expect(mockMetadata.get('last_sync_timestamp_trip_t1')).toBe(snapshot);
      expect(mockMetadata.get('last_sync_timestamp')).toBe(
        '2026-12-17T01:00:00.000Z',
      );
    },
    30000,
  );

  it('continues 205 pages/20,500 actual synthetic rows automatically in one action without repeated push or skipped/repeated records', async () => {
    mockMetadata.set('last_sync_timestamp_trip_t1', watermark);
    mockMetadata.set('last_sync_timestamp', '2026-12-17T01:00:00.000Z');
    let cursor = 0;
    const engine = new SyncEngine();
    const push = pushOnce(engine);
    mockPost.mockImplementation(async (_route, req) => {
      expect(req.tripId).toBe('t1');
      expect(req.sinceTimestamp).toBe(watermark);
      expect(mockMetadata.get('last_sync_timestamp_trip_t1')).toBe(watermark);
      expect(req.cursor).toBe(cursor === 0 ? undefined : `full-${cursor}`);
      if (cursor === 20000) {
        const saved = readSyncPullContinuation(
          mockMetadata.get(syncPullContinuationKey('t1'))!,
          't1',
          watermark,
        );
        expect(saved).toMatchObject({
          originalSince: watermark,
          fixedUpper: snapshot,
          nextCursor: 'full-20000',
        });
        expect(saved?.seenCursors).toHaveLength(200);
      }
      const rows = volumeRows(cursor, 100);
      cursor += 100;
      return page({
        expenses: rows,
        hasMore: cursor < 20500,
        nextCursor: cursor < 20500 ? `full-${cursor}` : null,
      });
    });
    try {
      const result = await engine.sync('t1');
      expect(result).toMatchObject({ pulledCount: 20500, errors: [] });
      expect(push).toHaveBeenCalledTimes(1);
      expect(mockPost).toHaveBeenCalledTimes(205);
      expect(mockDb.saveExpense).toHaveBeenCalledTimes(20500);
      expect(
        new Set(mockDb.saveExpense.mock.calls.map(([row]) => row.id)).size,
      ).toBe(20500);
      expect(mockMetadata.get('last_sync_timestamp_trip_t1')).toBe(snapshot);
      expect(mockMetadata.get('last_sync_timestamp')).toBe(
        '2026-12-17T01:00:00.000Z',
      );
      expect(mockMetadata.get(syncPullContinuationKey('t1'))).toBe('');
      expect(mockDb.deleteExpense).not.toHaveBeenCalled();
      expect(mockDb.deleteTrip).not.toHaveBeenCalled();
    } finally {
      stopIdleTimer(engine);
    }
  }, 30000);

  it('rejects combined over-limit array cardinality before any row or revocation writes', async () => {
    mockMetadata.set('last_sync_timestamp', watermark);
    mockPost.mockResolvedValueOnce(
      page({
        trips: Array.from({ length: 50 }, (_, i) => ({ _id: `trip-${i}` })),
        expenses: volumeRows(0, 50),
        revokedTripIds: ['revoked-too-many'],
      }),
    );
    const result = await new SyncEngine().pullRemoteChanges();
    expect(result.errors[0]).toContain('Invalid');
    expect(mockDb.saveTrip).not.toHaveBeenCalled();
    expect(mockDb.saveExpense).not.toHaveBeenCalled();
    expect(mockDb.setSyncMetadata).not.toHaveBeenCalled();
    expect(mockMetadata.get('last_sync_timestamp')).toBe(watermark);
  });

  it('stops at the soft time budget only after a fully written page and its continuation are durable', async () => {
    mockMetadata.set('last_sync_timestamp', watermark);
    mockPost.mockResolvedValueOnce(
      page({
        expenses: volumeRows(0, 100),
        hasMore: true,
        nextCursor: 'time-after-100',
      }),
    );
    const result = await new SyncEngine().pullRemoteChanges(undefined, {
      deadlineAt: Date.now() - 1,
    });
    expect(result.pulledCount).toBe(100);
    expect(result.resume?.reason).toBe('time_budget');
    expect(result.errors[0]).toContain('time budget');
    expect(mockDb.saveExpense).toHaveBeenCalledTimes(100);
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(result.resume?.progression).toBe(
      mockMetadata.get(syncPullContinuationKey()),
    );
    expect(mockMetadata.get('last_sync_timestamp')).toBe(watermark);
  });

  const cappedRows = async (_route: any, req: any) => {
    const n = req.cursor ? Number(String(req.cursor).replace('cap-', '')) : 0;
    return page({
      expenses: volumeRows(n, 1),
      hasMore: true,
      nextCursor: `cap-${n + 1}`,
    });
  };
  it('ends at the hard four-slice cap with exact durable cursor and old watermark, not a second push', async () => {
    mockMetadata.set('last_sync_timestamp', watermark);
    mockPost.mockImplementation(cappedRows);
    const engine = new SyncEngine(),
      push = pushOnce(engine);
    try {
      const result = await engine.sync();
      expect(result.pulledCount).toBe(200 * SYNC_PULL_ACTION_MAX_SLICES);
      expect(result.errors[0]).toContain('page limit');
      expect(push).toHaveBeenCalledTimes(1);
      expect(mockPost).toHaveBeenCalledTimes(200 * SYNC_PULL_ACTION_MAX_SLICES);
      expect(
        JSON.parse(mockMetadata.get(syncPullContinuationKey())!).nextCursor,
      ).toBe(`cap-${200 * SYNC_PULL_ACTION_MAX_SLICES}`);
      expect(mockMetadata.get('last_sync_timestamp')).toBe(watermark);
    } finally {
      stopIdleTimer(engine);
    }
  }, 30000);

  it('does not auto-continue an actual denied response following a clean persisted capped slice', async () => {
    mockMetadata.set('last_sync_timestamp', watermark);
    mockPost.mockImplementation(async (route, req) => {
      if (req.cursor === 'cap-200')
        throw Object.assign(new Error('Forbidden'), { statusCode: 403 });
      return cappedRows(route, req);
    });
    const engine = new SyncEngine(),
      push = pushOnce(engine);
    try {
      const result = await engine.sync();
      expect(result.pulledCount).toBe(200);
      expect(result.errors).toEqual(['Forbidden']);
      expect(push).toHaveBeenCalledTimes(1);
      expect(mockPost).toHaveBeenCalledTimes(201);
      expect(mockMetadata.get('last_sync_timestamp')).toBe(watermark);
      expect(
        JSON.parse(mockMetadata.get(syncPullContinuationKey())!).nextCursor,
      ).toBe('cap-200');
    } finally {
      stopIdleTimer(engine);
    }
  }, 30000);

  it('keeps old watermark and exact persisted cursor when resumed page row write fails; a later explicit sync resumes that row', async () => {
    mockMetadata.set('last_sync_timestamp', watermark);
    let fail = true;
    mockPost.mockImplementation(async (route, req) => {
      if (req.cursor === 'cap-200')
        return page({ expenses: volumeRows(200, 1) });
      return cappedRows(route, req);
    });
    mockDb.saveExpense.mockImplementation(async row => {
      if (row.id === 'volume-exp-200' && fail) {
        fail = false;
        throw new Error('local row write unavailable');
      }
    });
    const engine = new SyncEngine(),
      push = pushOnce(engine);
    try {
      const result = await engine.sync();
      expect(result.pulledCount).toBe(200);
      expect(result.errors).toEqual(['local row write unavailable']);
      expect(mockMetadata.get('last_sync_timestamp')).toBe(watermark);
      expect(
        JSON.parse(mockMetadata.get(syncPullContinuationKey())!).nextCursor,
      ).toBe('cap-200');
      expect(mockPost).toHaveBeenCalledTimes(201);
      const again = await engine.sync();
      expect(again).toMatchObject({ pulledCount: 1, errors: [] });
      expect(push).toHaveBeenCalledTimes(2);
      expect(mockPost.mock.calls.at(-1)?.[1].cursor).toBe('cap-200');
      expect(mockMetadata.get('last_sync_timestamp')).toBe(snapshot);
    } finally {
      stopIdleTimer(engine);
      mockDb.saveExpense.mockImplementation(async () => {});
    }
  }, 30000);

  it.each(['account', 'membership', 'continuation'] as const)(
    'stops before another remote page when %s changes between clean slices',
    async change => {
      mockMetadata.set('last_sync_timestamp', watermark);
      mockPost.mockImplementation(cappedRows);
      const engine = new SyncEngine(),
        push = pushOnce(engine);
      mockDb.setSyncMetadata.mockImplementation(async (key, val) => {
        mockMetadata.set(key, val);
        if (
          key === syncPullContinuationKey() &&
          val &&
          JSON.parse(val).nextCursor === 'cap-200'
        ) {
          setTimeout(() => {
            if (change === 'account') mockEpoch++;
            else if (change === 'membership') notifyTripRevocation();
            else mockMetadata.set(key, '');
          }, 0);
        }
      });
      try {
        const result = await engine.sync();
        expect(result.pulledCount).toBe(200);
        expect(result.errors.length).toBeGreaterThan(0);
        expect(mockPost).toHaveBeenCalledTimes(200);
        expect(push).toHaveBeenCalledTimes(1);
        expect(mockMetadata.get('last_sync_timestamp')).toBe(watermark);
      } finally {
        stopIdleTimer(engine);
        mockDb.setSyncMetadata.mockImplementation(async (key, val) => {
          mockMetadata.set(key, val);
        });
      }
    },
    30000,
  );
  it('does not restart automatically after the backend explicitly rejects the resumed signed cursor', async () => {
    mockMetadata.set('last_sync_timestamp', watermark);
    mockPost.mockImplementation(async (route, req) => {
      if (req.cursor === 'cap-200')
        throw Object.assign(new Error('Invalid cursor'), {
          statusCode: 400,
          code: 'SYNC_CURSOR_INVALID',
        });
      return cappedRows(route, req);
    });
    const engine = new SyncEngine(),
      push = pushOnce(engine);
    try {
      const result = await engine.sync();
      expect(result.pulledCount).toBe(200);
      expect(result.errors).toEqual(['Invalid cursor']);
      expect(mockPost).toHaveBeenCalledTimes(201);
      expect(push).toHaveBeenCalledTimes(1);
      expect(mockMetadata.get('last_sync_timestamp')).toBe(watermark);
      expect(mockMetadata.get(syncPullContinuationKey())).toBe('');
    } finally {
      stopIdleTimer(engine);
    }
  }, 30000);

  it('keeps the clean cap pending rather than automatically resuming after an actual push error', async () => {
    mockMetadata.set('last_sync_timestamp', watermark);
    mockPost.mockImplementation(cappedRows);
    const engine = new SyncEngine();
    const push = jest.spyOn(engine, 'pushPendingChanges').mockResolvedValue({
      pushedCount: 0,
      conflicts: 0,
      errors: ['Push unavailable'],
    });
    try {
      const result = await engine.sync();
      expect(result.pulledCount).toBe(200);
      expect(result.errors[0]).toBe('Push unavailable');
      expect(result.errors[1]).toContain('page limit');
      expect(push).toHaveBeenCalledTimes(1);
      expect(mockPost).toHaveBeenCalledTimes(200);
      expect(mockMetadata.get('last_sync_timestamp')).toBe(watermark);
      expect(
        JSON.parse(mockMetadata.get(syncPullContinuationKey())!).nextCursor,
      ).toBe('cap-200');
    } finally {
      stopIdleTimer(engine);
    }
  }, 30000);
  it('applies exact server member and split snapshots including JPY/KWD identities and roles, parent/child together', async () => {
    mockMetadata.set('last_sync_timestamp', watermark);
    mockPost.mockResolvedValueOnce(
      page({
        trips: [
          {
            _id: 't1',
            baseCurrency: 'KWD',
            totalSpentBase: 1.234,
            members: [
              {
                userId: 'self',
                displayName: 'Current payer',
                role: 'owner',
                isActive: true,
                totalPaidBase: 1.234,
                totalOwesBase: 0.617,
              },
              {
                userId: 'other',
                displayName: 'Member',
                role: 'member',
                isActive: true,
                totalPaidBase: 0,
                totalOwesBase: 0.617,
              },
            ],
            memberCount: 2,
          },
        ],
        expenses: [
          {
            _id: 'e1',
            tripId: 't1',
            localCurrency: 'JPY',
            baseCurrency: 'KWD',
            amountLocal: 200,
            amountBase: 1.234,
            exchangeRateUsed: 0.00617,
            splitMethod: 'equal',
            splits: [
              {
                userId: 'self',
                displayName: 'Current payer',
                amountLocal: 100,
                amountBase: 0.617,
                isPaid: true,
              },
              {
                userId: 'other',
                displayName: 'Member',
                amountLocal: 100,
                amountBase: 0.617,
                isPaid: false,
              },
            ],
          },
        ],
      }),
    );
    expect((await new SyncEngine().pullRemoteChanges()).errors).toEqual([]);
    expect(mockDb.applyAuthoritativeTripSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ id: 't1', totalSpentMinor: 1234 }),
      [
        expect.objectContaining({
          userId: 'self',
          role: 'owner',
          totalPaidMinor: 1234,
          totalOwesMinor: 617,
        }),
        expect.objectContaining({
          userId: 'other',
          totalPaidMinor: 0,
          totalOwesMinor: 617,
        }),
      ],
      expect.any(Function),
    );
    expect(mockDb.applyAuthoritativeExpenseSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'e1',
        amountMinor: 200,
        amountBaseMinor: 1234,
      }),
      [
        expect.objectContaining({
          userId: 'self',
          amountMinor: 100,
          amountBaseMinor: 617,
          isPaid: true,
        }),
        expect.objectContaining({
          userId: 'other',
          amountMinor: 100,
          amountBaseMinor: 617,
          isPaid: false,
        }),
      ],
      expect.any(Function),
    );
    expect(mockMetadata.get('last_sync_timestamp')).toBe(snapshot);
  });
  it.each([
    { members: undefined },
    { members: [], memberCount: 0 },
    {
      members: [
        {
          userId: 'other',
          displayName: 'Other',
          role: 'owner',
          isActive: true,
          totalPaidBase: 0,
          totalOwesBase: 0,
        },
      ],
      memberCount: 1,
    },
    { memberCount: 9 },
    {
      members: [
        {
          userId: 'self',
          displayName: 'Current',
          role: 'owner',
          isActive: true,
          totalPaidBase: NaN,
          totalOwesBase: 0,
        },
      ],
      memberCount: 1,
    },
  ])(
    'rejects incomplete/unowned member snapshot %j before parent write and watermark',
    async incomplete => {
      mockMetadata.set('last_sync_timestamp', watermark);
      mockPost.mockResolvedValueOnce(
        page({ trips: [{ _id: 't1', ...incomplete }] }),
      );
      expect((await new SyncEngine().pullRemoteChanges()).errors[0]).toContain(
        'member snapshot unavailable',
      );
      expect(mockDb.applyAuthoritativeTripSnapshot).not.toHaveBeenCalled();
      expect(mockMetadata.get('last_sync_timestamp')).toBe(watermark);
    },
  );
  it.each([
    { splits: undefined },
    { splits: [], splitMethod: 'equal' },
    { splits: [], splitMethod: 'personal' },
    {
      splits: [
        {
          userId: 'self',
          displayName: 'Current',
          amountLocal: 0.99,
          amountBase: 1,
          isPaid: true,
        },
      ],
    },
    {
      splits: [
        {
          userId: 'self',
          displayName: 'Current',
          amountLocal: 0.5,
          amountBase: 0.5,
          isPaid: true,
        },
        {
          userId: 'self',
          displayName: 'Current',
          amountLocal: 0.5,
          amountBase: 0.5,
          isPaid: true,
        },
      ],
    },
    { localCurrency: 'XYZ' },
  ])(
    'rejects incomplete/unverified split snapshot %j before parent write and watermark',
    async incomplete => {
      mockMetadata.set('last_sync_timestamp', watermark);
      mockPost.mockResolvedValueOnce(
        page({ expenses: [{ _id: 'e1', tripId: 't1', ...incomplete }] }),
      );
      expect((await new SyncEngine().pullRemoteChanges()).errors[0]).toContain(
        'split snapshot unavailable',
      );
      expect(mockDb.applyAuthoritativeExpenseSnapshot).not.toHaveBeenCalled();
      expect(mockMetadata.get('last_sync_timestamp')).toBe(watermark);
    },
  );
  it('accepts explicit zero-total empty splits as known complete, not missing; protected race stops watermark', async () => {
    mockMetadata.set('last_sync_timestamp', watermark);
    mockPost.mockResolvedValueOnce(
      page({
        expenses: [
          {
            _id: 'zero',
            tripId: 't1',
            amountLocal: 0,
            amountBase: 0,
            splits: [],
          },
        ],
      }),
    );
    mockDb.applyAuthoritativeExpenseSnapshot.mockResolvedValueOnce('protected');
    const pending = await new SyncEngine().pullRemoteChanges();
    expect(pending.errors[0]).toContain('Local expense edits');
    expect(mockDb.saveExpense).not.toHaveBeenCalled();
    expect(mockMetadata.get('last_sync_timestamp')).toBe(watermark);
    mockPost.mockResolvedValueOnce(
      page({
        expenses: [
          {
            _id: 'zero',
            tripId: 't1',
            amountLocal: 0,
            amountBase: 0,
            splits: [],
          },
        ],
      }),
    );
    expect((await new SyncEngine().pullRemoteChanges()).errors).toEqual([]);
    expect(mockDb.applyAuthoritativeExpenseSnapshot).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'zero', amountMinor: 0 }),
      [],
      expect.any(Function),
    );
    expect(mockMetadata.get('last_sync_timestamp')).toBe(snapshot);
  });
});

describe('BE-QA-008: same-account sync request scheduling', () => {
  const pushResult = { pushedCount: 0, conflicts: 0, errors: [] };
  const pullResult = (pulledCount: number) => ({ pulledCount, errors: [] });
  const deferred = <T>() => {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(done => {
      resolve = done;
    });
    return { promise, resolve };
  };
  beforeEach(() => {
    mockEpoch++;
    jest.clearAllMocks();
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('does not swallow global and different-trip requests behind a scoped pull; coalesces duplicates', async () => {
    const engine = new SyncEngine();
    const push = jest
      .spyOn(engine, 'pushPendingChanges')
      .mockResolvedValue(pushResult);
    const a = deferred<ReturnType<typeof pullResult>>();
    const started = deferred<void>();
    const pull = jest
      .spyOn(engine, 'pullRemoteChanges')
      .mockImplementationOnce(() => {
        started.resolve();
        return a.promise;
      })
      .mockResolvedValueOnce(pullResult(2))
      .mockResolvedValueOnce(pullResult(3));
    const scoped = engine.sync('A');
    await started.promise;
    const duplicate = engine.sync('A');
    const global = engine.sync(undefined, true);
    const b = engine.sync('B');
    expect(pull.mock.calls.map(([scope]) => scope)).toEqual(['A']);
    expect(pull.mock.calls[0][1]?.deadlineAt).toEqual(expect.any(Number));
    a.resolve(pullResult(1));
    await expect(scoped).resolves.toMatchObject({ pulledCount: 1 });
    await expect(duplicate).resolves.toMatchObject({ pulledCount: 1 });
    await expect(global).resolves.toMatchObject({ pulledCount: 2 });
    await expect(b).resolves.toMatchObject({ pulledCount: 3 });
    expect(pull.mock.calls.map(([scope]) => scope)).toEqual([
      'A',
      undefined,
      'B',
    ]);
    expect(
      pull.mock.calls.every(([, opts]) => Number.isFinite(opts?.deadlineAt)),
    ).toBe(true);
    expect(push.mock.calls).toEqual([[false], [true], [false]]);
    const { queryClient } = require('../providers/QueryProvider');
    expect(
      queryClient.invalidateQueries.mock.calls.filter(
        (args: any[]) => args[0]?.queryKey?.[0] === 'expenses',
      ),
    ).toEqual(Array(3).fill([{ queryKey: ['expenses'] }]));
    expect(
      queryClient.invalidateQueries.mock.calls.filter(
        (args: any[]) => args[0]?.queryKey?.[0] === 'analytics',
      ),
    ).toEqual(Array(3).fill([{ queryKey: ['analytics'] }]));
  });

  it('does not swallow a stronger forced retry or a newly authorized same-trip request', async () => {
    const engine = new SyncEngine();
    const push = jest
      .spyOn(engine, 'pushPendingChanges')
      .mockResolvedValue(pushResult);
    const a = deferred<ReturnType<typeof pullResult>>();
    const started = deferred<void>();
    const pull = jest
      .spyOn(engine, 'pullRemoteChanges')
      .mockImplementationOnce(() => {
        started.resolve();
        return a.promise;
      })
      .mockResolvedValueOnce(pullResult(2))
      .mockResolvedValueOnce(pullResult(3));
    const ordinary = engine.sync('A');
    await started.promise;
    const forced = engine.sync('A', true);
    const duplicateForce = engine.sync('A', true);
    notifyTripRevocation();
    const fresh = engine.sync('A');
    a.resolve(pullResult(1));
    await expect(ordinary).resolves.toMatchObject({ pulledCount: 1 });
    await expect(forced).resolves.toMatchObject({ pulledCount: 2 });
    await expect(duplicateForce).resolves.toMatchObject({ pulledCount: 2 });
    await expect(fresh).resolves.toMatchObject({ pulledCount: 3 });
    expect(pull.mock.calls.map(([scope]) => scope)).toEqual(['A', 'A', 'A']);
    expect(push.mock.calls).toEqual([[false], [true], [false]]);
  });

  it('does not dispatch queued work from the old account or attach new account to its promise', async () => {
    const engine = new SyncEngine();
    const push = jest
      .spyOn(engine, 'pushPendingChanges')
      .mockResolvedValue(pushResult);
    const a = deferred<ReturnType<typeof pullResult>>();
    const started = deferred<void>();
    const pull = jest
      .spyOn(engine, 'pullRemoteChanges')
      .mockImplementationOnce(() => {
        started.resolve();
        return a.promise;
      })
      .mockResolvedValueOnce(pullResult(2))
      .mockResolvedValueOnce(pullResult(3));
    const old = engine.sync('A');
    await started.promise;
    const oldQueued = engine.sync('B');
    mockEpoch++;
    const fresh = engine.sync('A');
    await expect(fresh).resolves.toMatchObject({ pulledCount: 2 });
    a.resolve(pullResult(1));
    await expect(old).resolves.toMatchObject({
      errors: ['Sync stopped because the account changed'],
    });
    await expect(oldQueued).resolves.toMatchObject({
      errors: ['Sync stopped because the account changed'],
    });
    await expect(engine.sync('B')).resolves.toMatchObject({ pulledCount: 3 });
    expect(pull.mock.calls.map(([scope]) => scope)).toEqual(['A', 'A', 'B']);
    expect(push.mock.calls).toEqual([[false], [false], [false]]);
  });
});
