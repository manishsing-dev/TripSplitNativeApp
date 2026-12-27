import {
  useQuery,
  useMutation,
  useQueryClient,
  useInfiniteQuery,
} from '@tanstack/react-query';
import { showToast } from '../utils/toast';
import { assertSessionEpoch, getSessionEpoch } from '../db/sessionEpoch';
import { expensesApi } from '../services/api';
import { queryKeys } from './queryKeys';
import { expenseRepository } from '../repositories/expense.repository';
import { tripRepository } from '../repositories/trip.repository';
import { syncEngine } from '../sync/syncEngine';
import { isTransientOfflineError } from '../utils/networkErrors';
import { verifiedTripSpendReport } from '../utils/tripSpendReport';
import { getTripRevocationRevision } from '../db/tripRevocation';
import {
  validatedExpenseFx,
  reviewedExpenseAcknowledged,
  isExpenseRateReviewError,
  isExpenseServerStopId,
} from '../utils/expenseFxReview';

// ============================================================
// Stop Expenses (Paginated)
// ============================================================

export function useStopExpenses(stopId: string, filters?: Record<string, any>) {
  return useQuery({
    queryKey: queryKeys.expenses.byStop(stopId, filters),
    queryFn: async () => {
      try {
        const response = await expensesApi.getStopExpenses(stopId, filters);
        return response.data;
      } catch {
        const localExpenses = await expenseRepository.getExpensesByStop(stopId);
        return {
          expenses: localExpenses,
          pagination: {
            total: localExpenses.length,
            page: 1,
            pages: 1,
            limit: localExpenses.length,
            hasMore: false,
          },
        };
      }
    },
    enabled: !!stopId,
  });
}

// ============================================================
// Infinite Stop Expenses (Load More)
// ============================================================

export function useInfiniteStopExpenses(
  stopId: string,
  filters?: Record<string, any>,
) {
  return useInfiniteQuery({
    queryKey: [...queryKeys.expenses.byStop(stopId, filters), 'infinite'],
    queryFn: async ({ pageParam = 1 }) => {
      try {
        const response = await expensesApi.getStopExpenses(stopId, {
          ...filters,
          page: pageParam,
          limit: 30,
        });
        return response.data;
      } catch {
        const localExpenses = await expenseRepository.getExpensesByStop(stopId);
        return {
          expenses: localExpenses,
          pagination: {
            total: localExpenses.length,
            page: 1,
            pages: 1,
            limit: localExpenses.length,
            hasMore: false,
          },
        };
      }
    },
    getNextPageParam: (lastPage: any) => {
      if (lastPage?.pagination?.hasMore) {
        return lastPage.pagination.page + 1;
      }
      return undefined;
    },
    initialPageParam: 1,
    enabled: !!stopId,
  });
}

// ============================================================
// Stop Expense Summary (Categories & Payers)
// ============================================================

export function useStopExpenseSummary(stopId: string) {
  return useQuery({
    queryKey: [...queryKeys.expenses.byStop(stopId), 'summary'],
    queryFn: async () => {
      try {
        const response = await expensesApi.getStopExpenseSummary(stopId);
        return response.data;
      } catch {
        const localExpenses = await expenseRepository.getExpensesByStop(stopId);
        const totalAmount = localExpenses.reduce(
          (sum, e) => sum + (e.amountBase || e.amountLocal || 0),
          0,
        );
        const categories: Record<string, number> = {};
        for (const exp of localExpenses) {
          const cat = exp.category || 'other';
          categories[cat] =
            (categories[cat] || 0) + (exp.amountBase || exp.amountLocal || 0);
        }
        return {
          summary: {
            totalAmount,
            currency: localExpenses[0]?.baseCurrency || 'INR',
            categoryBreakdown: categories,
          },
        };
      }
    },
    enabled: !!stopId,
  });
}

// ============================================================
// Trip Expenses (All Stops)
// ============================================================

