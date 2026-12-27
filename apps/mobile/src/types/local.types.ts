export type BusinessCategory =
  | 'STAY'
  | 'DINING'
  | 'TRANSPORT'
  | 'RENTAL'
  | 'ACTIVITY'
  | 'hotel'
  | 'resort'
  | 'homestay'
  | 'hostel'
  | 'restaurant'
  | 'cafe'
  | 'bakery'
  | 'cab'
  | 'taxi'
  | 'bike_rental'
  | 'car_rental'
  | 'tour_guide'
  | 'tour_operator'
  | 'activity_provider'
  | 'shop'
  | 'travel_agent'
  | 'photographer'
  | (string & {});
export type VerificationStatus =
  'PENDING' | 'VERIFIED' | 'REJECTED' | 'REVOKED';
export type MediaModerationStatus =
  'PENDING' | 'APPROVED' | 'REJECTED' | 'HIDDEN';
export type BookingStatus =
  | 'REQUESTED'
  | 'PENDING'
  | 'ACCEPTED'
  | 'CONFIRMED'
  | 'DECLINED'
  | 'REJECTED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'EXPIRED';
export type ReservationStatus = 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';
export type LeadStatus =
  'NEW' | 'CONTACTED' | 'INTERESTED' | 'CONVERTED' | 'CLOSED';

export interface BusinessLocation {
  latitude: number;
  longitude: number;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  postalCode?: string;
}

export interface BusinessMedia {
  id: string;
  businessId: string;
  url: string;
  provider?: string;
  mediaType: 'image' | 'video' | 'logo' | 'cover';
  altText?: string;
  isCover?: boolean;
  sortOrder: number;
  moderationStatus: MediaModerationStatus;
  createdAt: string;
  updatedAt?: string;
}

export interface BusinessOffer {
  id: string;
  businessId: string;
  title: string;
  description?: string;
  discountType: 'PERCENTAGE' | 'FIXED' | 'SPECIAL';
  discountValue?: number;
  currency?: string;
  status: 'active' | 'inactive' | 'expired';
  terms?: string;
  redemptionInstructions?: string;
  startAt?: string;
  endAt?: string;
  createdAt: string;
}

export type ServiceStatus =
  'draft' | 'pending_review' | 'published' | 'paused' | 'rejected' | 'archived';

export interface BusinessService {
  id: string;
  businessId: string;
  name: string;
  serviceName?: string;
  serviceType?: string;
  description?: string;
  priceMinor: number;
  basePriceMinor?: number;
  currency: string;
  capacity?: number;
  maxCapacity?: number;
  totalInventory?: number;
  unit?: string;
  priceUnit?: string;
  blueprintId?: string | null;
  instantBook?: boolean;
  status?: ServiceStatus;
  isAvailable?: boolean;
  archivedAt?: string | null;
  videoUrl?: string;
  images?: Array<{ url: string; altText?: string }>;
  attributes?: {
    // Stays & Accommodations (Hotels, Resorts, Homestays, Hostels)
    roomType?: string;
    bedType?: string;
    maxGuests?: number;
    hasAc?: boolean;
    amenities?: string[];

    // Dining & Hospitality
    cuisine?: string;
    isVeg?: boolean;
    isVegan?: boolean;
    mealPeriod?: string;

    // Vehicles & Rentals
    vehicleType?: string;
    transmission?: string;
    fuelType?: string;
    seatingCapacity?: number;
    inclusions?: string[];

    // Tours & Activities
    duration?: string;
    groupType?: string;

    [key: string]: any;
  };
  createdAt?: string;
}

export interface BusinessReview {
  id: string;
  businessId: string;
  travelerHash: string;
  rating: number;
  title?: string;
  comment?: string;
  provenance:
    'VERIFIED_BOOKING' | 'VERIFIED_SERVICE' | 'VERIFIED_STAY' | 'DIRECT';
  serviceId?: string;
  serviceName?: string;
  serviceType?: string;
  createdAt: string;
  vendorReply?:
    string | { replyText: string; repliedAt?: string; vendorId?: string };
  vendorRepliedAt?: string;
}

