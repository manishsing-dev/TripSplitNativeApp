import {
  safeVendorSession,
  verifiedVendorBusinessPage,
  combineVendorBusinessPages,
  verifiedDashboardSummary,
} from '../utils/vendorHomeScope';
import {
  verifyVendorLeadsPage,
  VENDOR_LEAD_PAGE_SIZE,
} from '../utils/vendorLeadsPage';
import {
  reviewCancellationPreflight,
  ownedCancellationBooking,
  isCancelledBookingStatus,
  reviewCancellationReadback,
  type CancellationScope,
} from '../utils/bookingCancellationReview';
import { reviewVendorPayoutResponse } from '../utils/vendorPayoutReview';
import { reviewOwnedPaymentStatus } from '../utils/ownedBookingPaymentStatus';
import { redactUnprovisionedVoucher } from '../utils/unprovisionedVoucherPrivacy';
import {
  onlineCheckoutUnavailable,
  reviewBookingQuote,
  verifiedPayAtHostReservation,
} from '../utils/bookingCheckoutReview';
import { useMemo, useCallback, useRef, useSyncExternalStore } from 'react';
import {
  useInfiniteQuery,
  useQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { queryKeys } from './queryKeys';
import {
  localDiscoverApi,
  localVendorApi,
  localAdminApi,
  localMasterApi,
  localServicesApi,
} from '../services/api/local';
import type {
  BusinessService,
  BusinessMedia,
  BusinessOffer,
  BusinessReview,
  BookingRequest,
  MasterBootstrapPayload,
  MasterLookupEntry,
  MasterCountry,
  MasterState,
  MasterCity,
  MasterFxRates,
} from '../types/local.types';
import { offlineVoucherVault } from '../services/local/offlineVoucherVault';
import {
  assertSessionEpoch,
  getSessionEpoch,
  getSyncAccountId,
  onSyncAccountChange,
} from '../db/sessionEpoch';
import { useAuthStore } from '../stores/auth.store';
import { isAdminUser } from '../utils/roleHelpers';
import { useRegionStore } from '../stores/region.store';
import { storage } from '../core/storage';
import {
  buildMasterLookupIndex,
  filterActiveSorted,
  getOfflineGeoCities,
  getOfflineGeoCountries,
  getOfflineGeoStates,
  getOfflineMasterBootstrapFallback,
  resolveMasterLabel,
  type TranslatableMasterEntry,
} from '../constants/masterFallback';
import { type VendorStatusActionInput } from '../utils/bookingHelpers';

// ============================================================
// Discovery & Business Hooks
// ============================================================

export function useNearbyBusinesses(
  lat?: number,
  lng?: number,
  radius?: number,
  category?: string,
) {
  return useQuery({
    queryKey: queryKeys.local.nearby({ lat, lng, radius, category }),
    queryFn: async () => {
      if (lat === undefined || lng === undefined) return [];
      const res = await localDiscoverApi.getNearbyBusinesses(
        lat,
        lng,
        radius,
        category,
      );
      const raw = res as any;
      if (Array.isArray(raw)) return raw;
      if (Array.isArray(raw?.data)) return raw.data;
      return [];
    },
    enabled: lat !== undefined && lng !== undefined,
    staleTime: 5 * 60 * 1000,
  });
}

export function useDestinationBusinesses(
  city?: string,
  country: string = 'India',
  category?: string,
) {
  return useQuery({
    queryKey: queryKeys.local.destination({ city, country, category }),
    queryFn: async () => {
      if (!city) return [];
      const res = await localDiscoverApi.getDestinationBusinesses(
        city,
        country,
        category,
      );
      const raw = res as any;
      if (Array.isArray(raw)) return raw;
      if (Array.isArray(raw?.data)) return raw.data;
      return [];
    },
    enabled: !!city,
    staleTime: 5 * 60 * 1000,
  });
}

export function useBusinessDetail(id?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.business(id || ''),
    queryFn: async () => {
      if (!id) return null;
      const res = await localDiscoverApi.getBusinessDetail(id);
      return res.data;
    },
    enabled: Boolean(id) && enabled,
    staleTime: 2 * 60 * 1000,
    retry: 1,
  });
}

export function useBusinessServices(businessId?: string) {
  return useQuery({
    queryKey: queryKeys.local.services(businessId || ''),
    queryFn: async () => {
      if (!businessId) return [];
      const res = await localDiscoverApi.getBusinessServices(businessId);
      return res.data || [];
    },
    enabled: !!businessId,
    staleTime: 5 * 60 * 1000,
  });
}

export function useBusinessOffers(businessId?: string) {
  return useQuery({
    queryKey: queryKeys.local.offers(businessId || ''),
    queryFn: async () => {
      if (!businessId) return [];
      const res = await localDiscoverApi.getBusinessOffers(businessId);
      return res.data || [];
    },
    enabled: !!businessId,
    staleTime: 5 * 60 * 1000,
  });
}

export function useBusinessReviews(businessId?: string) {
  return useQuery<BusinessReview[]>({
    queryKey: queryKeys.local.reviews(businessId || ''),
    queryFn: async (): Promise<BusinessReview[]> => {
      if (!businessId) return [];
      const res = await localDiscoverApi.getBusinessReviews(businessId);
      const raw = res as any;
      if (Array.isArray(raw)) return raw;
      if (Array.isArray(raw?.reviews)) return raw.reviews;
      if (Array.isArray(raw?.data)) return raw.data;
      if (Array.isArray(raw?.data?.reviews)) return raw.data.reviews;
      return [];
    },
    enabled: !!businessId,
    staleTime: 3 * 60 * 1000,
  });
}

export function useReviewsSummary(businessId?: string) {
  return useQuery({
    queryKey: queryKeys.local.reviewsSummary(businessId || ''),
    queryFn: async () => {
      if (!businessId) return null;
      const res = await localDiscoverApi.getReviewsSummary(businessId);
      return res.data;
    },
    enabled: !!businessId,
    staleTime: 5 * 60 * 1000,
  });
}

export function useCompareBusinesses(ids?: string) {
  return useQuery({
    queryKey: queryKeys.local.compare(ids || ''),
    queryFn: async () => {
      if (!ids) return [];
      const res = await localDiscoverApi.compareBusinesses(ids);
      return res.data || [];
    },
    enabled: !!ids,
  });
}

// ============================================================
// Traveler Bookings & Reservations Hooks (Offline First)
// ============================================================

function useTravelerScope() {
  const epoch = useSyncExternalStore(
    onSyncAccountChange,
    getSessionEpoch,
    getSessionEpoch,
  );
  useSyncExternalStore(
    offlineVoucherVault.subscribe,
    offlineVoucherVault.getRevision,
    offlineVoucherVault.getRevision,
  );
  return { owner: getSyncAccountId(), epoch };
}

function requireTravelerSession(epoch: number) {
  assertSessionEpoch(epoch);
  if (!getSyncAccountId())
    throw Object.assign(new Error('Sign in to view bookings.'), {
      statusCode: 401,
    });
}

function travelerStatus(error: any): number | undefined {
  return error?.statusCode ?? error?.response?.status ?? error?.status;
}
function travelerDenied(error: unknown) {
  return [401, 403, 404].includes(travelerStatus(error) ?? 0);
}
function travelerOffline(error: any) {
  const status = travelerStatus(error);
  return (
    (status === 0 &&
      ['NETWORK_OFFLINE', 'NETWORK_ERROR'].includes(error?.code)) ||
    (status === 408 && error?.code === 'TIMEOUT')
  );
}
function travelerUnavailable() {
  return Object.assign(new Error('Booking information unavailable.'), {
    statusCode: 502,
  });
}
function travelerRecord(raw: any) {
  if (raw?.success !== true || !raw.data || typeof raw.data !== 'object')
    throw travelerUnavailable();
  return raw.data;
}
function exactTravelerId(row: any, id: string) {
  return (
    typeof row?.id === 'string' &&
    !!row.id &&
    (row.id === id ||
      row.bookingRequestId === id ||
      row.reservation?.id === id ||
      (typeof row.bookingReference === 'string' &&
        row.bookingReference.toUpperCase() === id.toUpperCase()))
  );
}

export function useTravelerBookings() {
  const { owner, epoch } = useTravelerScope();
  const query = useQuery({
    networkMode: 'offlineFirst',
    queryKey: [...queryKeys.local.travelerBookings, owner, epoch],
    enabled: Boolean(owner),
    retry: (n, e) => !travelerDenied(e) && n < 1,
    queryFn: async () => {
      requireTravelerSession(epoch);
      try {
        const raw = await localDiscoverApi.getTravelerBookings();
        requireTravelerSession(epoch);
        const data = travelerRecord(raw);
        const bookings = Array.isArray(data)
          ? data
          : (data.bookings ?? data.requests);
        if (
          !Array.isArray(bookings) ||
          !bookings.every(row => typeof row?.id === 'string' && row.id)
        )
          throw travelerUnavailable();
        const safeBookings = redactUnprovisionedVoucher(
          bookings as BookingRequest[],
        );
        offlineVoucherVault.saveBookings(safeBookings, epoch, true);
        return safeBookings
          .map(row => offlineVoucherVault.maskCancelledBooking(row))
          .filter((row): row is BookingRequest => Boolean(row));
      } catch (error) {
        requireTravelerSession(epoch);
        if (travelerDenied(error)) offlineVoucherVault.denyBookings(epoch);
        if (travelerOffline(error)) return offlineVoucherVault.getBookings();
        throw error;
      }
    },
  });
  return {
    ...query,
    data:
      !owner ||
      offlineVoucherVault.isListDenied() ||
      (query.isError && !travelerOffline(query.error))
        ? undefined
        : query.data
            ?.map(row => offlineVoucherVault.maskCancelledBooking(row))
            .filter((row): row is BookingRequest =>
              Boolean(row && !offlineVoucherVault.isBookingDenied(row.id)),
            ),
  };
}

export function useTravelerBookingDetail(id?: string) {
  const { owner, epoch } = useTravelerScope();
  const query = useQuery({
    networkMode: 'offlineFirst',
    queryKey: [
      ...queryKeys.local.travelerBookingDetail(id || ''),
      owner,
      epoch,
    ],
    queryFn: async () => {
      requireTravelerSession(epoch);
      if (!id) return null;
      try {
        const data = travelerRecord(
          await localDiscoverApi.getTravelerBookingDetail(id),
        );
        requireTravelerSession(epoch);
        if (!exactTravelerId(data, id)) throw travelerUnavailable();
        const safeBooking = redactUnprovisionedVoucher(data);
        offlineVoucherVault.saveBookings([safeBooking], epoch);
        return offlineVoucherVault.maskCancelledBooking(safeBooking);
      } catch (error) {
        requireTravelerSession(epoch);
        if (travelerDenied(error)) offlineVoucherVault.denyBooking(id, epoch);
        if (travelerOffline(error)) {
          const cached = offlineVoucherVault.getBookingDetail(id);
          if (cached) return cached;
        }
        throw error;
      }
    },
    enabled: Boolean(owner && id),
    retry: (n, e) => !travelerDenied(e) && n < 1,
  });
  return {
    ...query,
    data:
      !owner ||
      offlineVoucherVault.isBookingDenied(id) ||
      (query.isError && !travelerOffline(query.error))
        ? undefined
        : offlineVoucherVault.maskCancelledBooking(query.data),
  };
}