export function useTripExpenses(tripId: string, filters?: Record<string, any>) {
  return useQuery({
    queryKey: queryKeys.expenses.byTrip(tripId, filters),
    queryFn: async () => {
      const epoch = getSessionEpoch();
      const canonicalId = await tripRepository.getCanonicalTripId(tripId);
      assertSessionEpoch(epoch);
      const targetId = canonicalId || tripId;
      try {
        const response = await expensesApi.getTripExpenses(targetId, {
          ...filters,
          view: filters?.view || 'full',
        });
        assertSessionEpoch(epoch);
        const items = response.data?.expenses || [];
        if (items.length > 0) {
          await expenseRepository
            .reconcileServerExpenses(targetId, items)
            .catch(() => {});
        }
        assertSessionEpoch(epoch);
        return response.data;
      } catch (error) {
        assertSessionEpoch(epoch);
        if (!isTransientOfflineError(error)) throw error;
        let localExpenses = await expenseRepository.getTripExpenses(targetId);
        assertSessionEpoch(epoch);
        if (localExpenses.length === 0 && canonicalId) {
          localExpenses = await expenseRepository.getTripExpenses(tripId);
        }
        assertSessionEpoch(epoch);
        return {
          expenses: localExpenses,
          pagination: {
            total: localExpenses.length,
            page: 1,
            limit: 100,
            pages: 1,
            hasMore: false,
          },
        };
      }
    },
    enabled: !!tripId,
  });
}

// ============================================================
// Infinite Trip Expenses (Load More / Pagination)
// ============================================================

export function useInfiniteTripExpenses(
  tripId: string,
  filters?: Record<string, any>,
) {
  return useInfiniteQuery({
    queryKey: [...queryKeys.expenses.byTrip(tripId, filters), 'infinite'],
    queryFn: async ({ pageParam = 1 }) => {
      const epoch = getSessionEpoch();
      const canonicalId = await tripRepository.getCanonicalTripId(tripId);
      assertSessionEpoch(epoch);
      const targetId = canonicalId || tripId;
      try {
        const response = await expensesApi.getTripExpenses(targetId, {
          ...filters,
          page: pageParam,
          limit: 30,
        });
        assertSessionEpoch(epoch);
        if (
          response.success === false ||
          !Array.isArray(response.data?.expenses)
        ) {
          throw Object.assign(new Error('Trip expenses unavailable'), {
            statusCode: 502,
          });
        }
        return response.data;
      } catch (error) {
        assertSessionEpoch(epoch);
        if (!isTransientOfflineError(error)) throw error;
        let localExpenses = await expenseRepository.getTripExpenses(targetId);
        assertSessionEpoch(epoch);
        if (localExpenses.length === 0 && canonicalId) {
          localExpenses = await expenseRepository.getTripExpenses(tripId);
        }
        assertSessionEpoch(epoch);
        return {
          expenses: localExpenses,
          offlineSnapshot: true,
          pagination: {
            total: localExpenses.length,
            page: pageParam,
            limit: 30,
            pages: 1,
            hasMore: false,
          },
        };
      }
    },
    getNextPageParam: (lastPage: any) => {
      if (lastPage?.pagination?.hasMore) {
        return lastPage.pagination.page + 1;
      }
      return undefined;
    },
    initialPageParam: 1,
    enabled: !!tripId,
  });
}

// ============================================================
// My Expenses (Across All Trips)
// ============================================================

export function useMyExpenses(filters?: Record<string, any>) {
  return useQuery({
    queryKey: queryKeys.expenses.mine(filters),
    queryFn: async () => {
      const response = await expensesApi.getMyExpenses(filters);
      return response.data;
    },
  });
}

// ============================================================
// Infinite My Expenses
// ============================================================

export function useInfiniteMyExpenses(filters?: Record<string, any>) {
  return useInfiniteQuery({
    queryKey: [...queryKeys.expenses.mine(filters), 'infinite'],
    queryFn: async ({ pageParam = 1 }) => {
      const response = await expensesApi.getMyExpenses({
        ...filters,
        page: pageParam,
        limit: 30,
      });
      return response.data;
    },
    getNextPageParam: (lastPage: any) => {
      if (lastPage?.pagination?.hasMore) {
        return lastPage.pagination.page + 1;
      }
      return undefined;
    },
    initialPageParam: 1,
  });
}