export interface ReviewSummary {
  averageRating: number;
  totalReviews: number;
  ratingDistribution: Record<number, number>;
  cleanlinessRating?: number;
  serviceRating?: number;
  valueRating?: number;
}

export interface BusinessCounts {
  services: number;
  publishedServices?: number;
  draftServices?: number;
  photos: number;
  offers: number;
  activeOffers?: number;
  reviews: number;
  pendingRequests: number;
  reservations?: number;
  leads?: number;
}

export interface CompletenessChecklistItem {
  key: string;
  label: string;
  completed: boolean;
  weight: number;
  actionHint: string;
}

export interface BusinessCompleteness {
  score: number;
  completedChecklist: string[];
  suggestedActions: string[];
  missingFields: string[];
  summaryText: string;
  checklist?: CompletenessChecklistItem[];
}

export interface Business {
  id: string;
  vendorId: string;
  ownerMongoUserId?: string | null;
  isOwnedByCurrentUser?: boolean;
  businessName: string;
  category: BusinessCategory;
  subcategory?: string;
  description?: string;
  location?: BusinessLocation;
  address: string;
  city: string;
  state?: string;
  country: string;
  postalCode?: string;
  latitude?: number;
  longitude?: number;
  googleMapsUrl?: string;
  phone?: string;
  whatsapp?: string;
  whatsappNumber?: string;
  email?: string;
  website?: string;
  websiteUrl?: string;
  videoUrl?: string;
  status: 'active' | 'suspended' | 'closed' | 'draft' | 'inactive' | string;
  isOpen?: boolean;
  openingHours?: Record<string, any> | null;
  policies?: Record<string, any> | null;
  logoUrl?: string | null;
  coverImageUrl?: string | null;
  verificationStatus:
    | VerificationStatus
    | 'pending'
    | 'verified'
    | 'rejected'
    | 'revoked'
    | 'under_review'
    | string;
  rejectionReason?: string;
  verifiedAt?: string;
  createdAt: string;
  updatedAt: string;
  media?: BusinessMedia[];
  offers?: BusinessOffer[];
  services?: BusinessService[];
  reviews?: BusinessReview[];
  counts?: BusinessCounts;
  _count?: {
    services?: number;
    media?: number;
    offers?: number;
    reviews?: number;
    leads?: number;
    bookingRequests?: number;
    verifications?: number;
    campaigns?: number;
  };
  completeness?: BusinessCompleteness;
  completenessScore?: number;
  servicesCount?: number;
  photosCount?: number;
  offersCount?: number;
  pendingRequestsCount?: number;
  rating?: number;
  reviewCount?: number;
  isSponsored?: boolean;
  campaignId?: string;
  servingToken?: string;
  distanceKm?: number;
  priceMinor?: number;
  currency?: string;
  blueprintId?: string | null;
  kycState?: string | null;
  organizationId?: string | null;
  organization?: VendorOrganizationSummary | null;
}

export interface BlueprintFieldDef {
  key: string;
  label: string;
  type: 'string' | 'number' | 'boolean' | 'enum' | 'date';
  required?: boolean;
  options?: string[];
  min?: number;
  max?: number;
  unit?: string;
}

export interface BlueprintFormSchema {
  fields: BlueprintFieldDef[];
}

export interface ServiceBlueprint {
  id: string;
  masterItemId: string;
  masterItemSlug: string;
  schedulingMode:
    | 'DATE_RANGE'
    | 'TIME_SLOT'
    | 'ROUTE_DISPATCH'
    | 'QUANTITY_ORDER'
    | 'QUOTE_MILESTONE';
  pricingModel:
    | 'PER_DURATION'
    | 'PER_PERSON_OR_UNIT'
    | 'BASE_PLUS_DISTANCE'
    | 'FLAT_PACKAGE'
    | 'VENDOR_QUOTE';
  fulfillmentMode:
    'QR_CHECKIN' | 'OTP_START_END' | 'VAULT_UNLOCK' | 'DELIVERY_PROOF';
  bookingFlowMode: 'INSTANT_BOOK' | 'REQUEST_TO_BOOK' | 'QUOTE_FIRST';
  requiredKycDocs: string[];
  vendorFormSchema: BlueprintFormSchema;
  travelerFormSchema: BlueprintFormSchema;
  cancellationDefault: string;
  version: number;
  isActive: boolean;
}

