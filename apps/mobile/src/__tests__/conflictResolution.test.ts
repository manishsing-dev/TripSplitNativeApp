import { bindSyncAccount } from '../db/sessionEpoch';
import type { LocalSyncQueueItem } from '../db/database.interface';

const mockDb = {
  getConflictSyncQueue: jest.fn<Promise<LocalSyncQueueItem[]>, []>(
    async () => [],
  ),
  updateSyncQueueItem: jest.fn(async () => undefined),
  updateExpense: jest.fn(async () => undefined),
  removeSyncQueueItem: jest.fn(async () => undefined),
};

jest.mock('../db', () => ({
  getLocalDatabase: () => mockDb,
}));

import { SyncQueueManager } from '../sync/syncQueue';

const sampleConflict: LocalSyncQueueItem = {
  id: 'conflict-1',
  clientOperationId: 'op-1',
  entityType: 'expense',
  entityId: 'exp-1',
  operationType: 'UPDATE',
  payloadJson: JSON.stringify({ title: 'Hotel', amount: 1200 }),
  retryCount: 3,
  lastError: 'Server conflict',
  status: 'CONFLICT',
  createdAt: '2026-12-20T10:00:00Z',
};

describe('PROD-04: SyncQueueManager conflict operations', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDb.getConflictSyncQueue.mockResolvedValue([sampleConflict]);
    bindSyncAccount('user-1', true);
  });

  it('returns empty conflicts when signed out and fences stale reads across accounts', async () => {
    const queue = new SyncQueueManager();
    bindSyncAccount(null);
    expect(await queue.getConflicts()).toEqual([]);
    expect(mockDb.getConflictSyncQueue).not.toHaveBeenCalled();

    bindSyncAccount('user-1', true);
    let resolveRead!: (rows: LocalSyncQueueItem[]) => void;
    mockDb.getConflictSyncQueue.mockReturnValueOnce(
      new Promise(resolve => {
        resolveRead = resolve;
      }),
    );
    const read = queue.getConflicts();
    bindSyncAccount('user-2', true);
    resolveRead([sampleConflict]);
    expect(await read).toEqual([]);
  });

  it('does not generically retry a reviewed foreign rate conflict', async () => {
    mockDb.getConflictSyncQueue.mockResolvedValueOnce([
      {
        ...sampleConflict,
        lastError: 'EXPENSE_RATE_REVIEW_REQUIRED: Review current stop',
      },
    ]);
    const queue = new SyncQueueManager();
    expect(await queue.retryConflict(sampleConflict.id)).toBe(false);
    expect(mockDb.updateSyncQueueItem).not.toHaveBeenCalled();
  });

  it('retries only verified CONFLICT items and resets expense syncStatus to PENDING', async () => {
    const queue = new SyncQueueManager();
    const listener = jest.fn();
    queue.subscribe(listener);

    expect(await queue.retryConflict('not-a-conflict')).toBe(false);
    expect(mockDb.updateSyncQueueItem).not.toHaveBeenCalled();

    expect(await queue.retryConflict('conflict-1')).toBe(true);
    expect(mockDb.updateSyncQueueItem).toHaveBeenCalledWith('conflict-1', {
      status: 'PENDING',
      retryCount: 0,
      lastError: '',
    });
    expect(mockDb.updateExpense).toHaveBeenCalledWith('exp-1', {
      syncStatus: 'PENDING',
    });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('discards only verified CONFLICT items and notifies listeners', async () => {
    const queue = new SyncQueueManager();
    const listener = jest.fn();
    queue.subscribe(listener);

    expect(await queue.discardConflict('missing')).toBe(false);
    expect(mockDb.removeSyncQueueItem).not.toHaveBeenCalled();

    expect(await queue.discardConflict('conflict-1')).toBe(true);
    expect(mockDb.removeSyncQueueItem).toHaveBeenCalledWith('conflict-1');
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