// ============================================================
// Single Expense
// ============================================================

export function useExpense(expenseId: string) {
  return useQuery({
    queryKey: queryKeys.expenses.detail(expenseId),
    queryFn: async () => {
      const epoch = getSessionEpoch();
      const revision = getTripRevocationRevision();
      try {
        const response = await expensesApi.getExpense(expenseId);
        assertSessionEpoch(epoch);
        if (revision !== getTripRevocationRevision())
          throw new Error('Trip membership changed');
        const expense = response.data?.expense;
        if (response.success === false || !expense)
          throw Object.assign(new Error('Expense unavailable'), {
            statusCode: 502,
          });
        const existing = await expenseRepository.getLocalSnapshot(expenseId);
        assertSessionEpoch(epoch);
        if (revision !== getTripRevocationRevision())
          throw new Error('Trip membership changed');
        if (existing && existing.expense.syncStatus !== 'SYNCED') {
          const draft = await expenseRepository.getExpenseById(expenseId);
          assertSessionEpoch(epoch);
          if (revision !== getTripRevocationRevision())
            throw new Error('Trip membership changed');
          return draft || undefined;
        }
        if (!existing) {
          await expenseRepository.reconcileServerExpenses(expense.tripId, [
            expense,
          ]);
          assertSessionEpoch(epoch);
          if (revision !== getTripRevocationRevision())
            throw new Error('Trip membership changed');
        }
        return expense;
      } catch (error) {
        assertSessionEpoch(epoch);
        if (
          revision !== getTripRevocationRevision() ||
          !isTransientOfflineError(error)
        )
          throw error;
        const local = await expenseRepository.getExpenseById(expenseId);
        assertSessionEpoch(epoch);
        if (revision !== getTripRevocationRevision()) throw error;
        return local || undefined;
      }
    },
    enabled: !!expenseId,
  });
}

// ============================================================
// Create Expense
// ============================================================

