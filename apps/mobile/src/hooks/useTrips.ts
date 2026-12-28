import {
  useQuery,
  useMutation,
  useQueryClient,
  useInfiniteQuery,
} from '@tanstack/react-query';
import {
  AccountSessionChangedError,
  assertSessionEpoch,
  getSessionEpoch,
} from '../db/sessionEpoch';
import { tripsApi } from '../services/api';
import { getPassportTrip } from '../components/trips/detail/passportModel';
import { queryKeys } from './queryKeys';
import { showToast } from '../utils/toast';
import { tripRepository } from '../repositories/trip.repository';
import { expenseRepository } from '../repositories/expense.repository';
import { syncEngine } from '../sync/syncEngine';
import { isTransientOfflineError } from '../utils/networkErrors';
import { toMajorUnits } from '../utils/money/money';
import { CURRENCY_CONFIGS } from '../utils/money/money.types';

// Raw rows have only minor units, so an unknown legacy exponent cannot
// safely be recovered. These additional explicit backend currency specs
// match the historical native two-decimal writer. Legacy OMR/BHD/KRW/VND
// rows without a major-unit snapshot are not reinterpreted.
const verifiedLegacyTwoDecimal = new Set(['CHF', 'SAR', 'MYR', 'IDR', 'PHP']);
function cachedTripMajor(minor: number, currency: string): number {
  if (
    !Number.isSafeInteger(minor) ||
    typeof currency !== 'string' ||
    (!Object.prototype.hasOwnProperty.call(CURRENCY_CONFIGS, currency) &&
      !verifiedLegacyTwoDecimal.has(currency))
  ) {
    throw new Error('Cached trip amount unavailable');
  }
  return toMajorUnits(minor, currency);
}

// ============================================================
// Trip Templates
// ============================================================

export function useTripTemplates() {
  return useQuery({
    queryKey: queryKeys.trips.templates,
    queryFn: async () => {
      const response = await tripsApi.getTemplates();
      return response.data?.templates || [];
    },
    staleTime: Infinity, // Templates rarely change
  });
}

// ============================================================
// My Trips List
// ============================================================

export function useMyTrips(filters?: {
  status?: string;
  includeArchived?: boolean;
  searchName?: string;
  searchUser?: string;
  dateRange?: string;
}) {
  return useInfiniteQuery({
    queryKey: queryKeys.trips.list(filters),
    queryFn: async ({ pageParam = 1 }) => {
      const epoch = getSessionEpoch();
      try {
        const response = await tripsApi.getMyTrips({
          ...filters,
          page: pageParam,
          limit: 10,
          includeStats: pageParam === 1 ? 'true' : 'false',
        });
        assertSessionEpoch(epoch);
        if (response.data?.trips) {
          await tripRepository
            .reconcileServerTrips(response.data.trips)
            .catch(() => {});
        }
        assertSessionEpoch(epoch);
        return response.data; // returns { trips, pagination, stats }
      } catch (error) {
        assertSessionEpoch(epoch);
        if (!isTransientOfflineError(error)) throw error;
        const localTrips = await tripRepository.getLocalTrips();
        assertSessionEpoch(epoch);
        if (localTrips.length === 0) {
          throw error;
        }
        const mappedTrips = await Promise.all(
          localTrips.map(async lt => {
            const financialReviewRequired =
              await expenseRepository.hasFinancialConflict(lt.id);
            assertSessionEpoch(epoch);
            if (lt.rawJson) {
              try {
                const parsed = JSON.parse(lt.rawJson);
                return financialReviewRequired
                  ? {
                      ...parsed,
                      totalSpentBase: null,
                      financialReviewRequired: true,
                    }
                  : parsed;
              } catch {}
            }
            return {
              _id: lt.id,
              title: lt.title,
              description: lt.description,
              coverImage: lt.coverImage,
              startDate: lt.startDate,
              endDate: lt.endDate,
              status: lt.status,
              baseCurrency: lt.baseCurrency,
              totalBudget: cachedTripMajor(
                lt.totalBudgetMinor,
                lt.baseCurrency,
              ),
              totalSpentBase: financialReviewRequired
                ? null
                : cachedTripMajor(lt.totalSpentMinor, lt.baseCurrency),
              financialReviewRequired,
              members: [],
              stops: [],
            };
          }),
        );
        assertSessionEpoch(epoch);
        return {
          trips: mappedTrips,
          pagination: {
            page: pageParam,
            totalPages: 1,
            total: mappedTrips.length,
            hasMore: false,
          },
          stats: {},
        } as any;
      }
    },
    getNextPageParam: lastPage => {
      const pagination = lastPage?.pagination;
      if (!pagination) return undefined;
      const currentPage = Number(pagination.page ?? 1);
      const totalPages = Number(pagination.totalPages ?? pagination.pages ?? 1);
      if (pagination.hasMore === true || currentPage < totalPages) {
        return currentPage + 1;
      }
      return undefined;
    },
    initialPageParam: 1,
    retry: (count, error) =>
      !(error instanceof AccountSessionChangedError) && count < 1,
  });
}

