import { exactExpenseV1, exactMinorV1 } from '../utils/money/exactExpenseV1';
import { assertSessionEpoch, getSessionEpoch } from '../db/sessionEpoch';
import { allocateMinorUnits } from '@tripsplit/domain';
// src/repositories/expense.repository.ts
import {
  getLocalDatabase,
  LocalExpense,
  LocalSplit,
  LocalTripMember,
} from '../db';
import { syncQueue } from '../sync/syncQueue';
// Lazy getters to break circular dependencies:
// expense.repository ↔ syncEngine, expense.repository ↔ widgetService
const getSyncEngine = () => require('../sync/syncEngine').syncEngine;
const getWidgetService = () =>
  require('../services/widget/widgetService').widgetService;
import { generateUUID } from '../utils/uuid';
import {
  toMinorUnits,
  toMajorUnits,
  getCurrencyConfig,
  splitEqual,
  splitByPercentage,
  splitByShares,
} from '../utils/money/money';
import { IExpense, ISplit } from '../types/expense.types';
import { verifiedSnapshotMinor } from '../utils/money/verifiedSnapshotMoney';

export interface ReceiptMetadataPayload {
  receiptHash?: string;
  receiptNumber?: string;
  receiptMerchant?: string;
  receiptDate?: string;
  ocrParserVersion?: string;
  receiptImageUri?: string;
}

export interface CreateExpensePayload {
  tripId?: string;
  stopId?: string;
  title: string;
  category: string;
  amountLocal: number;
  currency?: string;
  baseCurrency?: string;
  exchangeRateUsed?: number;
  paidBy: string;
  paidByName?: string;
  date: string;
  notes?: string;
  tags?: string[];
  location?: any;
  receiptMetadata?: ReceiptMetadataPayload;
  split: {
    method: string;
    memberIds?: string[];
    members?: Array<{
      userId: string;
      displayName?: string;
      amount?: number;
      amountLocal?: number;
      percentage?: number;
      shares?: number;
    }>;
  };
}