export function useCreateExpense() {
  const queryClient = useQueryClient();

  return useMutation({
    onMutate: () => getSessionEpoch(),
    mutationFn: async (data: any) => {
      const epoch = getSessionEpoch();
      // 1. Write locally first WITHOUT auto-triggering background sync push to prevent dual-dispatch race
      const localExpense = await expenseRepository.createExpenseLocally(
        data,
        false,
      );
      assertSessionEpoch(epoch);
      const clientOpId = (localExpense as any).clientOperationId;

      // 2. Optimistically update local React Query cache for immediate instant feedback
      if (data.tripId) {
        queryClient.setQueriesData(
          { queryKey: queryKeys.expenses.byTrip(data.tripId) },
          (old: any) => {
            if (!old) return old;
            if (old.pages && Array.isArray(old.pages)) {
              const firstPage = old.pages[0];
              const existing = firstPage?.expenses || [];
              const deduplicated = existing.filter(
                (e: any) =>
                  e._id !== localExpense._id &&
                  e.clientOperationId !== clientOpId,
              );
              const updatedPages = [
                { ...firstPage, expenses: [localExpense, ...deduplicated] },
                ...old.pages.slice(1),
              ];
              return { ...old, pages: updatedPages };
            }
            const existing = old.expenses || [];
            const deduplicated = existing.filter(
              (e: any) =>
                e._id !== localExpense._id &&
                e.clientOperationId !== clientOpId,
            );
            return { ...old, expenses: [localExpense, ...deduplicated] };
          },
        );
      }

      // Do not dispatch a temporary stop/trip. The durable queued operation
      // retains the reviewed pair while dependent identity remaps finish.
      const localTrip = await tripRepository.getLocalTripById(data.tripId);
      assertSessionEpoch(epoch);
      if (
        !localTrip ||
        localTrip.syncStatus !== 'SYNCED' ||
        !isExpenseServerStopId(data.stopId)
      ) {
        syncEngine.sync(data.tripId).catch(() => {});
        return localExpense;
      }
      try {
        // 3. Send direct API creation with idempotency key
        const response = await expensesApi.create({
          ...data,
          clientOperationId: clientOpId,
        });
        assertSessionEpoch(epoch);
        const serverExpense = response.data?.expense;
        const review = validatedExpenseFx(data.expectedStopRate);
        if (
          response.success !== true ||
          !review ||
          !reviewedExpenseAcknowledged(serverExpense, review, data.amountLocal)
        ) {
          // An uncertain acknowledgement is not a committed ledger entry.
          // Reuse the existing durable operation receipt, never a fresh key.
          syncEngine.sync(data.tripId).catch(() => {});
          return localExpense;
        }

        // 4. Clean up sync queue & replace temporary local row in SQLite
        await expenseRepository.confirmServerExpense(
          localExpense._id,
          serverExpense,
          clientOpId,
        );
        assertSessionEpoch(epoch);

        // 5. Update cache replacing local placeholder with confirmed server entity
        if (data.tripId && serverExpense) {
          queryClient.setQueriesData(
            { queryKey: queryKeys.expenses.byTrip(data.tripId) },
            (old: any) => {
              if (!old) return old;
              if (old.pages && Array.isArray(old.pages)) {
                const updatedPages = old.pages.map((page: any) => ({
                  ...page,
                  expenses: (page?.expenses || []).map((e: any) =>
                    e._id === localExpense._id ||
                    e.clientOperationId === clientOpId
                      ? serverExpense
                      : e,
                  ),
                }));
                return { ...old, pages: updatedPages };
              }
              if (!old.expenses) return old;
              const updated = old.expenses.map((e: any) =>
                e._id === localExpense._id || e.clientOperationId === clientOpId
                  ? serverExpense
                  : e,
              );
              return { ...old, expenses: updated };
            },
          );
        }

        return serverExpense;
      } catch (error) {
        assertSessionEpoch(epoch);
        if (isExpenseRateReviewError(error)) {
          await expenseRepository.flagExpenseRateConflict(
            localExpense._id,
            clientOpId,
          );
          assertSessionEpoch(epoch);
          queryClient.invalidateQueries({
            queryKey: queryKeys.expenses.byTrip(data.tripId),
          });
          throw error;
        }
        const status =
          (error as any)?.statusCode ?? (error as any)?.response?.status;
        if (
          isTransientOfflineError(error) ||
          status === 408 ||
          status === 429 ||
          status >= 500
        ) {
          // 6. Network offline/failed: trigger background sync engine to push queued operation later
          syncEngine.sync(data.tripId).catch(() => {});
          return localExpense;
        }

        // Server validation / authorization / domain rejection (4xx/5xx): roll back optimistic local state & queue
        await expenseRepository
          .rollbackLocalCreate(localExpense._id, clientOpId)
          .catch(() => {});
        assertSessionEpoch(epoch);

        if (data.tripId) {
          queryClient.setQueriesData(
            { queryKey: queryKeys.expenses.byTrip(data.tripId) },
            (old: any) => {
              if (!old) return old;
              if (old.pages && Array.isArray(old.pages)) {
                return {
                  ...old,
                  pages: old.pages.map((page: any) => ({
                    ...page,
                    expenses: (page?.expenses || []).filter(
                      (e: any) =>
                        e._id !== localExpense._id &&
                        e.clientOperationId !== clientOpId,
                    ),
                  })),
                };
              }
              if (!old.expenses) return old;
              return {
                ...old,
                expenses: old.expenses.filter(
                  (e: any) =>
                    e._id !== localExpense._id &&
                    e.clientOperationId !== clientOpId,
                ),
              };
            },
          );
        }

        throw error;
      }
    },
    onSuccess: (expense, variables, epoch) => {
      if (epoch !== getSessionEpoch()) return;
      const tripId = expense?.tripId || variables?.tripId;
      const stopId = expense?.stopId || variables?.stopId;

      // Invalidate all relevant queries
      if (stopId) {
        queryClient.invalidateQueries({
          queryKey: ['expenses', 'stop', stopId],
        });
      }
      if (tripId) {
        queryClient.invalidateQueries({
          queryKey: ['expenses', 'trip', tripId],
        });
        queryClient.invalidateQueries({
          queryKey: queryKeys.trips.summary(tripId),
        });
        queryClient.invalidateQueries({
          queryKey: queryKeys.trips.detail(tripId),
        });
        queryClient.invalidateQueries({
          queryKey: queryKeys.settlements.detail(tripId),
        });
        queryClient.refetchQueries({ queryKey: ['expenses', 'trip', tripId] });
        queryClient.refetchQueries({
          queryKey: queryKeys.trips.detail(tripId),
        });
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
      if (expense?.syncStatus === 'PENDING') {
        showToast.info('Expense saved locally', 'Pending server confirmation.');
      } else {
        showToast.success(
          'Expense Added',
          expense?.title
            ? `"${expense.title}" recorded.`
            : 'Expense recorded successfully.',
        );
      }
    },
  });
}

// ============================================================
// Update Expense
// ============================================================

export function useUpdateExpense() {
  const queryClient = useQueryClient();

  return useMutation({
    onMutate: () => getSessionEpoch(),
    mutationFn: async ({
      expenseId,
      data,
    }: {
      expenseId: string;
      data: any;
    }) => {
      const epoch = getSessionEpoch();
      const { previousSnapshot } = await expenseRepository.updateExpenseLocally(
        expenseId,
        data,
        {
          enqueueSync: false,
          autoSync: false,
        },
      );
      assertSessionEpoch(epoch);
      try {
        const response = await expensesApi.updateExpense(expenseId, data);
        assertSessionEpoch(epoch);
        const serverExpense = response.data?.expense;
        if (serverExpense) {
          await expenseRepository
            .confirmServerExpense(expenseId, serverExpense)
            .catch(() => {});
        }
        return serverExpense;
      } catch (error) {
        assertSessionEpoch(epoch);
        if (isTransientOfflineError(error)) {
          await expenseRepository
            .enqueueUpdateSync(
              expenseId,
              data,
              previousSnapshot?.expense.tripId || data?.tripId,
            )
            .catch(() => {});
          return (await expenseRepository.getExpenseById(expenseId)) as any;
        }
        if (previousSnapshot) {
          await expenseRepository
            .restoreLocalSnapshot(
              previousSnapshot.expense,
              previousSnapshot.splits,
            )
            .catch(() => {});
        }
        throw error;
      }
    },
    onSuccess: (expense, variables, epoch) => {
      if (epoch !== getSessionEpoch()) return;
      const tripId = expense?.tripId || variables?.data?.tripId;
      const stopId = expense?.stopId || variables?.data?.stopId;
      const expenseId = expense?._id || variables?.expenseId;

      if (expenseId) {
        queryClient.invalidateQueries({
          queryKey: queryKeys.expenses.detail(expenseId),
        });
      }
      if (stopId) {
        queryClient.invalidateQueries({
          queryKey: ['expenses', 'stop', stopId],
        });
      }
      if (tripId) {
        queryClient.invalidateQueries({
          queryKey: ['expenses', 'trip', tripId],
        });
        queryClient.invalidateQueries({
          queryKey: queryKeys.trips.summary(tripId),
        });
        queryClient.invalidateQueries({
          queryKey: queryKeys.trips.detail(tripId),
        });
        queryClient.invalidateQueries({
          queryKey: queryKeys.settlements.detail(tripId),
        });
        queryClient.refetchQueries({ queryKey: ['expenses', 'trip', tripId] });
        queryClient.refetchQueries({
          queryKey: queryKeys.trips.detail(tripId),
        });
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
      showToast.success(
        'Expense Updated',
        expense?.title
          ? `"${expense.title}" updated.`
          : 'Expense updated successfully.',
      );
    },
  });
}

// ============================================================
// Archive Expense (Soft Delete)
// ============================================================

export function useArchiveExpense() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (expenseId: string) => {
      const expense = await expenseRepository.getExpenseById(expenseId);
      const { previousSnapshot } = await expenseRepository.deleteExpenseLocally(
        expenseId,
        {
          enqueueSync: false,
          autoSync: false,
        },
      );
      try {
        await expensesApi.archiveExpense(expenseId);
      } catch (error) {
        if (isTransientOfflineError(error)) {
          await expenseRepository
            .enqueueDeleteSync(expenseId, expense?.tripId)
            .catch(() => {});
          return expense;
        }
        if (previousSnapshot) {
          await expenseRepository
            .restoreLocalSnapshot(
              previousSnapshot.expense,
              previousSnapshot.splits,
            )
            .catch(() => {});
        }
        throw error;
      }
      return expense;
    },
    onSuccess: expense => {
      if (expense) {
        if (expense.stopId) {
          queryClient.invalidateQueries({
            queryKey: ['expenses', 'stop', expense.stopId],
          });
        }
        if (expense.tripId) {
          queryClient.invalidateQueries({
            queryKey: ['expenses', 'trip', expense.tripId],
          });
          queryClient.invalidateQueries({
            queryKey: queryKeys.trips.summary(expense.tripId),
          });
          queryClient.invalidateQueries({
            queryKey: queryKeys.trips.detail(expense.tripId),
          });
          queryClient.invalidateQueries({
            queryKey: queryKeys.settlements.detail(expense.tripId),
          });
          queryClient.refetchQueries({
            queryKey: ['expenses', 'trip', expense.tripId],
          });
          queryClient.refetchQueries({
            queryKey: queryKeys.trips.detail(expense.tripId),
          });
        }
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
      showToast.success(
        'Expense Archived',
        'The expense was moved to archive.',
      );
    },
    onError: (error: any) => {
      showToast.fromError(error, 'Failed to Archive Expense');
    },
  });
}

