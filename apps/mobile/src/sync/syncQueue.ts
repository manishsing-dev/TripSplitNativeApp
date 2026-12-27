import { requiresExpenseRateReview } from '../utils/expenseFxReview';
import { getSessionEpoch, hasSyncAccount } from '../db/sessionEpoch';
// src/sync/syncQueue.ts
import {
  getLocalDatabase,
  LocalSyncQueueItem,
  SyncEntityType,
  SyncOperationType,
} from '../db';

export class SyncQueueManager {
  private db = getLocalDatabase();
  private listeners = new Set<() => void>();

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async overview() {
    const [groups, lastPull] = await Promise.all([
      this.db.getQueueGroups(),
      this.db.getSyncMetadata('last_sync_timestamp'),
    ]);
    return { groups, lastPull };
  }

  /**
   * Calculates exponential backoff delay in milliseconds.
   */
  static getBackoffDelayMs(retryCount: number): number {
    return Math.min(1000 * Math.pow(2, retryCount), 30000);
  }

  async enqueue(
    clientOperationId: string,
    entityType: SyncEntityType,
    entityId: string,
    operationType: SyncOperationType,
    payload: any,
    parentId?: string,
  ): Promise<LocalSyncQueueItem> {
    if (!hasSyncAccount()) throw new Error('No active sync account');
    const saved = await this.db.enqueueSync({
      clientOperationId,
      entityType,
      entityId,
      parentId,
      operationType,
      payloadJson: JSON.stringify(payload),
    });
    this.listeners.forEach(listener => listener());
    return saved;
  }

  async getPendingOperations(
    forceRetry: boolean = false,
  ): Promise<LocalSyncQueueItem[]> {
    if (!hasSyncAccount()) return [];
    const epoch = getSessionEpoch();
    const items = await this.db.getPendingSyncQueue(forceRetry);
    if (epoch !== getSessionEpoch() || !hasSyncAccount()) return [];
    const now = Date.now();
    const MAX_AUTO_RETRIES = 5;

    return items.filter(item => {
      if (item.status === 'CONFLICT') return false;
      if (forceRetry) return true;
      if (item.retryCount >= MAX_AUTO_RETRIES) return false;
      if (!item.lastAttemptAt) return true;
      const lastAttempt = new Date(item.lastAttemptAt).getTime();
      const delay = SyncQueueManager.getBackoffDelayMs(item.retryCount);
      return now - lastAttempt >= delay;
    });
  }

  async getConflicts(): Promise<LocalSyncQueueItem[]> {
    if (!hasSyncAccount()) return [];
    const epoch = getSessionEpoch();
    const items = await this.db.getConflictSyncQueue();
    if (epoch !== getSessionEpoch() || !hasSyncAccount()) return [];
    return items.filter(item => item.status === 'CONFLICT');
  }

  async retryConflict(id: string): Promise<boolean> {
    if (!hasSyncAccount()) return false;
    const epoch = getSessionEpoch();
    const items = await this.db.getConflictSyncQueue();
    if (epoch !== getSessionEpoch() || !hasSyncAccount()) return false;
    const item = items.find(
      entry => entry.id === id && entry.status === 'CONFLICT',
    );
    if (!item || requiresExpenseRateReview(item)) return false;
    await this.db.updateSyncQueueItem(id, {
      status: 'PENDING',
      retryCount: 0,
      lastError: '',
    });
    if (epoch !== getSessionEpoch() || !hasSyncAccount()) return false;
    if (item.entityType === 'expense') {
      await this.db
        .updateExpense(item.entityId, { syncStatus: 'PENDING' })
        .catch(() => {});
    }
    this.listeners.forEach(listener => listener());
    return true;
  }

  async discardConflict(id: string): Promise<boolean> {
    if (!hasSyncAccount()) return false;
    const epoch = getSessionEpoch();
    const items = await this.db.getConflictSyncQueue();
    if (epoch !== getSessionEpoch() || !hasSyncAccount()) return false;
    const item = items.find(
      entry => entry.id === id && entry.status === 'CONFLICT',
    );
    if (!item) return false;
    await this.db.removeSyncQueueItem(id);
    if (epoch !== getSessionEpoch() || !hasSyncAccount()) return false;
    this.listeners.forEach(listener => listener());
    return true;
  }

  async resetStaleSyncing(): Promise<void> {
    if (!hasSyncAccount()) return;
    await this.db.resetStaleSyncingOperations();
  }

  async markSyncing(id: string): Promise<void> {
    if (!hasSyncAccount()) return;
    await this.db.updateSyncQueueItem(id, {
      status: 'SYNCING',
      lastAttemptAt: new Date().toISOString(),
    });
  }

  async markFailed(
    id: string,
    currentRetryCount: number,
    error: string,
  ): Promise<void> {
    if (!hasSyncAccount()) return;
    await this.db.updateSyncQueueItem(id, {
      status: 'FAILED',
      retryCount: currentRetryCount + 1,
      lastError: error,
      lastAttemptAt: new Date().toISOString(),
    });
  }

  async markConflict(id: string, error: string): Promise<void> {
    if (!hasSyncAccount()) return;
    await this.db.updateSyncQueueItem(id, {
      status: 'CONFLICT',
      lastError: error,
    });
  }

  async markSuccess(id: string): Promise<void> {
    if (!hasSyncAccount()) return;
    await this.db.removeSyncQueueItem(id);
  }
}

export const syncQueue = new SyncQueueManager();