// ============================================================
// Latest Trip (Independent of filters)
// ============================================================

export function useLatestTrip() {
  return useQuery({
    queryKey: queryKeys.trips.latest,
    queryFn: async () => {
      const epoch = getSessionEpoch();
      try {
        const response = await tripsApi.getMyTrips({
          limit: 1,
          includeStats: 'false',
        });
        assertSessionEpoch(epoch);
        return response.data?.trips?.[0] || null;
      } catch (error) {
        assertSessionEpoch(epoch);
        if (!isTransientOfflineError(error)) throw error;
        const localTrips = await tripRepository.getLocalTrips();
        assertSessionEpoch(epoch);
        const latest = localTrips[0];
        if (!latest?.rawJson) return null;
        const review = await expenseRepository.hasFinancialConflict(latest.id);
        assertSessionEpoch(epoch);
        const parsed = JSON.parse(latest.rawJson);
        return review
          ? { ...parsed, totalSpentBase: null, financialReviewRequired: true }
          : parsed;
      }
    },
  });
}

// ============================================================
// Single Trip
// ============================================================

export function useTrip(tripId: string) {
  return useQuery({
    queryKey: queryKeys.trips.detail(tripId),
    queryFn: async () => {
      const epoch = getSessionEpoch();
      let canonicalId: string | null;
      try {
        canonicalId = await tripRepository.getCanonicalTripId(tripId);
      } catch (error: any) {
        if (epoch !== getSessionEpoch()) return null;
        if (error?.statusCode !== 403) throw error;
        try {
          const { reauthorizeRevokedTrip } =
            require('../services/tripMembershipReauthorization') as typeof import('../services/tripMembershipReauthorization');
          const fresh = await reauthorizeRevokedTrip(tripId, epoch);
          assertSessionEpoch(epoch);
          return fresh;
        } catch (reauthError: any) {
          if (epoch !== getSessionEpoch()) return null;
          const status =
            reauthError?.statusCode ?? reauthError?.response?.status;
          if ([401, 403, 404, 410].includes(status)) return null;
          throw reauthError;
        }
      }
      if (epoch !== getSessionEpoch()) return null;
      const targetId = canonicalId || tripId;
      try {
        const response = await tripsApi.getTrip(targetId);
        if (epoch !== getSessionEpoch()) return null;
        if (response.data?.trip) {
          await tripRepository
            .reconcileServerTrips([response.data.trip])
            .catch(() => {});
        }
        return epoch === getSessionEpoch()
          ? (response.data?.trip ?? null)
          : null;
      } catch (error: any) {
        if (epoch !== getSessionEpoch()) return null;
        const status =
          error?.statusCode ?? error?.response?.status ?? error?.status;
        // Server denial or removal must evict a previously successful detail.
        if ([401, 403, 404, 410].includes(status)) return null;
        if (!isTransientOfflineError(error)) throw error;
        let local = await tripRepository.getLocalTripById(targetId);
        if (epoch !== getSessionEpoch()) return null;
        if (!local && canonicalId) {
          local = await tripRepository.getLocalTripById(tripId);
          if (epoch !== getSessionEpoch()) return null;
        }
        if (local && (await expenseRepository.hasFinancialConflict(local.id))) {
          assertSessionEpoch(epoch);
          throw Object.assign(
            new Error('Cached trip financial summary requires review'),
            { statusCode: 409 },
          );
        }
        assertSessionEpoch(epoch);
        if (local?.rawJson) {
          try {
            const parsed = JSON.parse(local.rawJson);
            if (parsed) {
              if (!parsed.stops || parsed.stops.length === 0) {
                parsed.stops = [
                  {
                    _id: `stop_${local.id}`,
                    _localPlaceholder: true,
                    title: 'General',
                    currency: local.baseCurrency || 'INR',
                    currentExchangeRate: 1,
                  },
                ];
              }
              return parsed;
            }
          } catch {}
        }
        if (!local) return null;
        const members = await tripRepository.getLocalTripMembers(local.id);
        if (epoch !== getSessionEpoch()) return null;
        return {
          _id: local.id,
          title: local.title,
          description: local.description,
          coverImage: local.coverImage,
          startDate: local.startDate,
          endDate: local.endDate,
          status: local.status,
          baseCurrency: local.baseCurrency,
          totalBudget: cachedTripMajor(
            local.totalBudgetMinor,
            local.baseCurrency,
          ),
          totalSpentBase: cachedTripMajor(
            local.totalSpentMinor,
            local.baseCurrency,
          ),
          members: members.map(m => ({
            userId: m.userId,
            displayName: m.displayName,
            role: m.role,
            isActive: m.isActive,
            totalPaidBase: cachedTripMajor(
              m.totalPaidMinor,
              local.baseCurrency,
            ),
            totalOwesBase: cachedTripMajor(
              m.totalOwesMinor,
              local.baseCurrency,
            ),
          })),
          stops: [
            {
              _id: `stop_${local.id}`,
              _localPlaceholder: true,
              title: 'General',
              currency: local.baseCurrency || 'INR',
              currentExchangeRate: 1,
            },
          ],
        } as any;
      }
    },
    enabled: !!tripId,
  });
}

