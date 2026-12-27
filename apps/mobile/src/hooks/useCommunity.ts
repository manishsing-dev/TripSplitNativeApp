import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from './queryKeys';
import { communityApi } from '../services/api/community.api';
import { tripRepository } from '../repositories/trip.repository';
import { expenseRepository } from '../repositories/expense.repository';
import { getLocalDatabase } from '../db';
import { getTripRevocationRevision } from '../db/tripRevocation';
import { expenseCurrencyExponent } from '../utils/expenseFxReview';
import { serverCurrencyExponent } from '../utils/bookingSnapshotMoney';
import {
  reviewedClonePreview,
  validCloneSelection,
  validClonePreviewId,
  validCloneOperationId,
} from '../utils/communityMoney';
import {
  plannerSectionScope,
  readScopedPlanner,
  validatePlannerSnapshot,
} from '../services/plannerReadPrivacy';
import {
  useCommunityScope,
  currentCommunityScope,
  assertCommunityScope,
  communityScopeCurrent,
  communityScopeKey,
  useCommunityReadProof,
  invalidateCommunityAccess,
  scopedCommunityRead,
  communityReply,
  blueprintDetail,
  cacheableDetail,
  publicBlueprintFeed,
  isOwnedBlueprint,
  validBlueprint,
  type CommunityReadScope,
} from '../services/communityReadPrivacy';
import type {
  BlueprintVisibility,
  CloneBlueprintInput,
  CloneBlueprintResponse,
  CommunityFeedFilters,
  PublishBlueprintInput,
} from '../types/community.types';

function requireOwner(scope: CommunityReadScope) {
  assertCommunityScope(scope);
  if (!scope.owner) throw new Error('Sign in to continue.');
}
function confirmedClone(
  result: CloneBlueprintResponse,
  scope: CommunityReadScope,
) {
  requireOwner(scope);
  const trip = result?.trip;
  const tripId = trip?._id;
  if (
    typeof tripId !== 'string' ||
    !tripId ||
    ((trip as any).id != null && (trip as any).id !== tripId) ||
    trip.createdBy !== scope.owner ||
    serverCurrencyExponent(trip.baseCurrency) == null ||
    !Array.isArray(trip.members) ||
    !trip.members.some(
      member =>
        member.userId === scope.owner &&
        member.isActive === true &&
        member.role === 'admin',
    ) ||
    result.travelPlan?.tripId !== tripId ||
    !Array.isArray(result.expenses) ||
    !Array.isArray(trip.stops) ||
    result.expenses.some(
      exp =>
        !exp._id ||
        exp.tripId !== tripId ||
        !exp.stopId ||
        !trip.stops.some(stop => stop._id === exp.stopId) ||
        serverCurrencyExponent(exp.localCurrency) == null ||
        exp.baseCurrency !== trip.baseCurrency ||
        !Number.isFinite(exp.amountLocal) ||
        !Number.isFinite(exp.amountBase),
    )
  )
    throw new Error(
      'Copied trip could not be verified for the current account.',
    );
  return tripId;
}
/** Cloning was authorized by this current account. Repositories independently
 * capture their own account epoch; check our original scope before/after every
 * await so an old response cannot start any later operation in a new database. */