export interface VendorOrganizationSummary {
  id: string;
  slug: string;
  displayName: string;
  legalName?: string;
  legalStatus: string;
  aggregateRating: number;
  totalVerifiedReviews: number;
  yearsActive: number;
}

export interface VendorOrganizationPortfolio extends VendorOrganizationSummary {
  regionCode: string;
  kycState?: string;
  reliabilityScore?: number | null;
  logoUrl?: string | null;
  bio?: string | null;
  businessesCount: number;
  businesses: Business[];
}

export interface ServiceTimeSlot {
  id: string;
  regionCode: string;
  serviceId: string;
  slotDate: string;
  startTime: string;
  endTime?: string | null;
  totalSeats: number;
  heldSeats: number;
  bookedSeats: number;
  availableSeats: number;
  isBlocked: boolean;
}

export interface InventoryHold {
  id: string;
  regionCode: string;
  businessId: string;
  serviceId: string;
  travelerUserId: string;
  schedulingMode: string;
  startAt: string;
  endAt: string;
  slotId?: string | null;
  quantity: number;
  status: 'ACTIVE' | 'COMMITTED' | 'EXPIRED' | 'RELEASED' | string;
  expiresAt: string;
}

export interface FulfillmentPayload {
  mode: 'VAULT_UNLOCK' | 'OTP_START_END' | 'QR_CHECKIN' | 'DELIVERY_PROOF';
  vaultPin?: string;
  wifiSsid?: string | null;
  wifiPassword?: string | null;
  exactAddress?: string | null;
  checkInInstructions?: string;
  rideStartOtp?: string;
  vehiclePlate?: string | null;
  vehicleModel?: string | null;
  driverName?: string | null;
  driverPhone?: string | null;
  qrReference?: string;
  meetingPoint?: string | null;
  checkInWindow?: string;
  reference?: string;
  instructions?: string;
}

export interface BookingCheckoutResult {
  bookingPayment: {
    id: string;
    paymentMode: 'ONLINE_ESCROW' | 'PAY_AT_HOST';
    provider: string;
    providerOrderId?: string | null;
    grossAmountMinor: number;
    currency: string;
    status: string;
  };
  reservation?: Reservation | null;
  provider?: 'razorpay' | 'stripe' | 'mock' | string;
  orderId?: string | null;
  transferId?: string | null;
  clientSecret?: string | null;
  transferGroup?: string | null;
  keyId?: string;
  amountMinor?: number;
  currency?: string;
  fxSnapshot?: {
    bookingCurrency: string;
    settlementCurrency: string;
    fxRate: number;
    fxQuoteId: string;
    fxLockedAt: string;
    settlementHostReceivesMinor: number;
  } | null;
  paymentMode: 'ONLINE_ESCROW' | 'PAY_AT_HOST';
  requiresGatewayCheckout: boolean;
  deduplicated?: boolean;
}

export interface VendorWalletSummary {
  vendorAccountId: string;
  currency: string;
  walletBalanceMinor: string;
  pendingEscrowMinor: string;
  razorpayLinkedAccountId?: string | null;
  kycStatus?: string;
  isVerified: boolean;
  recentPayoutBatches: Array<{
    id: string;
    totalAmountMinor: string;
    currency: string;
    status: string;
    processedAt?: string | null;
    createdAt: string;
  }>;
}

export interface VendorWalletLedgerEntry {
  id: string;
  vendorAccountId?: string;
  regionCode?: string;
  entryType: string;
  bucket: string;
  amountMinor: string;
  balanceAfterMinor: string;
  currency: string;
  bookingPaymentId?: string | null;
  reservationId?: string | null;
  metadata?: Record<string, any> | null;
  createdAt: string;
}

