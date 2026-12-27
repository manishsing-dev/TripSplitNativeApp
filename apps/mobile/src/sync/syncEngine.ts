import { stripOfflineSettlementLinks } from '../utils/offlineSettlementPrivacy';
import { toMajorUnits, toMinorUnits } from '../utils/money/money';
import { getSessionEpoch, hasSyncAccount } from '../db/sessionEpoch';
// src/sync/syncEngine.ts
import apiClient, { clearApiResponseCache } from '../services/api/client';
import {
  getTripRevocationRevision,
  notifyTripRevocation,
  tripRevocationKey,
  withTripAccessLock,
} from '../db/tripRevocation';
import { getLocalDatabase } from '../db';
import {
  syncPullContinuationKey,
  validSyncCursor,
  validSyncTimestamp,
  readSyncPullContinuation,
  withSyncContinuationLock,
  clearTripSyncContinuations,
  MAX_SYNC_CURSOR_HISTORY,
  type SyncPullContinuation,
} from '../db/syncPullContinuation';
import { syncQueue } from './syncQueue';
import { ConflictResolver } from './conflictResolver';
import { queryClient } from '../providers/QueryProvider';
import { queryKeys } from '../hooks/queryKeys';
import { closeKnownNotificationClaim } from '../utils/notificationClaims';
import { isHttpNotFoundError } from '../utils/networkErrors';
import {
  validatedExpenseFx,
  expenseStopReview,
  expenseCurrencyExponent,
  expenseRateReviewError,
  expenseRateReviewCode,
  reviewedExpenseAcknowledged,
  isExpenseRateReviewError,
  isExpenseServerStopId,
} from '../utils/expenseFxReview';

// Lazy getters to break circular dependencies:
// syncEngine ↔ trip.repository, syncEngine ↔ expense.repository, syncEngine ↔ widgetService
const getWidgetService = () =>
  require('../services/widget/widgetService').widgetService;
const getTripRepository = () =>
  require('../repositories/trip.repository').tripRepository;
const getExpenseRepository = () =>
  require('../repositories/expense.repository').expenseRepository;

// Keep each traversal slice bounded even when a legitimate large history
// needs several slices. The action deadline is a soft limit checked at a
// fully applied and durably recorded page; an in-flight network call may run
// through it, but no additional page starts after the checkpoint boundary.
const SYNC_PULL_PAGE_SIZE = 100;
const SYNC_PULL_SLICE_PAGES = 200;
export const SYNC_PULL_ACTION_MAX_SLICES = 4;
export const SYNC_PULL_ACTION_BUDGET_MS = 120_000;

type PullSliceResult = {
  pulledCount: number;
  errors: string[];
  // Internal evidence of the exact durable continuation, never a terminal
  // watermark or a claim that this action finished.
  resume?: { reason: 'page_limit' | 'time_budget'; progression: string };
};
type PullSliceOptions = {
  deadlineAt?: number;
  expectedContinuation?: string;
};

export interface SyncResult {
  pushedCount: number;
  pulledCount: number;
  conflictsCount: number;
  errors: string[];
}

export type SyncListener = (
  state: 'IDLE' | 'SYNCING' | 'SYNCED' | 'ERROR',
) => void;

function assertSession(epoch: number) {
  if (epoch !== getSessionEpoch() || !hasSyncAccount()) {
    throw new Error('Sync stopped because the account changed');
  }
}

export class SyncEngine {
  private syncEpoch = -1;
  private db = getLocalDatabase();
  private isSyncing = false;
  private syncTail: Promise<SyncResult> | null = null;
  private pendingSyncs = new Map<string, Promise<SyncResult>>();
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
    if (!hasSyncAccount()) return { pushedCount: 0, conflicts: 0, errors: [] };
    const epoch = getSessionEpoch();
    // 0. Recover any operations stuck in SYNCING from a previous crash/interruption
    await this.db.resetStaleSyncingOperations().catch(() => {});
    assertSession(epoch);

    // 1. Fetch pending/failed operations (forceRetry bypasses backoff delay)
    const rawOps = await syncQueue.getPendingOperations(forceRetry);
    assertSession(epoch);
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

    const { tripsApi } = require('../services/api/trips.api');
    const { expensesApi } = require('../services/api/expenses.api');
    const idMap = new Map<string, string>();