// ============================================================
// Unarchive Expense
// ============================================================

export function useUnarchiveExpense() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (expenseId: string) => {
      const expenseResponse = await expensesApi.getExpense(expenseId);
      const expense = expenseResponse.data?.expense;

      await expensesApi.unarchiveExpense(expenseId);

      return expense;
    },
    onSuccess: expense => {
      if (expense) {
        if (expense.stopId) {
          queryClient.invalidateQueries({
            queryKey: ['expenses', 'stop', expense.stopId],
          });
        }
        if (expense.tripId) {
          queryClient.invalidateQueries({
            queryKey: ['expenses', 'trip', expense.tripId],
          });
          queryClient.invalidateQueries({
            queryKey: queryKeys.trips.summary(expense.tripId),
          });
          queryClient.invalidateQueries({
            queryKey: queryKeys.trips.detail(expense.tripId),
          });
          queryClient.invalidateQueries({
            queryKey: queryKeys.settlements.detail(expense.tripId),
          });
          queryClient.refetchQueries({
            queryKey: ['expenses', 'trip', expense.tripId],
          });
          queryClient.refetchQueries({
            queryKey: queryKeys.trips.detail(expense.tripId),
          });
        }
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
      showToast.success('Expense Restored', 'The expense is active again.');
    },
    onError: (error: any) => {
      showToast.fromError(error, 'Failed to Restore Expense');
    },
  });
}