/** Read-only financial status. No cached fallback and no provider action. */
export function useTravelerBookingPaymentStatus(
  id: string,
  reviewedBooking: unknown,
  visible: boolean,
) {
  const { owner, epoch } = useTravelerScope();
  const quote = reviewBookingQuote(reviewedBooking, id, true);
  const paymentMode = (reviewedBooking as { paymentMode?: unknown } | null)
    ?.paymentMode;
  const reviewScope = useRef<{ id: string; epoch: number } | null>(null);
  if (!visible) reviewScope.current = null;
  else if (!reviewScope.current) reviewScope.current = { id, epoch };
  const enabled = Boolean(
    visible &&
    owner &&
    quote &&
    (paymentMode === 'ONLINE_ESCROW' || paymentMode === 'PAY_AT_HOST') &&
    reviewScope.current?.id === id &&
    reviewScope.current.epoch === epoch,
  );
  const query = useQuery({
    queryKey: [
      ...queryKeys.local.travelerBookingDetail(id),
      'payment-status',
      owner,
      epoch,
      quote?.minor,
      quote?.currency,
      quote?.exponent,
      quote?.businessId,
      quote?.serviceId,
      paymentMode,
    ],
    enabled,
    staleTime: 0,
    refetchOnMount: 'always',
    retry: false,
    queryFn: async () => {
      requireTravelerSession(epoch);
      if (!enabled) throw travelerUnavailable();
      try {
        const raw = await localDiscoverApi.getTravelerBookingPaymentStatus(id);
        requireTravelerSession(epoch);
        const status = reviewOwnedPaymentStatus(
          travelerRecord(raw),
          reviewedBooking,
          id,
        );
        if (!status) throw travelerUnavailable();
        return status;
      } catch (error) {
        requireTravelerSession(epoch);
        if (travelerDenied(error)) offlineVoucherVault.denyBooking(id, epoch);
        throw error;
      }
    },
  });
  return {
    ...query,
    accessDenied: query.isError && travelerDenied(query.error),
    data:
      !enabled || query.isFetching || query.isError || query.isPlaceholderData
        ? undefined
        : query.data,
  };
}

export function useTravelerReservationDetail(id?: string) {
  const { owner, epoch } = useTravelerScope();
  const query = useQuery({
    networkMode: 'offlineFirst',
    queryKey: [
      ...queryKeys.local.travelerReservationDetail(id || ''),
      owner,
      epoch,
    ],
    queryFn: async () => {
      requireTravelerSession(epoch);
      if (!id) return null;
      try {
        const data = travelerRecord(
          await localDiscoverApi.getTravelerReservationDetail(id),
        );
        requireTravelerSession(epoch);
        if (!exactTravelerId(data, id)) throw travelerUnavailable();
        const safeReservation = redactUnprovisionedVoucher(data);
        const visible =
          offlineVoucherVault.maskCancelledVoucher(safeReservation);
        if (!visible) throw travelerUnavailable();
        if (visible !== safeReservation) return visible;
        if (!offlineVoucherVault.saveVoucher(safeReservation, epoch))
          throw travelerUnavailable();
        return safeReservation;
      } catch (error) {
        requireTravelerSession(epoch);
        if (travelerDenied(error))
          offlineVoucherVault.denyReservation(id, epoch);
        if (travelerOffline(error)) {
          const cached = offlineVoucherVault.getVoucher(id);
          if (cached) return cached;
        }
        throw error;
      }
    },
    enabled: Boolean(owner && id),
    retry: (n, e) => !travelerDenied(e) && n < 1,
  });
  return {
    ...query,
    data:
      !owner ||
      offlineVoucherVault.isVoucherDenied(id) ||
      (query.isError && !travelerOffline(query.error))
        ? undefined
        : offlineVoucherVault.maskCancelledVoucher(query.data),
  };
}

export function useCreateBookingRequest() {
  const queryClient = useQueryClient();
  const { epoch } = useTravelerScope();
  return useMutation({
    onMutate: () => epoch,
    mutationFn: async ({
      businessId,
      payload,
    }: {
      businessId: string;
      payload: any;
    }) => {
      requireTravelerSession(epoch);
      const response = await localDiscoverApi.createBookingRequest(
        businessId,
        payload,
      );
      requireTravelerSession(epoch);
      return redactUnprovisionedVoucher(response);
    },
    onSuccess: (_response, _variables, started) => {
      if (started !== getSessionEpoch() || !getSyncAccountId()) return;
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.travelerBookings,
      });
    },
  });
}

export function useServiceAvailability(
  businessId?: string,
  params?: {
    serviceId?: string;
    checkIn?: string;
    checkOut?: string;
    unitsNeeded?: number;
  },
) {
  return useQuery({
    queryKey: [
      'local',
      'availability',
      businessId || '',
      params?.serviceId || '',
      params?.checkIn || '',
      params?.checkOut || '',
    ],
    queryFn: async () => {
      if (!businessId || !params?.checkIn) return null;
      const res = await localDiscoverApi.checkAvailability(businessId, {
        serviceId: params.serviceId,
        checkIn: params.checkIn,
        checkOut: params.checkOut,
        unitsNeeded: params.unitsNeeded || 1,
      });
      return (res as any)?.data ?? res;
    },
    enabled: !!businessId && !!params?.checkIn,
    staleTime: 30 * 1000,
    retry: 1,
  });
}

const pendingBookingCancellations = new Set<string>();

export function useCancelBookingRequest() {
  const queryClient = useQueryClient();
  const assertScope = (scope: CancellationScope) => {
    requireTravelerSession(scope.epoch);
    if (
      scope.owner !== getSyncAccountId() ||
      scope.region !== useRegionStore.getState().regionCode
    )
      throw new Error('Booking account or region changed.');
  };
  return useMutation({
    mutationFn: async (scope: CancellationScope & { reason?: string }) => {
      assertScope(scope);
      const key = JSON.stringify([
        scope.owner,
        scope.epoch,
        scope.region,
        scope.bookingId,
      ]);
      if (pendingBookingCancellations.has(key))
        throw new Error('Cancellation already under review.');
      pendingBookingCancellations.add(key);
      try {
        const before = reviewCancellationPreflight(
          await localDiscoverApi.getTravelerBookingDetail(scope.bookingId),
          scope,
        );
        assertScope(scope);
        if (
          !before ||
          offlineVoucherVault.maskCancelledBooking(before as BookingRequest) !==
            before
        )
          throw new Error('Review the current booking before cancelling.');
        const ack = await localDiscoverApi.cancelBookingRequest(
          scope.bookingId,
          scope.reason,
        );
        assertScope(scope);
        const acknowledged = ownedCancellationBooking(ack, scope);
        if (!acknowledged || !isCancelledBookingStatus(acknowledged.status))
          throw new Error(
            'Cancellation not verified. Refresh the booking before any further action.',
          );
        const readback = await localDiscoverApi.getTravelerBookingDetail(
          scope.bookingId,
        );
        assertScope(scope);
        const result = reviewCancellationReadback(before, ack, readback, scope);
        if (!result)
          throw new Error(
            'Cancellation readback unavailable. Refresh the booking; do not repeat the request without review.',
          );
        if (
          !offlineVoucherVault.markCancellationConfirmed(
            redactUnprovisionedVoucher(result.booking) as BookingRequest,
            scope.epoch,
          )
        )
          throw travelerUnavailable();
        return { refundStatus: result.refundStatus };
      } catch (error) {
        assertScope(scope);
        if (travelerDenied(error))
          offlineVoucherVault.denyBooking(scope.bookingId, scope.epoch);
        throw error;
      } finally {
        pendingBookingCancellations.delete(key);
      }
    },
    onSettled: (_, __, scope) => {
      try {
        assertScope(scope);
      } catch {
        return;
      }
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.travelerBookings,
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'traveler', 'booking'],
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'traveler', 'reservation'],
      });
      queryClient.invalidateQueries({ queryKey: ['local', 'vendor'] });
      queryClient.invalidateQueries({
        queryKey: ['vendor', 'all-inbound-bookings'],
      });
    },
  });
}

export function useCreateReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      payload,
    }: {
      businessId: string;
      payload: any;
    }) => localDiscoverApi.createReview(businessId, payload),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.reviews(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.reviewsSummary(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorReviews(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.business(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.services(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorServices(variables.businessId),
      });
    },
  });
}

export function useReportBusiness() {
  return useMutation({
    mutationFn: ({
      id,
      issueType,
      reason,
      details,
    }: {
      id: string;
      issueType?: 'fake_info' | 'closed' | 'inappropriate' | 'other';
      reason?: string;
      details?: string;
    }) =>
      localDiscoverApi.reportBusiness(
        id,
        issueType ?? reason ?? 'other',
        details,
      ),
  });
}

export function useRecordInteraction() {
  return useMutation({
    mutationFn: ({ id, type }: { id: string; type: any }) =>
      localDiscoverApi.recordInteraction(id, type),
  });
}

// ============================================================
// Master Data Hooks (Unified Versioned Bootstrap + MMKV Cache)
// ============================================================

const MASTER_BOOTSTRAP_STORAGE_PREFIX = 'wakeru:master_bootstrap:';
const MASTER_STALE_TIME_MS = 1000 * 60 * 60 * 12; // 12 hours
const MASTER_GC_TIME_MS = 1000 * 60 * 60 * 24; // 24 hours

interface StoredMasterBootstrapEnvelope {
  etag?: string;
  updatedAt: number;
  payload: MasterBootstrapPayload;
}

function readStoredMasterBootstrap(
  regionCode: string,
): StoredMasterBootstrapEnvelope | undefined {
  try {
    const raw = storage.getObject<StoredMasterBootstrapEnvelope>(
      `${MASTER_BOOTSTRAP_STORAGE_PREFIX}${regionCode}`,
    );
    if (raw && raw.payload && typeof raw.payload === 'object') {
      return raw;
    }
  } catch {
    // Corrupted/unavailable MMKV entry -> fall back cleanly
  }
  return undefined;
}

function writeStoredMasterBootstrap(
  regionCode: string,
  payload: MasterBootstrapPayload,
  etag?: string,
): void {
  try {
    const envelope: StoredMasterBootstrapEnvelope = {
      etag,
      updatedAt: Date.now(),
      payload,
    };
    storage.setObject(
      `${MASTER_BOOTSTRAP_STORAGE_PREFIX}${regionCode}`,
      envelope,
    );
  } catch {
    // Best-effort MMKV persistence
  }
}