// ============================================================
// Trip Summary (Dashboard)
// ============================================================

export function useTripSummary(tripId: string) {
  return useQuery({
    queryKey: queryKeys.trips.summary(tripId),
    queryFn: async () => {
      const epoch = getSessionEpoch();
      const canonicalId = await tripRepository.getCanonicalTripId(tripId);
      assertSessionEpoch(epoch);
      const targetId = canonicalId || tripId;
      try {
        const response = await tripsApi.getTripSummary(targetId);
        assertSessionEpoch(epoch);
        const summary = (response.data as { summary?: any })?.summary;
        if (
          response.success === false ||
          !summary ||
          summary.tripId !== targetId ||
          typeof summary.baseCurrency !== 'string' ||
          !Number.isFinite(summary.totalSpentBase)
        ) {
          throw Object.assign(new Error('Trip summary unavailable'), {
            statusCode: 502,
          });
        }
        return summary;
      } catch (error) {
        assertSessionEpoch(epoch);
        if (!isTransientOfflineError(error)) throw error;
        let localTrip = await tripRepository.getLocalTripById(targetId);
        assertSessionEpoch(epoch);
        if (!localTrip && canonicalId) {
          localTrip = await tripRepository.getLocalTripById(tripId);
          assertSessionEpoch(epoch);
        }
        if (
          !localTrip ||
          !/^[A-Z]{3}$/.test(localTrip.baseCurrency) ||
          !Number.isSafeInteger(localTrip.totalSpentMinor) ||
          !Number.isSafeInteger(localTrip.totalBudgetMinor)
        )
          throw error;
        if (await expenseRepository.hasFinancialConflict(localTrip.id))
          throw Object.assign(
            new Error('Cached trip financial summary requires review'),
            { statusCode: 409 },
          );
        assertSessionEpoch(epoch);
        const members = await tripRepository.getLocalTripMembers(localTrip.id);
        assertSessionEpoch(epoch);
        // Lazy auth-store access avoids a native Firebase/DI import cycle on startup.
        const { useAuthStore } =
          require('../stores/auth.store') as typeof import('../stores/auth.store');
        const account = useAuthStore.getState().user;
        const ids = new Set(
          [account?._id, account?.firebaseUid, (account as any)?.id].filter(
            Boolean,
          ),
        );
        if (!members.some(member => member.isActive && ids.has(member.userId)))
          throw error;
        // Use the account's cached trip aggregate (minor units), never an
        // incomplete expense page or unrelated local currency as a total.
        const currency = localTrip.baseCurrency;
        return {
          tripId: localTrip.id,
          title: localTrip.title,
          baseCurrency: currency,
          status: localTrip.status,
          startDate: localTrip.startDate,
          endDate: localTrip.endDate,
          totalSpentBase: cachedTripMajor(localTrip.totalSpentMinor, currency),
          totalBudget: cachedTripMajor(localTrip.totalBudgetMinor, currency),
          offlineSnapshot: true,
          members: members
            .filter(
              member =>
                member.isActive &&
                Number.isSafeInteger(member.totalPaidMinor) &&
                Number.isSafeInteger(member.totalOwesMinor),
            )
            .map(member => ({
              userId: member.userId,
              displayName: member.displayName,
              role: member.role,
              photoURL: member.photoURL,
              totalPaidBase: cachedTripMajor(member.totalPaidMinor, currency),
              totalOwesBase: cachedTripMajor(member.totalOwesMinor, currency),
              netBalance: cachedTripMajor(
                member.totalPaidMinor - member.totalOwesMinor,
                currency,
              ),
            })),
        };
      }
    },
    enabled: !!tripId,
    staleTime: 1000 * 30,
  });
}