// ============================================================
// Delete Expense Permanent
// ============================================================

export function useDeleteExpensePermanent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (expenseId: string) => {
      const expense = await expenseRepository.getExpenseById(expenseId);
      const { previousSnapshot } = await expenseRepository.deleteExpenseLocally(
        expenseId,
        {
          enqueueSync: false,
          autoSync: false,
        },
      );
      try {
        await expensesApi.deleteExpensePermanent(expenseId);
      } catch (error) {
        if (isTransientOfflineError(error)) {
          await expenseRepository
            .enqueueDeleteSync(expenseId, expense?.tripId)
            .catch(() => {});
          return expense;
        }
        if (previousSnapshot) {
          await expenseRepository
            .restoreLocalSnapshot(
              previousSnapshot.expense,
              previousSnapshot.splits,
            )
            .catch(() => {});
        }
        throw error;
      }
      return expense;
    },
    onSuccess: expense => {
      if (expense) {
        if (expense.stopId) {
          queryClient.invalidateQueries({
            queryKey: ['expenses', 'stop', expense.stopId],
          });
        }
        if (expense.tripId) {
          queryClient.invalidateQueries({
            queryKey: ['expenses', 'trip', expense.tripId],
          });
          queryClient.invalidateQueries({
            queryKey: queryKeys.trips.summary(expense.tripId),
          });
          queryClient.invalidateQueries({
            queryKey: queryKeys.trips.detail(expense.tripId),
          });
          queryClient.invalidateQueries({
            queryKey: queryKeys.settlements.detail(expense.tripId),
          });
          queryClient.refetchQueries({
            queryKey: ['expenses', 'trip', expense.tripId],
          });
          queryClient.refetchQueries({
            queryKey: queryKeys.trips.detail(expense.tripId),
          });
        }
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
      showToast.success(
        'Expense Deleted',
        'The expense has been permanently deleted.',
      );
    },
    onError: (error: any) => {
      showToast.fromError(error, 'Failed to Delete Expense');
    },
  });
}