export function useMasterBootstrap(explicitRegion?: string) {
  const storeRegion = useRegionStore(s => s.regionCode);
  const regionCode = (explicitRegion || storeRegion || 'IN').toUpperCase();

  const cachedEnvelope = useMemo(
    () => readStoredMasterBootstrap(regionCode),
    [regionCode],
  );
  const fallbackPayload = useMemo(
    () =>
      cachedEnvelope?.payload || getOfflineMasterBootstrapFallback(regionCode),
    [cachedEnvelope, regionCode],
  );

  const query = useQuery<MasterBootstrapPayload>({
    queryKey: queryKeys.local.masterBootstrap(regionCode),
    queryFn: async () => {
      const latestStored = readStoredMasterBootstrap(regionCode);
      const ifNoneMatch =
        latestStored?.etag ||
        (latestStored?.payload?.version
          ? `"master-${regionCode}-${latestStored.payload.version}"`
          : undefined);
      try {
        const res = await localMasterApi.getBootstrap(regionCode, ifNoneMatch);
        if (res.status === 304 && latestStored?.payload) {
          writeStoredMasterBootstrap(
            regionCode,
            latestStored.payload,
            ifNoneMatch,
          );
          return latestStored.payload;
        }
        const incoming = (res.data as any)?.data || (res as any)?.data;
        if (incoming && typeof incoming === 'object' && incoming.regionCode) {
          const responseEtag =
            (res.headers as any)?.etag ||
            (res.headers as any)?.ETag ||
            (incoming.version
              ? `"master-${regionCode}-${incoming.version}"`
              : undefined);
          writeStoredMasterBootstrap(regionCode, incoming, responseEtag);
          return incoming as MasterBootstrapPayload;
        }
      } catch {
        // Offline / network fallback handled smoothly below
      }
      return (
        latestStored?.payload || getOfflineMasterBootstrapFallback(regionCode)
      );
    },
    placeholderData: fallbackPayload,
    staleTime: MASTER_STALE_TIME_MS,
    gcTime: MASTER_GC_TIME_MS,
  });

  const bootstrap = query.data || fallbackPayload;

  const allOptionsById = useMemo(
    () => buildMasterLookupIndex(bootstrap),
    [bootstrap],
  );

  const activeBusinessCategories = useMemo(
    () => filterActiveSorted(bootstrap.businessCategories),
    [bootstrap.businessCategories],
  );

  const activePriceUnits = useMemo(
    () => filterActiveSorted(bootstrap.priceUnits),
    [bootstrap.priceUnits],
  );

  const activeDestinations = useMemo(
    () => filterActiveSorted(bootstrap.destinations),
    [bootstrap.destinations],
  );

  const blueprintsBySlug = useMemo(() => {
    const map: Record<string, (typeof bootstrap.blueprints)[number]> = {};
    for (const bp of bootstrap.blueprints || []) {
      if (bp?.masterItemSlug) {
        map[bp.masterItemSlug.toLowerCase()] = bp;
      }
    }
    return map;
  }, [bootstrap.blueprints]);

  const cancellationPolicies = useMemo(
    () => filterActiveSorted(bootstrap.cancellationPolicies),
    [bootstrap.cancellationPolicies],
  );

  const kycDocTypesForRegion = useMemo(
    () => filterActiveSorted(bootstrap.kycDocumentTypes),
    [bootstrap.kycDocumentTypes],
  );

  const resolveLabel = useCallback(
    (
      entryOrKey?: TranslatableMasterEntry | string | null,
      activeLocale?: string,
      fallbackLabel?: string,
    ) => {
      if (typeof entryOrKey === 'string') {
        const lookup =
          allOptionsById[entryOrKey] ||
          allOptionsById[`price_units:${entryOrKey}`] ||
          allOptionsById[`business_categories:${entryOrKey}`] ||
          allOptionsById[`amenities:${entryOrKey}`] ||
          allOptionsById[`vehicle_types:${entryOrKey}`] ||
          allOptionsById[`kyc:${entryOrKey}`] ||
          allOptionsById[`policy:${entryOrKey}`] ||
          allOptionsById[`filter:${entryOrKey}`];
        return resolveMasterLabel(
          lookup,
          activeLocale,
          fallbackLabel || entryOrKey,
        );
      }
      return resolveMasterLabel(entryOrKey, activeLocale, fallbackLabel);
    },
    [allOptionsById],
  );

  const getOptionById = useCallback(
    (idOrSlug: string, kind?: string): MasterLookupEntry | undefined => {
      if (kind && allOptionsById[`${kind}:${idOrSlug}`]) {
        return allOptionsById[`${kind}:${idOrSlug}`];
      }
      return allOptionsById[idOrSlug];
    },
    [allOptionsById],
  );

  return {
    ...query,
    bootstrap,
    version: bootstrap.version,
    regionCode: bootstrap.regionCode || regionCode,
    regionMeta: bootstrap.regionMeta,
    discoverFilters: bootstrap.discoverFilters,
    allOptionsById,
    activeBusinessCategories,
    activePriceUnits,
    activeDestinations,
    blueprintsBySlug,
    cancellationPolicies,
    kycDocTypesForRegion,
    resolveLabel,
    getOptionById,
  };
}

export function useDiscoverFilters(explicitRegion?: string) {
  const {
    discoverFilters,
    allOptionsById,
    resolveLabel,
    getOptionById,
    isLoading,
    isFetching,
    refetch,
  } = useMasterBootstrap(explicitRegion);

  return {
    filters: discoverFilters,
    priceBuckets: filterActiveSorted(discoverFilters?.priceBuckets),
    categoryFilters: discoverFilters?.categoryFilters,
    ratingThresholds: filterActiveSorted(discoverFilters?.ratingThresholds),
    sortOptions: filterActiveSorted(discoverFilters?.sortOptions),
    quickFilters: filterActiveSorted(discoverFilters?.quickFilters),
    radiusOptionsKm: discoverFilters?.radiusOptionsKm || [5, 15, 25, 50, 100],
    allOptionsById,
    resolveLabel,
    getOptionById,
    isLoading,
    isFetching,
    refetch,
  };
}

export function useMasterCategories() {
  const { bootstrap } = useMasterBootstrap();
  return useQuery({
    queryKey: queryKeys.local.masterCategories,
    queryFn: async () => {
      const res = await localMasterApi.getCategories();
      return res.data || [];
    },
    placeholderData: bootstrap.categories,
    staleTime: MASTER_STALE_TIME_MS,
  });
}

export function useMasterAmenities(category?: string) {
  const { bootstrap } = useMasterBootstrap();
  return useQuery({
    queryKey: queryKeys.local.masterAmenities(category),
    queryFn: async () => {
      const res = await localMasterApi.getAmenities(category);
      return res.data || [];
    },
    placeholderData:
      !category || category === 'amenities' ? bootstrap.amenities : undefined,
    staleTime: MASTER_STALE_TIME_MS,
  });
}

export function useMasterDestinations() {
  const { activeDestinations } = useMasterBootstrap();
  return useQuery({
    queryKey: queryKeys.local.masterDestinations,
    queryFn: async () => {
      const res = await localMasterApi.getDestinations();
      const raw = res as any;
      if (Array.isArray(raw)) return raw;
      if (Array.isArray(raw?.data)) return raw.data;
      return activeDestinations;
    },
    placeholderData: activeDestinations,
    staleTime: MASTER_STALE_TIME_MS,
  });
}

const GEO_STORAGE_PREFIX = 'wakeru:master_geo:';
const GEO_STALE_TIME_MS = 1000 * 60 * 60 * 24; // 24 hours
const FX_STORAGE_PREFIX = 'wakeru:master_fx:';
const FX_STALE_TIME_MS = 1000 * 60 * 60 * 6; // 6 hours

function readGeoCache<T>(key: string): T | undefined {
  try {
    return storage.getObject<T>(`${GEO_STORAGE_PREFIX}${key}`);
  } catch {
    return undefined;
  }
}

function writeGeoCache(key: string, value: unknown): void {
  try {
    storage.setObject(`${GEO_STORAGE_PREFIX}${key}`, value);
  } catch {
    // Best-effort MMKV persistence
  }
}

export function useMasterCountries() {
  const placeholder = useMemo(
    () =>
      readGeoCache<MasterCountry[]>('countries') || getOfflineGeoCountries(),
    [],
  );

  return useQuery<MasterCountry[]>({
    queryKey: queryKeys.local.geoCountries,
    queryFn: async () => {
      try {
        const res = await localMasterApi.getGeoCountries();
        const list = (res as any)?.data || res;
        if (Array.isArray(list) && list.length > 0) {
          writeGeoCache('countries', list);
          return list;
        }
      } catch {
        // Fallback below
      }
      return (
        readGeoCache<MasterCountry[]>('countries') || getOfflineGeoCountries()
      );
    },
    placeholderData: placeholder,
    staleTime: GEO_STALE_TIME_MS,
    gcTime: MASTER_GC_TIME_MS,
  });
}

export function useMasterStates(countryIso2?: string) {
  const iso2 = String(countryIso2 || '')
    .trim()
    .toUpperCase();
  const placeholder = useMemo(
    () =>
      (iso2 && readGeoCache<MasterState[]>(`states:${iso2}`)) ||
      getOfflineGeoStates(iso2),
    [iso2],
  );

  return useQuery<MasterState[]>({
    queryKey: queryKeys.local.geoStates(iso2 || 'IN'),
    queryFn: async () => {
      if (!iso2) return [];
      try {
        const res = await localMasterApi.getGeoStates(iso2);
        const list = (res as any)?.data || res;
        if (Array.isArray(list) && list.length > 0) {
          writeGeoCache(`states:${iso2}`, list);
          return list;
        }
      } catch {
        // Fallback below
      }
      return (
        readGeoCache<MasterState[]>(`states:${iso2}`) ||
        getOfflineGeoStates(iso2)
      );
    },
    enabled: Boolean(iso2),
    placeholderData: placeholder,
    staleTime: GEO_STALE_TIME_MS,
    gcTime: MASTER_GC_TIME_MS,
  });
}

export function useMasterCities(countryIso2?: string, stateCode?: string) {
  const iso2 = String(countryIso2 || '')
    .trim()
    .toUpperCase();
  const sCode = String(stateCode || '')
    .trim()
    .toUpperCase();
  const cacheKey = `cities:${iso2}:${sCode}`;

  const placeholder = useMemo(
    () =>
      (iso2 && sCode && readGeoCache<MasterCity[]>(cacheKey)) ||
      getOfflineGeoCities(iso2, sCode),
    [iso2, sCode, cacheKey],
  );

  return useQuery<MasterCity[]>({
    queryKey: queryKeys.local.geoCities(iso2 || 'IN', sCode || 'GA'),
    queryFn: async () => {
      if (!iso2 || !sCode) return [];
      try {
        const res = await localMasterApi.getGeoCities(iso2, sCode);
        const list = (res as any)?.data || res;
        if (Array.isArray(list) && list.length > 0) {
          writeGeoCache(cacheKey, list);
          return list;
        }
      } catch {
        // Fallback below
      }
      return (
        readGeoCache<MasterCity[]>(cacheKey) || getOfflineGeoCities(iso2, sCode)
      );
    },
    enabled: Boolean(iso2 && sCode),
    placeholderData: placeholder,
    staleTime: GEO_STALE_TIME_MS,
    gcTime: MASTER_GC_TIME_MS,
  });
}

export function useMasterFxRates(base = 'INR', symbols?: string[]) {
  const normBase = (base || 'INR').trim().toUpperCase();
  const cached = useMemo(() => {
    try {
      return storage.getObject<MasterFxRates>(
        `${FX_STORAGE_PREFIX}${normBase}`,
      );
    } catch {
      return undefined;
    }
  }, [normBase]);

  return useQuery<MasterFxRates | null>({
    queryKey: queryKeys.local.fxRates(normBase),
    queryFn: async () => {
      try {
        const res = await localMasterApi.getFxRates(normBase, symbols);
        const data = (res as any)?.data || res;
        if (data && data.rates) {
          try {
            storage.setObject(`${FX_STORAGE_PREFIX}${normBase}`, data);
          } catch {
            // Best-effort cache
          }
          return data as MasterFxRates;
        }
      } catch {
        // Offline fallback below
      }
      return cached || null;
    },
    placeholderData: cached ?? null,
    staleTime: FX_STALE_TIME_MS,
  });
}

// ============================================================
// Vendor Portal Hooks
// ============================================================