// ============================================================
// Trip Story
// ============================================================

function useStoryIdentity(tripId: string) {
  // Lazy store load preserves the existing Firebase/DI initialization order.
  const { useAuthStore } =
    require('../stores/auth.store') as typeof import('../stores/auth.store');
  const user = useAuthStore(state => state.user);
  const authenticated = useAuthStore(state => state.isAuthenticated);
  const { useCollaborationScope, currentCollaborationScope } =
    require('./useCollaborationScope') as typeof import('./useCollaborationScope');
  const scope = useCollaborationScope();
  const owner = scope.userId;
  const epoch = scope.revision;
  const current = () => {
    const next = currentCollaborationScope();
    return (
      next.userId === owner &&
      next.revision === epoch &&
      next.region === scope.region &&
      next.regionRevision === scope.regionRevision
    );
  };
  return {
    user,
    epoch,
    current,
    active: Boolean(
      authenticated &&
      user &&
      user.isActive !== false &&
      owner !== 'anon' &&
      tripId &&
      (user._id || (user as { id?: string }).id) === owner,
    ),
    identityKey: JSON.stringify([
      owner,
      epoch,
      scope.region,
      scope.regionRevision,
      tripId,
    ]),
  };
}

/** Read fresh API detail without offline fallback; store only the limited passport model. */
export function usePrivateTripPassport(tripId: string) {
  const identity = useStoryIdentity(tripId);
  const q = useQuery({
    queryKey: ['trips', 'private-passport', identity.identityKey],
    enabled: identity.active,
    refetchOnWindowFocus: true,
    refetchOnMount: 'always',
    staleTime: 0,
    gcTime: 0,
    retry: false,
    queryFn: async () => {
      if (!identity.current()) throw new Error('Trip scope changed');
      const response = await tripsApi.getTrip(tripId);
      assertSessionEpoch(identity.epoch);
      if (!identity.current() || response.success !== true)
        throw new Error('Trip access could not be verified');
      return getPassportTrip(
        tripId,
        response.data?.trip as unknown as Record<string, unknown>,
        identity.user as unknown as Record<string, unknown>,
      );
    },
  });
  const isChecking = identity.active && (q.isPending || q.isFetching);
  return {
    passport:
      identity.active && identity.current() && q.isSuccess && !isChecking
        ? (q.data ?? null)
        : null,
    isChecking,
    isUnavailable:
      !identity.active ||
      !identity.current() ||
      q.isError ||
      (q.isSuccess && !q.data),
    identityKey: identity.identityKey,
    refetch: () => (identity.active ? q.refetch() : Promise.resolve()),
  };
}