// ============================================================
// Mark Split as Paid
// ============================================================

export function useMarkSplitPaid() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      expenseId,
      userId,
      paymentId,
    }: {
      expenseId: string;
      userId: string;
      paymentId?: string;
    }) => {
      const response = await expensesApi.markSplitPaid(
        expenseId,
        userId,
        paymentId,
      );
      return response.data;
    },
    onSuccess: (data, { expenseId }) => {
      // Always refresh the expense detail itself
      queryClient.invalidateQueries({
        queryKey: queryKeys.expenses.detail(expenseId),
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });

      // If the API returned the updated expense with tripId, invalidate trip/settlement queries too
      const tripId = (data as any)?.expense?.tripId;
      if (tripId) {
        queryClient.invalidateQueries({
          queryKey: queryKeys.trips.summary(tripId),
        });
        queryClient.invalidateQueries({
          queryKey: queryKeys.trips.detail(tripId),
        });
        queryClient.invalidateQueries({
          queryKey: queryKeys.settlements.detail(tripId),
        });
        queryClient.invalidateQueries({
          queryKey: queryKeys.expenses.byTrip(tripId),
        });
      } else {
        // Fallback: invalidate ALL settlements and trips so nothing stays stale
        queryClient.invalidateQueries({ queryKey: ['settlements'] });
        queryClient.invalidateQueries({ queryKey: ['trips'] });
      }

      // Also invalidate the dashboard and notifications if cached
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

// ============================================================
// Trip Analytics
// ============================================================

export function useTripAnalytics(tripId: string) {
  return useQuery({
    queryKey: [...queryKeys.expenses.byTrip(tripId), 'analytics'],
    queryFn: async () => {
      const epoch = getSessionEpoch();
      const revision = getTripRevocationRevision();
      const target =
        (await tripRepository.getCanonicalTripId(tripId)) || tripId;
      assertSessionEpoch(epoch);
      if (revision !== getTripRevocationRevision())
        throw new Error('Trip membership changed; refresh analytics');
      const response = await expensesApi.getTripAnalytics(target);
      assertSessionEpoch(epoch);
      if (revision !== getTripRevocationRevision())
        throw new Error('Trip membership changed; refresh analytics');
      const report =
        response.success === true
          ? verifiedTripSpendReport(response.data)
          : null;
      if (!report) throw new Error('Trip spend analytics unavailable');
      return report;
    },
    enabled: !!tripId,
    retry: false,
  });
}

// ============================================================
// Comments
// ============================================================

export function useAddComment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      expenseId,
      content,
    }: {
      expenseId: string;
      content: string;
    }) => {
      const response = await expensesApi.addComment(expenseId, content);
      return response.data;
    },
    onSuccess: (data, { expenseId }) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.expenses.detail(expenseId),
      });
    },
  });
}

export function useDeleteComment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      expenseId,
      commentId,
    }: {
      expenseId: string;
      commentId: string;
    }) => {
      const response = await expensesApi.deleteComment(expenseId, commentId);
      return response.data;
    },
    onSuccess: (data, { expenseId }) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.expenses.detail(expenseId),
      });
    },
  });
}
