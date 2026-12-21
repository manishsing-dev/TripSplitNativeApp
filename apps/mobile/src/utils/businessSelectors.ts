import type {
  Business,
  BusinessCompleteness,
  BusinessCounts,
  BusinessMedia,
  BusinessOffer,
  BusinessReview,
  BusinessService,
} from '../types/local.types';

export interface BusinessStatusDisplay {
  label: string;
  tone: 'verified' | 'warning' | 'danger' | 'neutral';
  isVerified: boolean;
  isRejected: boolean;
  isUnderReview: boolean;
}

export function getBusinessStatusDisplay(
  business?: Partial<Business> | null,
): BusinessStatusDisplay {
  const raw = String(business?.verificationStatus || 'pending')
    .trim()
    .toLowerCase();

  if (raw === 'verified') {
    return {
      label: 'Verified',
      tone: 'verified',
      isVerified: true,
      isRejected: false,
      isUnderReview: false,
    };
  }
  if (raw === 'rejected') {
    return {
      label: 'Needs updates',
      tone: 'danger',
      isVerified: false,
      isRejected: true,
      isUnderReview: false,
    };
  }
  if (raw === 'suspended' || raw === 'revoked') {
    return {
      label: 'Suspended',
      tone: 'danger',
      isVerified: false,
      isRejected: false,
      isUnderReview: false,
    };
  }
  return {
    label: 'Under review',
    tone: 'warning',
    isVerified: false,
    isRejected: false,
    isUnderReview: true,
  };
}

export function getBusinessSpotlightPicks<T extends Partial<Business>>(
  businesses: readonly T[],
): T[] {
  return businesses
    .filter(
      business =>
        (business.rating ?? 0) >= 4.5 &&
        getBusinessStatusDisplay(business).isVerified,
    )
    .slice(0, 5);
}

/**
 * Single source of truth for Business counts shared across list cards and Business Detail.
 * Prefers server-computed `business.counts` when present, falling back to live detail arrays.
 */
export function getBusinessCounts(
  business?: Partial<Business> | null,
  overrides?: {
    services?: BusinessService[];
    media?: BusinessMedia[];
    offers?: BusinessOffer[];
    reviews?: BusinessReview[];
    pendingRequests?: number;
    reservations?: number;
    leads?: number;
  },
): BusinessCounts {
  const srvCounts = business?.counts;
  const prismaCounts = (business as any)?._count;

  const activeServices = overrides?.services
    ? overrides.services.filter(s => s?.status !== 'archived')
    : Array.isArray(business?.services)
      ? business.services.filter(s => s?.status !== 'archived')
      : null;

  const publishedServicesCount = activeServices
    ? activeServices.filter(
        s =>
          (s?.status || 'published') === 'published' &&
          s?.isAvailable !== false,
      ).length
    : srvCounts?.publishedServices;

  const draftServicesCount = activeServices
    ? activeServices.filter(s => s?.status === 'draft').length
    : srvCounts?.draftServices;

  const servicesCount =
    activeServices !== null
      ? activeServices.length
      : (srvCounts?.services ??
        prismaCounts?.services ??
        business?.servicesCount ??
        0);

  const photosCount = overrides?.media
    ? overrides.media.length
    : Array.isArray(business?.media)
      ? business.media.length
      : (srvCounts?.photos ??
        prismaCounts?.media ??
        business?.photosCount ??
        0);

  const activeOffers = overrides?.offers
    ? overrides.offers
    : Array.isArray(business?.offers)
      ? business.offers
      : null;

  const offersCount =
    activeOffers !== null
      ? activeOffers.length
      : (srvCounts?.offers ??
        prismaCounts?.offers ??
        business?.offersCount ??
        0);

  const reviewsCount = overrides?.reviews
    ? overrides.reviews.length
    : Array.isArray(business?.reviews)
      ? business.reviews.length
      : (srvCounts?.reviews ??
        prismaCounts?.reviews ??
        business?.reviewCount ??
        0);

  return {
    services: servicesCount,
    publishedServices: publishedServicesCount ?? servicesCount,
    draftServices: draftServicesCount ?? 0,
    photos: photosCount,
    offers: offersCount,
    activeOffers:
      activeOffers !== null
        ? activeOffers.filter(
            o => String(o?.status || '').toLowerCase() === 'active',
          ).length
        : (srvCounts?.activeOffers ?? offersCount),
    reviews: reviewsCount,
    pendingRequests:
      overrides?.pendingRequests ??
      srvCounts?.pendingRequests ??
      prismaCounts?.bookingRequests ??
      business?.pendingRequestsCount ??
      0,
    reservations: overrides?.reservations ?? srvCounts?.reservations ?? 0,
    leads: overrides?.leads ?? srvCounts?.leads ?? prismaCounts?.leads ?? 0,
  };
}

