import { bookingSnapshotMoney } from '../../../../utils/bookingSnapshotMoney';
import React, { useMemo, useState } from 'react';
import {
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, router } from 'expo-router';
import { format } from 'date-fns';
import { tabularNumbersStyle } from '@tripsplit/design-system';
import { useTheme } from '../../../../providers/ThemeProvider';
import GlobalLoader from '../../../../components/common/GlobalLoader';
import AppIcon from '../../../../components/common/AppIcon';
import { RetryErrorState } from '../../../../components/ui/RetryErrorState';
import { appAlert } from '../../../../utils/dialog';
import { haptics } from '../../../../utils/haptics';
import {
  BookingRequestModal,
  CreateReviewModal,
  PriceDetailsAccordion,
  ReportBusinessModal,
  VenueLocationMapCard,
} from '../../../../components/local';
import {
  useBusinessDetail,
  useBusinessServices,
  useBusinessOffers,
  useBusinessReviews,
  useReviewsSummary,
  useRecordInteraction,
  useVendorSession,
  useVendorBusinesses,
  useVendorBusinessDetail,
  useVendorServices,
  useStartTravelerConversation,
} from '../../../../hooks/useLocal';
import { normalizeApiError } from '../../../../utils/error';
import type {
  BookingPriceBreakdown,
  BusinessService,
} from '../../../../types/local.types';
import {
  BusinessHeroGallery,
  BusinessHeaderOverview,
  BusinessHighlightsStrip,
  BusinessServicesListView,
  ServiceDetailModal,
  BusinessOffersSection,
  BusinessReviewsSection,
  BusinessBottomBar,
} from './components';