export interface VendorGstStatement {
  vendorAccountId: string;
  currency: string;
  totals: {
    bookingsCount: number;
    grossVolumeMinor: string;
    platformFeeTotalMinor: string;
    taxTotalMinor: string;
    hostNetTotalMinor: string;
  };
  sacSummary: Array<{
    sacHsnCode: string;
    count: number;
    grossMinor: string;
    platformFeeMinor: string;
    taxMinor: string;
    hostNetMinor: string;
  }>;
  lineItems: Array<{
    bookingPaymentId: string;
    bookingReference?: string | null;
    businessId: string;
    businessName?: string | null;
    sacHsnCode: string;
    paymentMode: string;
    currency: string;
    grossAmountMinor: string;
    platformFeeMinor: string;
    taxMinor: string;
    hostReceivesMinor: string;
    capturedAt: string;
  }>;
}

export interface BookingPriceBreakdown {
  unitPriceMinor: number;
  unitLabel: string;
  unitsCount: number;
  durationCount: number;
  durationLabel: string;
  subtotalMinor: number;
  taxMinor: number;
  discountMinor: number;
  totalMinor: number;
  currency: string;
  platformFeeMinor?: number;
  commissionMinor?: number;
  convenienceFeeMinor?: number;
  gatewayFeeMinor?: number;
  hostReceivesMinor?: number;
  travelerPaysMinor?: number;
  feeRuleId?: string;
  sacHsnCode?: string;
}

export interface BookingStatusHistoryEntry {
  status: string;
  actor: 'customer' | 'vendor' | 'system';
  actorId?: string;
  reason?: string;
  timestamp: string;
}

