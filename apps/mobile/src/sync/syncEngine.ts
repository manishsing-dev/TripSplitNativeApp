// src/sync/syncEngine.ts
import apiClient from '../services/api/client';
import { getLocalDatabase } from '../db';
import { syncQueue } from './syncQueue';
import { ConflictResolver } from './conflictResolver';
import { queryClient } from '../providers/QueryProvider';
import { queryKeys } from '../hooks/queryKeys';
import { isHttpNotFoundError } from '../utils/networkErrors';

// Lazy getters to break circular dependencies:
// syncEngine ↔ trip.repository, syncEngine ↔ expense.repository, syncEngine ↔ widgetService
const getWidgetService = () =>
  require('../services/widget/widgetService').widgetService;
const getTripRepository = () =>
  require('../repositories/trip.repository').tripRepository;
const getExpenseRepository = () =>
  require('../repositories/expense.repository').expenseRepository;
const getSettlementsApi = () =>
  require('../services/api/settlements.api').settlementsApi;

export interface SyncResult {
  pushedCount: number;
  pulledCount: number;
  conflictsCount: number;
  errors: string[];
}

export type SyncListener = (
  state: 'IDLE' | 'SYNCING' | 'SYNCED' | 'ERROR',
) => void;

export class SyncEngine {
  private db = getLocalDatabase();
  private isSyncing = false;
  private activeSyncPromise: Promise<SyncResult> | null = null;
  private idleNotifyTimer: ReturnType<typeof setTimeout> | null = null;
  private listeners: Set<SyncListener> = new Set();

  subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(state: 'IDLE' | 'SYNCING' | 'SYNCED' | 'ERROR') {
    this.listeners.forEach(fn => fn(state));
  }

