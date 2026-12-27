import {
  cancellationMessage,
  type CancellationScope,
} from '../../../utils/bookingCancellationReview';
import { useRegionStore } from '../../../stores/region.store';
import {
  bookingExpenseDraftParams,
  visibleBookingTrips,
  formatBookingSnapshotMoney,
} from '../../../utils/bookingSnapshotMoney';
import React, { useState, useEffect, useMemo } from 'react';
import { View, StyleSheet, ScrollView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, router } from 'expo-router';
import { useTheme } from '../../../providers/ThemeProvider';
import { Typography } from '../../../components/ui/Typography';
import { Button } from '../../../components/ui/Button';
import { GlobalBackground } from '../../../components/ui/GlobalBackground';
import GlobalLoader from '../../../components/common/GlobalLoader';
import AppIcon from '../../../components/common/AppIcon';
import {
  useTravelerBookingDetail,
  useVendorBookingDetail,
  useCancelBookingRequest,
  useCheckoutBooking,
  useBusinessDetail,
  useUpdateBookingRequestStatus,
} from '../../../hooks/useLocal';
import { useMyTrips } from '../../../hooks';
import { useAuthStore } from '../../../stores/auth.store';
import { networkStateService } from '../../../services/network/networkState';
import { localNotificationService } from '../../../services/notifications/localNotificationService';
import {
  PaymentGatewaySheet,
  RejectBookingModal,
} from '../../../components/local';
import { reviewBookingQuote } from '../../../utils/bookingCheckoutReview';
import { getSessionEpoch, getSyncAccountId } from '../../../db/sessionEpoch';
import { BookingStatusTimeline } from '../../../components/local/BookingStatusTimeline';
import { normalizeApiError } from '../../../utils/error';
import { appAlert, showConfirmDialog } from '../../../utils/dialog';
import { haptics } from '../../../utils/haptics';
import {
  BookingHeroHeader,
  BookingVoucherPass,
  BookingVenueCard,
  BookingActionDock,
  TripSplitPickerModal,
} from './components';