export interface BookingRequest {
  id: string;
  bookingReference: string;
  businessId: string;
  businessName?: string;
  businessCategory?: BusinessCategory;
  business?: {
    id: string;
    name?: string;
    businessName?: string;
    category?: string;
    city?: string;
  } | null;
  service?: {
    id: string;
    serviceName?: string;
    serviceType?: string;
    priceUnit?: string;
    basePriceMinor?: number;
  } | null;
  travelerHash: string;
  travelerName?: string;
  travelerPhone?: string;
  travelerEmail?: string;
  status: BookingStatus | Lowercase<BookingStatus>;
  priceSnapshotMinor: number;
  priceBreakdown?: BookingPriceBreakdown | null;
  statusHistory?: BookingStatusHistoryEntry[];
  currency: string;
  serviceId?: string;
  serviceName?: string;
  bookingType?: string;
  bookingDate: string;
  checkInDate?: string;
  checkOutDate?: string;
  startAt?: string;
  endAt?: string;
  expiresAt?: string | null;
  guestCount?: number;
  unitsCount?: number;
  notes?: string;
  travelerNote?: string;
  vendorNote?: string | null;
  cancellationTerms?: string;
  cancellationReason?: string | null;
  cancelledBy?: string | null;
  requestedDates?: {
    checkIn?: string;
    checkOut?: string;
    date?: string;
    time?: string;
    quantity?: number;
    partySize?: number;
    units?: string;
    notes?: string;
    tripId?: string;
  };
  reservation?: Reservation;
  holdId?: string | null;
  tripId?: string | null;
  paymentMode?: 'ONLINE_ESCROW' | 'PAY_AT_HOST' | string;
  fulfillmentMode?: string | null;
  fulfillmentPayload?: FulfillmentPayload | null;
  customInputs?: Record<string, any> | null;
  blueprintSnapshot?: Partial<ServiceBlueprint> | null;
  rejectionReason?: string;
  reason?: string;
  confirmedAt?: string;
  declinedAt?: string;
  rejectedAt?: string;
  expiredAt?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface Reservation {
  id: string;
  bookingRequestId: string;
  bookingReference?: string;
  businessId: string;
  businessName?: string;
  business?: {
    id: string;
    name: string;
    location?: {
      address?: string;
      city?: string;
      state?: string;
      country?: string;
      coordinates?: [number, number];
    };
    contactInfo?: {
      phone?: string;
      email?: string;
      website?: string;
    };
  };
  service?: {
    id: string;
    serviceName: string;
    serviceType?: string;
  };
  bookingType?: string;
  status: ReservationStatus;
  startAt?: string;
  endAt?: string;
  vendorConfirmedAt: string;
  completedAt?: string;
  rejectionReason?: string;
  reason?: string;
  priceSnapshotMinor: number;
  currency: string;
  serviceName?: string;
  bookingDate: string;
  createdAt: string;
}

export interface BusinessLead {
  id: string;
  businessId: string;
  travelerHash?: string;
  travelerPhone?: string;
  travelerEmail?: string;
  interactionType: 'call' | 'whatsapp' | 'directions' | 'enquiry';
  status: LeadStatus;
  notes?: string;
  createdAt: string;
}

export type MasterTranslationMap = Record<string, string>;

export interface MasterCategory {
  id?: string;
  slug: string;
  name: string;
  icon?: string;
  description?: string;
  order?: number;
  sortOrder?: number;
  isActive?: boolean;
  translations?: MasterTranslationMap;
}

export interface MasterItem {
  id: string;
  categorySlug?: string;
  masterCategorySlug?: string;
  masterCategoryId?: string;
  name: string;
  slug: string;
  description?: string | null;
  icon?: string | null;
  metadata?: Record<string, any> | null;
  translations?: MasterTranslationMap;
  isActive?: boolean;
  sortOrder?: number;
  type?: 'AMENITY' | 'FEATURE' | 'RULE';
}

export interface MasterDestination {
  id?: string;
  slug?: string;
  city: string;
  state?: string;
  country: string;
  regionCode?: string;
  popular?: boolean;
  coverImage?: string;
  businessCount?: number;
  translations?: MasterTranslationMap;
  isActive?: boolean;
  sortOrder?: number;
}

export interface DiscoverFilterOption {
  id: string;
  slug: string;
  label: string;
  sub?: string;
  icon?: string;
  emoji?: string;
  minMinor?: number;
  maxMinor?: number;
  translations?: MasterTranslationMap;
  isActive: boolean;
  sortOrder: number;
  metadata?: Record<string, any> | null;
}

export interface RegionalKycDocType {
  key: string;
  label: string;
  hint: string;
  regionCodes?: string[];
  translations?: MasterTranslationMap;
  isActive: boolean;
  sortOrder: number;
}

export interface CancellationPolicyRuleDTO {
  id: string;
  policyKey: string;
  displayName: string;
  tiersJson: Array<{ minHoursBeforeStart: number; refundPct: number }>;
  summary: string;
  hostCancelPenaltyScore: number;
  translations?: MasterTranslationMap;
  isActive: boolean;
  sortOrder: number;
}

export interface MasterLookupEntry {
  id: string;
  kind: string;
  slug: string;
  label: string;
  sub?: string;
  icon?: string;
  emoji?: string;
  isActive: boolean;
  sortOrder: number;
  translations?: MasterTranslationMap;
  metadata?: Record<string, any> | null;
}

export interface DiscoverFiltersPayload {
  regionCode: string;
  currency: string;
  priceBuckets: DiscoverFilterOption[];
  categoryFilters: {
    DATE_RANGE: DiscoverFilterOption[];
    ROUTE_DISPATCH: DiscoverFilterOption[];
    TIME_SLOT: {
      timeWindows: DiscoverFilterOption[];
      guideLanguages: DiscoverFilterOption[];
    };
    bySchedulingMode: Record<string, DiscoverFilterOption[]>;
  };
  ratingThresholds: DiscoverFilterOption[];
  sortOptions: DiscoverFilterOption[];
  quickFilters: DiscoverFilterOption[];
  radiusOptionsKm: number[];
  allOptionsById: Record<string, DiscoverFilterOption>;
}

export interface MasterBootstrapPayload {
  version: string;
  regionCode: string;
  regionMeta: {
    regionCode: string;
    displayName: string;
    defaultCurrency: string;
    countryCodes: string[];
    marketplaceEnabled: boolean;
    checkoutEnabled: boolean;
  };
  generatedAt: string;
  categories: MasterCategory[];
  businessCategories: MasterItem[];
  serviceTypes: MasterItem[];
  priceUnits: MasterItem[];
  amenities: MasterItem[];
  vehicleTypes: MasterItem[];
  languages: MasterItem[];
  cuisines: MasterItem[];
  destinations: MasterDestination[];
  blueprints: ServiceBlueprint[];
  cancellationPolicies: CancellationPolicyRuleDTO[];
  kycDocumentTypes: RegionalKycDocType[];
  discoverFilters: DiscoverFiltersPayload;
  allOptionsById: Record<string, MasterLookupEntry>;
}

export interface MasterCountry {
  iso2: string;
  iso3?: string;
  name: string;
  phoneCode: string;
  currency: string;
  currencySymbol?: string;
  region?: string;
  marketplaceRegion?: string;
  emoji?: string;
}

export interface MasterState {
  countryIso2: string;
  stateCode: string;
  name: string;
}

export interface MasterCity {
  countryIso2: string;
  stateCode: string;
  stateName?: string;
  name: string;
  lat: number;
  lng: number;
}

export interface MasterFxRates {
  base: string;
  date: string;
  source: 'frankfurter' | 'cache' | 'fallback';
  stale: boolean;
  fetchedAt: string;
  rates: Record<string, number>;
}

export interface VendorProfile {
  id: string;
  email: string;
  name: string;
  phone?: string;
  status: 'ACTIVE' | 'SUSPENDED';
  createdAt: string;
}

export interface VendorDashboardAttentionItem {
  id: string;
  type:
    | 'pending_requests'
    | 'incomplete_profile'
    | 'unread_messages'
    | 'needs_updates';
  title: string;
  subtitle: string;
  businessId?: string;
}

export interface LocalPaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore?: boolean;
}

