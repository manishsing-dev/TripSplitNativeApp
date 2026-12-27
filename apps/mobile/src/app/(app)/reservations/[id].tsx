import {
  bookingExpenseDraftParams,
  formatBookingSnapshotMoney,
  visibleBookingTrips,
} from '../../../utils/bookingSnapshotMoney';
import React, { useState, useEffect } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  Linking,
  Share,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, router } from 'expo-router';
import { useTheme } from '../../../providers/ThemeProvider';
import { Typography } from '../../../components/ui/Typography';
import { GlassCard } from '../../../components/ui/GlassCard';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { GlobalBackground } from '../../../components/ui/GlobalBackground';
import GlobalLoader from '../../../components/common/GlobalLoader';
import AppIcon from '../../../components/common/AppIcon';
import { VenueLocationMapCard } from '../../../components/local/VenueLocationMapCard';
import { TripSplitPickerModal } from '../bookings/components/TripSplitPickerModal';
import { useTravelerReservationDetail } from '../../../hooks/useLocal';
import { useMyTrips } from '../../../hooks';
import { offlineVoucherVault } from '../../../services/local/offlineVoucherVault';
import { getSessionEpoch, getSyncAccountId } from '../../../db/sessionEpoch';
import { networkStateService } from '../../../services/network/networkState';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { appAlert, showConfirmDialog } from '../../../utils/dialog';
import { haptics } from '../../../utils/haptics';
import { showToast } from '../../../utils/toast';