export async function hydrateClonedTripOffline(
  result: CloneBlueprintResponse,
  scope: CommunityReadScope = currentCommunityScope(),
): Promise<void> {
  const tripId = confirmedClone(result, scope);
  // Installed local row adapters have a narrower denomination set than the
  // server. A verified server copy remains valid without guessing local minor units.
  if (
    expenseCurrencyExponent(result.trip.baseCurrency) !==
      serverCurrencyExponent(result.trip.baseCurrency) ||
    result.expenses.some(
      expense =>
        expenseCurrencyExponent(expense.localCurrency) !==
        serverCurrencyExponent(expense.localCurrency),
    )
  )
    return;
  const db = getLocalDatabase();
  const check = () => requireOwner(scope);
  check();
  const existing = await db.getTripById(tripId);
  check();
  // A previously stored copy may contain newer state or unsynced edits.
  // A replayed creation receipt is not permission to rewrite any of it.
  if (existing) return;
  try {
    await tripRepository.reconcileServerTrips([result.trip]);
  } catch (error) {
    check();
    throw error;
  }
  check();
  const candidates = [];
  for (const expense of result.expenses) {
    check();
    const local = await db.getExpenseById(expense._id);
    check();
    // The authoritative copy response currently returns summary expense rows,
    // not payer/splits/rate. Do not manufacture a full synchronized ledger row.
    const complete =
      Number.isFinite(expense.exchangeRateUsed) &&
      expense.exchangeRateUsed > 0 &&
      typeof expense.paidBy === 'string' &&
      !!expense.paidBy &&
      Array.isArray(expense.splits) &&
      expense.splits.length > 0 &&
      expense.splits.every(
        split =>
          typeof split.userId === 'string' &&
          !!split.userId &&
          Number.isFinite(split.amountLocal) &&
          Number.isFinite(split.amountBase),
      );
    // A replay of an earlier successful copy must not overwrite pending edits.
    if (complete && !local) candidates.push(expense);
  }
  if (candidates.length) {
    check();
    await expenseRepository.reconcileServerExpenses(tripId, candidates);
    check();
  }
  const plannerScope = {
    owner: scope.owner!,
    epoch: scope.epoch,
    tripId,
    revision: getTripRevocationRevision(),
  };
  // Seed only exact known sections from the authenticated clone response,
  // never adopt or write the previous raw plan_<tripId> snapshot.
  const sections = [
    undefined,
    'overview,budget',
    'itinerary',
    'flights,accommodations,transport',
    'packing',
    'checklist',
    'documents',
    'contacts',
  ];
  for (const key of sections) {
    check();
    const selection = plannerSectionScope(key)!;
    const envelope = { status: 'success', data: result.travelPlan };
    if (!validatePlannerSnapshot(envelope, tripId, selection)) continue;
    await readScopedPlanner(plannerScope, selection, async () => envelope);
    check();
  }
}

export function useCommunityBlueprints(filters?: CommunityFeedFilters) {
  const scope = useCommunityScope();
  const proof = useCommunityReadProof(scope);
  const query = useQuery({
    queryKey: [
      ...queryKeys.community.list(filters),
      ...communityScopeKey(scope),
    ],
    queryFn: () =>
      scopedCommunityRead(
        scope,
        `feed:${JSON.stringify(filters || {})}`,
        () => communityApi.getFeed(filters),
        data => publicBlueprintFeed(data, scope),
        () => true,
      ),
    retry: false,
    staleTime: 2 * 60 * 1000,
  });
  return {
    ...query,
    data:
      proof && !query.isError && query.data?.token === proof
        ? query.data.data
        : undefined,
  };
}

export function useMyCommunityBlueprints() {
  const scope = useCommunityScope();
  const proof = useCommunityReadProof(scope);
  const query = useQuery({
    queryKey: [...queryKeys.community.mine, ...communityScopeKey(scope)],
    queryFn: () => {
      requireOwner(scope);
      return scopedCommunityRead(
        scope,
        'mine',
        () => communityApi.getMine(),
        raw => {
          const rows = (raw as any)?.blueprints;
          if (!Array.isArray(rows)) throw new Error('Blueprints unavailable.');
          return rows.map((entry: unknown) => {
            const bp = validBlueprint(entry);
            if (!bp || !isOwnedBlueprint(scope, bp))
              throw new Error('Blueprints unavailable.');
            return bp;
          });
        },
        () => false,
      );
    },
    enabled: Boolean(scope.owner),
    retry: false,
    staleTime: 60 * 1000,
  });
  return {
    ...query,
    data:
      proof && !query.isError && query.data?.token === proof
        ? query.data.data
        : undefined,
  };
}

export function useBlueprintDetail(slug?: string) {
  const normalizedSlug = String(slug || '')
    .trim()
    .toLowerCase();
  const scope = useCommunityScope();
  const proof = useCommunityReadProof(scope);
  const query = useQuery({
    queryKey: [
      ...queryKeys.community.detail(normalizedSlug),
      ...communityScopeKey(scope),
    ],
    queryFn: () =>
      scopedCommunityRead(
        scope,
        `detail:${normalizedSlug}`,
        () => communityApi.getBySlug(normalizedSlug),
        raw => blueprintDetail(raw, scope, normalizedSlug),
        bp => cacheableDetail(scope, bp),
        raw => communityReply(raw).blueprint,
      ),
    enabled: Boolean(normalizedSlug),
    retry: false,
    staleTime: 60 * 1000,
  });
  return {
    ...query,
    data:
      proof && !query.isError && query.data?.token === proof
        ? query.data.data
        : undefined,
  };
}