export interface VendorDashboardSummary {
  todayNewRequests: number;
  pendingRequestsTotal: number;
  upcomingBookings: number;
  monthEarningsMinor: number;
  currency: string;
  averageRating: number | null;
  totalReviews: number;
  unreadMessages: number;
  businessesCount: number;
  verifiedCount: number;
  underReviewCount: number;
}

export interface VendorDashboardData extends VendorDashboardSummary {
  needsAttention: VendorDashboardAttentionItem[];
  businesses: Business[];
}

export interface AdminOverview {
  totalBusinesses: number;
  verifiedBusinesses: number;
  pendingBusinesses: number;
  activeBusinesses: number;
  totalVendors: number;
  pendingCampaigns: number;
  activeCampaigns: number;
  pendingMedia: number;
  openReviewReports: number;
  pendingBookings: number;
  recentAudits: number;
  masterCategories: number;
  masterItems: number;
  activeMasterItems: number;
}

export interface AdminReviewReportRow {
  id: string;
  businessId: string;
  rating: number;
  title?: string | null;
  comment?: string | null;
  status: string;
  createdAt: string;
  business?: { id: string; businessName: string } | null;
  reports?: Array<{
    id: string;
    reason?: string | null;
    status: string;
    createdAt: string;
  }>;
  _count?: { reports: number };
}

export interface Campaign {
  id: string;
  businessId: string;
  businessName?: string;
  title: string;
  status: 'active' | 'paused' | 'completed' | 'pending_approval' | 'rejected';
  budgetMinor: number;
  spentMinor?: number;
  currency: string;
  startDate: string;
  endDate?: string;
  targetCategory?: string;
  targetCity?: string;
  createdAt: string;
}

export interface DemandInsight {
  city: string;
  category: string;
  searchCount: number;
  bookingRequestCount: number;
  conversionRate: number;
}

export interface AuditLog {
  id: string;
  adminId: string;
  adminEmail?: string;
  action: string;
  entityType: string;
  entityId: string;
  details?: Record<string, any>;
  createdAt: string;
}

export interface BusinessConversation {
  id: string;
  businessId: string;
  travelerUserId: string;
  travelerName?: string | null;
  bookingRequestId?: string | null;
  lastMessagePreview?: string | null;
  lastMessageAt: string;
  unreadByVendor: number;
  unreadByTraveler: number;
  status: 'open' | 'archived' | string;
  business?: {
    id: string;
    businessName: string;
    category?: string;
    city?: string;
    logoUrl?: string | null;
    coverImageUrl?: string | null;
  } | null;
}

export interface BusinessMessage {
  id: string;
  conversationId: string;
  senderType: 'customer' | 'vendor' | 'system' | string;
  senderId: string;
  body: string;
  readAt?: string | null;
  createdAt: string;
}