  /**
   * Pushes all pending local operations to the backend with idempotency keys.
   * Orders operations (Trips -> Expenses -> Settlements) and handles ID reconciliation.
   */
  async pushPendingChanges(
    forceRetry: boolean = false,
  ): Promise<{ pushedCount: number; conflicts: number; errors: string[] }> {
    // 0. Recover any operations stuck in SYNCING from a previous crash/interruption
    await this.db.resetStaleSyncingOperations().catch(() => {});

    // 1. Fetch pending/failed operations (forceRetry bypasses backoff delay)
    const rawOps = await syncQueue.getPendingOperations(forceRetry);
    if (rawOps.length === 0) {
      return { pushedCount: 0, conflicts: 0, errors: [] };
    }

    console.log(
      `[SYNC_OPERATION_START] Found ${rawOps.length} pending operations (forceRetry=${forceRetry})`,
    );

    // Dependency ordering: Trips (1), Stops (2), Expenses (3), Settlements (4); then by createdAt ascending (FIFO)
    const entityPriority: Record<string, number> = {
      trip: 1,
      stop: 2,
      expense: 3,
      settlement: 4,
    };
    const pendingOps = [...rawOps].sort((a, b) => {
      const pA = entityPriority[a.entityType] || 99;
      const pB = entityPriority[b.entityType] || 99;
      if (pA !== pB) return pA - pB;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });

    let pushedCount = 0;
    let conflicts = 0;
    const errors: string[] = [];

    // Mark as SYNCING in local DB
    for (const op of pendingOps) {
      await syncQueue.markSyncing(op.id);
    }

    const { tripsApi } = require('../services/api/trips.api');
    const { expensesApi } = require('../services/api/expenses.api');
    const idMap = new Map<string, string>();

    for (const op of pendingOps) {
      const endpoint =
        op.entityType === 'trip'
          ? '/trips'
          : op.entityType === 'stop'
            ? '/trips/:tripId/stops'
            : op.entityType === 'expense'
              ? '/expenses'
              : '/settlements';
      console.log(
        `[SYNC_OPERATION_START] [OPERATION_ID]: ${op.id} [ENTITY]: ${op.entityType} [LOCAL_ID]: ${op.entityId} [PARENT_ID]: ${op.parentId || 'none'} [ENDPOINT]: ${endpoint} [ATTEMPT]: ${op.retryCount + 1}`,
      );

      try {
        let payload: any = {};
        try {
          payload = JSON.parse(op.payloadJson);
        } catch {
          payload = {};
        }

        if (op.entityType === 'trip') {
          if (op.operationType === 'CREATE') {
            // Sanitize payload: strip any client _id or internal minor-unit fields
            const {
              _id,
              id,
              totalBudgetMinor,
              totalSpentMinor,
              ...cleanPayload
            } = payload;
            const res = await tripsApi.create({
              ...cleanPayload,
              clientOperationId: op.clientOperationId,
            });
            const serverTrip = res.data?.trip;
            const serverId = serverTrip?._id;
            const httpStatus = res.status || 201;

            if (serverId) {
              console.log(
                `[HTTP_STATUS]: ${httpStatus} [SERVER_ID]: ${serverId} [RESPONSE_BODY]: ${JSON.stringify(serverTrip).slice(0, 200)}`,
              );
              console.log(
                `[LOCAL_ID → SERVER_ID] trip: ${op.entityId} → ${serverId}`,
              );

              idMap.set(op.entityId, serverId);
              // Confirm server trip (remaps SQLite trips, members, expenses, stops, and sync_queue items)
              await getTripRepository().confirmServerTrip(
                op.entityId,
                serverTrip,
                op.clientOperationId,
              );
              console.log(
                `[CHILD_ID_REMAP] remapped children of ${op.entityId} to ${serverId}`,
              );

              // Update React Query caches
              queryClient.setQueryData(
                queryKeys.trips.detail(serverId),
                serverTrip,
              );
              queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
              queryClient.invalidateQueries({
                queryKey: queryKeys.trips.latest,
              });
              queryClient.invalidateQueries({ queryKey: ['dashboard'] });
              console.log(
                `[CACHE_UPDATE] Invalidated React Query caches for trip ${serverId}`,
              );
            }

            await syncQueue.markSuccess(op.id);
            console.log(
              `[QUEUE_STATUS_UPDATE] [OPERATION_ID]: ${op.id} status: SUCCESS [OPERATION_STATE]: COMPLETED`,
            );
            pushedCount++;
          } else if (op.operationType === 'UPDATE') {
            const canonicalId =
              (await this.db.getCanonicalTripId(op.entityId)) ||
              idMap.get(op.entityId) ||
              op.entityId;
            const { _id, id, ...cleanPayload } = payload;
            const res = await tripsApi.updateTrip(canonicalId, cleanPayload);
            const httpStatus = res.status || 200;
            console.log(
              `[HTTP_STATUS]: ${httpStatus} [SERVER_ID]: ${canonicalId} [RESPONSE_BODY]: ${JSON.stringify(res.data || {}).slice(0, 200)}`,
            );
            await syncQueue.markSuccess(op.id);
            console.log(
              `[QUEUE_STATUS_UPDATE] [OPERATION_ID]: ${op.id} status: SUCCESS [OPERATION_STATE]: COMPLETED`,
            );
            pushedCount++;
          } else if (op.operationType === 'DELETE') {
            const canonicalId =
              (await this.db.getCanonicalTripId(op.entityId)) ||
              idMap.get(op.entityId) ||
              op.entityId;
            try {
              if (payload?.permanent) {
                await tripsApi.deleteTripPermanent(canonicalId);
              } else {
                await tripsApi.archiveTrip(canonicalId);
              }
            } catch (delErr: any) {
              if (!isHttpNotFoundError(delErr)) {
                throw delErr;
              }
            }
            await this.db.deleteTrip(canonicalId).catch(() => {});
            queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
            await syncQueue.markSuccess(op.id);
            console.log(
              `[QUEUE_STATUS_UPDATE] [OPERATION_ID]: ${op.id} status: SUCCESS [OPERATION_STATE]: COMPLETED`,
            );
            pushedCount++;
          }
        } else if (op.entityType === 'stop') {
          let parentTripId = op.parentId || payload.tripId;
          if (parentTripId) {
            const canonicalParent =
              (await this.db.getCanonicalTripId(parentTripId)) ||
              idMap.get(parentTripId);
            if (canonicalParent) {
              parentTripId = canonicalParent;
            }
          }

          if (!parentTripId) {
            throw new Error(`Missing tripId for stop sync operation ${op.id}`);
          }

          if (op.operationType === 'CREATE') {
            const { _id, id, tripId: _tId, ...cleanStop } = payload;
            const res = await tripsApi.addStop(parentTripId, cleanStop);
            const serverStop = res.data?.stop;
            const serverStopId = serverStop?._id || serverStop?.id;
            if (serverStopId) {
              idMap.set(op.entityId, serverStopId);
              await getTripRepository().confirmServerStop(
                op.entityId,
                parentTripId,
                serverStop,
                op.clientOperationId,
              );
              queryClient.invalidateQueries({
                queryKey: queryKeys.trips.detail(parentTripId),
              });
              queryClient.invalidateQueries({
                queryKey: queryKeys.trips.summary(parentTripId),
              });
            }
            await syncQueue.markSuccess(op.id);
            pushedCount++;
          } else if (op.operationType === 'UPDATE') {
            const canonicalStopId =
              idMap.get(op.entityId) ||
              (await getTripRepository().getCanonicalStopId(op.entityId)) ||
              op.entityId;
            if (canonicalStopId.startsWith('stop_')) {
              const err: any = new Error(
                'Stop update waiting for parent stop creation',
              );
              err.statusCode = 409;
              throw err;
            }
            const {
              _id,
              id,
              tripId: _tId,
              stopId: _sId,
              ...cleanStop
            } = payload;
            await tripsApi.updateStop(parentTripId, canonicalStopId, cleanStop);
            queryClient.invalidateQueries({
              queryKey: queryKeys.trips.detail(parentTripId),
            });
            await syncQueue.markSuccess(op.id);
            pushedCount++;
          } else if (op.operationType === 'DELETE') {
            const canonicalStopId =
              idMap.get(op.entityId) ||
              (await getTripRepository().getCanonicalStopId(op.entityId)) ||
              op.entityId;
            if (!canonicalStopId.startsWith('stop_')) {
              try {
                await tripsApi.deleteStop(parentTripId, canonicalStopId);
              } catch (delErr: any) {
                if (!isHttpNotFoundError(delErr)) {
                  throw delErr;
                }
              }
            }
            queryClient.invalidateQueries({
              queryKey: queryKeys.trips.detail(parentTripId),
            });
            await syncQueue.markSuccess(op.id);
            pushedCount++;
          }
        } else if (op.entityType === 'expense') {
          // Reconcile parent trip ID
          let parentTripId = op.parentId || payload.tripId;
          if (parentTripId) {
            const canonicalParent =
              (await this.db.getCanonicalTripId(parentTripId)) ||
              idMap.get(parentTripId);
            if (canonicalParent) {
              parentTripId = canonicalParent;
              payload.tripId = canonicalParent;
            }
          }

          if (op.operationType === 'CREATE') {
            // Sanitize expense payload: strip client _id, format amounts correctly
            const {
              _id,
              id,
              amountMinor,
              amountBaseMinor,
              splits,
              ...cleanExpense
            } = payload;

            // Ensure amountLocal is present and is a clean number
            const amountLocal =
              cleanExpense.amountLocal ??
              (amountMinor != null ? amountMinor / 100 : 0);
            const expenseData = {
              ...cleanExpense,
              tripId: parentTripId,
              amountLocal,
              split:
                cleanExpense.split && typeof cleanExpense.split === 'object'
                  ? cleanExpense.split
                  : {
                      method: 'equal',
                      memberIds:
                        Array.isArray(splits) && splits.length > 0
                          ? splits.map((s: any) => s.userId)
                          : undefined,
                    },
            };

            // Resolve remapped stopId if created offline earlier in this batch or previously confirmed
            if (expenseData.stopId && typeof expenseData.stopId === 'string') {
              const canonicalStopId =
                idMap.get(expenseData.stopId) ||
                (await getTripRepository().getCanonicalStopId(
                  expenseData.stopId,
                ));
              if (canonicalStopId) {
                expenseData.stopId = canonicalStopId;
              }
            }

            // If stopId is still temporary or invalid, omit it so server assigns default stop
            if (
              expenseData.stopId &&
              (typeof expenseData.stopId !== 'string' ||
                expenseData.stopId.startsWith('stop_') ||
                expenseData.stopId.length < 12)
            ) {
              delete expenseData.stopId;
            }

            const res = await expensesApi.create({
              ...expenseData,
              clientOperationId: op.clientOperationId,
            });
            const serverExpense = res.data?.expense;
            const serverId = serverExpense?._id;
            const httpStatus = res.status || 201;

            if (serverId) {
              console.log(
                `[HTTP_STATUS]: ${httpStatus} [SERVER_ID]: ${serverId} [RESPONSE_BODY]: ${JSON.stringify(serverExpense).slice(0, 200)}`,
              );
              console.log(
                `[LOCAL_ID → SERVER_ID] expense: ${op.entityId} → ${serverId}`,
              );

              idMap.set(op.entityId, serverId);
              // Confirm server expense (remaps SQLite expense id, sets SYNCED)
              await getExpenseRepository().confirmServerExpense(
                op.entityId,
                serverExpense,
                op.clientOperationId,
              );

              // Update React Query caches
              queryClient.invalidateQueries({
                queryKey: queryKeys.expenses.all,
              });
              if (parentTripId) {
                queryClient.invalidateQueries({
                  queryKey: queryKeys.expenses.byTrip(parentTripId),
                });
                queryClient.invalidateQueries({
                  queryKey: queryKeys.trips.summary(parentTripId),
                });
                queryClient.invalidateQueries({
                  queryKey: queryKeys.trips.detail(parentTripId),
                });
              }
              queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
              queryClient.invalidateQueries({ queryKey: ['dashboard'] });
              console.log(
                `[CACHE_UPDATE] Invalidated React Query caches for expense ${serverId} (parentTrip: ${parentTripId})`,
              );
            }

            await syncQueue.markSuccess(op.id);
            console.log(
              `[QUEUE_STATUS_UPDATE] [OPERATION_ID]: ${op.id} status: SUCCESS [OPERATION_STATE]: COMPLETED`,
            );
            pushedCount++;
          } else if (op.operationType === 'UPDATE') {
            const canonicalExpenseId = idMap.get(op.entityId) || op.entityId;
            const { _id, id, tripId: _tripId, ...cleanPayload } = payload;
            const res = await expensesApi.updateExpense(
              canonicalExpenseId,
              cleanPayload,
            );
            const serverExpense = res.data?.expense;
            const httpStatus = res.status || 200;
            console.log(
              `[HTTP_STATUS]: ${httpStatus} [SERVER_ID]: ${canonicalExpenseId} [RESPONSE_BODY]: ${JSON.stringify(res.data || {}).slice(0, 200)}`,
            );
            if (serverExpense) {
              await getExpenseRepository().confirmServerExpense(
                canonicalExpenseId,
                serverExpense,
                op.clientOperationId,
              );
              if (parentTripId) {
                queryClient.invalidateQueries({
                  queryKey: queryKeys.expenses.byTrip(parentTripId),
                });
              }
            }
            await syncQueue.markSuccess(op.id);
            console.log(
              `[QUEUE_STATUS_UPDATE] [OPERATION_ID]: ${op.id} status: SUCCESS [OPERATION_STATE]: COMPLETED`,
            );
            pushedCount++;
          } else if (op.operationType === 'DELETE') {
            const canonicalExpenseId = idMap.get(op.entityId) || op.entityId;
            try {
              await expensesApi.archiveExpense(canonicalExpenseId);
            } catch (delErr: any) {
              if (!isHttpNotFoundError(delErr)) {
                throw delErr;
              }
            }
            await syncQueue.markSuccess(op.id);
            console.log(
              `[QUEUE_STATUS_UPDATE] [OPERATION_ID]: ${op.id} status: SUCCESS [OPERATION_STATE]: COMPLETED`,
            );
            pushedCount++;
          }
        } else if (op.entityType === 'settlement') {
          let tripId = op.parentId || payload.tripId || op.entityId;
          if (tripId) {
            const canonicalTrip =
              (await this.db.getCanonicalTripId(tripId)) || idMap.get(tripId);
            if (canonicalTrip) tripId = canonicalTrip;
          }

          const settlementsApi = getSettlementsApi();
          const txId = payload.transactionId || op.entityId;
          const action = String(
            payload.action || op.operationType || 'settle',
          ).toLowerCase();

          if (tripId) {
            if (action === 'confirm' && txId) {
              await settlementsApi.confirmTransaction(
                tripId,
                txId,
                payload.notes,
                payload.claimId,
                op.clientOperationId,
              );
            } else if (action === 'dispute' && txId) {
              await settlementsApi.disputePayment(
                tripId,
                txId,
                op.clientOperationId,
              );
            } else if (action === 'reject' && txId) {
              await settlementsApi.rejectPayment(
                tripId,
                txId,
                payload.reason || 'Rejected offline',
                payload.claimId,
                op.clientOperationId,
              );
            } else if (action === 'settle_all') {
              await settlementsApi.settleAll(tripId);
            } else if (action === 'calculate') {
              await settlementsApi.calculateSettlement(tripId);
            } else if (txId) {
              await settlementsApi.settleSingle(
                tripId,
                txId,
                op.clientOperationId,
              );
            } else {
              await settlementsApi.calculateSettlement(tripId);
            }

            queryClient.invalidateQueries({
              queryKey: queryKeys.settlements.detail(tripId),
            });
            queryClient.invalidateQueries({
              queryKey: queryKeys.settlements.summary(tripId),
            });
            queryClient.invalidateQueries({
              queryKey: queryKeys.trips.summary(tripId),
            });
          }

          await syncQueue.markSuccess(op.id);
          console.log(
            `[QUEUE_STATUS_UPDATE] [OPERATION_ID]: ${op.id} entityType: settlement status: SUCCESS`,
          );
          pushedCount++;
        }
      } catch (opErr: any) {
        const httpStatus = opErr?.statusCode || opErr?.response?.status || 0;
        const errCode =
          opErr?.code || (httpStatus ? `HTTP_${httpStatus}` : 'UNKNOWN_ERROR');
        const errMsg = opErr?.message || 'Operation sync failure';

        console.warn(
          `[HTTP_STATUS]: ${httpStatus} [ERROR_CODE]: ${errCode} [ERROR_MESSAGE]: ${errMsg} [OPERATION_STATE]: FAILED [RETRY_STATE]: ${op.retryCount + 1}`,
        );

        if (
          errCode === 'NETWORK_OFFLINE' ||
          errCode === 'NETWORK_ERROR' ||
          errCode === 'TIMEOUT' ||
          errMsg.toLowerCase().includes('offline') ||
          errMsg.toLowerCase().includes('network error')
        ) {
          // Device went offline mid-sync: revert queue status without consuming retry count
          await this.db.updateSyncQueueItem(op.id, {
            status: 'PENDING',
            lastError: 'Offline, will retry when connected',
          });
          errors.push(errMsg);
          break; // Stop iterating through remaining operations while offline
        }

        // Permanent 4xx client validation / authorization errors should not retry endlessly
        if (
          httpStatus >= 400 &&
          httpStatus < 500 &&
          httpStatus !== 408 &&
          httpStatus !== 429
        ) {
          await syncQueue.markConflict(op.id, errMsg);
          if (op.entityType === 'expense') {
            await this.db
              .updateExpense(op.entityId, { syncStatus: 'CONFLICT' })
              .catch(() => {});
          }
          conflicts++;
          errors.push(errMsg);
          continue;
        }

        // Transient 5xx or 408/429 rate-limit error: mark failed once (+1 retryCount via syncQueue.markFailed)
        await syncQueue.markFailed(op.id, op.retryCount, errMsg);
        errors.push(errMsg);
      }
    }

    return { pushedCount, conflicts, errors };
  }