export function useVendorSession() {
  const scope = useVendorFinancialScope();
  const query = useQuery({
    queryKey: [
      'local',
      'vendor',
      'session',
      scope.owner,
      scope.epoch,
      scope.region,
    ],
    queryFn: async () => {
      assertVendorFinancialScope(scope);
      const res = await localVendorApi.getSession();
      assertVendorFinancialScope(scope);
      return safeVendorSession(res, scope);
    },
    enabled: Boolean(scope.owner),
    retry: false,
  });
  return {
    ...query,
    data: !scope.owner || query.isError ? undefined : query.data,
  };
}

export function useVendorDashboard(enabled = true) {
  const scope = useVendorFinancialScope();
  const query = useQuery({
    queryKey: [
      'local',
      'vendor',
      'dashboard',
      scope.owner,
      scope.epoch,
      scope.region,
    ],
    queryFn: async () => {
      assertVendorFinancialScope(scope);
      const res = await localVendorApi.getDashboard();
      assertVendorFinancialScope(scope);
      if (res?.success !== true || !res.data)
        throw Error('Business dashboard unavailable.');
      return res.data;
    },
    enabled: enabled && Boolean(scope.owner),
    retry: false,
    staleTime: 20 * 1000,
  });
  return {
    ...query,
    data: !scope.owner || query.isError ? undefined : query.data,
  };
}

export function useVendorDashboardSummary(enabled = true) {
  const scope = useVendorFinancialScope();
  const query = useQuery({
    queryKey: [
      ...queryKeys.local.vendorDashboardSummary,
      scope.owner,
      scope.epoch,
      scope.region,
    ],
    queryFn: async () => {
      assertVendorFinancialScope(scope);
      const res = await localVendorApi.getDashboardSummary();
      assertVendorFinancialScope(scope);
      return verifiedDashboardSummary(res);
    },
    enabled: enabled && Boolean(scope.owner),
    retry: false,
    staleTime: 20 * 1000,
  });
  return {
    ...query,
    data: !scope.owner || query.isError ? undefined : query.data,
  };
}

export function useActivateBusinessMode() {
  const queryClient = useQueryClient();
  const scope = useVendorFinancialScope();
  return useMutation({
    retry: false,
    mutationFn: async (phone?: string) => {
      assertVendorFinancialScope(scope);
      const res = await localVendorApi.activateBusinessMode(phone);
      assertVendorFinancialScope(scope);
      return safeVendorSession(
        {
          success: res.success,
          data: { hasVendorAccount: true, vendor: res.data?.vendor },
        },
        scope,
      );
    },
    onSuccess: async () => {
      await useAuthStore.getState().refreshProfile?.();
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorProfile,
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusinesses,
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'session'],
      });
    },
  });
}

export function useVendorProfile(enabled: boolean = true) {
  return useQuery({
    queryKey: queryKeys.local.vendorProfile,
    queryFn: async () => {
      const res = await localVendorApi.getProfile();
      return res.data;
    },
    enabled,
    retry: 0,
  });
}

export function useVendorBusinesses(enabled: boolean = true) {
  return useQuery({
    queryKey: queryKeys.local.vendorBusinesses,
    queryFn: async () => {
      const res = await localVendorApi.getBusinesses();
      const raw = res as any;
      if (Array.isArray(raw)) return raw;
      if (Array.isArray(raw?.data)) return raw.data;
      if (Array.isArray(raw?.businesses)) return raw.businesses;
      return [];
    },
    enabled,
    retry: 1,
  });
}

type VendorDirectoryOptions = {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  verified?: boolean;
  enabled?: boolean;
  vendorId?: string;
};
function directoryParams(options?: VendorDirectoryOptions) {
  return {
    limit: Math.min(50, Math.max(1, options?.limit ?? 20)),
    search: options?.search || undefined,
    status: options?.status || undefined,
    verified: options?.verified,
  };
}
export function useVendorBusinessesSummary(options?: VendorDirectoryOptions) {
  const scope = useVendorFinancialScope(),
    params = directoryParams(options),
    page = options?.page ?? 1;
  const query = useQuery({
    queryKey: [
      ...queryKeys.local.vendorBusinessesSummary({ ...params, page }),
      scope.owner,
      scope.epoch,
      scope.region,
      options?.vendorId,
    ],
    queryFn: async () => {
      assertVendorFinancialScope(scope);
      const res = await localVendorApi.getBusinessesSummary({
        ...params,
        page,
      });
      assertVendorFinancialScope(scope);
      return verifiedVendorBusinessPage(
        res,
        scope,
        page,
        params.limit,
        options?.vendorId,
      );
    },
    enabled: options?.enabled !== false && Boolean(scope.owner),
    retry: false,
    staleTime: 20 * 1000,
  });
  return {
    ...query,
    data: !scope.owner || query.isError ? undefined : query.data,
  };
}

/** React Query owns the page collection for the exact session/filter key, so no
 * screen-local rows survive a change of account, region, vendor or filter. */
export function useVendorBusinessesDirectory(options?: VendorDirectoryOptions) {
  const scope = useVendorFinancialScope(),
    params = directoryParams(options);
  const query = useInfiniteQuery({
    queryKey: [
      ...queryKeys.local.vendorBusinessesSummary(params),
      'directory',
      scope.owner,
      scope.epoch,
      scope.region,
      options?.vendorId,
    ],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      assertVendorFinancialScope(scope);
      const res = await localVendorApi.getBusinessesSummary({
        ...params,
        page: pageParam,
      });
      assertVendorFinancialScope(scope);
      return verifiedVendorBusinessPage(
        res,
        scope,
        pageParam,
        params.limit,
        options?.vendorId,
      );
    },
    getNextPageParam: last =>
      last.pagination.hasMore ? last.pagination.page + 1 : undefined,
    enabled: options?.enabled !== false && Boolean(scope.owner),
    retry: false,
    staleTime: 20 * 1000,
  });
  const merged = useMemo(
    () => (query.data ? combineVendorBusinessPages(query.data.pages) : null),
    [query.data],
  );
  const invalid = Boolean(query.data && !merged);
  return {
    ...query,
    data:
      scope.owner && !query.isError && !invalid
        ? (merged ?? undefined)
        : undefined,
    error:
      query.error ??
      (invalid
        ? new Error(
            'Business directory changed between pages. Refresh the listings.',
          )
        : null),
    hasNextPage: !invalid && !query.isError && query.hasNextPage,
  };
}

export function useVendorBusinessDetail(
  id?: string,
  enabledOrOptions:
    boolean | { enabled?: boolean; view?: 'summary' | 'full' } = true,
) {
  const opts =
    typeof enabledOrOptions === 'boolean'
      ? { enabled: enabledOrOptions, view: 'full' as const }
      : {
          enabled: enabledOrOptions.enabled !== false,
          view: enabledOrOptions.view ?? 'full',
        };

  return useQuery({
    queryKey:
      opts.view === 'summary'
        ? ([...queryKeys.local.vendorBusiness(id || ''), 'summary'] as const)
        : queryKeys.local.vendorBusiness(id || ''),
    queryFn: async () => {
      if (!id) return null;
      const res = await localVendorApi.getBusinessById(id, { view: opts.view });
      return res.data;
    },
    enabled: Boolean(id) && opts.enabled,
    retry: 1,
  });
}

export function useVendorOverview(id?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.vendorOverview(id || ''),
    queryFn: async () => {
      if (!id) return null;
      const res = await localVendorApi.getOverview(id);
      return res.data;
    },
    enabled: Boolean(id) && enabled,
  });
}

export function useVendorCompleteness(id?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.vendorCompleteness(id || ''),
    queryFn: async () => {
      if (!id) return null;
      const res = await localVendorApi.getCompleteness(id);
      return res.data;
    },
    enabled: Boolean(id) && enabled,
  });
}

export function useVendorMedia(businessId?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.vendorMedia(businessId || ''),
    queryFn: async () => {
      if (!businessId) return [];
      const res = await localVendorApi.getMedia(businessId);
      const raw = res as any;
      if (Array.isArray(raw)) return raw;
      if (Array.isArray(raw?.media)) return raw.media;
      if (Array.isArray(raw?.data)) return raw.data;
      if (Array.isArray(raw?.data?.media)) return raw.data.media;
      return [];
    },
    enabled: Boolean(businessId) && enabled,
  });
}

export function useVendorOffers(businessId?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.vendorOffers(businessId || ''),
    queryFn: async () => {
      if (!businessId) return [];
      const res = await localVendorApi.getOffers(businessId);
      const raw = res as any;
      if (raw?.success === false) throw new Error('Offer list unavailable.');
      const rows = Array.isArray(raw)
        ? raw
        : Array.isArray(raw?.offers)
          ? raw.offers
          : Array.isArray(raw?.data)
            ? raw.data
            : Array.isArray(raw?.data?.offers)
              ? raw.data.offers
              : null;
      if (
        !rows ||
        rows.some((row: any) => !row?.id || row.businessId !== businessId)
      )
        throw new Error('Offer list unavailable.');
      return rows as BusinessOffer[];
    },
    enabled: Boolean(businessId) && enabled,
  });
}

export function useVendorServices(businessId?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.vendorServices(businessId || ''),
    queryFn: async () => {
      if (!businessId) return [];
      const res = await localVendorApi.getServices(businessId);
      const raw = res as any;
      if (Array.isArray(raw)) return raw;
      if (Array.isArray(raw?.services)) return raw.services;
      if (Array.isArray(raw?.data)) return raw.data;
      if (Array.isArray(raw?.data?.services)) return raw.data.services;
      return [];
    },
    enabled: Boolean(businessId) && enabled,
  });
}

export function useVendorLeads(businessId?: string, enabled = true, page = 1) {
  const epoch = useSyncExternalStore(
    onSyncAccountChange,
    getSessionEpoch,
    getSessionEpoch,
  );
  const owner = getSyncAccountId();
  const region = useRegionStore(s => s.regionCode);
  const assertLeadScope = () => {
    if (
      !owner ||
      owner !== getSyncAccountId() ||
      epoch !== getSessionEpoch() ||
      region !== useRegionStore.getState().regionCode
    )
      throw new Error('Activity scope changed.');
  };
  return useQuery({
    queryKey: [
      ...queryKeys.local.vendorLeads(businessId || ''),
      owner,
      epoch,
      region,
      page,
    ],
    queryFn: async () => {
      if (!businessId) throw new Error('Activity list unavailable.');
      assertLeadScope();
      const res = await localVendorApi.getLeads(
        businessId,
        page,
        VENDOR_LEAD_PAGE_SIZE,
      );
      assertLeadScope();
      return verifyVendorLeadsPage(res, businessId, page);
    },
    enabled: Boolean(businessId) && enabled,
  });
}

export function useVendorBookingDetail(
  requestId?: string,
  enabled: boolean = true,
) {
  return useQuery({
    queryKey: ['local', 'vendor', 'bookingDetail', requestId || ''],
    queryFn: async () => {
      if (!requestId) return null;
      const res = await localVendorApi.getBookingRequestDetail(requestId);
      const raw = res as any;
      return redactUnprovisionedVoucher(
        raw?.data || raw?.booking || (raw?.id ? raw : null),
      );
    },
    enabled: !!requestId && enabled,
  });
}

export function useVendorBookingRequests(businessId?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.vendorBookings(businessId || ''),
    queryFn: async () => {
      if (!businessId) return [];
      const res = await localVendorApi.getBookingRequests(businessId, {
        page: 1,
        limit: 50,
      });
      const raw = res as any;
      if (Array.isArray(raw)) return redactUnprovisionedVoucher(raw);
      if (Array.isArray(raw?.data)) return redactUnprovisionedVoucher(raw.data);
      if (Array.isArray(raw?.requests))
        return redactUnprovisionedVoucher(raw.requests);
      if (Array.isArray(raw?.bookings))
        return redactUnprovisionedVoucher(raw.bookings);
      if (Array.isArray(raw?.data?.requests))
        return redactUnprovisionedVoucher(raw.data.requests);
      if (Array.isArray(raw?.data?.bookings))
        return redactUnprovisionedVoucher(raw.data.bookings);
      return [];
    },
    enabled: Boolean(businessId) && enabled,
  });
}