export interface VendorPayoutAccount {
  id: string;
  vendorAccountId: string;
  accountHolderName?: string | null;
  upiId?: string | null;
  bankName?: string | null;
  accountNumberLast4?: string | null;
  ifscCode?: string | null;
  razorpayLinkedAccountId?: string | null;
  stripeConnectedAccountId?: string | null;
  payoutsEnabled?: boolean;
  iban?: string | null;
  swiftCode?: string | null;
  bankCountry?: string | null;
  payoutCurrency?: string;
  kycStatus?: string;
  walletBalanceMinor?: string;
  pendingEscrowMinor?: string;
  payoutSchedule: 'daily' | 'weekly' | 'monthly' | string;
  isVerified: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface VendorPayoutSettlementItem {
  id: string;
  bookingReference: string;
  status: string;
  priceSnapshotMinor: number;
  currency: string;
  confirmedAt?: string | null;
  completedAt?: string | null;
  updatedAt?: string;
  business?: { id: string; businessName: string } | null;
  service?: { id: string; serviceName: string } | null;
}

export interface VendorPayoutsResponse {
  vendorAccountId?: string;
  regionCode?: string;
  payoutAccount: VendorPayoutAccount | null;
  summary: {
    currency: string | null;
    currencyExponent?: number | null;
    balanceEvidence?: 'recorded_ledger_only';
    providerVerificationStatus?: 'review_required';
    financialOperationsStatus?: 'review_required';
    reservationValueBasis?: 'recorded_reservation_prices_not_verified_payment';
    reservationValuesByCurrency?: Record<
      'completed' | 'upcoming' | 'month',
      Array<{
        currency: string | null;
        currencyExponent: number | null;
        amountMinor: string | number | null;
        count: number;
      }>
    >;
    completedEarningsMinor: number | null;
    completedCount: number;
    upcomingConfirmedMinor: number | null;
    upcomingCount: number;
    monthEarningsMinor: number | null;
    walletBalanceMinor?: string | null;
    pendingEscrowMinor?: string | null;
  };
  recentSettlements: VendorPayoutSettlementItem[];
}

export interface ServiceAvailabilityOverride {
  id: string;
  businessId: string;
  serviceId?: string | null;
  startDate: string;
  endDate: string;
  isBlocked: boolean;
  priceOverrideMinor?: number | null;
  unitsAvailableOverride?: number | null;
  note?: string | null;
  service?: {
    id: string;
    serviceName: string;
    serviceType?: string;
    basePriceMinor?: number;
    currency?: string;
  } | null;
  createdAt?: string;
  updatedAt?: string;
}

// ============================================================
// Phases 2-5 Vendor Governance, Guided Journey & Scale Types
// ============================================================

export type UnifiedBusinessLifecycleStage =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'changes_requested'
  | 'approved'
  | 'live'
  | 'suspended'
  | 'closed';

export interface UnifiedBusinessLifecycleState {
  stage: UnifiedBusinessLifecycleStage;
  label: string;
  description: string;
  tone: 'neutral' | 'warning' | 'info' | 'success' | 'danger';
  isPubliclyVisible: boolean;
  canSubmitForReview: boolean;
  isLiveOrApproved: boolean;
}

export interface VendorSetupChecklistStep {
  key:
    | 'account_verified'
    | 'business_profile'
    | 'documents'
    | 'services'
    | 'payout_details'
    | 'submit_review'
    | 'submitted';
  title?: string;
  label?: string;
  ctaLabel?: string;
  completed: boolean;
  description: string;
  actionHint?: string;
}

export interface VendorSetupChecklistSummary {
  businessId: string;
  completedCount: number;
  totalCount?: number;
  totalSteps?: number;
  canSubmitForReview: boolean;
  nextStepKey?: string | null;
  phoneVerified?: boolean;
  contactVerification?: { channel: 'email' | 'sms'; completed: boolean };
  vendorPhone?: string | null;
  steps: VendorSetupChecklistStep[];
  lifecycle: UnifiedBusinessLifecycleState;
}

export interface PhoneOtpSendResponse {
  sent: boolean;
  phone: string;
  channel?: 'email' | 'sms';
  expiresInSeconds?: number;
  devOtp?: string;
  devOtpCode?: string;
}

export interface PhoneOtpVerifyResponse {
  verified: boolean;
  channel?: 'email' | 'sms';
  phoneVerifiedAt?: string | null;
  phone: string;
}

export interface AdminServiceQueueItem {
  id: string;
  businessId: string;
  serviceName: string;
  serviceType: string;
  description?: string | null;
  basePriceMinor: number;
  currency: string;
  priceUnit: string;
  status: ServiceStatus | string;
  isAvailable: boolean;
  createdAt: string;
  business?: {
    id: string;
    businessName: string;
    category: string;
    city: string;
    verificationStatus: string;
    status: string;
  } | null;
}

export type VendorMemberRole = 'owner' | 'manager' | 'staff';

export interface BusinessMemberRecord {
  id: string;
  businessId: string;
  vendorAccountId?: string | null;
  inviteEmail: string;
  role: VendorMemberRole;
  status: 'invited' | 'active' | 'suspended' | string;
  permissions?: string[];
  invitedAt?: string;
  acceptedAt?: string | null;
  createdAt?: string;
}

export interface BusinessTeamRoster {
  businessId: string;
  owner: {
    vendorAccountId: string;
    name?: string | null;
    email?: string | null;
    role: 'owner';
  };
  members: BusinessMemberRecord[];
  actorRole: VendorMemberRole | string;
  actorPermissions: string[];
}

export type SupportTicketStatus =
  'open' | 'in_progress' | 'waiting_vendor' | 'resolved' | 'closed';

export type SupportTicketCategory =
  | 'kyc_verification'
  | 'service_approval'
  | 'payout_billing'
  | 'booking_dispute'
  | 'account_suspension'
  | 'technical'
  | 'other';

export interface SupportTicketMessage {
  id: string;
  ticketId: string;
  senderRole: 'vendor' | 'traveler' | 'admin' | 'system' | string;
  senderId: string;
  senderName?: string | null;
  body: string;
  isInternal?: boolean;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  ticketNumber: string;
  reporterType: 'vendor' | 'traveler' | string;
  reporterUserId: string;
  vendorAccountId?: string | null;
  businessId?: string | null;
  bookingRequestId?: string | null;
  category: SupportTicketCategory | string;
  priority: 'low' | 'medium' | 'high' | 'urgent' | string;
  status: SupportTicketStatus | string;
  subject: string;
  description: string;
  resolutionNote?: string | null;
  resolvedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  business?: {
    id: string;
    businessName: string;
    category?: string;
    city?: string;
  } | null;
  messages?: SupportTicketMessage[];
}

export interface VendorInvoice {
  id: string;
  invoiceNumber: string;
  vendorAccountId: string;
  regionCode?: string;
  payoutBatchId?: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  currency: string;
  grossBookingMinor: string;
  commissionFeeMinor: string;
  gstRateBps: number;
  gstAmountMinor: string;
  netPayoutMinor: string;
  sacCode: string;
  vendorLegalName?: string | null;
  vendorGstin?: string | null;
  status: 'issued' | 'void' | string;
  issuedAt: string;
  createdAt?: string;
}

export interface AdminPayoutAccountRecord {
  id: string;
  vendorAccountId: string;
  accountHolderName?: string | null;
  upiId?: string | null;
  bankName?: string | null;
  accountNumberLast4?: string | null;
  ifscCode?: string | null;
  kycStatus: 'PENDING' | 'VERIFIED' | 'REJECTED' | string;
  payoutsEnabled: boolean;
  payoutSchedule: string;
  payoutCurrency: string;
  walletBalanceMinor: string;
  pendingEscrowMinor: string;
  vendorAccount?: {
    id: string;
    name?: string | null;
    email?: string | null;
    phone?: string | null;
    status?: string;
  } | null;
}

export interface AdminPayoutBatchRecord {
  id: string;
  vendorAccountId: string;
  payoutAccountId: string;
  amountMinor: string;
  currency: string;
  status: 'PENDING' | 'PROCESSING' | 'PAID_OUT' | 'FAILED' | string;
  providerPayoutId?: string | null;
  createdAt: string;
  processedAt?: string | null;
  vendorAccount?: {
    id: string;
    name?: string | null;
    email?: string | null;
  } | null;
  invoice?: VendorInvoice | null;
}