export default function BookingDetailScreen() {
  const { id, isVendor: isVendorParam } = useLocalSearchParams<{
    id: string;
    isVendor?: string;
  }>();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const cancelMutation = useCancelBookingRequest();
  const checkoutMutation = useCheckoutBooking();
  const updateStatusMutation = useUpdateBookingRequestStatus();
  const currentUser = useAuthStore(s => s.user);

  const [isOnline, setIsOnline] = useState(
    () => networkStateService?.getStatus?.()?.isOnline ?? true,
  );
  const [showTripPicker, setShowTripPicker] = useState(false);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [showCheckoutReview, setShowCheckoutReview] = useState(false);

  const { data: myTripsData } = useMyTrips();
  const trips = visibleBookingTrips(myTripsData);

  useEffect(() => {
    if (!networkStateService?.subscribe) return;
    return networkStateService.subscribe(s => setIsOnline(s.isOnline));
  }, []);

  const isVendorModeParam = isVendorParam === 'true';
  const { data: travelerBooking, isLoading: isLoadingTraveler } =
    useTravelerBookingDetail(id);
  const { data: vendorBooking, isLoading: isLoadingVendor } =
    useVendorBookingDetail(id, isVendorModeParam);
  const booking = (isVendorModeParam ? vendorBooking : null) || travelerBooking;
  const epoch = getSessionEpoch();
  const currentBooking = React.useRef(booking?.id);
  currentBooking.current = booking?.id;
  useEffect(() => setShowCheckoutReview(false), [epoch, booking?.id]);
  const isLoading = isVendorModeParam
    ? isLoadingVendor && !booking
    : isLoadingTraveler;
  const { data: business } = useBusinessDetail(booking?.businessId);

  const isVendor = isVendorModeParam;

  const handleVendorAccept = async () => {
    if (!booking?.id || !getSyncAccountId() || epoch !== getSessionEpoch())
      return;
    try {
      haptics.success();
      const result = await updateStatusMutation.mutateAsync({
        requestId: booking.id,
        status: 'ACCEPTED',
      });
      if (epoch !== getSessionEpoch() || currentBooking.current !== booking.id)
        return;
      if (result?.success !== true)
        throw new Error('Booking acceptance not verified.');
      appAlert(
        'Booking request accepted',
        'The guest voucher is available only after the reservation and payment status are verified.',
      );
    } catch (err: any) {
      if (epoch === getSessionEpoch() && currentBooking.current === booking.id)
        appAlert(
          'Cannot Accept Booking',
          normalizeApiError(err).message || 'Failed to accept booking request.',
        );
    }
  };

  const handleVendorDecline = () => {
    haptics.light();
    setShowRejectModal(true);
  };

  const handleConfirmDeclineWithReason = async (reason: string) => {
    if (!booking?.id) return;
    try {
      haptics.light();
      await updateStatusMutation.mutateAsync({
        requestId: booking.id,
        status: 'DECLINED',
        rejectionReason: reason,
      });
      await localNotificationService.notifyBookingDeclined({
        id: booking.id,
        businessName:
          booking.businessName || business?.businessName || 'Your Business',
        reference: booking.bookingReference,
        reason,
      });
      appAlert(
        'Reservation Declined',
        `Booking #${booking.bookingReference} has been declined.`,
      );
      setShowRejectModal(false);
    } catch (err: any) {
      appAlert(
        'Cannot Decline Booking',
        normalizeApiError(err).message || 'Failed to decline booking.',
      );
      setShowRejectModal(false);
    }
  };

  const handleVendorComplete = async () => {
    if (!booking?.id) return;
    const targetId = booking.reservation?.id;
    if (!targetId) {
      appAlert(
        'Reservation unavailable',
        'Refresh the confirmed reservation before completing it.',
      );
      return;
    }
    showConfirmDialog({
      title: 'Complete Reservation',
      message:
        'Confirm guest check-out and mark this reservation as successfully fulfilled?',
      cancelLabel: 'Cancel',
      confirmLabel: 'Complete Stay',
      onConfirm: async () => {
        try {
          haptics.success();
          await updateStatusMutation.mutateAsync({
            requestId: targetId,
            status: 'COMPLETED',
          });
          appAlert(
            'Reservation Fulfilled',
            `Booking #${booking.bookingReference} has been marked as completed!`,
          );
        } catch (err: any) {
          appAlert(
            'Cannot Complete Booking',
            normalizeApiError(err).message || 'Failed to complete booking.',
          );
        }
      },
    });
  };

  // Offline / Loading Empty States
  if (!booking) {
    if (isLoading) {
      return <GlobalLoader message="Retrieving luxury reservation pass..." />;
    }
    return (
      <GlobalBackground>
        <View
          style={[
            styles.container,
            {
              paddingTop: insets.top + (Platform.OS === 'web' ? 16 : 8),
              paddingHorizontal: 20,
            },
          ]}
        >
          <View style={styles.emptyCard}>
            <AppIcon
              name="wifi-off"
              size={48}
              color={theme.colors.textSecondary}
            />
            <Typography
              variant="h3"
              weight="bold"
              style={{
                color: theme.colors.textPrimary,
                marginTop: 16,
                textAlign: 'center',
              }}
            >
              Reservation Not Synced
            </Typography>
            <Typography
              variant="body"
              style={{
                color: theme.colors.textSecondary,
                marginTop: 8,
                textAlign: 'center',
                lineHeight: 20,
              }}
            >
              Connect to the internet to load this reservation pass into your
              verified wallet.
            </Typography>
            <Button
              title="Return to My Bookings"
              variant="primary"
              size="md"
              style={{ marginTop: 24, width: '100%' }}
              onPress={() => router.back()}
            />
          </View>
        </View>
      </GlobalBackground>
    );
  }

  // Cancel Handler
  const handleCancel = () => {
    const owner = getSyncAccountId();
    if (isVendor || !owner || !booking?.id || epoch !== getSessionEpoch())
      return;
    if (booking._isOfflineCached || !isOnline) {
      appAlert(
        'Cancellation unavailable',
        'Connect and refresh the current booking to review cancellation.',
      );
      return;
    }
    const scope: CancellationScope = {
      bookingId: booking.id,
      owner,
      epoch,
      region: useRegionStore.getState().regionCode,
    };
    const current = () =>
      scope.owner === getSyncAccountId() &&
      scope.epoch === getSessionEpoch() &&
      scope.region === useRegionStore.getState().regionCode &&
      currentBooking.current === scope.bookingId;
    showConfirmDialog({
      title: 'Cancel Booking Request',
      message:
        'Cancel this booking? Any online payment refund requires separate review; no amount or refund is promised.',
      cancelLabel: 'Keep Reservation',
      confirmLabel: 'Cancel Request',
      destructive: true,
      onConfirm: async () => {
        if (!current()) return;
        try {
          const result = await cancelMutation.mutateAsync(scope);
          if (!current()) return;
          appAlert(
            'Booking cancelled',
            cancellationMessage(result.refundStatus),
          );
        } catch (err: any) {
          if (current())
            appAlert(
              'Cancellation not verified',
              normalizeApiError(err).message ||
                'Refresh your booking before retrying.',
            );
        }
      },
    });
  };

  // Group Expense Split Handler
  const handleSplitWithGroup = () => {
    haptics.light();
    if (!trips || trips.length === 0) {
      showConfirmDialog({
        title: 'No Travel Groups Found',
        message:
          'Create a trip first to split this booking expense with your travel companions.',
        cancelLabel: 'Cancel',
        confirmLabel: 'Create New Trip',
        onConfirm: () => router.push('/(app)/create-trip' as any),
      });
      return;
    }

    if (trips.length === 1) {
      navigateToSplit(trips[0]._id || trips[0].id);
      return;
    }

    setShowTripPicker(true);
  };

  const navigateToSplit = (targetTripId: string) => {
    setShowTripPicker(false);
    haptics.medium();

    let category = 'other';
    const cat = (booking.businessCategory || '').toLowerCase();
    if (['stay', 'hotel', 'resort', 'homestay', 'hostel'].includes(cat)) {
      category = 'stay';
    } else if (['dining', 'restaurant', 'cafe', 'bakery'].includes(cat)) {
      category = 'food';
    } else if (
      ['rental', 'cab', 'taxi', 'bike_rental', 'car_rental'].includes(cat)
    ) {
      category = 'transport';
    } else if (['activity', 'tour_guide', 'tour_operator'].includes(cat)) {
      category = 'activity';
    }

    router.push({
      pathname: `/(app)/trips/${targetTripId}/add-expense`,
      params: {
        presetTitle: `${booking.businessName || 'Sanctuary Booking'} (#${booking.bookingReference})`,
        ...bookingExpenseDraftParams(
          booking.priceSnapshotMinor,
          booking.currency,
        ),
        presetCategory: category,
        presetNotes: `Booking Ref: #${booking.bookingReference}. Reserved at ${booking.businessName}.`,
      },
    } as any);
  };

  const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
    surat: { lat: 21.1702, lng: 72.8311 },
    goa: { lat: 15.2993, lng: 74.124 },
    mumbai: { lat: 19.076, lng: 72.8777 },
    delhi: { lat: 28.6139, lng: 77.209 },
    bengaluru: { lat: 12.9716, lng: 77.5946 },
    bangalore: { lat: 12.9716, lng: 77.5946 },
    jaipur: { lat: 26.9124, lng: 75.7873 },
    udaipur: { lat: 24.5854, lng: 73.7125 },
    manali: { lat: 32.2432, lng: 77.1892 },
    rishikesh: { lat: 30.0869, lng: 78.2676 },
  };

  const bizFromBooking =
    (booking as any)?.business || (booking as any)?.reservation?.business;

  const rawCity = (
    business?.city ??
    bizFromBooking?.city ??
    bizFromBooking?.location?.city ??
    (booking as any)?.city ??
    'Surat'
  )
    .toLowerCase()
    .trim();

  const cityFallback = CITY_COORDS[rawCity] || CITY_COORDS.surat;

  const venueLatitude =
    business?.latitude ??
    (business?.location as any)?.latitude ??
    (business?.location as any)?.lat ??
    bizFromBooking?.latitude ??
    bizFromBooking?.location?.latitude ??
    (bizFromBooking?.location as any)?.lat ??
    bizFromBooking?.location?.coordinates?.[1] ??
    (booking as any)?.latitude ??
    (booking as any)?.location?.latitude ??
    cityFallback.lat;

  const venueLongitude =
    business?.longitude ??
    (business?.location as any)?.longitude ??
    (business?.location as any)?.lng ??
    bizFromBooking?.longitude ??
    bizFromBooking?.location?.longitude ??
    (bizFromBooking?.location as any)?.lng ??
    bizFromBooking?.location?.coordinates?.[0] ??
    (booking as any)?.longitude ??
    (booking as any)?.location?.longitude ??
    cityFallback.lng;
  const venueAddress =
    business?.address ??
    bizFromBooking?.address ??
    bizFromBooking?.location?.address ??
    (booking as any)?.address;
  const venueCity =
    business?.city ??
    bizFromBooking?.city ??
    bizFromBooking?.location?.city ??
    (booking as any)?.city;
  const venueCountry =
    business?.country ??
    bizFromBooking?.country ??
    bizFromBooking?.location?.country ??
    (booking as any)?.country;
  const venuePhone =
    business?.phone ??
    bizFromBooking?.phone ??
    bizFromBooking?.contactInfo?.phone ??
    (booking as any)?.phone;
  const venueWhatsapp =
    business?.whatsapp ??
    bizFromBooking?.whatsapp ??
    bizFromBooking?.contactInfo?.whatsapp ??
    (booking as any)?.whatsapp;
  const venueGoogleMapsUrl =
    business?.googleMapsUrl ?? bizFromBooking?.googleMapsUrl;

  return (
    <GlobalBackground>
      <View style={styles.container}>
        <ScrollView
          style={styles.content}
          contentContainerStyle={[
            styles.scrollBody,
            { paddingBottom: insets.bottom + 50 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* 1. Luxury Hero Header */}
          <BookingHeroHeader
            booking={booking}
            business={business}
            onBack={() => router.back()}
          />

          {/* 2. Main Body Container with padding */}
          <View style={styles.bodyWrap}>
            {/* Offline Alert Strip (if disconnected) */}
            {!isOnline && (
              <View
                style={[
                  styles.offlineBanner,
                  {
                    backgroundColor: theme.colors.warningBg,
                    borderColor: theme.colors.warningLight,
                  },
                ]}
              >
                <AppIcon
                  name="wifi-off"
                  size={14}
                  color={theme.colors.warning}
                />
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{
                    color: theme.colors.warning,
                    marginLeft: 6,
                    fontSize: 11,
                  }}
                >
                  Offline Mode • Showing on-device verified check-in pass
                </Typography>
              </View>
            )}

            {/* 3. Status Milestone Timeline */}
            <BookingStatusTimeline
              status={booking.status}
              statusHistory={booking.statusHistory}
              createdAt={booking.createdAt}
              expiresAt={booking.expiresAt}
              reason={
                booking.rejectionReason ||
                booking.cancellationReason ||
                booking.vendorNote
              }
            />

            {booking.tripId ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  paddingHorizontal: 12,
                  paddingVertical: 9,
                  borderRadius: 12,
                  borderWidth: 1,
                  backgroundColor: theme.colors.successBg,
                  borderColor: theme.colors.successBorder,
                  marginBottom: 12,
                }}
              >
                <AppIcon
                  name="check-circle"
                  size={14}
                  color={theme.colors.success}
                />
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{ color: theme.colors.success, flex: 1 }}
                >
                  Linked trip
                </Typography>
                <Typography
                  variant="caption"
                  weight="bold"
                  onPress={() =>
                    router.push(`/(app)/trips/${booking.tripId}` as any)
                  }
                  style={{ color: theme.colors.primary }}
                >
                  View Trip →
                </Typography>
              </View>
            ) : null}

            {/* 4. Luxury Boarding Pass & Itinerary Voucher */}
            <BookingVoucherPass
              booking={booking}
              isOfflineSaved={Boolean(
                (booking as { _isOfflineCached?: boolean })._isOfflineCached,
              )}
            />

            {/* 4. Luxury Venue Location & Concierge Contact Card */}
            <BookingVenueCard
              venueName={
                booking.businessName ||
                business?.businessName ||
                'Verified Sanctuary'
              }
              category={booking.businessCategory || business?.category}
              address={venueAddress}
              city={venueCity}
              country={venueCountry}
              phone={venuePhone}
              whatsapp={venueWhatsapp}
              latitude={venueLatitude}
              longitude={venueLongitude}
              googleMapsUrl={venueGoogleMapsUrl}
            />

            {/* 5. Executive Action Dock */}
            <BookingActionDock
              status={booking.status}
              isCancelling={cancelMutation.isPending}
              isVendor={isVendor}
              hasVerifiedReservation={Boolean(
                booking.reservation?.id &&
                booking.reservation.bookingRequestId === booking.id &&
                ['CONFIRMED', 'COMPLETED'].includes(
                  String(booking.reservation.status).toUpperCase(),
                ),
              )}
              canCompletePayment={
                !isVendor &&
                !booking.reservation &&
                ['ONLINE_ESCROW', 'PAY_AT_HOST'].includes(
                  String(booking.paymentMode),
                )
              }
              paymentMode={booking.paymentMode}
              isCheckingOut={checkoutMutation.isPending}
              onCompletePayment={() => {
                if (!getSyncAccountId() || epoch !== getSessionEpoch()) return;
                if (booking.paymentMode === 'ONLINE_ESCROW') {
                  // Never create a replacement online provider order while
                  // payment-status verification is unavailable.
                  setShowCheckoutReview(true);
                  return;
                }
                const quote = reviewBookingQuote(booking, booking.id);
                if (
                  booking.paymentMode !== 'PAY_AT_HOST' ||
                  !quote ||
                  !isOnline
                ) {
                  appAlert(
                    'Booking review required',
                    'Refresh the saved booking amount and payment mode before continuing.',
                  );
                  return;
                }
                showConfirmDialog({
                  title: 'Confirm pay at host',
                  message: `Review the saved booking amount: ${formatBookingSnapshotMoney(quote.minor, quote.currency)}. No online payment is made.`,
                  confirmLabel: 'Confirm pay at host',
                  onConfirm: async () => {
                    if (
                      epoch !== getSessionEpoch() ||
                      currentBooking.current !== booking.id
                    )
                      return;
                    try {
                      await checkoutMutation.mutateAsync({
                        bookingRequestId: booking.id,
                        paymentMode: 'PAY_AT_HOST',
                        idempotencyKey: `host_checkout_${booking.id}`,
                        reviewedBooking: booking,
                      });
                      if (
                        epoch === getSessionEpoch() &&
                        currentBooking.current === booking.id
                      )
                        appAlert(
                          'Reservation confirmed',
                          'Pay the host on arrival.',
                        );
                    } catch {
                      if (
                        epoch === getSessionEpoch() &&
                        currentBooking.current === booking.id
                      )
                        appAlert(
                          'Confirmation unavailable',
                          'Review your current booking before trying again.',
                        );
                    }
                  },
                });
              }}
              isUpdatingStatus={updateStatusMutation.isPending}
              onAcceptBooking={handleVendorAccept}
              onDeclineBooking={handleVendorDecline}
              onCompleteBooking={handleVendorComplete}
              onViewVoucher={() =>
                router.push(
                  `/(app)/reservations/${booking.reservation?.id || booking.id}` as any,
                )
              }
              onSplitWithGroup={handleSplitWithGroup}
              onViewStorefront={() => {
                if (booking.businessId) {
                  router.push(
                    `/(app)/explore/business/${booking.businessId}` as any,
                  );
                }
              }}
              onCancelRequest={handleCancel}
              onDiscoverOther={() => router.push('/(app)/explore' as any)}
            />
          </View>
        </ScrollView>
      </View>

      {/* 6. Modular Trip Expense Split Picker Modal */}
      <TripSplitPickerModal
        visible={showTripPicker}
        trips={trips}
        onClose={() => setShowTripPicker(false)}
        onSelectTrip={navigateToSplit}
      />

      {/* 7. Host Booking Rejection Dialog with Reasons */}
      <RejectBookingModal
        visible={showRejectModal}
        onClose={() => setShowRejectModal(false)}
        bookingReference={booking?.bookingReference}
        guestName={booking?.travelerName}
        onConfirm={handleConfirmDeclineWithReason}
        isLoading={updateStatusMutation.isPending}
      />

      {/* 8. Online Escrow Gateway Checkout Sheet */}
      <PaymentGatewaySheet
        visible={showCheckoutReview}
        checkoutResult={null}
        reviewedBooking={booking}
        bookingId={booking.id}
        businessName={
          booking.businessName || business?.businessName || 'Verified Sanctuary'
        }
        bookingReference={booking.bookingReference}
        travelerName={currentUser?.displayName}
        travelerEmail={currentUser?.email}
        travelerPhone={currentUser?.phoneNumber}
        onClose={() => setShowCheckoutReview(false)}
        onSuccess={() => setShowCheckoutReview(false)}
      />
    </GlobalBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
  scrollBody: {
    padding: 0,
  },
  bodyWrap: {
    paddingHorizontal: 16,
    marginTop: -20,
    zIndex: 20,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    marginBottom: 14,
    borderWidth: 1,
  },
  emptyCard: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
});