export function useVendorReservations(businessId?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.vendorReservations(businessId || ''),
    queryFn: async () => {
      if (!businessId) return [];
      const res = await localVendorApi.getReservations(businessId);
      const raw = res as any;
      if (Array.isArray(raw)) return redactUnprovisionedVoucher(raw);
      if (Array.isArray(raw?.data)) return redactUnprovisionedVoucher(raw.data);
      if (Array.isArray(raw?.reservations))
        return redactUnprovisionedVoucher(raw.reservations);
      if (Array.isArray(raw?.data?.reservations))
        return redactUnprovisionedVoucher(raw.data.reservations);
      return [];
    },
    enabled: Boolean(businessId) && enabled,
  });
}

export function useVendorReviews(businessId?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.vendorReviews(businessId || ''),
    queryFn: async () => {
      if (!businessId) return [];
      try {
        const res = await localVendorApi.getReviews(businessId);
        const raw = res as any;
        if (Array.isArray(raw)) return raw;
        if (Array.isArray(raw?.reviews)) return raw.reviews;
        if (Array.isArray(raw?.data)) return raw.data;
        if (Array.isArray(raw?.data?.reviews)) return raw.data.reviews;
        return [];
      } catch {
        return [];
      }
    },
    enabled: Boolean(businessId) && enabled,
  });
}

export function useVendorCampaigns(businessId?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.vendorCampaigns(businessId || ''),
    queryFn: async () => {
      if (!businessId) return [];
      try {
        const res = await localVendorApi.getCampaigns(businessId);
        const raw = res as any;
        if (Array.isArray(raw)) return raw;
        if (Array.isArray(raw?.campaigns)) return raw.campaigns;
        if (Array.isArray(raw?.data)) return raw.data;
        if (Array.isArray(raw?.data?.campaigns)) return raw.data.campaigns;
        return [];
      } catch {
        return [];
      }
    },
    enabled: Boolean(businessId) && enabled,
  });
}

export function useVendorAnalytics(
  businessId?: string,
  timeframe?: string,
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.local.vendorAnalytics(businessId || '', timeframe),
    queryFn: async () => {
      if (!businessId) return null;
      const res = await localVendorApi.getAnalytics(businessId, timeframe);
      return res.data;
    },
    enabled: Boolean(businessId) && enabled,
  });
}

// ============================================================
// Vendor Mutations
// ============================================================

export function useCreateVendorBusiness() {
  const queryClient = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: ({
      data,
      requestKey,
      region,
    }: {
      data: any;
      requestKey?: string;
      region: string;
    }) => localVendorApi.createBusiness(data, requestKey, region),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusinesses,
      });
    },
  });
}

export function useUpdateVendorBusiness() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) =>
      localVendorApi.updateBusiness(id, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusinesses,
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.id),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.business(variables.id),
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'business', variables.id],
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'dashboard'],
      });
    },
  });
}

export function useAllVendorBookingRequests(options?: {
  statusGroup?: 'new' | 'accepted' | 'upcoming' | 'past' | 'all';
  page?: number;
  limit?: number;
  enabled?: boolean;
}) {
  const scope = useVendorFinancialScope();
  const query = useQuery({
    queryKey: [
      'vendor',
      'all-inbound-bookings',
      options?.statusGroup || 'all',
      options?.page || 1,
      options?.limit || 30,
      scope.owner,
      scope.epoch,
      scope.region,
    ],
    queryFn: async () => {
      assertVendorFinancialScope(scope);
      const res = await localVendorApi.getAllBookingRequests({
        statusGroup: options?.statusGroup || 'all',
        page: options?.page || 1,
        limit: options?.limit || 30,
      });
      assertVendorFinancialScope(scope);
      if (res?.success !== true || !Array.isArray(res.data))
        throw Error('Current booking requests could not be verified.');
      return redactUnprovisionedVoucher(res.data);
    },
    enabled: options?.enabled !== false && Boolean(scope.owner),
    retry: false,
    staleTime: 15 * 1000,
  });
  return {
    ...query,
    data: !scope.owner || query.isError ? undefined : query.data,
  };
}

export function useUpdateBookingRequestStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      requestId,
      status,
      rejectionReason,
    }: {
      requestId: string;
      status: VendorStatusActionInput;
      rejectionReason?: string;
    }) =>
      localVendorApi.updateBookingRequestStatus(
        requestId,
        status,
        rejectionReason,
      ),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['local', 'vendor'] });
      queryClient.invalidateQueries({
        queryKey: ['vendor', 'all-inbound-bookings'],
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'travelerBookings'],
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'travelerBookingDetail'],
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'travelerReservationDetail'],
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'dashboard'],
      });
    },
  });
}

export function useCompleteReservation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reservationId: string) =>
      localVendorApi.completeReservation(reservationId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['local', 'vendor'] });
      queryClient.invalidateQueries({
        queryKey: ['vendor', 'all-inbound-bookings'],
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'travelerBookings'],
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'travelerBookingDetail'],
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'travelerReservationDetail'],
      });
    },
  });
}

export function useReplyToReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ reviewId, reply }: { reviewId: string; reply: string }) =>
      localVendorApi.replyToReview(reviewId, reply),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['local', 'vendor'] });
    },
  });
}

export function useRequestBusinessVerification() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      documents = [],
    }: {
      businessId: string;
      documents?: {
        documentType: string;
        documentUrl: string;
        issuedAt?: string;
        expiresAt?: string;
        metadataJson?: Record<string, unknown>;
      }[];
    }) => localVendorApi.requestVerification(businessId, documents),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusinesses,
      });
    },
  });
}

export function useCreateVendorService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      data,
    }: {
      businessId: string;
      data: Partial<BusinessService>;
    }) => localVendorApi.createService(businessId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorServices(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.services(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorOverview(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusinesses,
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'dashboard'],
      });
    },
  });
}

export function useUpdateVendorService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      serviceId,
      data,
    }: {
      businessId: string;
      serviceId: string;
      data: Partial<BusinessService>;
    }) => localVendorApi.updateService(serviceId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorServices(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.services(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorOverview(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusinesses,
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'dashboard'],
      });
    },
  });
}

export function useDeleteVendorService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      serviceId,
      businessId: _businessId,
    }: {
      serviceId: string;
      businessId: string;
    }) => localVendorApi.deleteService(serviceId),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorServices(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.services(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorOverview(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusinesses,
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'dashboard'],
      });
    },
  });
}

export function useDuplicateVendorService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ serviceId }: { serviceId: string; businessId: string }) =>
      localVendorApi.duplicateService(serviceId),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorServices(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorOverview(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusinesses,
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'dashboard'],
      });
    },
  });
}

export function useUploadVendorMedia() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      data,
    }: {
      businessId: string;
      data: Partial<BusinessMedia>;
    }) => localVendorApi.uploadMedia(businessId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorMedia(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusinesses,
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'dashboard'],
      });
    },
  });
}

export function useDeleteVendorMedia() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      mediaId,
      businessId: _businessId,
    }: {
      mediaId: string;
      businessId: string;
    }) => localVendorApi.deleteMedia(mediaId),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorMedia(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusinesses,
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'dashboard'],
      });
    },
  });
}

export function useSetCoverMedia() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      mediaId,
    }: {
      businessId: string;
      mediaId: string;
    }) => localVendorApi.setCoverMedia(businessId, mediaId),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorMedia(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusinesses,
      });
    },
  });
}

export function useReorderVendorMedia() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      updates,
    }: {
      businessId: string;
      updates: { id: string; sortOrder: number }[];
    }) => localVendorApi.reorderMedia(businessId, updates),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorMedia(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.business(variables.businessId),
      });
    },
  });
}

export function useCreateVendorOffer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      data,
    }: {
      businessId: string;
      data: Partial<BusinessOffer>;
    }) => localVendorApi.createOffer(businessId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorOffers(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.offers(variables.businessId),
      });
    },
  });
}

export function useUpdateVendorOfferStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      offerId,
      status,
      businessId: _businessId,
    }: {
      offerId: string;
      status: 'active' | 'inactive' | 'expired';
      businessId: string;
    }) => localVendorApi.updateOfferStatus(offerId, status),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorOffers(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.offers(variables.businessId),
      });
    },
  });
}

export function useDeleteVendorOffer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      offerId,
      businessId: _businessId,
    }: {
      offerId: string;
      businessId: string;
    }) => localVendorApi.deleteOffer(offerId),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorOffers(variables.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.offers(variables.businessId),
      });
    },
  });
}

// ============================================================
// Admin Operations Hooks
// ============================================================

function useAdminScope() {
  const scope = useVendorFinancialScope();
  const admin = useAuthStore(
    state => isAdminUser(state.user) && state.isAuthenticated,
  );
  return { ...scope, admin };
}
function assertAdminScope(scope: ReturnType<typeof useAdminScope>) {
  assertVendorFinancialScope(scope);
  const auth = useAuthStore.getState();
  if (!scope.admin || !auth.isAuthenticated || !isAdminUser(auth.user))
    throw new Error('Current administrator access required.');
}
export function useAdminOverview(enabled: boolean = true) {
  const scope = useAdminScope();
  return useQuery({
    queryKey: [
      ...queryKeys.local.adminOverview,
      scope.owner,
      scope.epoch,
      scope.region,
    ],
    queryFn: async () => {
      assertAdminScope(scope);
      const res = await localAdminApi.getOverview();
      assertAdminScope(scope);
      if (res?.success !== true || !res.data)
        throw new Error('Administrator overview unavailable');
      return res.data;
    },
    enabled: enabled && scope.admin && Boolean(scope.owner),
    staleTime: 20 * 1000,
  });
}

export function useAdminBusinesses(
  page: number = 1,
  options?: {
    limit?: number;
    status?: string;
    search?: string;
    enabled?: boolean;
  },
) {
  return useQuery({
    queryKey: queryKeys.local.adminBusinesses({ page, ...options }),
    queryFn: async () => {
      const res = await localAdminApi.getBusinesses({
        page,
        limit: options?.limit ?? 20,
        status: options?.status,
        search: options?.search,
        view: 'summary',
      });
      return res.data || [];
    },
    enabled: options?.enabled !== false,
  });
}

export function useAdminBusinessesPaged(options?: {
  page?: number;
  limit?: number;
  status?: string;
  search?: string;
  enabled?: boolean;
}) {
  const page = options?.page ?? 1;
  const limit = Math.min(50, Math.max(1, options?.limit ?? 20));
  const queryParams = {
    page,
    limit,
    status: options?.status,
    search: options?.search,
  };
  const scope = useAdminScope();
  return useQuery({
    queryKey: [
      ...queryKeys.local.adminBusinesses(queryParams),
      scope.owner,
      scope.epoch,
      scope.region,
    ],
    queryFn: async () => {
      assertAdminScope(scope);
      const res = await localAdminApi.getBusinesses({
        ...queryParams,
        view: 'summary',
      });
      assertAdminScope(scope);
      if (res?.success !== true || !Array.isArray(res.data))
        throw new Error('Administrator queue unavailable');
      const items = res.data;
      return {
        items,
        pagination: res.pagination || {
          page,
          limit,
          total: items.length,
          totalPages: 1,
          hasMore: false,
        },
      };
    },
    enabled: options?.enabled !== false && scope.admin && Boolean(scope.owner),
  });
}