  /**
   * Pulls all changes from the server modified since last sync.
   */
  async pullRemoteChanges(
    tripId?: string,
  ): Promise<{ pulledCount: number; errors: string[] }> {
    let pulledCount = 0;
    const errors: string[] = [];

    try {
      const lastSync =
        (await this.db.getSyncMetadata('last_sync_timestamp')) ||
        '1970-01-01T00:00:00.000Z';
      let response: any;
      try {
        response = await apiClient.post('/sync/pull', {
          sinceTimestamp: lastSync,
          tripId,
        });
      } catch (pullErr: any) {
        const status = pullErr?.statusCode || pullErr?.response?.status;
        if (status === 404 || status === 501) {
          // Fallback to REST endpoint
          const { tripsApi } = require('../services/api/trips.api');
          const res = await tripsApi.getMyTrips({ limit: 50 });
          if (res.data?.trips) {
            await getTripRepository().reconcileServerTrips(res.data.trips);
            pulledCount += res.data.trips.length;
          }
          return { pulledCount, errors };
        }
        throw pullErr;
      }

      const { serverTimestamp, trips, expenses, settlements } =
        response.data || {};

      // Reconcile Trips
      if (trips && Array.isArray(trips)) {
        for (const t of trips) {
          await this.db.saveTrip({
            id: t._id,
            title: t.title,
            description: t.description,
            coverImage: t.coverImage,
            startDate: t.startDate,
            endDate: t.endDate,
            status: t.status,
            baseCurrency: t.baseCurrency,
            totalBudgetMinor: Math.round((t.totalBudget || 0) * 100),
            totalSpentMinor: Math.round((t.totalSpentBase || 0) * 100),
            syncStatus: 'SYNCED',
            updatedAt: t.updatedAt || new Date().toISOString(),
            rawJson: JSON.stringify(t),
          });
          pulledCount++;
        }
      }

      // Reconcile Expenses
      if (expenses && Array.isArray(expenses)) {
        for (const e of expenses) {
          const local = await this.db.getExpenseById(e._id);
          const evalResult = ConflictResolver.evaluateExpenseConflict(local, e);

          if (evalResult.resolution === 'FLAG_CONFLICT') {
            await this.db.updateExpense(local!.id, { syncStatus: 'CONFLICT' });
          } else {
            await this.db.saveExpense({
              id: e._id,
              clientOperationId: e.clientOperationId || `srv_${e._id}`,
              tripId: e.tripId,
              stopId: e.stopId,
              title: e.title,
              category: e.category,
              amountMinor: Math.round((e.amountLocal || 0) * 100),
              currency: e.localCurrency || 'INR',
              amountBaseMinor: Math.round((e.amountBase || 0) * 100),
              baseCurrency: e.baseCurrency || 'INR',
              exchangeRateUsed: e.exchangeRateUsed || 1,
              paidBy: e.paidBy,
              paidByName: e.paidByName || '',
              splitMethod: e.splitMethod || 'equal',
              date: e.date,
              notes: e.notes || '',
              latitude: e.location?.latitude ?? null,
              longitude: e.location?.longitude ?? null,
              locationJson: e.location ? JSON.stringify(e.location) : undefined,
              tagsJson: e.tags ? JSON.stringify(e.tags) : undefined,
              isSettled: Boolean(e.isSettled),
              isArchived: Boolean(e.isArchived),
              syncStatus: 'SYNCED',
              createdAt: e.createdAt,
              updatedAt: e.updatedAt || new Date().toISOString(),
              rawJson: JSON.stringify(e),
            });
            pulledCount++;
          }
        }
      }

      // Reconcile Settlements
      if (settlements && Array.isArray(settlements)) {
        for (const s of settlements) {
          await this.db.saveSettlement({
            tripId: s.tripId,
            netBalancesJson: JSON.stringify(s.netBalances || {}),
            transactionsJson: JSON.stringify(s.transactions || []),
            isFullySettled: Boolean(s.isFullySettled),
            updatedAt: s.updatedAt || new Date().toISOString(),
          });
        }
      }

      if (serverTimestamp) {
        await this.db.setSyncMetadata('last_sync_timestamp', serverTimestamp);
      }
    } catch (err: any) {
      errors.push(err?.message || 'Pull sync failure');
    }

    return { pulledCount, errors };
  }