export default function BusinessDetailScreen() {
  const { id, preview, tripId, checkIn, checkOut, guests } =
    useLocalSearchParams<{
      id: string;
      preview?: string;
      tripId?: string;
      checkIn?: string;
      checkOut?: string;
      guests?: string;
    }>();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const recordInteraction = useRecordInteraction();
  const startConversationMutation = useStartTravelerConversation();
  const isVendorPreview = preview === 'vendor';
  const isPreviewAsCustomer = preview === 'customer' || isVendorPreview;

  // Modal & Selection States
  const [bookingModalVisible, setBookingModalVisible] = useState(false);
  const [reviewModalVisible, setReviewModalVisible] = useState(false);
  const [reportModalVisible, setReportModalVisible] = useState(false);

  // Detail view state for when a user clicks "View Details" on a service/room
  const [selectedServiceForDetail, setSelectedServiceForDetail] =
    useState<BusinessService | null>(null);

  // Selected service to prefill in the booking request modal
  const [selectedServiceForBooking, setSelectedServiceForBooking] =
    useState<BusinessService | null>(null);

  // Server Queries (public discover + vendor preview fallback for draft/pending listings)
  const { data: vendorSession } = useVendorSession();
  const hasVendorAccount = Boolean(
    vendorSession?.hasVendorAccount && vendorSession?.vendor,
  );
  const {
    data: publicBusiness,
    isLoading: isLoadingPublicBusiness,
    error: publicBusinessError,
    refetch: refetchPublicBusiness,
  } = useBusinessDetail(id);
  const {
    data: vendorFallbackBusiness,
    isLoading: isLoadingVendorBusiness,
    error: vendorBusinessError,
    refetch: refetchVendorBusiness,
  } = useVendorBusinessDetail(
    id,
    Boolean(id) &&
      (isVendorPreview ||
        (hasVendorAccount && !isLoadingPublicBusiness && !publicBusiness)),
  );
  const business = publicBusiness || vendorFallbackBusiness;

  const { data: publicServices = [] } = useBusinessServices(id);
  const { data: vendorFallbackServices = [] } = useVendorServices(
    id,
    Boolean(id) &&
      (isVendorPreview || (hasVendorAccount && publicServices.length === 0)),
  );
  const services: BusinessService[] =
    publicServices.length > 0 ? publicServices : vendorFallbackServices;
  const { data: vendorBusinessesRaw = [] } =
    useVendorBusinesses(hasVendorAccount);
  const vendorBusinesses = Array.isArray(vendorBusinessesRaw)
    ? vendorBusinessesRaw
    : [];

  const isOwnListing = Boolean(
    business?.isOwnedByCurrentUser ||
    (vendorSession?.vendor?.id &&
      business?.vendorId &&
      vendorSession.vendor.id === business.vendorId) ||
    (business?.id &&
      vendorBusinesses.some((b: any) => (b.id || b._id) === business.id)),
  );

  const handleTogglePreview = () => {
    if (!business?.id) return;
    haptics.selection();
    router.setParams({
      preview: isPreviewAsCustomer ? undefined : 'customer',
    });
  };

  const handleManageListing = () => {
    if (!business?.id) return;
    haptics.selection();
    router.push(`/(app)/vendor/business/${business.id}` as any);
  };
  const { data: offers = [] } = useBusinessOffers(id);
  const { data: reviews = [] } = useBusinessReviews(id);
  const { data: summary } = useReviewsSummary(id);

  // Live Pre-Hold Selection State (synced with route params)
  const parsedGuests = Math.max(1, parseInt(guests || '2', 10) || 2);
  const [previewGuestCount] = useState<number>(parsedGuests);
  const [previewUnitsCount] = useState<number>(1);

  const primaryService = useMemo(() => {
    if (selectedServiceForBooking) return selectedServiceForBooking;
    if (services.length === 0) return null;
    return services.reduce((minSvc, svc) => {
      const minPrice = minSvc.basePriceMinor ?? minSvc.priceMinor ?? 0;
      const svcPrice = svc.basePriceMinor ?? svc.priceMinor ?? 0;
      return svcPrice > 0 && (minPrice <= 0 || svcPrice < minPrice)
        ? svc
        : minSvc;
    }, services[0]);
  }, [selectedServiceForBooking, services]);

  const verticalKind = useMemo<'STAY' | 'TAXI' | 'TOUR' | 'RENTAL'>(() => {
    const cat = String(
      primaryService?.serviceType || business?.category || 'hotel',
    ).toLowerCase();
    if (['cab', 'taxi', 'transport', 'shuttle'].some(k => cat.includes(k))) {
      return 'TAXI';
    }
    if (
      ['tour', 'guide', 'activity', 'experience'].some(k => cat.includes(k))
    ) {
      return 'TOUR';
    }
    if (['rental', 'bike', 'car_rental'].some(k => cat.includes(k))) {
      return 'RENTAL';
    }
    return 'STAY';
  }, [primaryService?.serviceType, business?.category]);

  const selectionSummary = useMemo(() => {
    const parsedIn = checkIn
      ? new Date(checkIn)
      : new Date(Date.now() + 86400000);
    const parsedOut = checkOut
      ? new Date(checkOut)
      : new Date(parsedIn.getTime() + 86400000);
    const validIn = !Number.isNaN(parsedIn.getTime())
      ? parsedIn
      : new Date(Date.now() + 86400000);
    const validOut =
      !Number.isNaN(parsedOut.getTime()) && parsedOut > validIn
        ? parsedOut
        : new Date(validIn.getTime() + 86400000);

    const diffNights = Math.max(
      1,
      Math.round((validOut.getTime() - validIn.getTime()) / 86400000),
    );
    const durationCount =
      verticalKind === 'STAY' || verticalKind === 'RENTAL' ? diffNights : 1;

    const dateLabel =
      verticalKind === 'STAY' || verticalKind === 'RENTAL'
        ? `${format(validIn, 'MMM d')} – ${format(validOut, 'MMM d')}`
        : format(validIn, 'EEE, MMM d');

    const unitNoun =
      verticalKind === 'TAXI'
        ? previewUnitsCount === 1
          ? 'Vehicle'
          : 'Vehicles'
        : verticalKind === 'TOUR'
          ? previewUnitsCount === 1
            ? 'Slot'
            : 'Slots'
          : previewUnitsCount === 1
            ? 'Room'
            : 'Rooms';

    const guestNoun =
      verticalKind === 'TAXI'
        ? previewGuestCount === 1
          ? 'Passenger'
          : 'Passengers'
        : previewGuestCount === 1
          ? 'Guest'
          : 'Guests';

    return {
      dateLabel,
      durationCount,
      guestsUnitsLabel: `${previewGuestCount} ${guestNoun}, ${previewUnitsCount} ${unitNoun}`,
      durationLabel:
        verticalKind === 'TAXI'
          ? 'trip'
          : verticalKind === 'TOUR'
            ? 'slot'
            : durationCount === 1
              ? 'night'
              : 'nights',
      unitLabel:
        verticalKind === 'TAXI'
          ? 'vehicle'
          : verticalKind === 'TOUR'
            ? 'slot'
            : 'room',
    };
  }, [checkIn, checkOut, previewGuestCount, previewUnitsCount, verticalKind]);

  const previewBreakdown = useMemo<BookingPriceBreakdown | null>(() => {
    const source = bookingSnapshotMoney(
      primaryService
        ? (primaryService.basePriceMinor ?? primaryService.priceMinor)
        : business?.priceMinor,
      primaryService ? primaryService.currency : business?.currency,
    );
    if (!source) return null;
    const total = bookingSnapshotMoney(
      source.minor * previewUnitsCount * selectionSummary.durationCount,
      source.currency,
    );
    if (!total) return null;
    // Local pre-hold estimate is not a server fee/tax quote.
    return {
      unitPriceMinor: source.minor,
      unitLabel: selectionSummary.unitLabel,
      unitsCount: previewUnitsCount,
      durationCount: selectionSummary.durationCount,
      durationLabel: selectionSummary.durationLabel,
      subtotalMinor: total.minor,
      taxMinor: 0,
      discountMinor: 0,
      totalMinor: total.minor,
      travelerPaysMinor: total.minor,
      currency: source.currency,
    };
  }, [
    primaryService,
    business?.priceMinor,
    business?.currency,
    previewUnitsCount,
    selectionSummary,
  ]);

  const isStillLoadingBusiness =
    !business &&
    (isLoadingPublicBusiness ||
      ((isVendorPreview || hasVendorAccount) && isLoadingVendorBusiness));

  if (isStillLoadingBusiness) {
    return <GlobalLoader message="Loading business details..." />;
  }

  if (!business) {
    const activeError = vendorBusinessError || publicBusinessError;
    return (
      <View
        style={[
          styles.container,
          styles.errorScreenWrap,
          {
            backgroundColor: theme.colors.background,
            paddingTop: Math.max(insets.top, 12),
            paddingBottom: insets.bottom + 24,
          },
        ]}
      >
        <View style={styles.errorHeaderBar}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={[
              styles.errorBackBtn,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <AppIcon
              name="arrow-left"
              size={18}
              color={theme.colors.textPrimary}
            />
          </TouchableOpacity>
        </View>
        <View style={styles.errorStateCenter}>
          <RetryErrorState
            title="Could not load business preview"
            message={
              activeError
                ? normalizeApiError(activeError).message
                : 'This storefront may still be pending approval or unavailable.'
            }
            onRetry={() => {
              refetchPublicBusiness();
              if (isVendorPreview || hasVendorAccount) {
                refetchVendorBusiness();
              }
            }}
          />
        </View>
      </View>
    );
  }

  // Concierge & Navigation Handlers
  const handleCall = () => {
    if (business.phone) {
      recordInteraction.mutate({ id: business.id, type: 'call' });
      Linking.openURL(`tel:${business.phone}`);
    } else {
      appAlert('Notice', 'Phone contact is not available for this venue.');
    }
  };

  const handleWhatsApp = () => {
    if (business.whatsapp || business.phone) {
      recordInteraction.mutate({ id: business.id, type: 'whatsapp' });
      const num = business.whatsapp || business.phone;
      Linking.openURL(`https://wa.me/${num?.replace(/[^0-9]/g, '')}`);
    } else {
      appAlert('Notice', 'WhatsApp concierge contact is not available.');
    }
  };

  const handleDirections = () => {
    recordInteraction.mutate({ id: business.id, type: 'directions' });
    if (business.googleMapsUrl) {
      Linking.openURL(business.googleMapsUrl);
      return;
    }
    if (
      business.latitude != null &&
      business.longitude != null &&
      (business.latitude !== 0 || business.longitude !== 0)
    ) {
      Linking.openURL(
        `https://maps.google.com/?q=${business.latitude},${business.longitude}`,
      );
      return;
    }
    const query = encodeURIComponent(
      `${business.businessName}, ${business.address}, ${business.city}`,
    );
    Linking.openURL(`https://maps.google.com/?q=${query}`);
  };

  const handleCompare = () => {
    router.push(`/(app)/explore/compare?ids=${business.id}` as any);
  };

  const handleMessageHost = async () => {
    if (isOwnListing) {
      appAlert(
        'This is your listing',
        'Switch to Business Mode Inbox to reply to travelers.',
      );
      return;
    }
    try {
      const res: any = await startConversationMutation.mutateAsync({
        businessId: business.id,
      });
      const convId = res?.data?.conversation?.id;
      if (convId) {
        router.push(
          `/(app)/vendor/inbox/${convId}?asTraveler=1&title=${encodeURIComponent(
            business.businessName || 'Business',
          )}&subtitle=${encodeURIComponent(business.city || '')}` as any,
        );
      }
    } catch (err: any) {
      appAlert('Unable to Message', normalizeApiError(err).message);
    }
  };

  // Service Interactions: Open full detail modal vs. direct booking
  const handleViewServiceDetails = (service: BusinessService) => {
    setSelectedServiceForDetail(service);
  };

  const handleBookService = (service: BusinessService) => {
    if (isOwnListing) {
      appAlert(
        'This is your listing',
        'Owners cannot book their own business listing.',
      );
      return;
    }
    setSelectedServiceForBooking(service);
    setSelectedServiceForDetail(null);
    setBookingModalVisible(true);
  };

  const handleRequestGeneralBooking = () => {
    if (isOwnListing) {
      appAlert(
        'This is your listing',
        'Owners cannot book their own business listing.',
      );
      return;
    }
    setSelectedServiceForBooking(services[0] || null);
    setBookingModalVisible(true);
  };

  const trustBadges = [
    { icon: 'shield', label: '₹0 Hidden Fees' },
    { icon: 'clock', label: 'Flexible Cancel' },
    { icon: 'lock', label: 'Escrow Protected' },
    { icon: 'pie-chart', label: '1-Tap TripSplit' },
  ];

  return (
    <View
      style={[styles.container, { backgroundColor: theme.colors.background }]}
    >
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + 110 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Vendor Preview Mode Banner */}
        {isVendorPreview ? (
          <View
            testID="vendor-preview-mode-banner"
            style={[
              styles.vendorPreviewBanner,
              {
                backgroundColor: theme.colors.primaryBg,
                borderColor: theme.colors.primaryBorder,
              },
            ]}
          >
            <AppIcon name="eye" size={14} color={theme.colors.primary} />
            <Text
              style={[
                styles.vendorPreviewBannerText,
                { color: theme.colors.primary },
              ]}
              numberOfLines={1}
            >
              Vendor Preview — Traveler View
            </Text>
          </View>
        ) : null}

        {/* 1. Swipeable Hero Photo Carousel */}
        <BusinessHeroGallery
          business={business}
          media={business.media || []}
          insetsTop={insets.top}
          onBack={() => router.back()}
          onCompare={handleCompare}
          onReport={() => setReportModalVisible(true)}
        />

        {/* 2. Property / Business Header Overview */}
        <BusinessHeaderOverview
          business={business}
          onDirections={handleDirections}
          isOwnListing={isOwnListing}
          isPreviewAsCustomer={isPreviewAsCustomer}
          onTogglePreview={handleTogglePreview}
          onManageListing={handleManageListing}
        />

        {/* 3. Real Amenities / Highlights Strip */}
        <BusinessHighlightsStrip business={business} />

        <View style={styles.mainContentPadding}>
          {/* 3B. Inline Selection Rows */}
          <View
            style={[
              styles.selectionCard,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <View
              style={[
                styles.selectionRow,
                { borderBottomColor: theme.colors.border },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.selectionTitle,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {verticalKind === 'TAXI'
                    ? 'Trip Date & Route'
                    : verticalKind === 'TOUR'
                      ? 'Activity Date & Slot'
                      : 'Selected Dates'}
                </Text>
                <View style={styles.selectionValueRow}>
                  <AppIcon
                    name="calendar"
                    size={15}
                    color={theme.colors.primary}
                  />
                  <Text
                    style={[
                      styles.selectionValue,
                      tabularNumbersStyle ?? undefined,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    {selectionSummary.dateLabel}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => {
                  haptics.selection();
                  handleRequestGeneralBooking();
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Edit dates"
              >
                <Text
                  style={[styles.editLink, { color: theme.colors.primary }]}
                >
                  Edit
                </Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.selectionRow, { borderBottomWidth: 0 }]}>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.selectionTitle,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {verticalKind === 'TAXI'
                    ? 'Passengers & Vehicles'
                    : verticalKind === 'TOUR'
                      ? 'Travelers'
                      : 'Guests & Rooms'}
                </Text>
                <View style={styles.selectionValueRow}>
                  <AppIcon
                    name="users"
                    size={15}
                    color={theme.colors.primary}
                  />
                  <Text
                    style={[
                      styles.selectionValue,
                      tabularNumbersStyle ?? undefined,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    {selectionSummary.guestsUnitsLabel}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => {
                  haptics.selection();
                  handleRequestGeneralBooking();
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Edit guests and units"
              >
                <Text
                  style={[styles.editLink, { color: theme.colors.primary }]}
                >
                  Edit
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* 3C. Expandable Pre-Hold Price Details Accordion */}
          {previewBreakdown && previewBreakdown.subtotalMinor > 0 ? (
            <View style={styles.accordionWrap}>
              <PriceDetailsAccordion
                breakdown={previewBreakdown}
                isEstimate
                defaultExpanded
              />
            </View>
          ) : null}

          {/* 4. Deals & Offers */}
          <BusinessOffersSection offers={offers} />

          {/* 5. Rooms & Services */}
          <BusinessServicesListView
            services={services}
            reviews={reviews}
            isOwnListing={isOwnListing}
            onViewDetails={handleViewServiceDetails}
            onBook={handleBookService}
          />

          {/* 6. Location & Map */}
          <View style={styles.sectionBlock}>
            <VenueLocationMapCard
              venueName={business.businessName}
              category={business.category}
              address={business.address}
              city={business.city}
              country={business.country}
              latitude={business.latitude}
              longitude={business.longitude}
              googleMapsUrl={business.googleMapsUrl}
              phone={business.phone}
              rating={business.rating}
              reviewCount={business.reviewCount}
              cardTitle="Location"
            />
          </View>

          {/* 8. Verified Traveler Reviews with Service-Level Filtering & Tagging */}
          <BusinessReviewsSection
            reviews={reviews}
            services={services}
            isOwnListing={isOwnListing}
            onWriteReview={(serviceId?: string) => {
              if (isOwnListing) {
                appAlert(
                  'This is your listing',
                  'Owners cannot review their own business.',
                );
                return;
              }
              if (serviceId) {
                setSelectedServiceForBooking(
                  services.find(s => s.id === serviceId) || null,
                );
              }
              setReviewModalVisible(true);
            }}
          />

          {/* 4-Badge Trust Footer */}
          <View
            style={[
              styles.trustFooter,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
              },
            ]}
          >
            {trustBadges.map(badge => (
              <View key={badge.label} style={styles.trustBadge}>
                <View
                  style={[
                    styles.trustIconBox,
                    { backgroundColor: theme.colors.surfaceMuted },
                  ]}
                >
                  <AppIcon
                    name={badge.icon}
                    size={16}
                    color={theme.colors.primary}
                  />
                </View>
                <Text
                  style={[
                    styles.trustLabel,
                    { color: theme.colors.textSecondary },
                  ]}
                  numberOfLines={2}
                >
                  {badge.label}
                </Text>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>

      {/* 9. Floating Luxury Concierge & Reservation Bar */}
      <BusinessBottomBar
        insetsBottom={insets.bottom}
        startingPriceMinor={previewBreakdown?.totalMinor}
        currency={previewBreakdown?.currency}
        isOwnListing={isOwnListing}
        isPreviewAsCustomer={isPreviewAsCustomer}
        isVendorPreview={isVendorPreview}
        onCall={handleCall}
        onWhatsApp={handleWhatsApp}
        onMessage={handleMessageHost}
        onDirections={handleDirections}
        onRequestBooking={handleRequestGeneralBooking}
        onPreviewAsCustomer={handleTogglePreview}
        onManageListing={handleManageListing}
      />

      {/* 10. Complete Booking & Suite Details Modal (Mounted on demand with Room Reviews) */}
      {selectedServiceForDetail ? (
        <ServiceDetailModal
          visible={Boolean(selectedServiceForDetail)}
          service={selectedServiceForDetail}
          business={business}
          reviews={reviews}
          isOwnListing={isOwnListing}
          onClose={() => setSelectedServiceForDetail(null)}
          onBook={handleBookService}
          onWriteReview={(serviceId: string) => {
            if (isOwnListing) {
              appAlert(
                'This is your listing',
                'Owners cannot review their own business.',
              );
              return;
            }
            setSelectedServiceForBooking(selectedServiceForDetail);
            setReviewModalVisible(true);
          }}
        />
      ) : null}

      {/* 11. Booking Flow Modal */}
      <BookingRequestModal
        visible={bookingModalVisible}
        onClose={() => {
          setBookingModalVisible(false);
          setSelectedServiceForBooking(null);
        }}
        business={business}
        services={services}
        initialTripId={tripId}
        initialCheckIn={checkIn}
        initialCheckOut={checkOut}
        initialGuestCount={guests}
        initialServiceId={selectedServiceForBooking?.id}
        isOwnListing={isOwnListing}
      />

      {/* 12. Review & Report Modals */}
      <CreateReviewModal
        visible={reviewModalVisible}
        onClose={() => setReviewModalVisible(false)}
        businessId={business.id}
        services={services}
      />

      <ReportBusinessModal
        visible={reportModalVisible}
        onClose={() => setReportModalVisible(false)}
        businessId={business.id}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {},
  mainContentPadding: {
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  sectionBlock: {
    marginTop: 20,
  },
  galleryThumbnail: {
    width: 148,
    height: 100,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
  },
  galleryImage: {
    width: '100%',
    height: '100%',
  },
  selectionCard: {
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  selectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  selectionTitle: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
  },
  selectionValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  selectionValue: {
    fontSize: 14,
    fontWeight: '700',
  },
  editLink: {
    fontSize: 13,
    fontWeight: '700',
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  accordionWrap: {
    marginBottom: 14,
  },
  trustFooter: {
    marginTop: 22,
    borderRadius: 20,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  trustBadge: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  trustIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trustLabel: {
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 14,
  },
  errorScreenWrap: {
    paddingHorizontal: 16,
  },
  errorHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
  },
  errorBackBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorStateCenter: {
    flex: 1,
    justifyContent: 'center',
  },
  vendorPreviewBanner: {
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  vendorPreviewBannerText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