    for (const op of pendingOps) {
      // A disconnect must leave unattempted operations pending.
      await syncQueue.markSyncing(op.id);
      assertSession(epoch);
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
        const payload = JSON.parse(op.payloadJson);
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
          throw new Error('Invalid queued mutation payload');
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
            const { _queuedTemplate, ...tripData } = cleanPayload;
            const body = {
              ...tripData,
              clientOperationId: op.clientOperationId,
            };
            const res = _queuedTemplate
              ? await tripsApi.createFromTemplate(_queuedTemplate, body)
              : await tripsApi.create(body);
            assertSession(epoch);
            const serverTrip = res.data?.trip;
            if (!serverTrip?._id && !serverTrip?.id)
              throw new Error('Trip creation missing server ID');
            const serverId = serverTrip._id || serverTrip.id;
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
              assertSession(epoch);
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
            assertSession(epoch);
            console.log(
              `[QUEUE_STATUS_UPDATE] [OPERATION_ID]: ${op.id} status: SUCCESS [OPERATION_STATE]: COMPLETED`,
            );
            pushedCount++;
          } else if (op.operationType === 'UPDATE') {
            const canonicalId =
              (await this.db.getCanonicalTripId(op.entityId)) ||
              idMap.get(op.entityId) ||
              op.entityId;
            assertSession(epoch);
            const { _id, id, ...cleanPayload } = payload;
            const res = await tripsApi.updateTrip(
              canonicalId,
              cleanPayload,
              op.clientOperationId,
            );
            assertSession(epoch);
            const httpStatus = res.status || 200;
            console.log(
              `[HTTP_STATUS]: ${httpStatus} [SERVER_ID]: ${canonicalId} [RESPONSE_BODY]: ${JSON.stringify(res.data || {}).slice(0, 200)}`,
            );
            await syncQueue.markSuccess(op.id);
            assertSession(epoch);
            console.log(
              `[QUEUE_STATUS_UPDATE] [OPERATION_ID]: ${op.id} status: SUCCESS [OPERATION_STATE]: COMPLETED`,
            );
            pushedCount++;
          } else if (op.operationType === 'DELETE') {
            const canonicalId =
              (await this.db.getCanonicalTripId(op.entityId)) ||
              idMap.get(op.entityId) ||
              op.entityId;
            assertSession(epoch);
            try {
              if (payload?.permanent) {
                await tripsApi.deleteTripPermanent(
                  canonicalId,
                  op.clientOperationId,
                );
                assertSession(epoch);
              } else {
                await tripsApi.archiveTrip(canonicalId, op.clientOperationId);
                assertSession(epoch);
              }
            } catch (delErr: any) {
              assertSession(epoch);
              if (!isHttpNotFoundError(delErr)) {
                throw delErr;
              }
            }
            await this.db.deleteTrip(canonicalId).catch(() => {});
            assertSession(epoch);
            queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
            await syncQueue.markSuccess(op.id);
            assertSession(epoch);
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
            assertSession(epoch);
            if (canonicalParent) {
              parentTripId = canonicalParent;
            }
          }

          if (!parentTripId) {
            throw new Error(`Missing tripId for stop sync operation ${op.id}`);
          }