export function useTripStory(tripId: string) {
  const identity = useStoryIdentity(tripId);
  const query = useQuery({
    queryKey: [...queryKeys.trips.story(tripId), identity.identityKey],
    queryFn: async () => {
      if (!identity.current()) throw new Error('Trip scope changed');
      const response = await tripsApi.getTripStory(tripId);
      assertSessionEpoch(identity.epoch);
      if (!identity.current() || response.success !== true)
        throw new Error('Story access could not be verified');
      return (response.data as { story?: any })?.story ?? null;
    },
    enabled: identity.active,
    refetchOnWindowFocus: true,
    refetchOnMount: 'always',
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  return {
    ...query,
    data:
      identity.active &&
      identity.current() &&
      query.isSuccess &&
      !query.isFetching
        ? query.data
        : undefined,
  };
}

// ============================================================
// Trip Members
// ============================================================

export function useTripMembers(tripId: string) {
  return useQuery({
    queryKey: queryKeys.trips.members(tripId),
    queryFn: async () => {
      try {
        const response = await tripsApi.getMembers(tripId);
        return response.data;
      } catch {
        const members = await tripRepository.getLocalTripMembers(tripId);
        return { members } as any;
      }
    },
    enabled: !!tripId,
  });
}

// ============================================================
// Create Trip (from template or manual) — Offline First
// ============================================================

export function useCreateTrip() {
  const queryClient = useQueryClient();

  return useMutation({
    meta: { skipGlobalToast: true },
    mutationFn: async ({
      template,
      data,
    }: {
      template?: string;
      data: any;
    }) => {
      // 1. Create trip locally in SQLite first (offline-first)
      const localTrip = await tripRepository.createTripLocally(
        data,
        false,
        template,
      );
      const clientOpId = localTrip.clientOperationId;

      let parsedTrip: any = null;
      if (localTrip.rawJson) {
        try {
          parsedTrip = JSON.parse(localTrip.rawJson);
        } catch {}
      }
      const fallbackTrip = parsedTrip || {
        _id: localTrip.id,
        title: localTrip.title,
        description: localTrip.description,
        coverImage: localTrip.coverImage,
        startDate: localTrip.startDate,
        endDate: localTrip.endDate,
        status: localTrip.status,
        baseCurrency: localTrip.baseCurrency,
        // This row was just written by the current local writer, so invert
        // its exact conversion without reinterpreting historical data.
        totalBudget: toMajorUnits(
          localTrip.totalBudgetMinor,
          localTrip.baseCurrency,
        ),
        totalSpentBase: 0,
        members: [],
        stops: [
          {
            _id: `stop_${localTrip.id}`,
            title: 'General',
            currency: localTrip.baseCurrency || 'INR',
            currentExchangeRate: 1,
          },
        ],
      };

      // 2. Optimistically update local React Query cache
      queryClient.setQueryData(
        queryKeys.trips.detail(localTrip.id),
        fallbackTrip,
      );
      queryClient.setQueriesData(
        { queryKey: queryKeys.trips.all },
        (old: any) => {
          if (!old) return old;
          if (old.pages && Array.isArray(old.pages)) {
            const firstPage = old.pages[0];
            const existing = firstPage?.trips || [];
            const updated = [
              fallbackTrip,
              ...existing.filter((t: any) => t._id !== localTrip.id),
            ];
            return {
              ...old,
              pages: [{ ...firstPage, trips: updated }, ...old.pages.slice(1)],
            };
          }
          if (old.trips && Array.isArray(old.trips)) {
            return {
              ...old,
              trips: [
                fallbackTrip,
                ...old.trips.filter((t: any) => t._id !== localTrip.id),
              ],
            };
          }
          return old;
        },
      );

      try {
        // 3. Attempt direct creation if online
        let response: any;
        if (template) {
          response = await tripsApi.createFromTemplate(template, {
            ...data,
            clientOperationId: clientOpId,
          });
        } else {
          response = await tripsApi.create({
            ...data,
            clientOperationId: clientOpId,
          });
        }
        const serverTrip = response.data?.trip;

        if (serverTrip) {
          await tripRepository.confirmServerTrip(
            localTrip.id,
            serverTrip,
            clientOpId,
          );
          queryClient.setQueryData(
            queryKeys.trips.detail(serverTrip._id),
            serverTrip,
          );
          return serverTrip;
        }
        return fallbackTrip;
      } catch (err: any) {
        if (isTransientOfflineError(err)) {
          // If offline or network error, keep queued and return local fallback trip
          syncEngine.sync(localTrip.id).catch(() => {});
          return fallbackTrip;
        }
        await tripRepository
          .rollbackLocalTripCreate(localTrip.id, clientOpId)
          .catch(() => {});
        queryClient.removeQueries({
          queryKey: queryKeys.trips.detail(localTrip.id),
        });
        queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
        throw err;
      }
    },
    onSuccess: trip => {
      queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.trips.latest });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      if (trip?._id) {
        queryClient.invalidateQueries({
          queryKey: queryKeys.trips.detail(trip._id),
        });
      }
    },
  });
}

// ============================================================
// Update Trip
// ============================================================