export function useAdminBusinessDetail(
  id?: string,
  options?: { view?: 'summary' | 'full'; enabled?: boolean },
) {
  const view = options?.view ?? 'full';
  const scope = useAdminScope();
  return useQuery({
    queryKey: [
      ...queryKeys.local.adminBusiness(id || ''),
      view,
      scope.owner,
      scope.epoch,
      scope.region,
    ],
    queryFn: async () => {
      assertAdminScope(scope);
      if (!id) throw new Error('Choose listing');
      const res = await localAdminApi.getBusinessById(id, { view });
      assertAdminScope(scope);
      if (res?.success !== true || res.data?.id !== id)
        throw new Error('Listing review unavailable');
      return res.data;
    },
    enabled:
      Boolean(id) &&
      options?.enabled !== false &&
      scope.admin &&
      Boolean(scope.owner),
    staleTime: 60 * 1000,
  });
}

export function useAdminBusinessSection<T = Record<string, unknown>>(
  id?: string,
  section:
    'media' | 'services' | 'offers' | 'verifications' | 'campaigns' = 'media',
  options?: { page?: number; limit?: number; enabled?: boolean },
) {
  const page = options?.page ?? 1;
  const limit = Math.min(50, Math.max(1, options?.limit ?? 20));
  const scope = useAdminScope();
  return useQuery({
    queryKey: [
      ...queryKeys.local.adminBusinessSection(id || '', section, page),
      scope.owner,
      scope.epoch,
      scope.region,
    ],
    queryFn: async () => {
      assertAdminScope(scope);
      if (!id) {
        return {
          items: [] as T[],
          pagination: { page, limit, total: 0, totalPages: 1, hasMore: false },
        };
      }
      const res = await localAdminApi.getBusinessSection<T>(id, section, {
        page,
        limit,
      });
      assertAdminScope(scope);
      if (res?.success !== true || !Array.isArray(res.data))
        throw new Error('Listing review section unavailable');
      const items = res.data;
      return {
        items,
        pagination: res?.pagination || {
          page,
          limit,
          total: items.length,
          totalPages: 1,
          hasMore: false,
        },
      };
    },
    enabled:
      Boolean(id) &&
      options?.enabled !== false &&
      scope.admin &&
      Boolean(scope.owner),
    staleTime: 30 * 1000,
  });
}

export function useAdminMediaQueue(options?: {
  page?: number;
  limit?: number;
  status?: string;
  enabled?: boolean;
}) {
  return useQuery({
    queryKey: queryKeys.local.adminMediaQueue(
      options
        ? { page: options.page, limit: options.limit, status: options.status }
        : undefined,
    ),
    queryFn: async () => {
      const res = await localAdminApi.getMediaQueue({
        page: options?.page ?? 1,
        limit: options?.limit ?? 20,
        status: options?.status,
        view: 'summary',
      });
      return res.data || [];
    },
    enabled: options?.enabled !== false,
  });
}

export function useAdminMediaQueuePaged(options?: {
  page?: number;
  limit?: number;
  status?: string;
  enabled?: boolean;
}) {
  const page = options?.page ?? 1;
  const limit = Math.min(50, Math.max(1, options?.limit ?? 20));
  const queryParams = { page, limit, status: options?.status };
  const scope = useAdminScope();
  return useQuery({
    queryKey: [
      ...queryKeys.local.adminMediaQueue({ paged: true, ...queryParams }),
      scope.owner,
      scope.epoch,
      scope.region,
    ],
    queryFn: async () => {
      assertAdminScope(scope);
      const res = await localAdminApi.getMediaQueue({
        ...queryParams,
        view: 'summary',
      });
      assertAdminScope(scope);
      if (res?.success !== true || !Array.isArray(res.data))
        throw new Error('Administrator queue unavailable');
      const items = res.data;
      return {
        items,
        pagination: res.pagination || {
          page,
          limit,
          total: items.length,
          totalPages: 1,
          hasMore: false,
        },
      };
    },
    enabled: options?.enabled !== false && scope.admin && Boolean(scope.owner),
  });
}

export function useAdminVendors(
  page: number = 1,
  options?: {
    limit?: number;
    search?: string;
    status?: string;
    enabled?: boolean;
  },
) {
  return useQuery({
    queryKey: queryKeys.local.adminVendors({ page, ...options }),
    queryFn: async () => {
      const res = await localAdminApi.getVendors({
        page,
        limit: options?.limit ?? 20,
        search: options?.search,
        status: options?.status,
      });
      return res.data || [];
    },
    enabled: options?.enabled !== false,
  });
}

export function useAdminVendorsPaged(options?: {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  enabled?: boolean;
}) {
  const page = options?.page ?? 1;
  const limit = Math.min(50, Math.max(1, options?.limit ?? 20));
  const queryParams = {
    page,
    limit,
    search: options?.search,
    status: options?.status,
  };
  const scope = useAdminScope();
  return useQuery({
    queryKey: [
      ...queryKeys.local.adminVendors({ paged: true, ...queryParams }),
      scope.owner,
      scope.epoch,
      scope.region,
    ],
    queryFn: async () => {
      assertAdminScope(scope);
      const res = await localAdminApi.getVendors(queryParams);
      assertAdminScope(scope);
      if (res?.success !== true || !Array.isArray(res.data))
        throw new Error('Administrator queue unavailable');
      const items = res.data;
      return {
        items,
        pagination: res.pagination || {
          page,
          limit,
          total: items.length,
          totalPages: 1,
          hasMore: false,
        },
      };
    },
    enabled: options?.enabled !== false && scope.admin && Boolean(scope.owner),
  });
}

export function useAdminReviewReports(options?: {
  status?: string;
  page?: number;
  limit?: number;
  enabled?: boolean;
}) {
  return useQuery({
    queryKey: queryKeys.local.adminReviewReports(
      options
        ? { status: options.status, page: options.page, limit: options.limit }
        : undefined,
    ),
    queryFn: async () => {
      const res = await localAdminApi.getReviewReports(options ?? 'pending');
      return res.data || [];
    },
    enabled: options?.enabled !== false,
  });
}

export function useAdminReviewDetail(reviewId?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.adminReviewDetail(reviewId || ''),
    queryFn: async () => {
      if (!reviewId) return null;
      const res = await localAdminApi.getReviewById(reviewId);
      return res.data || null;
    },
    enabled: Boolean(reviewId) && enabled,
    staleTime: 60 * 1000,
  });
}

export function useAdminCampaigns(options?: {
  page?: number;
  limit?: number;
  status?: string;
  enabled?: boolean;
}) {
  return useQuery({
    queryKey: queryKeys.local.adminCampaigns(options),
    queryFn: async () => {
      const res = await localAdminApi.getCampaigns({
        page: options?.page ?? 1,
        limit: options?.limit ?? 20,
        status: options?.status,
        view: 'summary',
      });
      return res.data || [];
    },
    enabled: options?.enabled !== false,
  });
}

export function useAdminDemandInsights() {
  return useQuery({
    queryKey: queryKeys.local.adminDemandInsights,
    queryFn: async () => {
      const res = await localAdminApi.getDemandInsights();
      return res.data || [];
    },
  });
}

export function useVerifyBusiness() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      status,
      rejectionReason,
    }: {
      id: string;
      status: 'VERIFIED' | 'REJECTED' | 'REVOKED';
      rejectionReason?: string;
    }) => localAdminApi.verifyBusiness(id, status, rejectionReason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['local', 'admin'] });
    },
  });
}

export function useReviewMedia() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      status,
      reason,
      expectedStatus,
    }: {
      id: string;
      status: 'APPROVED' | 'REJECTED' | 'HIDDEN';
      reason?: string;
      expectedStatus?: string;
    }) => localAdminApi.reviewMedia(id, status, reason, expectedStatus),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['local', 'admin'] });
    },
  });
}

export function useSuspendVendor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: string | { id: string; reason?: string }) => {
      const id = typeof input === 'string' ? input : input.id;
      const reason = typeof input === 'string' ? undefined : input.reason;
      return localAdminApi.suspendVendor(id, reason);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['local', 'admin'] });
    },
  });
}

export function useReinstateVendor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      localAdminApi.reinstateVendor(id, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['local', 'admin'] });
    },
  });
}

export function useReviewAdminVerificationDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      documentId,
      status,
      rejectionNote,
    }: {
      documentId: string;
      status: 'verified' | 'rejected';
      rejectionNote?: string;
    }) =>
      localAdminApi.reviewVerificationDocument(documentId, {
        status,
        rejectionNote,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['local', 'admin'] });
    },
  });
}

export function useAdminServicesQueue(params?: {
  page?: number;
  limit?: number;
  status?: string;
  businessId?: string;
  search?: string;
  enabled?: boolean;
}) {
  return useQuery({
    queryKey: queryKeys.local.adminServicesQueue(params),
    queryFn: async () => {
      const res = await localAdminApi.getServicesQueue(params);
      const raw = res as any;
      return {
        items: Array.isArray(raw?.data) ? raw.data : [],
        pagination: raw?.pagination,
      };
    },
    enabled: params?.enabled !== false,
    staleTime: 15 * 1000,
  });
}

export function useReviewAdminService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      serviceId,
      action,
      reason,
    }: {
      serviceId: string;
      action: 'approve' | 'reject';
      reason?: string;
    }) => localAdminApi.reviewService(serviceId, action, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['local', 'admin'] });
      queryClient.invalidateQueries({ queryKey: ['local', 'vendor'] });
    },
  });
}

// ============================================================
// Phase 4: Vendor & Traveler Inbox Chat + Vendor Payouts Hooks
// ============================================================

export function useVendorInboxConversations(
  businessId?: string,
  enabled = true,
) {
  return useQuery({
    queryKey: ['local', 'vendor', 'inbox', businessId || 'all'],
    queryFn: async () => {
      const res = await localVendorApi.getInboxConversations(businessId);
      const raw = res as any;
      return Array.isArray(raw?.data) ? raw.data : [];
    },
    enabled,
    staleTime: 10 * 1000,
  });
}

export function useTravelerConversations(enabled = true) {
  return useQuery({
    queryKey: ['local', 'traveler', 'inbox'],
    queryFn: async () => {
      const res = await localDiscoverApi.getConversations();
      const raw = res as any;
      return Array.isArray(raw?.data) ? raw.data : [];
    },
    enabled,
    staleTime: 10 * 1000,
  });
}

export function useConversationMessages(
  conversationId?: string,
  asTraveler = false,
) {
  return useQuery({
    queryKey: [
      'local',
      'inbox',
      'messages',
      conversationId || '',
      asTraveler ? 'traveler' : 'vendor',
    ],
    queryFn: async () => {
      if (!conversationId) return { conversation: null, messages: [] };
      const res = asTraveler
        ? await localDiscoverApi.getConversationMessages(conversationId)
        : await localVendorApi.getConversationMessages(conversationId);
      const raw = res as any;
      return raw?.data || { conversation: null, messages: [] };
    },
    enabled: !!conversationId,
    staleTime: 5 * 1000,
    refetchInterval: 20 * 1000,
  });
}