export default function ReservationDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const { data: reservation, isLoading } = useTravelerReservationDetail(id);
  const epoch = getSessionEpoch();
  const { data: myTripsData } = useMyTrips();
  const trips = visibleBookingTrips(myTripsData);

  const [showPinModal, setShowPinModal] = useState(false);
  const [showSplitModal, setShowSplitModal] = useState(false);
  const [isOnline, setIsOnline] = useState(
    () => networkStateService.getStatus().isOnline,
  );
  const [isSavedOffline, setIsSavedOffline] = useState(() =>
    offlineVoucherVault.isVoucherSaved(id),
  );

  useEffect(() => {
    const unsub = networkStateService.subscribe(s => {
      setIsOnline(s.isOnline);
    });
    return unsub;
  }, []);

  useEffect(() => {
    setIsSavedOffline(
      Boolean(
        reservation && offlineVoucherVault.isVoucherSaved(reservation.id),
      ),
    );
  }, [reservation, epoch]);

  const handleManualSaveOffline = () => {
    if (reservation && offlineVoucherVault.saveVoucher(reservation, epoch)) {
      setIsSavedOffline(true);
      haptics.success();
      showToast.success(
        'Saved to Offline Vault! 📱',
        'Saved reservation information is available offline; no access credential is stored.',
      );
    }
  };

  if (!reservation) {
    if (isLoading) {
      return <GlobalLoader message="Loading reservation voucher..." />;
    }
    return (
      <GlobalBackground>
        <View
          style={[
            styles.container,
            { paddingTop: insets.top + 16, paddingHorizontal: 16 },
          ]}
        >
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.backBtn}
          >
            <AppIcon
              name="arrow-left"
              size={20}
              color={theme.colors.textPrimary}
            />
          </TouchableOpacity>
          <View
            style={{
              flex: 1,
              justifyContent: 'center',
              alignItems: 'center',
              padding: 24,
            }}
          >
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
              Reservation Details Not Available Offline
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
              This reservation has not yet been cached on this phone. Connect to
              the internet once to store your digital check-in pass.
            </Typography>
            <Button
              title="Go Back to Bookings"
              variant="outline"
              size="md"
              style={{ marginTop: 24 }}
              onPress={() => router.back()}
            />
          </View>
        </View>
      </GlobalBackground>
    );
  }

  const biz = reservation.business as any;
  const actualBookingRef =
    typeof reservation.bookingReference === 'string' &&
    reservation.bookingReference.trim()
      ? reservation.bookingReference
      : null;
  const bookingRef = actualBookingRef ?? 'Reference unavailable';
  const phone =
    biz?.phone || biz?.contactInfo?.phone || (reservation as any).businessPhone;
  const address =
    biz?.address ||
    biz?.location?.address ||
    (reservation as any).businessAddress ||
    (reservation as any).businessLocation;

  // Status & Presentation Resolution
  const normalizedStatus = String(reservation.status || '').toUpperCase();
  const isCompleted = normalizedStatus === 'COMPLETED';
  const isCancelled = normalizedStatus === 'CANCELLED';
  const isDeclined =
    normalizedStatus === 'DECLINED' || normalizedStatus === 'REJECTED';
  const isConfirmed = normalizedStatus === 'CONFIRMED';

  const headerTitle = isCompleted
    ? 'Completed Stay'
    : isCancelled
      ? 'Cancelled Reservation'
      : isDeclined
        ? 'Reservation Declined'
        : isConfirmed
          ? 'Confirmed Reservation'
          : 'Reservation Status Unavailable';

  const headerSubtitle = isCompleted
    ? 'Archived Reservation Details'
    : isCancelled
      ? 'Cancelled Reservation Details'
      : isDeclined
        ? 'Host Notice'
        : isConfirmed
          ? 'Reservation Details'
          : 'Check-in not verified';

  const bannerBadgeLabel = isCompleted
    ? '✓ COMPLETED & VERIFIED'
    : isCancelled
      ? '✕ CANCELLED'
      : isDeclined
        ? '✕ DECLINED BY HOST'
        : isConfirmed
          ? '✓ CONFIRMED RESERVATION'
          : 'STATUS UNAVAILABLE';

  const bannerBadgeVariant = isCompleted
    ? 'verified'
    : isCancelled || isDeclined
      ? 'danger'
      : isConfirmed
        ? 'verified'
        : 'neutral';

  const bannerSubtitle = isCompleted
    ? 'This stay & itinerary concluded successfully. Voucher archived for your records.'
    : isCancelled
      ? 'This reservation was cancelled. No check-in credential is available.'
      : isDeclined
        ? 'The host was unable to accommodate this reservation inquiry for the selected dates.'
        : isConfirmed && actualBookingRef
          ? 'Reservation confirmed. Check-in credentials have not been verified.'
          : 'A verified check-in reference is unavailable.';

  const rejectionReason =
    reservation.rejectionReason ||
    reservation.reason ||
    (reservation as any).cancellationReason;

  // Split Expense Handler
  const handleSplitPress = () => {
    haptics.light();
    if (!trips || trips.length === 0) {
      showConfirmDialog({
        title: 'No Trips Available',
        message:
          'Create a trip first to split this reservation cost with your travel group.',
        cancelLabel: 'Cancel',
        confirmLabel: 'Create Trip',
        onConfirm: () => router.push('/(app)/create-trip' as any),
      });
      return;
    }

    if (trips.length === 1) {
      executeSplit(trips[0]._id || trips[0].id);
      return;
    }

    setShowSplitModal(true);
  };

  const executeSplit = (targetTripId: string) => {
    setShowSplitModal(false);
    haptics.medium();

    let category = 'stay';
    const cat = (
      reservation.bookingType ||
      (reservation as any).businessCategory ||
      ''
    ).toLowerCase();
    if (
      ['stay', 'hotel', 'resort', 'homestay', 'hostel'].some(k =>
        cat.includes(k),
      )
    ) {
      category = 'stay';
    } else if (
      ['dining', 'restaurant', 'cafe', 'food', 'bakery'].some(k =>
        cat.includes(k),
      )
    ) {
      category = 'food';
    } else if (
      ['rental', 'cab', 'taxi', 'bike', 'car'].some(k => cat.includes(k))
    ) {
      category = 'transport';
    } else if (['activity', 'tour', 'adventure'].some(k => cat.includes(k))) {
      category = 'activity';
    }

    router.push({
      pathname: `/(app)/trips/${targetTripId}/add-expense`,
      params: {
        presetTitle: `${reservation.businessName || 'Sanctuary Booking'} (#${bookingRef})`,
        ...bookingExpenseDraftParams(
          reservation.priceSnapshotMinor,
          reservation.currency,
        ),
        presetCategory: category,
        presetNotes: `Reservation Ref: #${bookingRef}. Service: ${reservation.serviceName || 'Stay'}.`,
      },
    } as any);
  };

  // Directions handler
  const handleOpenDirections = () => {
    haptics.light();
    const lat =
      biz?.latitude ??
      biz?.location?.coordinates?.[1] ??
      (reservation as any).businessLatitude;
    const lng =
      biz?.longitude ??
      biz?.location?.coordinates?.[0] ??
      (reservation as any).businessLongitude;
    const venueName =
      biz?.businessName || biz?.name || reservation.businessName || 'Venue';
    const label = encodeURIComponent(venueName);

    let url: string | undefined;
    if (typeof lat === 'number' && typeof lng === 'number') {
      url = Platform.select({
        ios: `maps:0,0?q=${label}@${lat},${lng}`,
        android: `geo:0,0?q=${lat},${lng}(${label})`,
        default: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
      });
    } else if (address) {
      const q = encodeURIComponent(address);
      url = Platform.select({
        ios: `maps:0,0?q=${q}`,
        android: `geo:0,0?q=${q}`,
        default: `https://www.google.com/maps/search/?api=1&query=${q}`,
      });
    }

    if (url) {
      Linking.openURL(url).catch(() => {
        Linking.openURL(
          `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(venueName)}`,
        );
      });
    } else {
      appAlert(
        'Location Unavailable',
        'No exact coordinates or address found for this venue.',
      );
    }
  };

  // Call venue handler
  const handleCallVenue = () => {
    if (phone) {
      haptics.light();
      Linking.openURL(`tel:${phone}`);
    }
  };

  // Share voucher handler
  const handleShareVoucher = async () => {
    if (
      !getSyncAccountId() ||
      epoch !== getSessionEpoch() ||
      !isConfirmed ||
      !actualBookingRef
    )
      return;
    try {
      haptics.light();
      await Share.share({
        title: `Reservation reference: ${reservation.businessName}`,
        message: `Reservation details\nVenue: ${reservation.businessName || 'Experience'}\nBooking reference: ${bookingRef}\nDate: ${reservation.bookingDate}\nService: ${reservation.serviceName || 'Service'}\nThis reference is not an access or check-in credential.`,
      });
    } catch {}
  };

  // Pin to Trip Planner handler
  const handlePinPress = () => {
    haptics.light();
    if (!trips || trips.length === 0) {
      showConfirmDialog({
        title: 'No Trips Available',
        message:
          'Create a trip first to open its planner and review this reservation manually.',
        cancelLabel: 'Cancel',
        confirmLabel: 'Create Trip',
        onConfirm: () => router.push('/(app)/create-trip' as any),
      });
      return;
    }

    if (trips.length === 1) {
      executePin(trips[0]._id || trips[0].id);
      return;
    }

    setShowPinModal(true);
  };

  const executePin = (targetTripId: string) => {
    setShowPinModal(false);
    // No authoritative atomic marketplace-to-trip attach endpoint exists.
    // Never make two partial writes or invent a converted planned cost.
    showConfirmDialog({
      title: 'Review reservation in trip planner',
      message: `Reservation #${bookingRef} · ${formatBookingSnapshotMoney(reservation.priceSnapshotMinor, reservation.currency)}. Automatic pinning is unavailable. Open the planner to add the itinerary details manually. No stop, accommodation or expense has been added.`,
      cancelLabel: 'Cancel',
      confirmLabel: 'Open Planner',
      onConfirm: () =>
        router.push({
          pathname: `/(app)/trips/${targetTripId}`,
          params: { tab: 'Planner' },
        } as any),
    });
  };

  return (
    <GlobalBackground>
      <View
        style={[
          styles.container,
          { paddingTop: insets.top + (Platform.OS === 'web' ? 16 : 8) },
        ]}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.backBtn}
          >
            <AppIcon
              name="arrow-left"
              size={20}
              color={theme.colors.textPrimary}
            />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Typography
              variant="h2"
              weight="bold"
              style={{ color: theme.colors.textPrimary }}
            >
              {headerTitle}
            </Typography>
            <Typography
              variant="caption"
              style={{ color: theme.colors.textSecondary }}
            >
              {headerSubtitle}
            </Typography>
          </View>

          <TouchableOpacity
            onPress={handleShareVoucher}
            style={styles.shareBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <AppIcon name="share-2" size={18} color={theme.colors.primary} />
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.content}
          contentContainerStyle={[
            styles.scrollBody,
            { paddingBottom: insets.bottom + 40 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Status Banner */}
          <GlassCard variant="prominent" padding="md" style={styles.bannerCard}>
            <View style={styles.badgeRow}>
              <Badge
                label={bannerBadgeLabel}
                variant={bannerBadgeVariant as any}
              />
              <Typography
                variant="caption"
                weight="bold"
                style={{
                  color:
                    isCancelled || isDeclined
                      ? theme.colors.danger
                      : theme.colors.primary,
                }}
              >
                Ref #{bookingRef}
              </Typography>
            </View>
            <Typography
              variant="h3"
              weight="bold"
              style={{ color: theme.colors.textPrimary, marginTop: 10 }}
            >
              {reservation.businessName || 'Verified Experience'}
            </Typography>
            <Typography
              variant="caption"
              style={{ color: theme.colors.textSecondary, marginTop: 2 }}
            >
              {bannerSubtitle}
            </Typography>
          </GlassCard>

          {/* Rejection / Cancellation Reason Notice */}
          {(isCancelled || isDeclined) && (
            <GlassCard
              variant="subtle"
              padding="md"
              style={[
                styles.card,
                {
                  backgroundColor: theme.colors.dangerBg,
                  borderColor: theme.colors.dangerLight,
                  borderWidth: 1,
                  marginTop: -4,
                },
              ]}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  marginBottom: 4,
                }}
              >
                <AppIcon
                  name="alert-circle"
                  size={16}
                  color={theme.colors.danger}
                />
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{
                    color: theme.colors.danger,
                    marginLeft: 6,
                    fontSize: 12,
                  }}
                >
                  {isDeclined
                    ? 'Host Reservation Notice'
                    : 'Cancellation Notice'}
                </Typography>
              </View>
              <Typography
                variant="body"
                weight="medium"
                style={{
                  color: theme.colors.danger,
                  fontSize: 13,
                  lineHeight: 18,
                  marginTop: 2,
                }}
              >
                "
                {rejectionReason ||
                  (isDeclined
                    ? 'The host was unable to accommodate this reservation request for the requested dates.'
                    : 'This reservation was cancelled by the guest or host.')}
                "
              </Typography>
              <Typography
                variant="caption"
                style={{
                  color: theme.colors.textSecondary,
                  fontSize: 11,
                  marginTop: 6,
                }}
              >
                {isDeclined
                  ? 'No payment was debited. You can browse other available stays nearby.'
                  : 'The reservation is inactive. No check-in credential is available.'}
              </Typography>
            </GlassCard>
          )}

          {/* Completed Stay Banner */}
          {isCompleted && (
            <GlassCard
              variant="subtle"
              padding="md"
              style={[
                styles.card,
                {
                  backgroundColor: theme.colors.primaryBg,
                  borderColor: theme.colors.borderLight,
                  borderWidth: 1,
                  marginTop: -4,
                },
              ]}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  marginBottom: 4,
                }}
              >
                <AppIcon name="award" size={16} color={theme.colors.primary} />
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{
                    color: theme.colors.primary,
                    marginLeft: 6,
                    fontSize: 12,
                  }}
                >
                  Stay Fulfilled & Completed
                </Typography>
              </View>
              <Typography
                variant="caption"
                style={{
                  color: theme.colors.textSecondary,
                  fontSize: 12,
                  lineHeight: 17,
                  marginTop: 2,
                }}
              >
                {reservation.completedAt
                  ? `Completed on ${new Date(reservation.completedAt).toLocaleDateString()}. Thank you for traveling with TripSplit!`
                  : 'This reservation concluded successfully. You can split this expense with your group or leave a verified review.'}
              </Typography>
            </GlassCard>
          )}

          {/* Offline Status & Quick Vault Save Strip */}
          <View style={styles.offlineStatusRow}>
            <View style={styles.offlineStatusPill}>
              <AppIcon
                name={
                  !isOnline
                    ? 'wifi-off'
                    : isSavedOffline
                      ? 'check-circle'
                      : 'cloud'
                }
                size={14}
                color={!isOnline ? '#F59E0B' : '#10B981'}
              />
              <Typography
                variant="caption"
                weight="bold"
                style={{
                  color: !isOnline ? '#F59E0B' : '#10B981',
                  marginLeft: 6,
                  fontSize: 11,
                }}
              >
                {!isOnline
                  ? 'OFFLINE PASS ACTIVE'
                  : isSavedOffline
                    ? 'SAVED OFFLINE ON PHONE'
                    : 'READY TO CACHE'}
              </Typography>
            </View>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={handleManualSaveOffline}
              style={[
                styles.saveOfflineBtn,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.borderLight,
                },
              ]}
            >
              <AppIcon
                name={isSavedOffline ? 'check' : 'download'}
                size={13}
                color={theme.colors.primary}
              />
              <Typography
                variant="caption"
                weight="bold"
                style={{
                  color: theme.colors.primary,
                  marginLeft: 4,
                  fontSize: 11,
                }}
              >
                {isSavedOffline ? 'Saved Offline' : 'Save Offline'}
              </Typography>
            </TouchableOpacity>
          </View>

          {!isOnline && (
            <GlassCard
              variant="subtle"
              padding="sm"
              style={[
                styles.offlineNoticeCard,
                {
                  backgroundColor: 'rgba(245, 158, 11, 0.08)',
                  borderColor: 'rgba(245, 158, 11, 0.3)',
                },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <AppIcon name="shield-check" size={16} color="#F59E0B" />
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{ color: '#F59E0B', marginLeft: 6 }}
                >
                  Reservation information saved offline
                </Typography>
              </View>
              <Typography
                variant="caption"
                style={{
                  color: theme.colors.textSecondary,
                  marginTop: 4,
                  lineHeight: 16,
                }}
              >
                You are offline. Your reservation reference is available; no
                check-in credential is verified.
              </Typography>
            </GlassCard>
          )}

          {/* Interactive QR Check-in Pass */}
          <GlassCard
            variant="subtle"
            padding="md"
            style={[
              styles.card,
              (isCancelled || isDeclined) && { opacity: 0.65 },
            ]}
          >
            <View style={{ alignItems: 'center' }}>
              <Typography variant="bodySm" weight="bold">
                Check-in credential unavailable
              </Typography>
              <Typography variant="caption" color="textSecondary">
                {actualBookingRef
                  ? 'Booking reference: ' +
                    actualBookingRef +
                    '. Not an access code.'
                  : 'Booking reference unavailable.'}
              </Typography>
              {(isCancelled || isDeclined) && (
                <View
                  style={[
                    styles.voidOverlayBadge,
                    {
                      backgroundColor: theme.colors.dangerBg,
                      borderColor: theme.colors.danger,
                      borderWidth: 1,
                    },
                  ]}
                >
                  <AppIcon name="slash" size={12} color={theme.colors.danger} />
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={{
                      color: theme.colors.danger,
                      marginLeft: 4,
                      fontSize: 11,
                    }}
                  >
                    RESERVATION INACTIVE
                  </Typography>
                </View>
              )}
              {isCompleted && (
                <View
                  style={[
                    styles.voidOverlayBadge,
                    {
                      backgroundColor: theme.colors.primaryBg,
                      borderColor: theme.colors.primary,
                      borderWidth: 1,
                    },
                  ]}
                >
                  <AppIcon
                    name="check-circle"
                    size={12}
                    color={theme.colors.primary}
                  />
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={{
                      color: theme.colors.primary,
                      marginLeft: 4,
                      fontSize: 11,
                    }}
                  >
                    RESERVATION COMPLETED
                  </Typography>
                </View>
              )}
            </View>
          </GlassCard>

          {/* Quick Actions Row */}
          <View style={styles.actionRow}>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={handleOpenDirections}
              style={[
                styles.actionPill,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.borderLight,
                },
              ]}
            >
              <AppIcon
                name="navigation"
                size={15}
                color={theme.colors.primary}
              />
              <Typography
                variant="caption"
                weight="bold"
                numberOfLines={1}
                style={{
                  color: theme.colors.textPrimary,
                  marginLeft: 5,
                  fontSize: 12,
                }}
              >
                Directions
              </Typography>
            </TouchableOpacity>

            {phone && (
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={handleCallVenue}
                style={[
                  styles.actionPill,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.borderLight,
                  },
                ]}
              >
                <AppIcon name="phone" size={15} color={theme.colors.primary} />
                <Typography
                  variant="caption"
                  weight="bold"
                  numberOfLines={1}
                  style={{
                    color: theme.colors.textPrimary,
                    marginLeft: 5,
                    fontSize: 12,
                  }}
                >
                  Call Venue
                </Typography>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={handleSplitPress}
              style={[
                styles.actionPill,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.borderLight,
                },
              ]}
            >
              <AppIcon name="users" size={15} color={theme.colors.primary} />
              <Typography
                variant="caption"
                weight="bold"
                numberOfLines={1}
                style={{
                  color: theme.colors.textPrimary,
                  marginLeft: 5,
                  fontSize: 12,
                }}
              >
                Split Cost
              </Typography>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={handlePinPress}
              style={[
                styles.actionPill,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.borderLight,
                },
              ]}
            >
              <AppIcon
                name="calendar-plus"
                size={15}
                color={theme.colors.primary}
              />
              <Typography
                variant="caption"
                weight="bold"
                numberOfLines={1}
                style={{
                  color: theme.colors.textPrimary,
                  marginLeft: 5,
                  fontSize: 12,
                }}
              >
                Open Planner
              </Typography>
            </TouchableOpacity>
          </View>

          {/* Reservation Details */}
          <GlassCard variant="subtle" padding="md" style={styles.card}>
            <Typography
              variant="body"
              weight="bold"
              style={{ color: theme.colors.textPrimary, marginBottom: 12 }}
            >
              Reservation Details
            </Typography>

            <View
              style={[
                styles.row,
                { borderBottomColor: theme.colors.borderLight },
              ]}
            >
              <Typography
                variant="caption"
                style={{ color: theme.colors.textSecondary }}
              >
                Date of Booking:
              </Typography>
              <Typography
                variant="caption"
                weight="bold"
                style={{ color: theme.colors.textPrimary }}
              >
                {reservation.bookingDate}
              </Typography>
            </View>

            {reservation.serviceName && (
              <View
                style={[
                  styles.row,
                  { borderBottomColor: theme.colors.borderLight },
                ]}
              >
                <Typography
                  variant="caption"
                  style={{ color: theme.colors.textSecondary }}
                >
                  Service / Plan:
                </Typography>
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{ color: theme.colors.textPrimary }}
                >
                  {reservation.serviceName}
                </Typography>
              </View>
            )}

            <View
              style={[
                styles.row,
                { borderBottomColor: theme.colors.borderLight },
              ]}
            >
              <Typography
                variant="caption"
                style={{ color: theme.colors.textSecondary }}
              >
                Confirmed By Vendor:
              </Typography>
              <Typography
                variant="caption"
                style={{ color: theme.colors.textPrimary }}
              >
                {reservation.vendorConfirmedAt
                  ? new Date(reservation.vendorConfirmedAt).toLocaleDateString()
                  : 'Yes'}
              </Typography>
            </View>

            <View
              style={[
                styles.row,
                { borderBottomColor: theme.colors.borderLight },
              ]}
            >
              <Typography
                variant="caption"
                style={{ color: theme.colors.textSecondary }}
              >
                Amount Snapshot:
              </Typography>
              <Typography
                variant="body"
                weight="bold"
                style={{ color: theme.colors.primary }}
              >
                {formatBookingSnapshotMoney(
                  reservation.priceSnapshotMinor,
                  reservation.currency,
                )}
              </Typography>
            </View>

            {address && (
              <View style={[styles.row, { borderBottomWidth: 0 }]}>
                <Typography
                  variant="caption"
                  style={{ color: theme.colors.textSecondary }}
                >
                  Venue Address:
                </Typography>
                <Typography
                  variant="caption"
                  style={{
                    color: theme.colors.textPrimary,
                    flex: 1,
                    textAlign: 'right',
                    marginLeft: 12,
                  }}
                  numberOfLines={2}
                >
                  {address}
                </Typography>
              </View>
            )}
          </GlassCard>

          {/* Live Interactive Venue Arrival & Navigation Map */}
          <VenueLocationMapCard
            venueName={reservation.businessName || 'Booked Venue'}
            category={
              reservation.bookingType ||
              (reservation as any).businessCategory ||
              'stay'
            }
            address={address}
            city={biz?.location?.city || (reservation as any).businessCity}
            country={
              biz?.location?.country ||
              biz?.country ||
              (reservation as any).businessCountry
            }
            latitude={
              biz?.latitude ??
              biz?.location?.coordinates?.[1] ??
              (reservation as any).businessLatitude
            }
            longitude={
              biz?.longitude ??
              biz?.location?.coordinates?.[0] ??
              (reservation as any).businessLongitude
            }
            googleMapsUrl={biz?.googleMapsUrl}
            phone={phone}
            rating={biz?.rating ?? (reservation as any)?.rating}
            cardTitle="Arrival & Location Map"
            isConfirmedBooking={isConfirmed}
            bookingRef={bookingRef}
          />

          {/* Business Storefront & Review Actions */}
          <View style={{ gap: 8, marginTop: 4 }}>
            {reservation.businessId && (
              <Button
                title="View Business Storefront"
                variant="outline"
                size="md"
                onPress={() =>
                  router.push(
                    `/(app)/explore/business/${reservation.businessId}` as any,
                  )
                }
              />
            )}

            {isCompleted && (
              <>
                <Button
                  title="Leave Verified Review"
                  variant="primary"
                  size="lg"
                  onPress={() =>
                    router.push(
                      `/(app)/explore/business/${reservation.businessId}` as any,
                    )
                  }
                />
                <Button
                  title="Split Reservation Expense with Group"
                  variant="secondary"
                  size="md"
                  onPress={handleSplitPress}
                />
              </>
            )}

            {(isCancelled || isDeclined) && (
              <Button
                title="Explore Other Sanctuaries & Stays"
                variant="primary"
                size="md"
                onPress={() => router.push('/(app)/explore' as any)}
              />
            )}
          </View>
        </ScrollView>
      </View>

      {/* Split Expense Trip Picker Modal */}
      <TripSplitPickerModal
        visible={showSplitModal}
        trips={trips}
        onClose={() => setShowSplitModal(false)}
        onSelectTrip={executeSplit}
      />

      {/* Pin to Trip Sheet */}
      <BottomSheet
        visible={showPinModal}
        onClose={() => setShowPinModal(false)}
        title="Choose Trip Planner"
        snapPoints={['60%', '85%']}
        scrollable={false}
        testID="reservation-pin-trip-sheet"
      >
        <Typography
          variant="caption"
          style={{
            color: theme.colors.textSecondary,
            marginBottom: 16,
          }}
        >
          Select the trip planner to review this reservation manually. No
          reservation cost or itinerary item is added automatically.
        </Typography>

        <ScrollView style={{ maxHeight: 300 }}>
          {trips.map((t: any) => {
            const tripId = t._id || t.id;
            return (
              <TouchableOpacity
                key={tripId}
                style={[
                  styles.tripItem,
                  { borderBottomColor: theme.colors.borderLight },
                ]}
                onPress={() => executePin(tripId)}
              >
                <View
                  style={[
                    styles.tripIcon,
                    { backgroundColor: theme.colors.primary + '15' },
                  ]}
                >
                  <AppIcon
                    name="compass"
                    size={18}
                    color={theme.colors.primary}
                  />
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Typography
                    variant="body"
                    weight="semibold"
                    style={{ color: theme.colors.textPrimary }}
                    numberOfLines={1}
                  >
                    {t.title || t.name}
                  </Typography>
                  {t.destination && (
                    <Typography
                      variant="caption"
                      style={{ color: theme.colors.textSecondary }}
                      numberOfLines={1}
                    >
                      {t.destination}
                    </Typography>
                  )}
                </View>
                <AppIcon
                  name="chevron-right"
                  size={18}
                  color={theme.colors.textTertiary}
                />
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </BottomSheet>
    </GlobalBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  backBtn: {
    padding: 6,
  },
  shareBtn: {
    padding: 6,
  },
  content: {
    flex: 1,
  },
  scrollBody: {
    paddingHorizontal: 16,
  },
  bannerCard: {
    borderRadius: 20,
    marginBottom: 12,
  },
  badgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  card: {
    borderRadius: 16,
    marginBottom: 12,
  },
  voidOverlayBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    marginTop: 12,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  actionPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.05)',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  tripItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tripIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  offlineStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  offlineStatusPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  saveOfflineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  offlineNoticeCard: {
    borderRadius: 14,
    marginBottom: 12,
    borderWidth: 1,
  },
});
