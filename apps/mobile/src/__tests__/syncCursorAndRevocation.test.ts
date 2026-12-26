const mockPost = jest.fn();
let mockEpoch = 1;

jest.mock('../db/sessionEpoch', () => ({
  getSessionEpoch: () => mockEpoch,
  hasSyncAccount: () => true,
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
  saveTrip: jest.fn(async () => {}),
  deleteTrip: jest.fn(async () => {}),
  getExpenses: jest.fn(async () => [] as any[]),
  getExpenseById: jest.fn(async () => null),
  saveExpense: jest.fn(async () => {}),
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

import { SyncEngine } from '../sync/syncEngine';
import {
  syncPullContinuationKey,
  readSyncPullContinuation,
} from '../db/syncPullContinuation';
import { notifyTripRevocation, tripRevocationKey } from '../db/tripRevocation';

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
          {
            _id: 'trip_A',
            title: 'Trip A',
            status: 'active',
            baseCurrency: 'INR',
          },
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
          {
            _id: 'trip_B',
            title: 'Trip B Modified',
            status: 'active',
            baseCurrency: 'INR',
          },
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
            {
              _id: 'exp_1',
              tripId: 't1',
              title: 'P1',
              category: 'food',
              amountLocal: 10,
              amountBase: 10,
              date: '2026-12-17',
              createdAt: '2026-12-17',
            },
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
    expect(pull.mock.calls).toEqual([['A']]);
    a.resolve(pullResult(1));
    await expect(scoped).resolves.toMatchObject({ pulledCount: 1 });
    await expect(duplicate).resolves.toMatchObject({ pulledCount: 1 });
    await expect(global).resolves.toMatchObject({ pulledCount: 2 });
    await expect(b).resolves.toMatchObject({ pulledCount: 3 });
    expect(pull.mock.calls).toEqual([['A'], [undefined], ['B']]);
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
    expect(pull.mock.calls).toEqual([['A'], ['A'], ['A']]);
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
    expect(pull.mock.calls).toEqual([['A'], ['A'], ['B']]);
    expect(push.mock.calls).toEqual([[false], [false], [false]]);
  });
});