export function usePublishTripBlueprint(tripId: string) {
  const queryClient = useQueryClient();
  const scope = useCommunityScope();
  return useMutation({
    mutationFn: async (input: PublishBlueprintInput) => {
      requireOwner(scope);
      const response = await communityApi.publishFromTrip(tripId, input);
      requireOwner(scope);
      const bp = validBlueprint(communityReply(response).blueprint);
      if (
        !bp ||
        !isOwnedBlueprint(scope, bp) ||
        bp.sourceTripId !== tripId ||
        bp.visibility !== input.visibility
      )
        throw new Error('Published blueprint could not be verified.');
      return bp;
    },
    onSuccess: () => {
      if (!communityScopeCurrent(scope)) return;
      invalidateCommunityAccess(scope);
      queryClient.invalidateQueries({ queryKey: queryKeys.community.all });
    },
  });
}

export function usePreviewCloneBlueprint(slug: string) {
  const scope = useCommunityScope();
  return useMutation({
    mutationFn: async (input: CloneBlueprintInput) => {
      requireOwner(scope);
      if (!validCloneSelection(input) || input.previewId !== undefined)
        throw new Error(
          'Choose a known copy currency and review your dates and group.',
        );
      const response = await communityApi.previewClone(slug, input);
      requireOwner(scope);
      const preview = reviewedClonePreview(communityReply(response), input);
      if (!preview)
        throw new Error('Current copy preview could not be verified.');
      return preview;
    },
  });
}

export function useCloneBlueprint(slug: string) {
  const queryClient = useQueryClient();
  const scope = useCommunityScope();
  return useMutation({
    mutationFn: async (
      request: CloneBlueprintInput & { operationId: string },
    ) => {
      requireOwner(scope);
      const { operationId, ...input } = request;
      if (
        !validCloneSelection(input) ||
        !validClonePreviewId(input.previewId) ||
        !validCloneOperationId(operationId)
      )
        throw new Error('Review the current copy before creating a trip.');
      const response = await communityApi.cloneBlueprint(
        slug,
        input,
        operationId,
      );
      requireOwner(scope);
      const data = communityReply(
        response,
      ) as unknown as CloneBlueprintResponse;
      if (data.clonedFromBlueprintSlug !== slug)
        throw new Error('Copied blueprint could not be verified.');
      confirmedClone(data, scope);
      if (data.trip.baseCurrency !== input.targetCurrency)
        throw new Error(
          'Copied trip currency did not match the reviewed selection.',
        );
      try {
        await hydrateClonedTripOffline(data, scope);
      } catch (error: any) {
        // Current verified server copy may exist even if local storage is down.
        // A denied/revoked or changed scope is not a successful current copy.
        requireOwner(scope);
        const status =
          error?.statusCode ?? error?.response?.status ?? error?.status;
        if ([401, 403, 404, 410].includes(status)) throw error;
      }
      requireOwner(scope);
      return data;
    },
    onSuccess: () => {
      if (!communityScopeCurrent(scope)) return;
      queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.trips.latest });
      queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.community.all });
    },
  });
}

export function useUpdateBlueprintVisibility(slug: string) {
  const queryClient = useQueryClient();
  const scope = useCommunityScope();
  return useMutation({
    mutationFn: async (visibility: BlueprintVisibility) => {
      requireOwner(scope);
      const response = await communityApi.updateVisibility(slug, visibility);
      requireOwner(scope);
      const bp = validBlueprint(communityReply(response).blueprint, slug);
      if (!bp || !isOwnedBlueprint(scope, bp) || bp.visibility !== visibility)
        throw new Error('Blueprint visibility could not be verified.');
      return bp;
    },
    onSuccess: () => {
      if (!communityScopeCurrent(scope)) return;
      invalidateCommunityAccess(scope);
      queryClient.invalidateQueries({ queryKey: queryKeys.community.all });
    },
  });
}

export function useDeleteBlueprint(slug: string) {
  const queryClient = useQueryClient();
  const scope = useCommunityScope();
  return useMutation({
    mutationFn: async () => {
      requireOwner(scope);
      const response = await communityApi.deleteBlueprint(slug);
      requireOwner(scope);
      if (response?.success !== true)
        throw new Error('Blueprint removal could not be verified.');
    },
    onSuccess: () => {
      if (!communityScopeCurrent(scope)) return;
      invalidateCommunityAccess(scope);
      queryClient.invalidateQueries({ queryKey: queryKeys.community.all });
    },
  });
}