export function useSendConversationMessage(asTraveler = false) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      conversationId,
      body,
      bookingRequestId,
    }: {
      conversationId: string;
      body: string;
      bookingRequestId?: string;
    }) =>
      asTraveler
        ? localDiscoverApi.sendConversationMessage(
            conversationId,
            body,
            bookingRequestId,
          )
        : localVendorApi.sendConversationMessage(
            conversationId,
            body,
            bookingRequestId,
          ),
    onSuccess: (res: any, variables) => {
      queryClient.setQueryData(
        [
          'local',
          'inbox',
          'messages',
          variables.conversationId,
          asTraveler ? 'traveler' : 'vendor',
        ],
        (prev: any) => {
          const newMsg = res?.data?.message;
          const updatedConv = res?.data?.conversation;
          if (!newMsg) return prev;
          const existingMsgs = Array.isArray(prev?.messages)
            ? prev.messages
            : [];
          if (existingMsgs.some((m: any) => m?.id === newMsg.id)) {
            return {
              ...prev,
              conversation: updatedConv || prev?.conversation,
            };
          }
          return {
            conversation: updatedConv || prev?.conversation,
            messages: [...existingMsgs, newMsg],
          };
        },
      );
      queryClient.invalidateQueries({ queryKey: ['local', 'vendor', 'inbox'] });
      queryClient.invalidateQueries({
        queryKey: ['local', 'traveler', 'inbox'],
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'dashboard'],
      });
    },
  });
}

export function useStartTravelerConversation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      message,
      bookingRequestId,
    }: {
      businessId: string;
      message?: string;
      bookingRequestId?: string;
    }) =>
      localDiscoverApi.startConversation(businessId, {
        message,
        bookingRequestId,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['local', 'traveler', 'inbox'],
      });
      queryClient.invalidateQueries({ queryKey: ['local', 'vendor', 'inbox'] });
    },
  });
}

function useVendorFinancialScope() {
  const epoch = useSyncExternalStore(
    onSyncAccountChange,
    getSessionEpoch,
    getSessionEpoch,
  );
  const owner = getSyncAccountId();
  const region = useRegionStore(s => s.regionCode);
  return { owner, epoch, region };
}
function assertVendorFinancialScope(
  scope: ReturnType<typeof useVendorFinancialScope>,
) {
  if (
    !scope.owner ||
    scope.owner !== getSyncAccountId() ||
    scope.epoch !== getSessionEpoch() ||
    scope.region !== useRegionStore.getState().regionCode
  )
    throw new Error('Vendor financial account changed.');
}
export function useVendorPayouts(enabled = true) {
  const scope = useVendorFinancialScope();
  const query = useQuery({
    queryKey: [
      'local',
      'vendor',
      'payouts',
      scope.owner,
      scope.epoch,
      scope.region,
    ],
    queryFn: async () => {
      assertVendorFinancialScope(scope);
      const response = await localVendorApi.getPayoutSettings();
      assertVendorFinancialScope(scope);
      if (
        response?.success !== true ||
        !reviewVendorPayoutResponse(response.data, scope.region)
      )
        throw new Error('Payout verification information unavailable.');
      return response.data;
    },
    enabled: enabled && Boolean(scope.owner),
    staleTime: 30 * 1000,
  });
  return {
    ...query,
    data: !scope.owner || query.isError ? undefined : query.data,
  };
}

/** Read-only until current provider/financial review can authorize changes. */
export function useUpdateVendorPayouts() {
  return useMutation({
    mutationFn: async (
      _payload: Parameters<typeof localVendorApi.updatePayoutSettings>[0],
    ) => {
      throw new Error(
        'Payout account review required. Settings are read-only.',
      );
    },
  });
}

// ============================================================
// Phase 5: Availability Calendar Overrides Hooks
// ============================================================

export function useVendorAvailabilityOverrides(
  businessId?: string,
  serviceId?: string,
) {
  const scope = useVendorFinancialScope();
  return useQuery({
    queryKey: [
      'local',
      'vendor',
      'availability',
      businessId || '',
      serviceId || 'all',
      scope.owner,
      scope.epoch,
      scope.region,
    ],
    queryFn: async () => {
      assertVendorFinancialScope(scope);
      if (!businessId) throw new Error('Availability listing unavailable');
      const res = await localVendorApi.getAvailabilityOverrides(
        businessId,
        serviceId ? { serviceId } : undefined,
      );
      assertVendorFinancialScope(scope);
      if (
        res?.success !== true ||
        !Array.isArray(res.data) ||
        res.data.some(row => row.businessId !== businessId)
      )
        throw new Error('Availability rules could not be verified.');
      return res.data;
    },
    enabled: !!businessId && Boolean(scope.owner),
    staleTime: 20 * 1000,
  });
}

export function useUpsertAvailabilityOverride() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      data,
    }: {
      businessId: string;
      data: {
        serviceId?: string | null;
        startDate: string;
        endDate?: string;
        inclusiveEnd?: boolean;
        isBlocked?: boolean;
        priceOverrideMinor?: number | null;
        unitsAvailableOverride?: number | null;
        note?: string | null;
        expectedUpdatedAt?: string;
      };
    }) => localVendorApi.upsertAvailabilityOverride(businessId, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'availability', variables.businessId],
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.businessId),
      });
    },
  });
}

export function useDeleteAvailabilityOverride() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      overrideId,
      expectedUpdatedAt,
    }: {
      overrideId: string;
      businessId: string;
      expectedUpdatedAt?: string;
    }) =>
      localVendorApi.deleteAvailabilityOverride(overrideId, expectedUpdatedAt),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'availability', variables.businessId],
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(variables.businessId),
      });
    },
  });
}

// ============================================================
// Phase 3A: ServiceBlueprint, Organization, Holds, Checkout & Wallet Hooks
// ============================================================

export function useServiceBlueprints() {
  const { bootstrap } = useMasterBootstrap();
  return useQuery({
    queryKey: queryKeys.local.blueprints,
    queryFn: async () => {
      const res = await localMasterApi.getBlueprints();
      return (res as any)?.data || bootstrap.blueprints || [];
    },
    placeholderData: bootstrap.blueprints,
    staleTime: MASTER_STALE_TIME_MS,
  });
}

export function useServiceBlueprint(slug?: string) {
  const { blueprintsBySlug } = useMasterBootstrap();
  const cachedBp = slug ? blueprintsBySlug[slug.toLowerCase()] : undefined;
  return useQuery({
    queryKey: queryKeys.local.blueprint(slug || 'hotel'),
    queryFn: async () => {
      if (!slug) return null;
      const res = await localMasterApi.getBlueprintBySlug(slug);
      return (res as any)?.data || cachedBp || null;
    },
    placeholderData: cachedBp,
    enabled: Boolean(slug),
    staleTime: MASTER_STALE_TIME_MS,
  });
}

export function useOrganizationPortfolio(slug?: string) {
  return useQuery({
    queryKey: queryKeys.local.organization(slug || ''),
    queryFn: async () => {
      if (!slug) return null;
      const res = await localDiscoverApi.getOrganizationPortfolio(slug);
      return (res as any)?.data || null;
    },
    enabled: Boolean(slug),
    staleTime: 2 * 60 * 1000,
  });
}

export function useServiceTimeSlots(
  serviceId?: string,
  params?: { from?: string; to?: string },
) {
  return useQuery({
    queryKey: [
      ...queryKeys.local.serviceTimeSlots(serviceId || ''),
      params?.from || '',
      params?.to || '',
    ],
    queryFn: async () => {
      if (!serviceId) return [];
      const res = await localDiscoverApi.getServiceTimeSlots(serviceId, params);
      return (res as any)?.data || [];
    },
    enabled: Boolean(serviceId),
    staleTime: 30 * 1000,
  });
}

export function useCreateServiceHold() {
  return useMutation({
    mutationFn: ({
      serviceId,
      payload,
    }: {
      serviceId: string;
      payload: {
        businessId?: string;
        schedulingMode?: string;
        startAt: string;
        endAt: string;
        slotId?: string;
        quantity?: number;
        ttlMinutes?: number;
        idempotencyKey?: string;
      };
    }) => localDiscoverApi.createServiceHold(serviceId, payload),
  });
}

export function useReleaseServiceHold() {
  return useMutation({
    mutationFn: (holdId: string) => localDiscoverApi.releaseServiceHold(holdId),
  });
}

export function useCheckoutBooking() {
  const queryClient = useQueryClient();
  const { epoch, owner } = useTravelerScope();
  return useMutation({
    onMutate: () => epoch,
    mutationFn: async ({
      bookingRequestId,
      paymentMode,
      idempotencyKey,
      reviewedBooking,
    }: {
      bookingRequestId: string;
      paymentMode: 'ONLINE_ESCROW' | 'PAY_AT_HOST';
      idempotencyKey?: string;
      reviewedBooking?: unknown;
    }) => {
      requireTravelerSession(epoch);
      // Do not create online payment orders until an owned verified status
      // and provider-mode contract exists.
      if (paymentMode !== 'PAY_AT_HOST') throw onlineCheckoutUnavailable();
      const quote = reviewBookingQuote(reviewedBooking, bookingRequestId);
      if (!quote || !owner)
        throw new Error(
          'Review the exact saved booking amount before confirming pay at host.',
        );
      const res = await localDiscoverApi.checkoutBooking(bookingRequestId, {
        paymentMode,
        idempotencyKey,
      });
      requireTravelerSession(epoch);
      if (
        res?.success !== true ||
        !verifiedPayAtHostReservation(res.data, quote, owner)
      )
        throw new Error(
          'Reservation confirmation not verified. Review your booking status before retrying.',
        );
      return redactUnprovisionedVoucher(res);
    },
    onSuccess: (res, vars, epoch) => {
      if (epoch !== getSessionEpoch() || !getSyncAccountId()) return;
      const payload = res?.data;
      if (payload?.reservation?.bookingRequestId === vars.bookingRequestId) {
        offlineVoucherVault.saveVoucher(payload.reservation, epoch);
      }
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.travelerBookings,
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.travelerBookingDetail(vars.bookingRequestId),
      });
    },
  });
}

export function useVendorOrganization(enabled = true) {
  const scope = useVendorFinancialScope();
  const query = useQuery({
    queryKey: [
      ...queryKeys.local.vendorOrganization,
      scope.owner,
      scope.epoch,
      scope.region,
    ],
    queryFn: async () => {
      assertVendorFinancialScope(scope);
      const res = await localVendorApi.getOrganization();
      assertVendorFinancialScope(scope);
      if (res?.success !== true)
        throw Error('Organization could not be verified.');
      return res.data ?? null;
    },
    enabled: enabled && Boolean(scope.owner),
    retry: false,
    staleTime: 60 * 1000,
  });
  return {
    ...query,
    data: !scope.owner || query.isError ? undefined : query.data,
  };
}

export function useUpdateVendorOrganization() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      legalName?: string;
      displayName?: string;
      logoUrl?: string | null;
      bio?: string | null;
      yearsActive?: number;
    }) => localVendorApi.updateOrganization(data as any),
    onSuccess: res => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorOrganization,
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusinesses,
      });
      const slug = (res as any)?.data?.slug;
      if (slug) {
        queryClient.invalidateQueries({
          queryKey: queryKeys.local.organization(slug),
        });
      }
    },
  });
}

export function useVendorServiceTimeSlots(
  serviceId?: string,
  params?: { from?: string; to?: string },
) {
  return useQuery({
    queryKey: [
      'local',
      'vendor',
      'services',
      serviceId || '',
      'time-slots',
      params?.from || '',
      params?.to || '',
    ],
    queryFn: async () => {
      if (!serviceId) return [];
      const res = await localVendorApi.getTimeSlots(serviceId, params);
      return (res as any)?.data || [];
    },
    enabled: Boolean(serviceId),
    staleTime: 20 * 1000,
    retry: (_failureCount, error: any) =>
      error?.statusCode !== 403 && _failureCount < 2,
  });
}