export function useUpdateTrip() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ tripId, data }: { tripId: string; data: any }) => {
      const canonicalId = await tripRepository
        .getCanonicalTripId(tripId)
        .catch(() => null);
      const targetId = canonicalId || tripId;
      const localResult = await tripRepository
        .updateTripLocally(targetId, data, {
          enqueueSync: false,
          autoSync: false,
        })
        .catch(() => null);
      try {
        const response = await tripsApi.updateTrip(targetId, data);
        const serverTrip = response.data?.trip;
        if (serverTrip) {
          await tripRepository
            .reconcileServerTrips([serverTrip], { force: true })
            .catch(() => {});
        }
        return serverTrip;
      } catch (err: any) {
        if (isTransientOfflineError(err)) {
          if (localResult) {
            await tripRepository
              .enqueueTripUpdateSync(localResult.resolvedId, data)
              .catch(() => {});
          }
          const local = await tripRepository.getLocalTripById(targetId);
          return local
            ? local.rawJson
              ? JSON.parse(local.rawJson)
              : local
            : null;
        }
        if (localResult?.previousSnapshot) {
          await tripRepository
            .restoreLocalTripSnapshot(localResult.previousSnapshot)
            .catch(() => {});
        }
        throw err;
      }
    },
    onSuccess: (_, { tripId }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.trips.latest });
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.summary(tripId),
      });
      queryClient.invalidateQueries({ queryKey: ['invitations'] });
      showToast.success('Trip Updated', 'Trip details saved successfully.');
    },
  });
}

export function useArchiveTrip() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (tripId: string) => {
      try {
        return await tripsApi.archiveTrip(tripId);
      } catch (err: any) {
        if (isTransientOfflineError(err)) {
          await tripRepository
            .archiveTripLocally(tripId, { enqueueSync: true, permanent: false })
            .catch(() => {});
          return { success: true } as any;
        }
        throw err;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      showToast.success('Trip Archived', 'The trip was moved to archive.');
    },
  });
}

export function useUnarchiveTrip() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (tripId: string) => {
      return tripsApi.unarchiveTrip(tripId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      showToast.success('Trip Restored', 'The trip is active again.');
    },
  });
}

export function useDeleteTripPermanent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (tripId: string) => {
      return tripsApi.deleteTripPermanent(tripId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      showToast.success(
        'Trip Deleted',
        'The trip has been permanently deleted.',
      );
    },
  });
}

// ============================================================
// Join Trip via Invite
// ============================================================

export function useJoinTrip() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (inviteCode: string) => {
      const response = await tripsApi.joinTrip(inviteCode);
      return response.data?.joinRequest;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      showToast.success(
        'Request Sent! ✉️',
        'Your request has been sent to the trip admin.',
      );
    },
  });
}

// ============================================================
// Stop Management
// ============================================================

export function useAddStop() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ tripId, data }: { tripId: string; data: any }) => {
      const canonicalId = await tripRepository
        .getCanonicalTripId(tripId)
        .catch(() => null);
      const targetId = canonicalId || tripId;
      try {
        const response = await tripsApi.addStop(targetId, data);
        if (response.data?.stop) {
          const stopId = response.data.stop._id || response.data.stop.id || '';
          await tripRepository
            .confirmServerStop(stopId, targetId, response.data.stop)
            .catch(() => {});
        }
        return response.data;
      } catch (err: any) {
        if (isTransientOfflineError(err)) {
          const { stop } = await tripRepository.addStopLocally(targetId, data, {
            enqueueSync: true,
            autoSync: false,
          });
          return { stop };
        }
        throw err;
      }
    },
    meta: { skipGlobalToast: true },
    onSuccess: (_, { tripId }) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.summary(tripId),
      });
      showToast.success('Stop Added! 📍', 'New destination added to the trip.');
    },
  });
}

