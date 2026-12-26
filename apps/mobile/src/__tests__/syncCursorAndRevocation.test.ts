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
jest.mock('../sync/conflictResolver', () => ({
  ConflictResolver: {
    evaluateExpenseConflict: () => ({ resolution: 'USE_SERVER' }),
  },
}));

import { SyncEngine } from '../sync/syncEngine';
import { notifyTripRevocation, tripRevocationKey } from '../db/tripRevocation';

describe('BE-QA-008, BE-QA-010 & BE-QA-011: Mobile SyncEngine Cursors, Pagination & Revocation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockMetadata.clear();
    mockPost.mockReset();
    mockEpoch = 1;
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
  it('stops at 200 incomplete pages without advancing, but allows an explicit terminal page 200', async () => {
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
    n = 0;
    mockPost.mockClear();
    mockPost.mockImplementation(async () => {
      n++;
      return n === 200
        ? page()
        : page({ hasMore: true, nextCursor: `opaque-${n}` });
    });
    expect((await new SyncEngine().pullRemoteChanges()).errors).toEqual([]);
    expect(mockMetadata.get('last_sync_timestamp')).toBe(snapshot);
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
    await Promise.resolve();
    await Promise.resolve();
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
    const pending2 = new SyncEngine().pullRemoteChanges();
    await Promise.resolve();
    await Promise.resolve();
    notifyTripRevocation();
    finish(page({ trips: [{ _id: 'old-membership' }] }));
    expect((await pending2).errors[0]).toContain('membership changed');
    expect(mockDb.saveTrip).not.toHaveBeenCalled();
    expect(mockDb.setSyncMetadata).not.toHaveBeenCalled();
  });
});