export function formatCompletenessSummary(
  score: number,
  suggestedActions: string[] = [],
): string {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  if (clamped >= 100) {
    return 'Your profile is 100% complete.';
  }
  const next = suggestedActions[0];
  return next
    ? `Your profile is ${clamped}% complete. Next: ${next}`
    : `Your profile is ${clamped}% complete.`;
}

/**
 * Single source of truth for Profile Completeness: guarantees the text summary always matches the numeric score.
 */
export function getBusinessCompleteness(
  business?: Partial<Business> | null,
  detailCompleteness?: Partial<BusinessCompleteness> | null,
): BusinessCompleteness {
  const source =
    detailCompleteness?.score != null
      ? detailCompleteness
      : business?.completeness?.score != null
        ? business.completeness
        : null;

  const score = Math.max(
    0,
    Math.min(
      100,
      Math.round(source?.score ?? business?.completenessScore ?? 0),
    ),
  );

  const suggestedActions =
    source?.suggestedActions && source.suggestedActions.length > 0
      ? source.suggestedActions
      : source?.missingFields || [];

  const rawChecklist = Array.isArray(source?.checklist) ? source.checklist : [];
  const checklist =
    rawChecklist.length > 0
      ? rawChecklist
      : [
          {
            key: 'photos' as const,
            label: 'Photos uploaded',
            completed:
              (Array.isArray(business?.media) && business.media.length > 0) ||
              (business?.counts?.photos ?? 0) > 0,
            weight: 15,
            actionHint: 'Add photos so travelers can preview your business',
          },
          {
            key: 'hours' as const,
            label: 'Business hours set',
            completed: Boolean((business as any)?.openingHours),
            weight: 10,
            actionHint: 'Add opening and check-in hours',
          },
          {
            key: 'location' as const,
            label: 'Location & map pin',
            completed: Boolean(
              business?.businessName &&
              business?.city &&
              ((business?.latitude ?? 0) !== 0 ||
                (business?.longitude ?? 0) !== 0),
            ),
            weight: 15,
            actionHint: 'Confirm street address and map coordinates',
          },
          {
            key: 'description' as const,
            label: 'Business description',
            completed:
              typeof business?.description === 'string' &&
              business.description.trim().length >= 20,
            weight: 10,
            actionHint: 'Write a short overview describing your business',
          },
          {
            key: 'contact' as const,
            label: 'Direct phone or WhatsApp',
            completed: Boolean(
              business?.phone?.trim() ||
              business?.whatsapp?.trim() ||
              business?.whatsappNumber?.trim(),
            ),
            weight: 15,
            actionHint: 'Add a phone or WhatsApp number for guests',
          },
          {
            key: 'pricing' as const,
            label: 'Services & pricing published',
            completed: (business?.counts?.publishedServices ?? 0) > 0,
            weight: 15,
            actionHint: 'Add at least one service with a published price',
          },
          {
            key: 'amenities' as const,
            label: 'Amenities tagged',
            completed: false,
            weight: 10,
            actionHint: 'Select amenities offered',
          },
          {
            key: 'policies' as const,
            label: 'House rules & cancellation policy',
            completed: Boolean((business as any)?.policies),
            weight: 10,
            actionHint: 'Add check-in and cancellation policies',
          },
        ];
  const completedChecklist =
    source?.completedChecklist ||
    checklist.filter(i => i.completed).map(i => i.label);

  // Never trust stale or contradictory text: always compute summary from score + suggestedActions
  return {
    score,
    completedChecklist,
    suggestedActions,
    missingFields: suggestedActions,
    summaryText: formatCompletenessSummary(score, suggestedActions),
    checklist,
  };
}

export function resolveBusinessCoverUrl(
  business?: Partial<Business> | null,
): string | null {
  if (business?.coverImageUrl) return business.coverImageUrl;
  const media = Array.isArray(business?.media) ? business.media : [];
  const cover = media.find(m => m?.mediaType === 'cover' || m?.isCover);
  return cover?.url || media[0]?.url || null;
}