function parseJsonSafe<T>(raw?: string): T | undefined {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

export class ExpenseRepository {
  private db = getLocalDatabase();

  private computeLocalSplits(
    expenseId: string,
    currency: string,
    _exchangeRate: number,
    amountMinor: number,
    amountBaseMinor: number,
    paidBy: string,
    paidByName: string,
    splitDef: CreateExpensePayload['split'],
    members: LocalTripMember[],
  ): LocalSplit[] {
    const splitMethod = splitDef?.method || 'equal';
    const localSplits: LocalSplit[] = [];
    const conserveBaseTotal = () => {
      const baseAmounts = allocateMinorUnits(
        amountBaseMinor,
        localSplits.map(split => split.amountMinor),
      );
      return localSplits.map((split, index) => ({
        ...split,
        amountBaseMinor: baseAmounts[index]!,
      }));
    };

    if (splitMethod === 'equal') {
      const targetUserIds =
        splitDef?.memberIds && splitDef.memberIds.length > 0
          ? Array.from(new Set(splitDef.memberIds))
          : members.length > 0
            ? members.map(m => m.userId)
            : [paidBy];

      const splitMembers = targetUserIds.map(id => ({
        userId: id,
        displayName:
          members.find(m => m.userId === id)?.displayName || 'Member',
      }));

      const splitShares = splitEqual(amountMinor, splitMembers);
      for (const share of splitShares) {
        const memberInfo = members.find(m => m.userId === share.userId);
        const shareBaseMinor = 0;
        localSplits.push({
          id: generateUUID(),
          expenseId,
          userId: share.userId,
          displayName: memberInfo?.displayName || share.displayName || 'Member',
          amountMinor: share.amountMinor,
          amountBaseMinor: shareBaseMinor,
          isPaid: share.userId === paidBy,
        });
      }
      return conserveBaseTotal();
    }

    if (splitMethod === 'percentage' && splitDef?.members?.length) {
      const totalPct = splitDef.members.reduce(
        (sum, m) => sum + (Number(m.percentage) || 0),
        0,
      );
      if (Math.abs(totalPct - 100) > 0.01) {
        throw new Error(
          `Percentages must sum to 100% (got ${totalPct.toFixed(2)}%)`,
        );
      }

      const splitMembers = splitDef.members.map(m => ({
        userId: m.userId,
        displayName:
          m.displayName ||
          members.find(mb => mb.userId === m.userId)?.displayName ||
          'Member',
        percentage: m.percentage || 0,
      }));

      const splitShares = splitByPercentage(amountMinor, splitMembers);
      for (const share of splitShares) {
        const memberInfo = members.find(m => m.userId === share.userId);
        const shareBaseMinor = 0;
        localSplits.push({
          id: generateUUID(),
          expenseId,
          userId: share.userId,
          displayName: memberInfo?.displayName || share.displayName || 'Member',
          amountMinor: share.amountMinor,
          amountBaseMinor: shareBaseMinor,
          percentage: share.percentage,
          isPaid: share.userId === paidBy,
        });
      }
      return conserveBaseTotal();
    }

    if (splitMethod === 'shares' && splitDef?.members?.length) {
      const splitMembers = splitDef.members.map(m => {
        const shares = Number(m.shares);
        if (!Number.isFinite(shares) || shares <= 0) {
          throw new Error('Each member share count must be greater than zero');
        }
        return {
          userId: m.userId,
          displayName:
            m.displayName ||
            members.find(mb => mb.userId === m.userId)?.displayName ||
            'Member',
          shares,
        };
      });

      const splitShares = splitByShares(amountMinor, splitMembers);
      for (const share of splitShares) {
        const memberInfo = members.find(m => m.userId === share.userId);
        const shareBaseMinor = 0;
        localSplits.push({
          id: generateUUID(),
          expenseId,
          userId: share.userId,
          displayName: memberInfo?.displayName || share.displayName || 'Member',
          amountMinor: share.amountMinor,
          amountBaseMinor: shareBaseMinor,
          shares: share.shares,
          isPaid: share.userId === paidBy,
        });
      }
      return conserveBaseTotal();
    }

    if (splitMethod === 'exact') {
      const entries = splitDef?.members ?? [];
      const amounts = exactExpenseV1(
        {
          currency,
          amountLocal: toMajorUnits(amountMinor, currency),
          members: entries.map(m => ({
            userId: m.userId,
            amountLocal: m.amountLocal ?? m.amount ?? 0,
          })),
        },
        getCurrencyConfig(currency).decimals,
      );
      if (!amounts) {
        throw new Error(
          'Exact split amounts must equal the expense total with valid precision and unique members',
        );
      }
      const exactAmounts = entries.map((m, index) => ({
        userId: m.userId,
        displayName:
          m.displayName ||
          members.find(mb => mb.userId === m.userId)?.displayName ||
          'Member',
        amountMinor: amounts[index]!,
      }));

      for (const item of exactAmounts) {
        const memberInfo = members.find(m => m.userId === item.userId);
        const shareBaseMinor = 0;
        localSplits.push({
          id: generateUUID(),
          expenseId,
          userId: item.userId,
          displayName: memberInfo?.displayName || item.displayName || 'Member',
          amountMinor: item.amountMinor,
          amountBaseMinor: shareBaseMinor,
          isPaid: item.userId === paidBy,
        });
      }
      return conserveBaseTotal();
    }

    localSplits.push({
      id: generateUUID(),
      expenseId,
      userId: paidBy,
      displayName: paidByName || 'Me',
      amountMinor,
      amountBaseMinor,
      isPaid: true,
    });
    return conserveBaseTotal();
  }

  /**
   * Helper to map a local DB expense and splits to the application's IExpense format.
   */
  private mapToIExpense(local: LocalExpense, splits: LocalSplit[]): IExpense {
    const currency = local.currency || 'INR';
    const baseCurrency = local.baseCurrency || 'INR';
    const raw =
      local.syncStatus === 'SYNCED'
        ? parseJsonSafe<Partial<IExpense>>(local.rawJson)
        : undefined;
    // Only use an attached authoritative server snapshot for the matching
    // record and explicit currency. Never rewrite storage or pending edits.
    const snapshot =
      raw &&
      (!raw._id || raw._id === local.id) &&
      (!raw.tripId || raw.tripId === local.tripId)
        ? raw
        : undefined;
    const syncedAmount = verifiedSnapshotMinor(
      snapshot?.amountLocal,
      snapshot?.localCurrency,
    );
    const syncedBase = verifiedSnapshotMinor(
      snapshot?.amountBase,
      snapshot?.baseCurrency,
    );

    const mappedSplits: ISplit[] = splits.map(s => ({
      userId: s.userId,
      displayName: s.displayName,
      amountLocal: toMajorUnits(s.amountMinor, currency),
      amountBase: toMajorUnits(s.amountBaseMinor, baseCurrency),
      percentage: s.percentage,
      shares: s.shares,
      isPaid: s.isPaid,
    }));

    const parsedLocation = parseJsonSafe<IExpense['location']>(
      local.locationJson,
    );
    const location =
      parsedLocation ||
      (typeof local.latitude === 'number' && typeof local.longitude === 'number'
        ? { latitude: local.latitude, longitude: local.longitude }
        : undefined);
    const tags = parseJsonSafe<string[]>(local.tagsJson);

    return {
      _id: local.id,
      tripId: local.tripId,
      stopId: local.stopId || '',
      title: local.title || 'Untitled Expense',
      category: local.category as any,
      notes: local.notes,
      tags,
      location,
      receiptImages: local.receiptImagesJson
        ? parseJsonSafe<string[]>(local.receiptImagesJson) || []
        : [],
      date: local.date,
      amountLocal:
        syncedAmount?.currency === currency.toUpperCase()
          ? syncedAmount.amount
          : toMajorUnits(local.amountMinor, currency),
      amountBase:
        syncedBase?.currency === baseCurrency.toUpperCase()
          ? syncedBase.amount
          : toMajorUnits(local.amountBaseMinor, baseCurrency),
      localCurrency: currency,
      baseCurrency: baseCurrency,
      exchangeRateUsed: local.exchangeRateUsed || 1,
      paidBy: local.paidBy,
      paidByName: local.paidByName,
      splitMethod: local.splitMethod as any,
      splits: mappedSplits,
      isSettled: local.isSettled,
      isArchived: local.isArchived,
      clientOperationId: local.clientOperationId,
      syncStatus: local.syncStatus,
      addedBy: local.paidBy,
      receiptHash: local.receiptHash,
      receiptNumber: local.receiptNumber,
      receiptMerchant: local.receiptMerchant,
      receiptDate: local.receiptDate,
      ocrParserVersion: local.ocrParserVersion,
      createdAt: local.createdAt,
      updatedAt: local.updatedAt,
      comments: [],
    };
  }

  async getDashboardExpenses(tripId: string, owners: ReadonlySet<string>) {
    const epoch = getSessionEpoch();
    const rows = await this.db.getExpenses(tripId);
    const results: Array<
      IExpense & { reportAmount: number; reportCurrency: string }
    > = [];
    for (const row of rows) {
      if (row.isArchived) continue;
      if (epoch !== getSessionEpoch())
        throw new Error('Dashboard account changed');
      // Pull stores embedded splits in rawJson. Pending edits use local split rows.
      const raw =
        row.syncStatus === 'SYNCED'
          ? parseJsonSafe<Partial<IExpense>>(row.rawJson)
          : undefined;
      const snapshot =
        raw &&
        (!raw._id || raw._id === row.id) &&
        (!raw.tripId || raw.tripId === row.tripId)
          ? raw
          : undefined;
      const embedded = snapshot?.splits;
      const payer = owners.has(row.paidBy);
      const local =
        payer || Array.isArray(embedded)
          ? []
          : await this.db.getExpenseSplits(row.id);
      const expense = this.mapToIExpense(row, local);
      const share = (Array.isArray(embedded) ? embedded : expense.splits)?.find(
        split => split && owners.has(split.userId),
      );
      if (!payer && !share) continue;
      expense.youArePayer = payer;
      expense.splits = share ? [share] : [];
      // Synced server amounts are major units. Older caches may have scaled
      // minor columns incorrectly or written zero for a missing conversion.
      const source = verifiedSnapshotMinor(
        snapshot?.amountLocal,
        snapshot?.localCurrency,
      );
      const base = verifiedSnapshotMinor(
        snapshot?.amountBase,
        snapshot?.baseCurrency,
      );
      const hasSource =
        source !== null && source.currency === row.currency?.toUpperCase();
      const hasBase =
        base !== null && base.currency === row.baseCurrency?.toUpperCase();
      const localOnly = hasSource && !hasBase;
      results.push({
        ...expense,
        reportAmount: localOnly
          ? source!.amount
          : hasBase
            ? base!.amount
            : expense.amountBase,
        reportCurrency: localOnly
          ? source!.currency
          : hasBase
            ? base!.currency
            : expense.baseCurrency,
      });
    }
    return results.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  }

  /**
   * Retrieves expenses for a trip from the local SQLite/web storage, sorted newest first.
   */
  async getTripExpenses(tripId: string): Promise<IExpense[]> {
    const localExpenses = await this.db.getExpenses(tripId);
    const activeExpenses = localExpenses.filter(e => !e.isArchived);

    const results: IExpense[] = [];
    for (const exp of activeExpenses) {
      const splits = await this.db.getExpenseSplits(exp.id);
      results.push(this.mapToIExpense(exp, splits));
    }

    return results.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    );
  }

  /**
   * Retrieves expenses for a specific stop from local storage, sorted newest first.
   */
  async getExpensesByStop(stopId: string): Promise<IExpense[]> {
    const localExpenses = this.db.getExpensesByStop
      ? await this.db.getExpensesByStop(stopId)
      : [];
    const activeExpenses = localExpenses.filter(e => !e.isArchived);

    const results: IExpense[] = [];
    for (const exp of activeExpenses) {
      const splits = await this.db.getExpenseSplits(exp.id);
      results.push(this.mapToIExpense(exp, splits));
    }

    return results.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    );
  }

  /**
   * Retrieves a single expense by ID from the local database.
   */
  async getExpenseById(expenseId: string): Promise<IExpense | null> {
    const local = await this.db.getExpenseById(expenseId);
    if (!local) return null;
    const splits = await this.db.getExpenseSplits(local.id);
    return this.mapToIExpense(local, splits);
  }

  /**
   * Reconciles remote expenses from the server into the local database.
   */
  async reconcileServerExpenses(
    tripId: string,
    serverExpenses: IExpense[],
  ): Promise<void> {
    const epoch = getSessionEpoch();
    for (const exp of serverExpenses) {
      assertSessionEpoch(epoch);
      const currency = exp.localCurrency || 'INR';
      const baseCurrency = exp.baseCurrency || 'INR';
      const amountMinor = toMinorUnits(exp.amountLocal, currency);
      const amountBaseMinor = toMinorUnits(exp.amountBase, baseCurrency);

      const localSplits: LocalSplit[] = (exp.splits || []).map(s => ({
        id: generateUUID(),
        expenseId: exp._id,
        userId: s.userId,
        displayName: s.displayName || 'Member',
        amountMinor: toMinorUnits(s.amountLocal, currency),
        amountBaseMinor: toMinorUnits(s.amountBase, baseCurrency),
        percentage: s.percentage,
        shares: s.shares,
        isPaid: Boolean(s.isPaid),
      }));

      const localExpense: Partial<LocalExpense> = {
        id: exp._id,
        clientOperationId: (exp as any).clientOperationId || generateUUID(),
        tripId: exp.tripId || tripId,
        stopId: exp.stopId || '',
        title: exp.title,
        category: exp.category || 'other',
        amountMinor,
        currency,
        amountBaseMinor,
        baseCurrency,
        exchangeRateUsed: exp.exchangeRateUsed || 1,
        paidBy: exp.paidBy,
        paidByName: exp.paidByName || 'Unknown',
        splitMethod: exp.splitMethod || 'equal',
        date: exp.date || new Date().toISOString(),
        notes: exp.notes || '',
        latitude: exp.location?.latitude ?? null,
        longitude: exp.location?.longitude ?? null,
        locationJson: exp.location ? JSON.stringify(exp.location) : undefined,
        tagsJson: exp.tags ? JSON.stringify(exp.tags) : undefined,
        receiptImagesJson: JSON.stringify(exp.receiptImages || []),
        receiptHash: exp.receiptHash,
        receiptNumber: exp.receiptNumber,
        receiptMerchant: exp.receiptMerchant,
        receiptDate: exp.receiptDate,
        ocrParserVersion: exp.ocrParserVersion,
        isSettled: Boolean(exp.isSettled),
        isArchived: Boolean(exp.isArchived),
        syncStatus: 'SYNCED',
        createdAt: exp.createdAt || new Date().toISOString(),
        updatedAt: exp.updatedAt || new Date().toISOString(),
        rawJson: JSON.stringify(exp),
      };

      await this.db.saveExpense(localExpense, localSplits);
    }

    assertSessionEpoch(epoch);
    // Refresh widget summaries
    await getWidgetService()
      .updateAllWidgets()
      .catch(() => {});
  }

  /**
   * Creates an expense locally using Safe Money math, records it in SQLite,
   * enqueues it for sync, and triggers background sync.
   */
  async createExpenseLocally(
    data: CreateExpensePayload,
    autoSync: boolean = true,
  ): Promise<IExpense> {
    const trimmedTitle =
      typeof data.title === 'string' ? data.title.trim() : '';
    if (!trimmedTitle) {
      throw new Error('Expense title is required');
    }
    if (
      typeof data.amountLocal !== 'number' ||
      !Number.isFinite(data.amountLocal) ||
      data.amountLocal <= 0
    ) {
      throw new Error('Expense amount must be greater than zero');
    }

    const expenseId = generateUUID();
    const clientOperationId = generateUUID();
    const now = new Date().toISOString();

    // Determine target trip
    let tripId = data.tripId;
    if (!tripId) {
      const trips = await this.db.getTrips();
      const activeTrip = trips.find(t => t.status === 'active') || trips[0];
      tripId = activeTrip?.id || '';
    }

    const trip = tripId ? await this.db.getTripById(tripId) : null;
    const currency = data.currency || trip?.baseCurrency || 'INR';
    const baseCurrency = data.baseCurrency || trip?.baseCurrency || currency;
    const exchangeRate = data.exchangeRateUsed || 1;

    // Convert total amounts to integer minor units safely (zero floating point arithmetic)
    if (
      data.split?.method === 'exact' &&
      exactMinorV1(data.amountLocal, getCurrencyConfig(currency).decimals) ===
        null
    ) {
      throw new Error('Invalid expense precision for ' + currency);
    }
    const amountMinor = toMinorUnits(data.amountLocal, currency);
    const amountBaseMinor = Math.round(
      (toMajorUnits(amountMinor, currency) * exchangeRate + Number.EPSILON) *
        10 ** getCurrencyConfig(baseCurrency).decimals,
    );

    // Calculate splits with exact zero-remainder allocation
    const splitMethod = data.split?.method || 'equal';
    const members = tripId ? await this.db.getTripMembers(tripId) : [];
    const payerMember = members.find(m => m.userId === data.paidBy);
    const paidByName = data.paidByName || payerMember?.displayName || 'Me';

    const localSplits = this.computeLocalSplits(
      expenseId,
      currency,
      exchangeRate,
      amountMinor,
      amountBaseMinor,
      data.paidBy,
      paidByName,
      data.split,
      members,
    );

    const localExpense: LocalExpense = {
      id: expenseId,
      clientOperationId,
      tripId,
      stopId: data.stopId || '',
      title: trimmedTitle,
      category: data.category,
      amountMinor,
      currency,
      amountBaseMinor,
      baseCurrency,
      exchangeRateUsed: exchangeRate,
      paidBy: data.paidBy,
      paidByName,
      splitMethod,
      date: data.date,
      notes: data.notes || '',
      latitude: data.location?.latitude ?? null,
      longitude: data.location?.longitude ?? null,
      locationJson: data.location ? JSON.stringify(data.location) : undefined,
      tagsJson: data.tags ? JSON.stringify(data.tags) : undefined,
      receiptImagesJson: data.receiptMetadata?.receiptImageUri
        ? JSON.stringify([data.receiptMetadata.receiptImageUri])
        : '[]',
      receiptHash: data.receiptMetadata?.receiptHash,
      receiptNumber: data.receiptMetadata?.receiptNumber,
      receiptMerchant: data.receiptMetadata?.receiptMerchant,
      receiptDate: data.receiptMetadata?.receiptDate,
      ocrParserVersion: data.receiptMetadata?.ocrParserVersion,
      receiptImageUri: data.receiptMetadata?.receiptImageUri,
      isSettled: false,
      isArchived: false,
      syncStatus: 'PENDING',
      createdAt: now,
      updatedAt: now,
    };

    // 1. Write to local database
    await this.db.saveExpense(localExpense, localSplits);
    if (__DEV__) {
      console.log('[SYNC:EXPENSE_LOCAL_SAVE]', {
        expenseId,
        title: localExpense.title,
      });
      console.log('[SYNC:EXPENSE_LOCAL_ID]', { localExpenseId: expenseId });
      console.log('[SYNC:EXPENSE_PARENT_TRIP_ID]', { parentTripId: tripId });
    }

    // 2. Update local trip totalSpentMinor
    if (trip) {
      const updatedTotalSpent = (trip.totalSpentMinor || 0) + amountBaseMinor;
      await this.db.saveTrip({
        id: trip.id,
        totalSpentMinor: updatedTotalSpent,
        updatedAt: now,
      });
    }

    // 3. Update member balances locally
    if (members.length > 0) {
      const updatedMembers = members.map(m => {
        let paidDelta = 0;
        let owesDelta = 0;

        if (m.userId === data.paidBy) {
          paidDelta += amountBaseMinor;
        }

        const memberSplit = localSplits.find(s => s.userId === m.userId);
        if (memberSplit) {
          owesDelta += memberSplit.amountBaseMinor;
        }

        return {
          ...m,
          totalPaidMinor: (m.totalPaidMinor || 0) + paidDelta,
          totalOwesMinor: (m.totalOwesMinor || 0) + owesDelta,
        };
      });
      await this.db.saveTripMembers(tripId, updatedMembers);
    }

    // Clean payload for server creation: omit client UUID _id and internal minor units
    // Preserve the direct request body when a timeout requires replay.
    const queuePayload = !autoSync
      ? { ...data, clientOperationId, _queuedDirect: true }
      : {
          tripId,
          stopId: data.stopId,
          title: trimmedTitle,
          category: data.category,
          amountLocal: data.amountLocal,
          currency,
          baseCurrency,
          exchangeRateUsed: exchangeRate,
          paidBy: data.paidBy,
          paidByName,
          date: data.date,
          notes: data.notes,
          tags: data.tags,
          location: data.location,
          split: data.split,
          clientOperationId,
          receiptMetadata: data.receiptMetadata,
        };

    // 4. Enqueue into sync queue with clientOperationId for server idempotency
    await syncQueue.enqueue(
      clientOperationId,
      'expense',
      expenseId,
      'CREATE',
      queuePayload,
      tripId,
    );

    if (__DEV__) {
      console.log('[SYNC:EXPENSE_QUEUE_INSERTED]', {
        clientOperationId,
        entityId: expenseId,
        parentId: tripId,
      });
    }

    // 5. Update Android home-screen widgets
    await getWidgetService()
      .updateAllWidgets()
      .catch(() => {});

    // 6. Trigger background sync only if autoSync is enabled
    if (autoSync) {
      getSyncEngine()
        .sync(tripId)
        .catch(() => {});
    }

    // Return mapped IExpense immediately for instant UI render
    const mapped = this.mapToIExpense(localExpense, localSplits);
    (mapped as any).clientOperationId = clientOperationId;
    return mapped;
  }

  /**
   * Reconciles a server-confirmed expense, safely removing pending sync queue operations
   * and updating the local SQLite record without duplicate rows.
   */
  async confirmServerExpense(
    localId: string,
    serverExpense: any,
    clientOperationId?: string,
  ): Promise<void> {
    const serverId = serverExpense?._id || serverExpense?.id;
    const opId = clientOperationId || serverExpense?.clientOperationId;

    if (__DEV__) {
      console.log('[SYNC:LOCAL_ID → SERVER_ID]', {
        localExpenseId: localId,
        canonicalServerId: serverId,
      });
    }

    if (serverId && serverId !== localId) {
      await this.db.remapExpenseId(localId, serverId);
    }

    if (opId) {
      await this.db.removeSyncQueueByOperationId(opId).catch(() => {});
    }
    if (localId) {
      await this.db.removeSyncQueueByEntityId(localId).catch(() => {});
    }

    if (__DEV__) {
      console.log('[SYNC:QUEUE_STATUS_UPDATE]', {
        entityId: serverId || localId,
        status: 'SYNCED',
      });
    }

    if (serverExpense) {
      await this.reconcileServerExpenses(serverExpense.tripId, [
        serverExpense,
      ]).catch(() => {});
    }

    await getWidgetService()
      .updateAllWidgets()
      .catch(() => {});
  }

  /**
   * Rolls back an optimistic local expense creation after a non-retryable server error.
   */
  async rollbackLocalCreate(
    expenseId: string,
    clientOperationId?: string,
  ): Promise<void> {
    const existing = await this.db.getExpenseById(expenseId);
    const existingSplits = existing
      ? await this.db.getExpenseSplits(expenseId)
      : [];

    if (clientOperationId) {
      await this.db
        .removeSyncQueueByOperationId(clientOperationId)
        .catch(() => {});
    }
    await this.db.removeSyncQueueByEntityId(expenseId).catch(() => {});

    if (existing) {
      if (existing.tripId) {
        const trip = await this.db.getTripById(existing.tripId);
        if (trip) {
          await this.db.saveTrip({
            id: trip.id,
            totalSpentMinor: Math.max(
              0,
              (trip.totalSpentMinor || 0) - existing.amountBaseMinor,
            ),
            updatedAt: new Date().toISOString(),
          });
        }
        const members = await this.db.getTripMembers(existing.tripId);
        if (members.length > 0) {
          const reverted = members.map(m => {
            const paidDelta =
              m.userId === existing.paidBy ? existing.amountBaseMinor : 0;
            const split = existingSplits.find(s => s.userId === m.userId);
            const owesDelta = split ? split.amountBaseMinor : 0;
            return {
              ...m,
              totalPaidMinor: Math.max(0, (m.totalPaidMinor || 0) - paidDelta),
              totalOwesMinor: Math.max(0, (m.totalOwesMinor || 0) - owesDelta),
            };
          });
          await this.db.saveTripMembers(existing.tripId, reverted);
        }
      }
      await this.db.deleteExpense(expenseId, false);
    }

    await getWidgetService()
      .updateAllWidgets()
      .catch(() => {});
  }

  /**
   * Restores a local expense & its splits (used to roll back optimistic edits/deletes on 4xx/5xx server rejection).
   */
  async restoreLocalSnapshot(
    localExpense: LocalExpense,
    splits: LocalSplit[],
  ): Promise<void> {
    await this.db.saveExpense(localExpense, splits);
    await getWidgetService()
      .updateAllWidgets()
      .catch(() => {});
  }

  async getLocalSnapshot(
    expenseId: string,
  ): Promise<{ expense: LocalExpense; splits: LocalSplit[] } | null> {
    const expense = await this.db.getExpenseById(expenseId);
    if (!expense) return null;
    const splits = await this.db.getExpenseSplits(expenseId);
    return { expense, splits };
  }

  /**
   * Updates an expense locally and optionally queues offline sync.
   */
  async updateExpenseLocally(
    expenseId: string,
    updates: Partial<CreateExpensePayload>,
    options: { enqueueSync?: boolean; autoSync?: boolean } = {},
  ): Promise<{
    previousSnapshot: { expense: LocalExpense; splits: LocalSplit[] } | null;
  }> {
    if (updates.title !== undefined && !String(updates.title).trim()) {
      throw new Error('Expense title cannot be empty');
    }
    if (
      updates.amountLocal !== undefined &&
      (typeof updates.amountLocal !== 'number' ||
        !Number.isFinite(updates.amountLocal) ||
        updates.amountLocal <= 0)
    ) {
      throw new Error('Expense amount must be greater than zero');
    }

    const existing = await this.db.getExpenseById(expenseId);
    if (!existing) {
      if (options.enqueueSync !== false) {
        const clientOperationId = generateUUID();
        await syncQueue.enqueue(
          clientOperationId,
          'expense',
          expenseId,
          'UPDATE',
          updates,
          updates.tripId,
        );
        if (options.autoSync !== false) {
          getSyncEngine()
            .sync(updates.tripId)
            .catch(() => {});
        }
      }
      return { previousSnapshot: null };
    }

    const existingSplits = await this.db.getExpenseSplits(expenseId);
    const previousSnapshot = {
      expense: { ...existing },
      splits: existingSplits.map(s => ({ ...s })),
    };

    const clientOperationId = generateUUID();
    const now = new Date().toISOString();
    const currency = existing.currency || 'INR';
    const exchangeRate = existing.exchangeRateUsed || 1;
    if (
      (updates.split?.method ?? existing.splitMethod) === 'exact' &&
      updates.amountLocal !== undefined &&
      exactMinorV1(
        updates.amountLocal,
        getCurrencyConfig(currency).decimals,
      ) === null
    ) {
      throw new Error('Invalid expense precision for ' + currency);
    }
    const newAmountMinor =
      updates.amountLocal !== undefined
        ? toMinorUnits(updates.amountLocal, currency)
        : existing.amountMinor;
    const newAmountBaseMinor =
      updates.amountLocal !== undefined
        ? Math.round(
            (toMajorUnits(newAmountMinor, currency) * exchangeRate +
              Number.EPSILON) *
              10 **
                getCurrencyConfig(existing.baseCurrency || currency).decimals,
          )
        : existing.amountBaseMinor;
    const members = existing.tripId
      ? await this.db.getTripMembers(existing.tripId)
      : [];
    const newPaidBy = updates.paidBy ?? existing.paidBy;
    const payerMember = members.find(m => m.userId === newPaidBy);
    const newPaidByName =
      updates.paidByName ||
      payerMember?.displayName ||
      existing.paidByName ||
      'Me';

    const localUpdates: LocalExpense = {
      ...existing,
      syncStatus: 'PENDING',
      updatedAt: now,
    };

    if (updates.title !== undefined) {
      localUpdates.title = updates.title.trim();
    }
    if (updates.category !== undefined)
      localUpdates.category = updates.category;
    if (updates.notes !== undefined) localUpdates.notes = updates.notes;
    if (updates.date !== undefined) localUpdates.date = updates.date;
    if (updates.stopId !== undefined) localUpdates.stopId = updates.stopId;
    if (updates.tags !== undefined) {
      localUpdates.tagsJson = JSON.stringify(updates.tags);
    }
    if (updates.location !== undefined) {
      localUpdates.latitude = updates.location?.latitude ?? null;
      localUpdates.longitude = updates.location?.longitude ?? null;
      localUpdates.locationJson = updates.location
        ? JSON.stringify(updates.location)
        : undefined;
    }

    localUpdates.amountMinor = newAmountMinor;
    localUpdates.amountBaseMinor = newAmountBaseMinor;
    localUpdates.paidBy = newPaidBy;
    localUpdates.paidByName = newPaidByName;
    if (updates.split?.method) {
      localUpdates.splitMethod = updates.split.method;
    }

    let updatedSplits: LocalSplit[] | undefined;
    if (
      updates.split !== undefined ||
      updates.amountLocal !== undefined ||
      updates.paidBy !== undefined
    ) {
      const effectiveSplit: CreateExpensePayload['split'] = updates.split || {
        method: existing.splitMethod || 'equal',
        memberIds:
          existing.splitMethod === 'equal'
            ? existingSplits.map(s => s.userId)
            : undefined,
        members:
          existing.splitMethod !== 'equal' &&
          existing.splitMethod !== 'personal'
            ? existingSplits.map(s => ({
                userId: s.userId,
                displayName: s.displayName,
                percentage: s.percentage,
                shares: s.shares,
                amountLocal: toMajorUnits(s.amountMinor, currency),
              }))
            : undefined,
      };
      updatedSplits = this.computeLocalSplits(
        expenseId,
        currency,
        exchangeRate,
        newAmountMinor,
        newAmountBaseMinor,
        newPaidBy,
        newPaidByName,
        effectiveSplit,
        members,
      );
    }

    await this.db.saveExpense(localUpdates, updatedSplits);

    if (options.enqueueSync !== false) {
      await syncQueue.enqueue(
        clientOperationId,
        'expense',
        expenseId,
        'UPDATE',
        updates,
        existing.tripId,
      );
    }

    await getWidgetService()
      .updateAllWidgets()
      .catch(() => {});
    if (options.enqueueSync !== false && options.autoSync !== false) {
      getSyncEngine()
        .sync(existing.tripId)
        .catch(() => {});
    }

    return { previousSnapshot };
  }

  /**
   * Queues an UPDATE sync operation after an online request failed due to offline/network error.
   */
  async enqueueUpdateSync(
    expenseId: string,
    updates: Partial<CreateExpensePayload>,
    tripId?: string,
  ): Promise<void> {
    const clientOperationId = generateUUID();
    await syncQueue.enqueue(
      clientOperationId,
      'expense',
      expenseId,
      'UPDATE',
      updates,
      tripId,
    );
    getSyncEngine()
      .sync(tripId)
      .catch(() => {});
  }

  /**
   * Deletes (archives) an expense locally and optionally queues sync.
   */
  async deleteExpenseLocally(
    expenseId: string,
    options: { enqueueSync?: boolean; autoSync?: boolean } = {},
  ): Promise<{
    previousSnapshot: { expense: LocalExpense; splits: LocalSplit[] } | null;
  }> {
    const existing = await this.db.getExpenseById(expenseId);
    if (!existing) {
      if (options.enqueueSync !== false) {
        const clientOperationId = generateUUID();
        await syncQueue.enqueue(
          clientOperationId,
          'expense',
          expenseId,
          'DELETE',
          { expenseId },
        );
        if (options.autoSync !== false) {
          getSyncEngine()
            .sync()
            .catch(() => {});
        }
      }
      return { previousSnapshot: null };
    }

    const existingSplits = await this.db.getExpenseSplits(expenseId);
    const previousSnapshot = {
      expense: { ...existing },
      splits: existingSplits.map(s => ({ ...s })),
    };

    const clientOperationId = generateUUID();

    // Soft delete locally
    await this.db.deleteExpense(expenseId, true);

    if (options.enqueueSync !== false) {
      await syncQueue.enqueue(
        clientOperationId,
        'expense',
        expenseId,
        'DELETE',
        { expenseId },
        existing.tripId,
      );
    }

    await getWidgetService()
      .updateAllWidgets()
      .catch(() => {});
    if (options.enqueueSync !== false && options.autoSync !== false) {
      getSyncEngine()
        .sync(existing.tripId)
        .catch(() => {});
    }

    return { previousSnapshot };
  }

  /**
   * Queues a DELETE sync operation after an online archive/delete failed due to network error.
   */
  async enqueueDeleteSync(expenseId: string, tripId?: string): Promise<void> {
    const clientOperationId = generateUUID();
    await syncQueue.enqueue(
      clientOperationId,
      'expense',
      expenseId,
      'DELETE',
      { expenseId },
      tripId,
    );
    getSyncEngine()
      .sync(tripId)
      .catch(() => {});
  }

  /**
   * Finds an existing local expense matching the given receipt hash within a trip.
   */
  async findExpenseByReceiptHash(
    tripId: string,
    receiptHash: string,
  ): Promise<LocalExpense | null> {
    return this.db.findExpenseByReceiptHash(tripId, receiptHash);
  }
}

export const expenseRepository = new ExpenseRepository();