          if (op.operationType === 'CREATE') {
            const { _id, id, tripId: _tId, ...cleanStop } = payload;
            const res = await tripsApi.addStop(
              parentTripId,
              cleanStop,
              op.clientOperationId,
            );
            assertSession(epoch);
            const serverStop = res.data?.stop;
            const serverStopId = serverStop?._id || serverStop?.id;
            if (!serverStopId)
              throw new Error('Stop creation missing server ID');
            if (serverStopId) {
              idMap.set(op.entityId, serverStopId);
              await getTripRepository().confirmServerStop(
                op.entityId,
                parentTripId,
                serverStop,
                op.clientOperationId,
              );
              assertSession(epoch);
              queryClient.invalidateQueries({
                queryKey: queryKeys.trips.detail(parentTripId),
              });
              queryClient.invalidateQueries({
                queryKey: queryKeys.trips.summary(parentTripId),
              });
            }
            await syncQueue.markSuccess(op.id);
            assertSession(epoch);
            pushedCount++;
          } else if (op.operationType === 'UPDATE') {
            const canonicalStopId =
              idMap.get(op.entityId) ||
              (await getTripRepository().getCanonicalStopId(op.entityId)) ||
              op.entityId;
            assertSession(epoch);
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
            await tripsApi.updateStop(
              parentTripId,
              canonicalStopId,
              cleanStop,
              op.clientOperationId,
            );
            assertSession(epoch);
            queryClient.invalidateQueries({
              queryKey: queryKeys.trips.detail(parentTripId),
            });
            await syncQueue.markSuccess(op.id);
            assertSession(epoch);
            pushedCount++;
          } else if (op.operationType === 'DELETE') {
            const canonicalStopId =
              idMap.get(op.entityId) ||
              (await getTripRepository().getCanonicalStopId(op.entityId)) ||
              op.entityId;
            assertSession(epoch);
            if (!canonicalStopId.startsWith('stop_')) {
              try {
                await tripsApi.deleteStop(
                  parentTripId,
                  canonicalStopId,
                  op.clientOperationId,
                );
                assertSession(epoch);
              } catch (delErr: any) {
                assertSession(epoch);
                if (!isHttpNotFoundError(delErr)) {
                  throw delErr;
                }
              }
            }
            queryClient.invalidateQueries({
              queryKey: queryKeys.trips.detail(parentTripId),
            });
            await syncQueue.markSuccess(op.id);
            assertSession(epoch);
            pushedCount++;
          }
        } else if (op.entityType === 'expense') {
          // Reconcile parent trip ID
          let parentTripId = op.parentId || payload.tripId;
          if (parentTripId) {
            const canonicalParent =
              (await this.db.getCanonicalTripId(parentTripId)) ||
              idMap.get(parentTripId);
            assertSession(epoch);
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
              (amountMinor != null
                ? toMajorUnits(
                    amountMinor,
                    cleanExpense.localCurrency ||
                      cleanExpense.currency ||
                      cleanExpense.baseCurrency,
                  )
                : 0);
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
            if (
              expenseData.stopId &&
              typeof expenseData.stopId === 'string' &&
              !isExpenseServerStopId(expenseData.stopId)
            ) {
              const canonicalStopId =
                idMap.get(expenseData.stopId) ||
                (await getTripRepository().getCanonicalStopId(
                  expenseData.stopId,
                ));
              assertSession(epoch);
              if (canonicalStopId) {
                expenseData.stopId = canonicalStopId;
              }
            }

            // A missing/temporary stop must never be dropped to let the
            // server select a different default currency.
            if (!isExpenseServerStopId(expenseData.stopId))
              throw expenseRateReviewError();

            const reviewed = validatedExpenseFx(payload.expectedStopRate);
            if (payload.expectedStopRate !== undefined) {
              if (!reviewed || payload.currency !== reviewed.localCurrency)
                throw expenseRateReviewError();
            } else {
              // Never synthesize a proof or change the fingerprint of an
              // old uncertain request. Only a verified actual same-currency
              // original and freshly authorized server stop may replay.
              const original = await this.db.getExpenseById(op.entityId);
              assertSession(epoch);
              const exponent = expenseCurrencyExponent(original?.currency);
              if (
                !original ||
                exponent === null ||
                original.tripId !== parentTripId ||
                original.stopId !== expenseData.stopId ||
                original.currency !== original.baseCurrency ||
                original.exchangeRateUsed !== 1 ||
                (payload.currency !== undefined &&
                  payload.currency !== original.currency) ||
                (payload.baseCurrency !== undefined &&
                  payload.baseCurrency !== original.baseCurrency) ||
                (payload.exchangeRateUsed !== undefined &&
                  payload.exchangeRateUsed !== 1) ||
                amountLocal !== original.amountMinor / 10 ** exponent
              )
                throw expenseRateReviewError();
              const fetched = await tripsApi.getTrip(parentTripId);
              assertSession(epoch);
              const trip = fetched.data?.trip;
              const currentStop = trip?.stops?.find(
                (stop: any) => (stop._id || stop.id) === expenseData.stopId,
              );
              const current = expenseStopReview(
                trip?.baseCurrency,
                currentStop,
              );
              if (
                fetched.success !== true ||
                !current ||
                current.localCurrency !== original.currency ||
                current.baseCurrency !== original.baseCurrency ||
                current.exchangeRate !== 1
              )
                throw expenseRateReviewError();
            }

            const { _queuedDirect, ...original } = payload;
            const body = _queuedDirect ? original : expenseData;
            if (_queuedDirect && original.stopId !== expenseData.stopId) {
              body.stopId = expenseData.stopId;
            }
            const res = await expensesApi.create({
              ...body,
              clientOperationId: op.clientOperationId,
            });
            assertSession(epoch);
            const serverExpense = res.data?.expense;
            if (
              reviewed &&
              (res.success !== true ||
                !reviewedExpenseAcknowledged(
                  serverExpense,
                  reviewed,
                  amountLocal,
                ))
            )
              throw Object.assign(
                new Error(
                  'Reviewed expense acknowledgement not verified; retain original receipt',
                ),
                {
                  statusCode: 502,
                  code: 'EXPENSE_ACK_UNVERIFIED',
                },
              );
            if (!serverExpense?._id && !serverExpense?.id)
              throw new Error('Expense creation missing server ID');
            const serverId = serverExpense._id || serverExpense.id;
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
              assertSession(epoch);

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
            assertSession(epoch);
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
              op.clientOperationId,
            );
            assertSession(epoch);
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
              assertSession(epoch);
              if (parentTripId) {
                queryClient.invalidateQueries({
                  queryKey: queryKeys.expenses.byTrip(parentTripId),
                });
              }
            }
            await syncQueue.markSuccess(op.id);
            assertSession(epoch);
            console.log(
              `[QUEUE_STATUS_UPDATE] [OPERATION_ID]: ${op.id} status: SUCCESS [OPERATION_STATE]: COMPLETED`,
            );
            pushedCount++;
          } else if (op.operationType === 'DELETE') {
            const canonicalExpenseId = idMap.get(op.entityId) || op.entityId;
            try {
              await expensesApi.archiveExpense(
                canonicalExpenseId,
                op.clientOperationId,
              );
              assertSession(epoch);
            } catch (delErr: any) {
              assertSession(epoch);
              if (!isHttpNotFoundError(delErr)) {
                throw delErr;
              }
            }
            await syncQueue.markSuccess(op.id);
            assertSession(epoch);
            console.log(
              `[QUEUE_STATUS_UPDATE] [OPERATION_ID]: ${op.id} status: SUCCESS [OPERATION_STATE]: COMPLETED`,
            );
            pushedCount++;
          }
        } else if (op.entityType === 'settlement') {
          const parent = op.parentId || payload.tripId;
          if (!parent)
            throw Object.assign(
              new Error('Queued settlement requires a trip'),
              { statusCode: 422 },
            );
          const tripId =
            (await this.db.getCanonicalTripId(parent)) ||
            idMap.get(parent) ||
            parent;
          assertSession(epoch);
          const {
            replaySettlement,
          } = require('../services/api/settlements.api');
          const transactionId = payload.transactionId || op.entityId;
          const settlementResponse = await replaySettlement(
            tripId,
            transactionId,
            op.clientOperationId,
            payload,
            op.operationType,
          );
          assertSession(epoch);
          if (settlementResponse?.success !== true)
            throw Object.assign(
              new Error(
                'Settlement acknowledgement unavailable; retry the same operation',
              ),
              { statusCode: 502 },
            );
          const action = String(
            payload.action || (op.operationType === 'DELETE' ? 'revert' : ''),
          ).toLowerCase();
          if (
            action === 'revert' &&
            typeof payload.claimId === 'string' &&
            settlementResponse.data?.closedClaimId === payload.claimId
          ) {
            await closeKnownNotificationClaim(
              queryClient,
              {
                tripId,
                transactionId,
                claimId: payload.claimId,
              },
              'withdrawn',
              epoch,
            );
            assertSession(epoch);
          }
          await syncQueue.markSuccess(op.id);
          assertSession(epoch);
          pushedCount++;
          queryClient.invalidateQueries({
            queryKey: queryKeys.settlements.detail(tripId),
          });
          queryClient.invalidateQueries({
            queryKey: queryKeys.settlements.summary(tripId),
          });
          queryClient.invalidateQueries({
            queryKey: queryKeys.trips.summary(tripId),
          });
          queryClient.invalidateQueries({ queryKey: ['dashboard'] });
          queryClient.invalidateQueries({ queryKey: ['notifications'] });
          queryClient.invalidateQueries({ queryKey: ['balances'] });
        }
      } catch (opErr: any) {
        assertSession(epoch);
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
          assertSession(epoch);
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
          await syncQueue.markConflict(
            op.id,
            isExpenseRateReviewError(opErr)
              ? expenseRateReviewCode + ': ' + errMsg
              : errMsg,
          );
          assertSession(epoch);
          if (op.entityType === 'expense') {
            await this.db
              .updateExpense(op.entityId, { syncStatus: 'CONFLICT' })
              .catch(() => {});
            assertSession(epoch);
          }
          conflicts++;
          errors.push(errMsg);
          continue;
        }

        // Transient 5xx or 408/429 rate-limit error: mark failed once (+1 retryCount via syncQueue.markFailed)
        await syncQueue.markFailed(op.id, op.retryCount, errMsg);
        assertSession(epoch);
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
    options: PullSliceOptions = {},
  ): Promise<PullSliceResult> {
    if (!hasSyncAccount()) return { pulledCount: 0, errors: [] };
    const epoch = getSessionEpoch();
    let membershipRevision = getTripRevocationRevision();
    const assertPullSession = () => {
      assertSession(epoch);
      if (membershipRevision !== getTripRevocationRevision())
        throw new Error('Trip membership changed during pull; retry sync');
    };
    const validId = (id: unknown): id is string =>
      typeof id === 'string' && id.length > 0 && id.trim() === id;
    let pulledCount = 0;
    const errors: string[] = [];

    const cursorKey = tripId
      ? `last_sync_timestamp_trip_${tripId}`
      : 'last_sync_timestamp';
    const progressKey = syncPullContinuationKey(tripId);
    let expectedProgress: string | null = null;
    let initialWatermark: string | null = null;
    let sinceTimestamp = '1970-01-01T00:00:00.000Z';
    let nextCursor: string | undefined;
    let snapshotTimestamp: string | undefined;
    let invalidateProgress = false;
    let pageCount = 0;
    const seenCursors = new Set<string>();
    const revokedThisPull = new Set<string>();
    const sameProgress = async () => {
      const [watermark, progress] = await Promise.all([
        this.db.getSyncMetadata(cursorKey),
        this.db.getSyncMetadata(progressKey),
      ]);
      assertPullSession();
      if (
        (watermark || null) !== initialWatermark ||
        (progress || null) !== expectedProgress
      )
        throw new Error(
          'Sync progress changed; retry from the current account checkpoint',
        );
    };

    try {
      await withSyncContinuationLock(epoch, async () => {
        assertPullSession();
        const stored = await this.db.getSyncMetadata(cursorKey);
        assertPullSession();
        initialWatermark = stored || null;
        if (validSyncTimestamp(stored)) sinceTimestamp = stored;
        // Never borrow the global checkpoint for a scoped history.
        const raw = await this.db.getSyncMetadata(progressKey);
        assertPullSession();
        expectedProgress = raw || null;
        if (
          options.expectedContinuation !== undefined &&
          expectedProgress !== options.expectedContinuation
        )
          throw new Error(
            'Sync continuation changed; resume from the current account checkpoint on a later sync',
          );
        const progress = readSyncPullContinuation(
          expectedProgress,
          tripId,
          sinceTimestamp,
        );
        if (progress) {
          nextCursor = progress.nextCursor;
          snapshotTimestamp = progress.fixedUpper;
          progress.seenCursors.forEach(token => seenCursors.add(token));
        } else if (options.expectedContinuation !== undefined) {
          throw new Error(
            'Persisted sync continuation is no longer valid; retry sync later',
          );
        } else if (expectedProgress) {
          // A crash after terminal checkpoint but before progress cleanup, or a
          // malformed local value, must replay from the unchanged terminal lower.
          await this.db.setSyncMetadata(progressKey, '');
          assertPullSession();
          expectedProgress = null;
        }
      });

      do {
        pageCount++;
        const response: any = await apiClient.post('/sync/pull', {
          sinceTimestamp,
          tripId,
          limit: SYNC_PULL_PAGE_SIZE,
          ...(nextCursor ? { cursor: nextCursor } : {}),
        });
        assertPullSession();

        const data = response?.data;
        if (response?.success !== true || !data || typeof data !== 'object') {
          invalidateProgress = true;
          throw new Error('Invalid sync pull response');
        }
        const {
          serverTimestamp,
          trips,
          expenses,
          settlements,
          revokedTripIds,
          nextCursor: responseNextCursor,
          hasMore,
        } = data;

        // Reject the entire malformed page before applying rows. The original
        // watermark remains resumable even if earlier valid pages were applied.
        if (
          !validSyncTimestamp(serverTimestamp) ||
          serverTimestamp < sinceTimestamp ||
          (snapshotTimestamp && serverTimestamp !== snapshotTimestamp) ||
          typeof hasMore !== 'boolean' ||
          (hasMore
            ? !validSyncCursor(responseNextCursor) ||
              seenCursors.has(responseNextCursor) ||
              seenCursors.size >= MAX_SYNC_CURSOR_HISTORY
            : responseNextCursor !== null) ||
          !Array.isArray(trips) ||
          !Array.isArray(expenses) ||
          !Array.isArray(settlements) ||
          !Array.isArray(revokedTripIds) ||
          trips.length +
            expenses.length +
            settlements.length +
            revokedTripIds.length >
            SYNC_PULL_PAGE_SIZE ||
          trips.some(t => {
            const id = t?._id || t?.id;
            return !validId(id) || (!!tripId && id !== tripId);
          }) ||
          expenses.some(e => {
            return (
              !validId(e?._id || e?.id) ||
              !validId(e?.tripId) ||
              (!!tripId && e.tripId !== tripId)
            );
          }) ||
          settlements.some(
            row => !validId(row?.tripId) || (!!tripId && row.tripId !== tripId),
          ) ||
          revokedTripIds.some(id => !validId(id) || (!!tripId && id !== tripId))
        ) {
          invalidateProgress = true;
          throw new Error('Invalid or inconsistent sync pull page');
        }

        snapshotTimestamp = serverTimestamp;
        if (hasMore) seenCursors.add(responseNextCursor);

        // Persist an account-local denial before any stale page rows are applied.
        // A later pull cannot clear this marker; reauthorization is a separate flow.
        if (Array.isArray(revokedTripIds) && revokedTripIds.length > 0) {
          for (const revokedId of new Set<string>(revokedTripIds)) {
            if (typeof revokedId !== 'string' || !revokedId) continue;
            revokedThisPull.add(revokedId);
            await withTripAccessLock(epoch, revokedId, async () => {
              assertPullSession();
              const key = tripRevocationKey(revokedId);
              const existing = await this.db.getSyncMetadata(key);
              assertPullSession();
              let captureError: unknown;
              const localExpenses = existing
                ? []
                : await this.db.getExpenses(revokedId).catch(error => {
                    captureError = error;
                    return [];
                  });
              assertPullSession();
              const expenseIds = existing
                ? (JSON.parse(existing).expenseIds as string[])
                : localExpenses.map(exp => exp.id);
              let membershipChanged = false;
              await withSyncContinuationLock(epoch, async () => {
                assertPullSession();
                if (!existing) {
                  // Before changing the durable access barrier, discard any
                  // previously persisted global or affected scoped traversal.
                  await clearTripSyncContinuations(this.db, revokedId, () =>
                    assertSession(epoch),
                  );
                  assertPullSession();
                  if (!tripId || tripId === revokedId) expectedProgress = null;
                  await this.db.setSyncMetadata(
                    key,
                    JSON.stringify({ expenseIds }),
                  );
                  // A persisted access denial must invalidate even if another
                  // membership transition interrupted the pull while writing.
                  assertSession(epoch);
                }
                membershipChanged =
                  membershipRevision !== getTripRevocationRevision();
                notifyTripRevocation();
                membershipRevision = getTripRevocationRevision();
                clearApiResponseCache?.();
              });

              // Cancel stale app reads and remove rendered data; no mutation data cleared.
              const filter = {
                predicate: (q: any) =>
                  [
                    'trips',
                    'expenses',
                    'settlements',
                    'dashboard',
                    'analytics',
                    'finance',
                    'receipts',
                    'reminders',
                    'insights',
                    'person',
                    'balances',
                    'friends',
                    'notifications',
                  ].includes(String(q.queryKey[0])),
              };
              await queryClient.cancelQueries(filter);
              assertPullSession();
              void queryClient.resetQueries(filter).catch(() => {});
              if (membershipChanged)
                throw new Error(
                  'Trip membership changed during pull; retry sync',
                );

              const pendingQueue = await this.db.getPendingSyncQueue(true);
              assertPullSession();
              const conflictQueue = await this.db.getConflictSyncQueue();
              assertPullSession();
              const matchingPending = [
                ...pendingQueue,
                ...conflictQueue,
              ].filter(
                item =>
                  item.parentId === revokedId ||
                  item.entityId === revokedId ||
                  expenseIds.includes(item.entityId),
              );
              for (const pendingItem of matchingPending) {
                await this.db.updateSyncQueueItem(pendingItem.id, {
                  status: 'CONFLICT',
                  lastError: 'Trip membership was revoked on the server',
                });
                assertPullSession();
              }
              // Preserve dirty expense/draft data and existing conflict handling.
              // Only perform the former clean-cache cleanup on the first denial;
              // retries already have an enduring read barrier and must not guess.
              if (captureError) throw captureError;
              if (!existing) {
                for (const exp of localExpenses) {
                  if (
                    exp.syncStatus === 'SYNCED' &&
                    !matchingPending.some(item => item.entityId === exp.id)
                  ) {
                    await this.db.deleteExpense(exp.id, false);
                    assertPullSession();
                  }
                }
                if (
                  matchingPending.length === 0 &&
                  localExpenses.every(exp => exp.syncStatus === 'SYNCED')
                ) {
                  await this.db.deleteTrip(revokedId);
                  assertPullSession();
                }
              }
            });
          }
        }
        const shouldSkipRevoked = async (id: unknown) => {
          const result =
            typeof id === 'string' &&
            id &&
            (revokedThisPull.has(id) ||
              (await this.db.getSyncMetadata(tripRevocationKey(id))));
          assertPullSession();
          return !!result;
        };

        // Reconcile Trips
        if (trips && Array.isArray(trips)) {
          for (const t of trips) {
            const tripRowId = t._id || t.id;
            if (!tripRowId || (await shouldSkipRevoked(tripRowId))) continue;
            await this.db.saveTrip({
              id: tripRowId,
              title: t.title,
              description: t.description,
              coverImage: t.coverImage,
              startDate: t.startDate,
              endDate: t.endDate,
              status: t.status,
              baseCurrency: t.baseCurrency,
              totalBudgetMinor: toMinorUnits(
                t.totalBudget ?? 0,
                t.baseCurrency,
              ),
              totalSpentMinor: toMinorUnits(
                t.totalSpentBase ?? 0,
                t.baseCurrency,
              ),
              syncStatus: 'SYNCED',
              updatedAt: t.updatedAt || new Date().toISOString(),
              rawJson: JSON.stringify(t),
            });
            assertPullSession();
            pulledCount++;
          }
        }

        // Reconcile Expenses
        if (expenses && Array.isArray(expenses)) {
          for (const e of expenses) {
            const expId = e._id || e.id;
            if (!expId || (await shouldSkipRevoked(e.tripId))) continue;
            const local = await this.db.getExpenseById(expId);
            assertPullSession();
            const evalResult = ConflictResolver.evaluateExpenseConflict(
              local,
              e,
            );

            if (evalResult.resolution === 'USE_LOCAL') continue;
            if (evalResult.resolution === 'FLAG_CONFLICT') {
              // Preserve the local draft and make its matching queued write
              // manual-review only, rather than silently retrying over the
              // newer server money values after the next sync.
              const pending = await this.db.getPendingSyncQueue(true);
              assertPullSession();
              for (const op of pending.filter(
                item =>
                  item.entityType === 'expense' && item.entityId === local!.id,
              )) {
                await this.db.updateSyncQueueItem(op.id, {
                  status: 'CONFLICT',
                  lastError:
                    evalResult.reason || 'Expense amount or currency conflict',
                });
                assertPullSession();
              }
              await this.db.updateExpense(local!.id, {
                syncStatus: 'CONFLICT',
              });
              assertPullSession();
            } else {
              await this.db.saveExpense({
                id: expId,
                clientOperationId: e.clientOperationId || `srv_${expId}`,
                tripId: e.tripId,
                stopId: e.stopId,
                title: e.title,
                category: e.category,
                amountMinor: toMinorUnits(
                  e.amountLocal ?? 0,
                  e.localCurrency || e.currency || e.baseCurrency,
                ),
                currency:
                  e.localCurrency || e.currency || e.baseCurrency || 'INR',
                amountBaseMinor: toMinorUnits(
                  e.amountBase ?? 0,
                  e.baseCurrency,
                ),
                baseCurrency: e.baseCurrency || 'INR',
                exchangeRateUsed: e.exchangeRateUsed || 1,
                paidBy: e.paidBy,
                paidByName: e.paidByName || '',
                splitMethod: e.splitMethod || 'equal',
                date: e.date,
                notes: e.notes || '',
                latitude: e.location?.latitude ?? null,
                longitude: e.location?.longitude ?? null,
                locationJson: e.location
                  ? JSON.stringify(e.location)
                  : undefined,
                tagsJson: e.tags ? JSON.stringify(e.tags) : undefined,
                isSettled: Boolean(e.isSettled),
                isArchived: Boolean(e.isArchived),
                syncStatus: 'SYNCED',
                createdAt: e.createdAt,
                updatedAt: e.updatedAt || new Date().toISOString(),
                rawJson: JSON.stringify(e),
              });
              assertPullSession();
              pulledCount++;
            }
          }
        }

        // Reconcile Settlements
        if (settlements && Array.isArray(settlements)) {
          for (const s of settlements) {
            if (await shouldSkipRevoked(s.tripId)) continue;
            await this.db.saveSettlement({
              tripId: s.tripId,
              netBalancesJson: JSON.stringify(s.netBalances || {}),
              transactionsJson: JSON.stringify(
                stripOfflineSettlementLinks(s.transactions),
              ),
              isFullySettled: Boolean(s.isFullySettled),
              updatedAt: s.updatedAt || new Date().toISOString(),
            });
            assertPullSession();
          }
        }

        nextCursor = hasMore ? responseNextCursor : undefined;
        if (nextCursor) {
          // All writes for this page finished. Persist its exact opaque
          // continuation while keeping the terminal watermark unchanged.
          const progress: SyncPullContinuation = {
            version: 1,
            scopeTripId: tripId ?? null,
            originalSince: sinceTimestamp,
            fixedUpper: snapshotTimestamp!,
            nextCursor,
            seenCursors: [...seenCursors],
          };
          const encoded = JSON.stringify(progress);
          await withSyncContinuationLock(epoch, async () => {
            assertPullSession();
            await sameProgress();
            await this.db.setSyncMetadata(progressKey, encoded);
            assertPullSession();
            expectedProgress = encoded;
          });
          // The page and its exact opaque cursor/history are durable. Only
          // this clean boundary may be continued automatically by runSync.
          const reason =
            pageCount >= SYNC_PULL_SLICE_PAGES
              ? 'page_limit'
              : options.deadlineAt !== undefined &&
                  Date.now() >= options.deadlineAt
                ? 'time_budget'
                : null;
          if (reason) {
            return {
              pulledCount,
              errors: [
                reason === 'page_limit'
                  ? 'Sync pull page limit reached; resume pending on next sync'
                  : 'Sync pull time budget reached; resume pending on next sync',
              ],
              resume: { reason, progression: encoded },
            };
          }
        }
      } while (nextCursor);

      // Commit only a complete terminal traversal. If the app stops after the
      // terminal watermark write but before cleanup, next startup rejects the
      // saved continuation because originalSince no longer matches.
      if (!snapshotTimestamp) throw new Error('Missing sync pull snapshot');
      const checkpoint = snapshotTimestamp;
      const saveCheckpoint = async () =>
        withSyncContinuationLock(epoch, async () => {
          assertPullSession();
          await sameProgress();
          await this.db.setSyncMetadata(cursorKey, checkpoint);
          assertPullSession();
          if (expectedProgress) {
            await this.db.setSyncMetadata(progressKey, '');
            assertPullSession();
            expectedProgress = null;
          }
        });
      if (tripId) await withTripAccessLock(epoch, tripId, saveCheckpoint);
      else await saveCheckpoint();
    } catch (err: any) {
      assertSession(epoch);
      const code = err?.code ?? err?.response?.data?.error?.code;
      if (code === 'SYNC_CURSOR_INVALID' || invalidateProgress) {
        // Explicit invalid/expired token or malformed page: discard only this
        // exact current continuation. Network/503/interruption retains progress.
        // Never restart blindly in the same run.
        if (
          expectedProgress &&
          membershipRevision === getTripRevocationRevision()
        ) {
          try {
            await withSyncContinuationLock(epoch, async () => {
              assertPullSession();
              await sameProgress();
              await this.db.setSyncMetadata(progressKey, '');
              assertPullSession();
              expectedProgress = null;
            });
          } catch (cleanupError: any) {
            assertSession(epoch);
            errors.push(
              cleanupError?.message || 'Unable to reset sync continuation',
            );
          }
        }
      }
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
    const epoch = getSessionEpoch();
    const idle = {
      pushedCount: 0,
      pulledCount: 0,
      conflictsCount: 0,
      errors: [],
    };
    if (!hasSyncAccount()) return idle;
    // A scoped pull cannot satisfy a global/different-trip request. Queue
    // distinct scopes, but coalesce equivalent requests in this account.
    // A forced retry may follow a non-forced request, never the reverse.
    if (this.syncEpoch !== epoch) {
      this.syncEpoch = epoch;
      this.syncTail = null;
      this.pendingSyncs.clear();
    }
    // A request after membership changes must not inherit an old pull promise.
    const revision = getTripRevocationRevision();
    const key = JSON.stringify([tripId ?? null, forceRetry, revision]);
    const stronger = JSON.stringify([tripId ?? null, true, revision]);
    const pending =
      this.pendingSyncs.get(key) ||
      (!forceRetry ? this.pendingSyncs.get(stronger) : undefined);
    if (pending) return pending;

    const run = async () => {
      if (epoch !== getSessionEpoch() || !hasSyncAccount()) {
        return {
          ...idle,
          errors: ['Sync stopped because the account changed'],
        };
      }
      return this.runSync(tripId, forceRetry, epoch);
    };
    const previous = this.syncTail;
    const task = (
      previous ? previous.then(run, run) : Promise.resolve().then(run)
    ).finally(() => {
      if (this.syncEpoch !== epoch) return;
      if (this.pendingSyncs.get(key) === task) this.pendingSyncs.delete(key);
      if (this.syncTail === task) this.syncTail = null;
    });
    this.pendingSyncs.set(key, task);
    this.syncTail = task;
    return task;
  }

  private async runSync(
    tripId: string | undefined,
    forceRetry: boolean,
    epoch: number,
  ): Promise<SyncResult> {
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
        assertSession(epoch);
        const pushRes = await this.pushPendingChanges(forceRetry);
        assertSession(epoch);
        result.pushedCount = pushRes.pushedCount;
        result.conflictsCount = pushRes.conflicts;
        result.errors.push(...pushRes.errors);

        const deadlineAt = Date.now() + SYNC_PULL_ACTION_BUDGET_MS;
        const membershipAtPullStart = getTripRevocationRevision();
        let expectedContinuation: string | undefined;
        for (let slice = 0; slice < SYNC_PULL_ACTION_MAX_SLICES; slice++) {
          assertSession(epoch);
          const pullRes = await this.pullRemoteChanges(tripId, {
            deadlineAt,
            ...(expectedContinuation !== undefined
              ? { expectedContinuation }
              : {}),
          });
          assertSession(epoch);
          result.pulledCount += pullRes.pulledCount;
          // Only a verified clean persisted continuation is eligible. Actual
          // errors, denied/invalid responses, membership changes and exhausted
          // time/slice budgets stop this action, leaving its old watermark.
          const canResume =
            pullRes.resume?.reason === 'page_limit' &&
            pullRes.errors.length === 1 &&
            pushRes.errors.length === 0 &&
            slice + 1 < SYNC_PULL_ACTION_MAX_SLICES &&
            Date.now() < deadlineAt &&
            getTripRevocationRevision() === membershipAtPullStart;
          if (!canResume || !pullRes.resume) {
            result.errors.push(...pullRes.errors);
            break;
          }
          expectedContinuation = pullRes.resume.progression;
          // Let account and membership events run between bounded slices.
          await new Promise<void>(resolve => setTimeout(resolve, 0));
          assertSession(epoch);
          if (
            getTripRevocationRevision() !== membershipAtPullStart ||
            Date.now() >= deadlineAt
          ) {
            result.errors.push(...pullRes.errors);
            break;
          }
        }

        // Refresh Android home-screen widgets with fresh local data
        await getWidgetService()
          .updateAllWidgets()
          .catch(() => {});
        assertSession(epoch);

        // A global pull (and the global push before a scoped pull) can
        // affect multiple trips; invalidate all expense and report observers.
        queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
        queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
        queryClient.invalidateQueries({ queryKey: ['analytics'] });

        this.notify(result.errors.length > 0 ? 'ERROR' : 'SYNCED');
      } catch (err: any) {
        result.errors.push(err?.message || 'Sync error');
        if (epoch === getSessionEpoch()) this.notify('ERROR');
      } finally {
        if (this.syncEpoch === epoch) {
          this.isSyncing = false;
          this.idleNotifyTimer = setTimeout(() => {
            this.idleNotifyTimer = null;
            if (!this.isSyncing && epoch === getSessionEpoch()) {
              this.notify('IDLE');
            }
          }, 4000);
        }
      }

      return result;
    };

    return run();
  }
}

export const syncEngine = new SyncEngine();