  /**
   * Full bidirectional synchronization (Push pending changes -> Pull new changes).
   */
  async sync(
    tripId?: string,
    forceRetry: boolean = false,
  ): Promise<SyncResult> {
    if (this.isSyncing && this.activeSyncPromise) {
      // Coalesce concurrent sync triggers rather than corrupting in-flight mutual exclusion
      return this.activeSyncPromise;
    }

    if (this.idleNotifyTimer) {
      clearTimeout(this.idleNotifyTimer);
      this.idleNotifyTimer = null;
    }

    this.isSyncing = true;
    this.notify('SYNCING');

    const run = async (): Promise<SyncResult> => {
      const result: SyncResult = {
        pushedCount: 0,
        pulledCount: 0,
        conflictsCount: 0,
        errors: [],
      };

      try {
        const pushRes = await this.pushPendingChanges(forceRetry);
        result.pushedCount = pushRes.pushedCount;
        result.conflictsCount = pushRes.conflicts;
        result.errors.push(...pushRes.errors);

        const pullRes = await this.pullRemoteChanges(tripId);
        result.pulledCount = pullRes.pulledCount;
        result.errors.push(...pullRes.errors);

        // Refresh Android home-screen widgets with fresh local data
        await getWidgetService()
          .updateAllWidgets()
          .catch(() => {});

        // Invalidate relevant React Query caches
        queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
        queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        if (tripId) {
          queryClient.invalidateQueries({
            queryKey: queryKeys.trips.detail(tripId),
          });
          queryClient.invalidateQueries({
            queryKey: queryKeys.expenses.byTrip(tripId),
          });
        }

        this.notify(result.errors.length > 0 ? 'ERROR' : 'SYNCED');
      } catch (err: any) {
        result.errors.push(err?.message || 'Sync error');
        this.notify('ERROR');
      } finally {
        this.isSyncing = false;
        this.activeSyncPromise = null;
        this.idleNotifyTimer = setTimeout(() => {
          this.idleNotifyTimer = null;
          if (!this.isSyncing) {
            this.notify('IDLE');
          }
        }, 4000);
      }

      return result;
    };

    this.activeSyncPromise = run();
    return this.activeSyncPromise;
  }
}

export const syncEngine = new SyncEngine();