export function useVendorWallet() {
  return useQuery({
    queryKey: queryKeys.local.vendorWallet,
    queryFn: async () => {
      const res = await localVendorApi.getWallet();
      return (res as any)?.data || null;
    },
    staleTime: 20 * 1000,
  });
}

export function useVendorLedger(page = 1, limit = 25) {
  const scope = useVendorFinancialScope();
  const query = useQuery({
    queryKey: [
      ...queryKeys.local.vendorLedger(page),
      limit,
      scope.owner,
      scope.epoch,
      scope.region,
    ],
    queryFn: async () => {
      assertVendorFinancialScope(scope);
      const response = await localVendorApi.getLedger(page, limit);
      assertVendorFinancialScope(scope);
      if (response?.success !== true || !Array.isArray(response.data?.items))
        throw new Error('Recorded ledger unavailable.');
      return response.data;
    },
    enabled: Boolean(scope.owner),
    staleTime: 20 * 1000,
  });
  return {
    ...query,
    data: !scope.owner || query.isError ? undefined : query.data,
  };
}

/** No available-funds or provider proof exists in the current contract. */
export function useCreateVendorPayoutBatch() {
  return useMutation({
    mutationFn: async (_amountMinor?: string | number) => {
      throw new Error(
        'Payout operations unavailable. Provider review required.',
      );
    },
  });
}

export function useVendorGstStatements(params?: {
  from?: string;
  to?: string;
}) {
  return useQuery({
    queryKey: [
      ...queryKeys.local.vendorGstStatements,
      params?.from || '',
      params?.to || '',
    ],
    queryFn: async () => {
      const res = await localVendorApi.getGstStatements(params);
      return (res as any)?.data || null;
    },
    staleTime: 60 * 1000,
  });
}

export function useUpsertVendorTimeSlots() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      serviceId,
      slots,
    }: {
      serviceId: string;
      slots: Array<{
        slotDate: string;
        startTime: string;
        endTime?: string;
        totalSeats: number;
        isBlocked?: boolean;
      }>;
    }) => localVendorApi.upsertTimeSlots(serviceId, slots),
    onSuccess: (_res, vars) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.serviceTimeSlots(vars.serviceId),
      });
    },
  });
}

// ============================================================
// Phases 3-5: Guided Setup, Phone OTP, RBAC, Support & Payouts
// ============================================================

export function useVendorSetupChecklist(businessId?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.vendorSetupChecklist(businessId || ''),
    queryFn: async () => {
      if (!businessId) return null;
      const res = await localVendorApi.getSetupChecklist(businessId);
      return (res as any)?.data ?? null;
    },
    enabled: Boolean(businessId) && enabled,
    staleTime: 20 * 1000,
  });
}

export function useVendorVerificationStatus(
  businessId?: string,
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.local.vendorVerification(businessId || ''),
    queryFn: async () => {
      if (!businessId) return null;
      const res = await localVendorApi.getVerification(businessId);
      return (res as any)?.data ?? null;
    },
    enabled: Boolean(businessId) && enabled,
    staleTime: 15 * 1000,
  });
}

export function useSendVendorPhoneOtp() {
  return useMutation({
    mutationFn: (phone: string) => localVendorApi.sendPhoneOtp(phone),
  });
}

export function useVerifyVendorPhoneOtp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ code, phone }: { code: string; phone?: string }) =>
      localVendorApi.verifyPhoneOtp(code, phone),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['local', 'vendor'] });
    },
  });
}

export function useUploadKycDocumentFile() {
  return useMutation({
    mutationFn: ({
      businessId,
      fileUri,
      documentType,
      issuedAt,
      expiresAt,
      onProgress,
    }: {
      businessId: string;
      fileUri: string;
      documentType: string;
      issuedAt?: string;
      expiresAt?: string;
      onProgress?: (p: number) => void;
    }) =>
      localVendorApi.uploadKycDocumentFile(
        businessId,
        fileUri,
        { documentType, issuedAt, expiresAt },
        onProgress,
      ),
  });
}

export function useUploadVendorMediaFile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      fileUri,
      mediaType,
      caption,
      onProgress,
    }: {
      businessId: string;
      fileUri: string;
      mediaType?: 'image' | 'cover' | 'logo';
      caption?: string;
      onProgress?: (p: number) => void;
    }) =>
      localVendorApi.uploadMediaFile(
        businessId,
        fileUri,
        { mediaType, caption },
        onProgress,
      ),
    onSuccess: (_res, vars) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorMedia(vars.businessId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorBusiness(vars.businessId),
      });
    },
  });
}

export function useVendorTeamMembers(businessId?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.local.vendorTeamMembers(businessId || ''),
    queryFn: async () => {
      if (!businessId) return null;
      const res = await localVendorApi.getBusinessMembers(businessId);
      return (res as any)?.data ?? null;
    },
    enabled: Boolean(businessId) && enabled,
    staleTime: 20 * 1000,
  });
}

export function useInviteBusinessMember(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { email: string; role: 'manager' | 'staff' }) =>
      localVendorApi.inviteBusinessMember(businessId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorTeamMembers(businessId),
      });
    },
  });
}

export function useUpdateBusinessMember(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      memberId,
      data,
    }: {
      memberId: string;
      data: { role?: 'manager' | 'staff'; status?: 'active' | 'suspended' };
    }) => localVendorApi.updateBusinessMember(businessId, memberId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorTeamMembers(businessId),
      });
    },
  });
}

export function useRemoveBusinessMember(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (memberId: string) =>
      localVendorApi.removeBusinessMember(businessId, memberId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorTeamMembers(businessId),
      });
    },
  });
}

export function useVendorInvoices(enabled = true) {
  const scope = useVendorFinancialScope();
  const query = useQuery({
    queryKey: [
      ...queryKeys.local.vendorInvoices,
      scope.owner,
      scope.epoch,
      scope.region,
    ],
    queryFn: async () => {
      assertVendorFinancialScope(scope);
      const response = await localVendorApi.getInvoices();
      assertVendorFinancialScope(scope);
      if (response?.success !== true || !Array.isArray(response.data))
        throw new Error('Recorded invoices unavailable.');
      return response.data;
    },
    enabled: enabled && Boolean(scope.owner),
    staleTime: 30 * 1000,
  });
  return {
    ...query,
    data: !scope.owner || query.isError ? undefined : query.data,
  };
}

export function useVendorSupportTickets(
  params?: { status?: string; page?: number; limit?: number },
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.local.vendorSupportTickets(params),
    queryFn: async () => {
      const res = await localVendorApi.listSupportTickets(params);
      const raw = (res as any)?.data;
      return Array.isArray(raw) ? raw : [];
    },
    enabled,
    staleTime: 15 * 1000,
  });
}

export function useVendorSupportTicketDetail(ticketId?: string) {
  return useQuery({
    queryKey: queryKeys.local.vendorSupportTicket(ticketId || ''),
    queryFn: async () => {
      if (!ticketId) return null;
      const res = await localVendorApi.getSupportTicketDetail(ticketId);
      return (res as any)?.data ?? null;
    },
    enabled: Boolean(ticketId),
    staleTime: 10 * 1000,
  });
}

export function useCreateVendorSupportTicket() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      businessId?: string;
      bookingRequestId?: string;
      category?: string;
      priority?: string;
      subject: string;
      description: string;
    }) => localVendorApi.createSupportTicket(data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'support'],
      });
    },
  });
}

export function useReplyVendorSupportTicket(ticketId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: string) =>
      localVendorApi.replySupportTicket(ticketId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorSupportTicket(ticketId),
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'support'],
      });
    },
  });
}

export function useCloseVendorSupportTicket() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ticketId: string) =>
      localVendorApi.closeSupportTicket(ticketId),
    onSuccess: (_res, ticketId) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.vendorSupportTicket(ticketId),
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'support'],
      });
    },
  });
}

export function useAdminPayoutAccounts(
  params?: {
    kycStatus?: string;
    search?: string;
    page?: number;
    limit?: number;
  },
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.local.adminPayoutAccounts(params),
    queryFn: async () => {
      const res = await localAdminApi.getPayoutAccounts(params);
      const raw = res as any;
      return {
        items: Array.isArray(raw?.data) ? raw.data : [],
        pagination: raw?.pagination,
      };
    },
    enabled,
    staleTime: 15 * 1000,
  });
}

export function useReviewAdminPayoutAccountKyc() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      accountId,
      status,
      payoutsEnabled,
      reason,
    }: {
      accountId: string;
      status: 'VERIFIED' | 'REJECTED';
      payoutsEnabled?: boolean;
      reason?: string;
    }) =>
      localAdminApi.reviewPayoutAccountKyc(accountId, {
        status,
        payoutsEnabled,
        reason,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['local', 'admin'] });
    },
  });
}

export function useAdminPayoutBatches(
  params?: {
    status?: string;
    vendorAccountId?: string;
    page?: number;
    limit?: number;
  },
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.local.adminPayoutBatches(params),
    queryFn: async () => {
      const res = await localAdminApi.getPayoutBatches(params);
      const raw = res as any;
      return {
        items: Array.isArray(raw?.data) ? raw.data : [],
        pagination: raw?.pagination,
      };
    },
    enabled,
    staleTime: 15 * 1000,
  });
}

export function useUpdateAdminPayoutBatchStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      batchId,
      status,
      providerPayoutId,
    }: {
      batchId: string;
      status: 'PROCESSING' | 'PAID_OUT' | 'FAILED';
      providerPayoutId?: string;
    }) =>
      localAdminApi.updatePayoutBatchStatus(batchId, {
        status,
        providerPayoutId,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['local', 'admin'] });
    },
  });
}

export function useGenerateAdminBatchInvoice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (batchId: string) =>
      localAdminApi.generatePayoutBatchInvoice(batchId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['local', 'admin'] });
    },
  });
}

export function useAdminSupportTickets(
  params?: {
    status?: string;
    priority?: string;
    category?: string;
    search?: string;
    page?: number;
    limit?: number;
  },
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.local.adminSupportTickets(params),
    queryFn: async () => {
      const res = await localAdminApi.listSupportTickets(params);
      const raw = res as any;
      return {
        items: Array.isArray(raw?.data) ? raw.data : [],
        pagination: raw?.pagination,
      };
    },
    enabled,
    staleTime: 15 * 1000,
  });
}

export function useAdminSupportTicketDetail(ticketId?: string) {
  return useQuery({
    queryKey: queryKeys.local.adminSupportTicket(ticketId || ''),
    queryFn: async () => {
      if (!ticketId) return null;
      const res = await localAdminApi.getSupportTicketDetail(ticketId);
      return (res as any)?.data ?? null;
    },
    enabled: Boolean(ticketId),
    staleTime: 10 * 1000,
  });
}

export function useReplyAdminSupportTicket(ticketId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      body,
      isInternal = false,
    }: {
      body: string;
      isInternal?: boolean;
    }) => localAdminApi.replySupportTicket(ticketId, body, isInternal),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.adminSupportTicket(ticketId),
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'admin', 'support'],
      });
    },
  });
}

export function useUpdateAdminSupportTicketStatus(ticketId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { status: string; resolutionNote?: string }) =>
      localAdminApi.updateSupportTicketStatus(ticketId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.adminSupportTicket(ticketId),
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'admin', 'support'],
      });
    },
  });
}