export function useUpdateStop() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      stopId,
      data,
    }: {
      tripId: string;
      stopId: string;
      data: any;
    }) => {
      const canonicalTripId = await tripRepository
        .getCanonicalTripId(tripId)
        .catch(() => null);
      const targetTripId = canonicalTripId || tripId;
      const canonicalStopId = await tripRepository
        .getCanonicalStopId(stopId)
        .catch(() => null);
      const targetStopId = canonicalStopId || stopId;

      try {
        const response = await tripsApi.updateStop(
          targetTripId,
          targetStopId,
          data,
        );
        if (response.data?.stop) {
          await tripRepository
            .updateStopLocally(targetTripId, targetStopId, response.data.stop, {
              enqueueSync: false,
            })
            .catch(() => {});
        }
        return response.data?.stop;
      } catch (err: any) {
        if (isTransientOfflineError(err)) {
          return tripRepository.updateStopLocally(
            targetTripId,
            targetStopId,
            data,
            { enqueueSync: true },
          );
        }
        throw err;
      }
    },
    onSuccess: (_, { tripId }) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      showToast.success(
        'Stop Updated 📍',
        'Destination details saved successfully.',
      );
    },
  });
}

export function useUpdateStopRate() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      stopId,
      data,
    }: {
      tripId: string;
      stopId: string;
      data: any;
    }) => {
      const response = await tripsApi.updateStopRate(tripId, stopId, data);
      return response.data;
    },
    onSuccess: (_, { tripId }) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      showToast.success(
        'Exchange Rate Saved 💱',
        'Currency exchange rate updated.',
      );
    },
  });
}

export function useReorderStops() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      stopIds,
    }: {
      tripId: string;
      stopIds: string[];
    }) => {
      const response = await tripsApi.reorderStops(tripId, stopIds);
      return response.data?.stops;
    },
    onSuccess: (_, { tripId }) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      showToast.info('Itinerary Updated', 'Stops reordered.');
    },
  });
}

export function useDeleteStop() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      stopId,
    }: {
      tripId: string;
      stopId: string;
    }) => {
      const canonicalTripId = await tripRepository
        .getCanonicalTripId(tripId)
        .catch(() => null);
      const targetTripId = canonicalTripId || tripId;
      const canonicalStopId = await tripRepository
        .getCanonicalStopId(stopId)
        .catch(() => null);
      const targetStopId = canonicalStopId || stopId;

      try {
        const res = await tripsApi.deleteStop(targetTripId, targetStopId);
        await tripRepository
          .deleteStopLocally(targetTripId, targetStopId, { enqueueSync: false })
          .catch(() => {});
        return res;
      } catch (err: any) {
        if (isTransientOfflineError(err)) {
          await tripRepository
            .deleteStopLocally(targetTripId, targetStopId, {
              enqueueSync: true,
            })
            .catch(() => {});
          return { success: true } as any;
        }
        throw err;
      }
    },
    onSuccess: (_, { tripId }) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.summary(tripId),
      });
      showToast.info('Stop Removed', 'Destination removed from trip.');
    },
  });
}

// ============================================================
// Member Management
// ============================================================

export function useUpdateMemberRole() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      userId,
      role,
    }: {
      tripId: string;
      userId: string;
      role: string;
    }) => {
      return tripsApi.updateMemberRole(tripId, userId, role);
    },
    onSuccess: (_, { tripId }) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.members(tripId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      showToast.success('Role Updated', 'Member role updated successfully.');
    },
  });
}

export function useAddTripMember() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      userId,
      role = 'member',
    }: {
      tripId: string;
      userId: string;
      role?: string;
    }) => {
      return tripsApi.addMember(tripId, userId, role);
    },
    onSuccess: (_, { tripId }) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.members(tripId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.summary(tripId),
      });
      showToast.success('Member Added! 👤', 'New companion joined the trip.');
    },
  });
}

export function useRemoveMember() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      userId,
    }: {
      tripId: string;
      userId: string;
    }) => {
      return tripsApi.removeMember(tripId, userId);
    },
    onSuccess: (_, { tripId }) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.members(tripId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      showToast.info('Member Removed', 'User removed from trip.');
    },
  });
}

// ============================================================
// Invite Management
// ============================================================

export function useGenerateInvite() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      expiresInDays,
    }: {
      tripId: string;
      expiresInDays?: number;
    }) => {
      const response = await tripsApi.generateInvite(tripId, expiresInDays);
      return response.data;
    },
    onSuccess: (_, { tripId }) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      showToast.success(
        'Invite Code Generated 🔗',
        'Share the code with your companions.',
      );
    },
  });
}

export function useRevokeInvite() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (tripId: string) => {
      return tripsApi.revokeInvite(tripId);
    },
    onSuccess: (_, tripId) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
      showToast.info(
        'Invite Revoked',
        'Previous invite code has been deactivated.',
      );
    },
  });
}
