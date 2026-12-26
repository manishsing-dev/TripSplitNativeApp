import { formatBookingSnapshotMoney } from '../../utils/bookingSnapshotMoney';
import React, { useMemo } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Image,
  Platform,
} from 'react-native';
import { tabularNumbersStyle } from '@tripsplit/design-system';
import { useTheme } from '../../providers/ThemeProvider';
import { Typography } from '../ui/Typography';
import { Card } from '../ui/Card';
import AppIcon from '../common/AppIcon';
import { BookingRequest } from '../../types/local.types';
import { resolveMediaUri } from '../../utils/formatters';
import { haptics } from '../../utils/haptics';

interface BookingCardProps {
  booking: BookingRequest;
  onPress: () => void;
  onCancel?: () => void;
  onAccept?: () => void;
  onMessage?: () => void;
  isVendor?: boolean;
  variant?: 'traveler' | 'vendor';
}

const CATEGORY_META: Record<
  string,
  { icon: string; emoji: string; label: string; fallbackImage: string }
> = {
  stay: {
    icon: 'hotel',
    emoji: '🏨',
    label: 'Hotel & Stay',
    fallbackImage:
      'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=800&auto=format&fit=crop&q=80',
  },
  hotel: {
    icon: 'hotel',
    emoji: '🏨',
    label: 'Luxury Hotel',
    fallbackImage:
      'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=800&auto=format&fit=crop&q=80',
  },
  resort: {
    icon: 'hotel',
    emoji: '🌴',
    label: 'Boutique Resort',
    fallbackImage:
      'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?w=800&auto=format&fit=crop&q=80',
  },
  homestay: {
    icon: 'hotel',
    emoji: '🏡',
    label: 'Heritage Homestay',
    fallbackImage:
      'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?w=800&auto=format&fit=crop&q=80',
  },
  hostel: {
    icon: 'hotel',
    emoji: '🛏️',
    label: 'Traveler Hostel',
    fallbackImage:
      'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?w=800&auto=format&fit=crop&q=80',
  },
  dining: {
    icon: 'utensils',
    emoji: '🍽️',
    label: 'Fine Dining & Cafe',
    fallbackImage:
      'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=800&auto=format&fit=crop&q=80',
  },
  restaurant: {
    icon: 'utensils',
    emoji: '🍽️',
    label: 'Restaurant',
    fallbackImage:
      'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=800&auto=format&fit=crop&q=80',
  },
  cafe: {
    icon: 'utensils',
    emoji: '☕',
    label: 'Cafe & Bistro',
    fallbackImage:
      'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?w=800&auto=format&fit=crop&q=80',
  },
  rental: {
    icon: 'car',
    emoji: '🛵',
    label: 'Vehicle Rental',
    fallbackImage:
      'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?w=800&auto=format&fit=crop&q=80',
  },
  bike_rental: {
    icon: 'car',
    emoji: '🛵',
    label: 'Bike Rental',
    fallbackImage:
      'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?w=800&auto=format&fit=crop&q=80',
  },
  car_rental: {
    icon: 'car',
    emoji: '🚙',
    label: 'Car Rental',
    fallbackImage:
      'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=800&auto=format&fit=crop&q=80',
  },
  activity: {
    icon: 'navigation',
    emoji: '🏄',
    label: 'Activity & Tour',
    fallbackImage:
      'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=800&auto=format&fit=crop&q=80',
  },
};

export function BookingCard({
  booking,
  onPress,
  onCancel,
  onAccept,
  onMessage,
  isVendor = false,
  variant,
}: BookingCardProps) {
  const theme = useTheme();
  const isVendorVariant =
    (variant ?? (isVendor ? 'vendor' : 'traveler')) === 'vendor';

  const normalizedStatus = (booking?.status || '').toUpperCase();

  const statusConfig = useMemo(() => {
    switch (normalizedStatus) {
      case 'ACCEPTED':
      case 'CONFIRMED':
        return {
          label: 'CONFIRMED',
          icon: 'check',
          color: theme.colors.success,
          bg: theme.colors.successBg,
          border: theme.colors.successBorder,
          glowDot: theme.colors.success,
        };
      case 'REQUESTED':
      case 'PENDING':
        return {
          label: 'AWAITING HOST',
          icon: 'clock',
          color: theme.colors.warning,
          bg: theme.colors.warningBg,
          border: theme.colors.warningLight,
          glowDot: theme.colors.warning,
        };
      case 'CANCELLED':
        return {
          label: 'CANCELLED',
          icon: 'x',
          color: theme.colors.danger,
          bg: theme.colors.dangerBg,
          border: theme.colors.dangerLight,
          glowDot: theme.colors.danger,
        };
      case 'COMPLETED':
        return {
          label: 'COMPLETED',
          icon: 'check-circle',
          color: theme.colors.accent,
          bg: theme.colors.surfaceElevated,
          border: theme.colors.accent,
          glowDot: theme.colors.accent,
        };
      case 'DECLINED':
        return {
          label: 'DECLINED',
          icon: 'x',
          color: theme.colors.danger,
          bg: theme.colors.dangerBg,
          border: theme.colors.dangerLight,
          glowDot: theme.colors.danger,
        };
      case 'REJECTED':
        return {
          label: 'REJECTED',
          icon: 'x-circle',
          color: theme.colors.danger,
          bg: theme.colors.dangerBg,
          border: theme.colors.dangerLight,
          glowDot: theme.colors.danger,
        };
      case 'EXPIRED':
        return {
          label: 'EXPIRED',
          icon: 'clock',
          color: theme.colors.textTertiary,
          bg: theme.colors.card,
          border: theme.colors.borderLight,
          glowDot: theme.colors.textTertiary,
        };
      default:
        return {
          label: normalizedStatus || 'PENDING',
          icon: 'info',
          color: theme.colors.info,
          bg: theme.colors.infoBg,
          border: theme.colors.infoLight,
          glowDot: theme.colors.info,
        };
    }
  }, [normalizedStatus, theme]);

  const rawCreatedAt = (booking as any)?.createdAt;
  let rawDate =
    (booking as any)?.requestedDates?.checkIn || booking?.bookingDate || '';
  if (!rawDate && rawCreatedAt) {
    if (typeof rawCreatedAt === 'string') {
      rawDate = rawCreatedAt.includes('T')
        ? rawCreatedAt.split('T')[0]
        : rawCreatedAt;
    } else if (typeof rawCreatedAt === 'number') {
      try {
        rawDate = new Date(rawCreatedAt).toISOString().split('T')[0];
      } catch {
        rawDate = '';
      }
    }
  }

  const { formattedDate, dayOfWeek, fullDate } = useMemo(() => {
    if (!rawDate) {
      return {
        formattedDate: 'Date Confirmed',
        dayOfWeek: 'Check-in',
        fullDate: 'Dates as per reservation',
      };
    }
    try {
      const d = new Date(rawDate);
      if (!isNaN(d.getTime())) {
        const day = d.toLocaleDateString('en-US', { weekday: 'short' });
        const monthDay = d.toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
        });
        const year = d.getFullYear();
        return {
          formattedDate: monthDay,
          dayOfWeek: day.toUpperCase(),
          fullDate: `${day}, ${monthDay} ${year}`,
        };
      }
    } catch {}
    return {
      formattedDate: rawDate,
      dayOfWeek: 'DATE',
      fullDate: rawDate,
    };
  }, [rawDate]);

  const formattedPrice = useMemo(
    () =>
      formatBookingSnapshotMoney(
        booking?.priceSnapshotMinor,
        booking?.currency,
      ),
    [booking?.priceSnapshotMinor, booking?.currency],
  );

  const netHostPayoutMinor =
    booking?.priceBreakdown?.hostReceivesMinor ??
    (booking as any)?.hostReceivesMinor;

  const formattedHostPayout = useMemo(
    () => formatBookingSnapshotMoney(netHostPayoutMinor, booking?.currency),
    [netHostPayoutMinor, booking?.currency],
  );

  if (!booking) {
    return null;
  }

  const rawCategory = (
    booking.businessCategory ||
    (booking as any)?.business?.category ||
    'stay'
  ).toLowerCase();

  const categoryMeta = CATEGORY_META[rawCategory] || CATEGORY_META.stay;

  const resolvedBizName =
    booking.businessName ||
    (booking as any).business?.businessName ||
    (booking as any).business?.name ||
    'Verified Partner';

  const resolvedServiceName =
    booking.serviceName ||
    (booking as any).service?.serviceName ||
    (booking as any).service?.name ||
    'Standard Reservation';

  const coverUrl =
    resolveMediaUri(
      (booking as any)?.business?.media?.[0]?.url ||
        (booking as any)?.service?.images?.[0]?.url,
    ) || categoryMeta.fallbackImage;

  const guestCount =
    (booking as any)?.guestCount ||
    (booking as any)?.requestedDates?.partySize ||
    (booking as any)?.requestedDates?.quantity ||
    1;
  const guestDisplayName = booking.travelerName || 'Traveler Guest';
  const guestInitials =
    guestDisplayName
      .split(/\s+/)
      .slice(0, 2)
      .map(part => part[0]?.toUpperCase() ?? '')
      .join('') || 'TG';
  const hasVerifiedTrip = Boolean(
    booking.tripId || booking.requestedDates?.tripId,
  );
  const paymentModeLabel =
    booking.paymentMode === 'PAY_AT_HOST' ? 'PAY_AT_HOST' : 'ESCROW';
  const slotOrDateLabel = booking.requestedDates?.time
    ? `${formattedDate} · ${booking.requestedDates.time}`
    : formattedDate;
  const isPendingVendorAction =
    normalizedStatus === 'REQUESTED' || normalizedStatus === 'PENDING';

  const handleCardPress = () => {
    haptics.light();
    onPress();
  };

  const handleCancelPress = () => {
    haptics.medium();
    onCancel?.();
  };

  const handleAcceptPress = () => {
    haptics.medium();
    onAccept?.();
  };

  const handleMessagePress = () => {
    haptics.light();
    if (onMessage) {
      onMessage();
    } else {
      onPress();
    }
  };

  if (isVendorVariant) {
    return (
      <TouchableOpacity
        activeOpacity={0.92}
        onPress={handleCardPress}
        style={styles.touchable}
        testID={`vendor-booking-card-${booking.id || booking.bookingReference}`}
      >
        <View
          style={[
            styles.vendorCard,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              shadowColor: theme.colors.textPrimary,
            },
          ]}
        >
          {/* 4px Semantic Left Status Accent */}
          <View
            style={[
              styles.vendorStatusAccent,
              { backgroundColor: statusConfig.glowDot },
            ]}
          />

          <View style={styles.vendorCardInner}>
            {/* Header Row: Guest Avatar + Verified Trip + Status Pill + Service Thumbnail */}
            <View style={styles.vendorHeaderRow}>
              <View
                style={[
                  styles.vendorGuestAvatar,
                  {
                    backgroundColor: theme.colors.primaryBg,
                    borderColor: theme.colors.primaryBorder,
                  },
                ]}
              >
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{ color: theme.colors.primary, fontSize: 13 }}
                >
                  {guestInitials}
                </Typography>
              </View>

              <View style={styles.vendorHeaderMeta}>
                <View style={styles.vendorGuestNameRow}>
                  <Typography
                    variant="title"
                    weight="bold"
                    numberOfLines={1}
                    style={[
                      styles.vendorGuestName,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    {guestDisplayName}
                  </Typography>
                  {hasVerifiedTrip ? (
                    <View
                      style={[
                        styles.verifiedTripBadge,
                        { backgroundColor: theme.colors.successBg },
                      ]}
                    >
                      <AppIcon
                        name="shield"
                        size={10}
                        color={theme.colors.success}
                      />
                      <Typography
                        variant="caption"
                        weight="bold"
                        style={{ color: theme.colors.success, fontSize: 10 }}
                      >
                        Verified Trip
                      </Typography>
                    </View>
                  ) : null}
                </View>

                <Typography
                  variant="caption"
                  numberOfLines={1}
                  style={{ color: theme.colors.textSecondary, fontSize: 12 }}
                >
                  {resolvedServiceName} • #{booking.bookingReference || 'REQ'}
                </Typography>
              </View>

              <Image
                source={{ uri: coverUrl }}
                style={[
                  styles.vendorServiceThumb,
                  { backgroundColor: theme.colors.surfaceMuted },
                ]}
                resizeMode="cover"
              />
            </View>

            {/* Status Strip */}
            <View style={styles.vendorStatusRow}>
              <View
                style={[
                  styles.statusPill,
                  {
                    backgroundColor: statusConfig.bg,
                    borderColor: statusConfig.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.statusDot,
                    { backgroundColor: statusConfig.glowDot },
                  ]}
                />
                <Typography
                  variant="caption"
                  weight="bold"
                  style={[styles.statusText, { color: statusConfig.color }]}
                >
                  {statusConfig.label}
                </Typography>
              </View>

              {isPendingVendorAction && onCancel ? (
                <TouchableOpacity
                  onPress={handleCancelPress}
                  hitSlop={8}
                  style={[
                    styles.vendorQuickDeclinePill,
                    {
                      backgroundColor: theme.colors.dangerBg,
                      borderColor: theme.colors.dangerLight,
                    },
                  ]}
                >
                  <AppIcon name="x" size={11} color={theme.colors.danger} />
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={{ color: theme.colors.danger, fontSize: 11 }}
                  >
                    Decline
                  </Typography>
                </TouchableOpacity>
              ) : null}
            </View>

            {/* 2x2 Icon Spec Grid */}
            <View
              style={[
                styles.vendorSpecGrid,
                {
                  backgroundColor: theme.colors.surfaceMuted,
                  borderColor: theme.colors.borderLight,
                },
              ]}
            >
              <View style={styles.vendorSpecCell}>
                <AppIcon
                  name="calendar"
                  size={13}
                  color={theme.colors.textSecondary}
                />
                <View style={styles.vendorSpecTextCol}>
                  <Typography
                    variant="caption"
                    style={{ color: theme.colors.textTertiary, fontSize: 10 }}
                  >
                    DATE / SLOT
                  </Typography>
                  <Typography
                    variant="caption"
                    weight="bold"
                    numberOfLines={1}
                    style={{ color: theme.colors.textPrimary, fontSize: 12 }}
                  >
                    {slotOrDateLabel}
                  </Typography>
                </View>
              </View>

              <View style={styles.vendorSpecCell}>
                <AppIcon
                  name="users"
                  size={13}
                  color={theme.colors.textSecondary}
                />
                <View style={styles.vendorSpecTextCol}>
                  <Typography
                    variant="caption"
                    style={{ color: theme.colors.textTertiary, fontSize: 10 }}
                  >
                    GUESTS / SEATS
                  </Typography>
                  <Typography
                    variant="caption"
                    weight="bold"
                    numberOfLines={1}
                    style={{ color: theme.colors.textPrimary, fontSize: 12 }}
                  >
                    {guestCount} {guestCount === 1 ? 'Guest' : 'Guests'}
                  </Typography>
                </View>
              </View>

              <View style={styles.vendorSpecCell}>
                <AppIcon
                  name="shield"
                  size={13}
                  color={theme.colors.textSecondary}
                />
                <View style={styles.vendorSpecTextCol}>
                  <Typography
                    variant="caption"
                    style={{ color: theme.colors.textTertiary, fontSize: 10 }}
                  >
                    PAYMENT MODE
                  </Typography>
                  <Typography
                    variant="caption"
                    weight="bold"
                    numberOfLines={1}
                    style={{ color: theme.colors.textPrimary, fontSize: 12 }}
                  >
                    {paymentModeLabel}
                  </Typography>
                </View>
              </View>

              <View style={styles.vendorSpecCell}>
                <AppIcon name="wallet" size={13} color={theme.colors.success} />
                <View style={styles.vendorSpecTextCol}>
                  <Typography
                    variant="caption"
                    style={{ color: theme.colors.textTertiary, fontSize: 10 }}
                  >
                    NET PAYOUT
                  </Typography>
                  <Typography
                    variant="caption"
                    weight="bold"
                    numberOfLines={1}
                    style={[
                      tabularNumbersStyle,
                      { color: theme.colors.success, fontSize: 13 },
                    ]}
                  >
                    {formattedHostPayout}
                  </Typography>
                </View>
              </View>
            </View>

            {/* Optional Note */}
            {booking?.notes ||
            (booking as any)?.travelerNote ||
            (booking as any)?.requestedDates?.notes ? (
              <View
                style={[
                  styles.noteBanner,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderColor: theme.colors.borderLight,
                  },
                ]}
              >
                <AppIcon
                  name="file-text"
                  size={11}
                  color={theme.colors.textSecondary}
                />
                <Typography
                  variant="caption"
                  style={[
                    styles.noteText,
                    { color: theme.colors.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {booking?.notes ||
                    (booking as any)?.travelerNote ||
                    (booking as any)?.requestedDates?.notes}
                </Typography>
              </View>
            ) : null}

            {/* Single Row of Balanced Pill CTAs */}
            <View style={styles.vendorActionBar}>
              {isPendingVendorAction && onAccept ? (
                <TouchableOpacity
                  onPress={handleAcceptPress}
                  style={[
                    styles.vendorPillBtn,
                    {
                      backgroundColor: theme.colors.success,
                      borderColor: theme.colors.success,
                    },
                  ]}
                >
                  <AppIcon
                    name="check"
                    size={13}
                    color={theme.colors.accentOn}
                  />
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={{ color: theme.colors.accentOn, fontSize: 12 }}
                  >
                    Confirm
                  </Typography>
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                onPress={handleMessagePress}
                style={[
                  styles.vendorPillBtn,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                <AppIcon
                  name="message-square"
                  size={13}
                  color={theme.colors.textPrimary}
                />
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{ color: theme.colors.textPrimary, fontSize: 12 }}
                >
                  Message
                </Typography>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleCardPress}
                style={[
                  styles.vendorPillBtn,
                  {
                    backgroundColor: theme.colors.primaryBg,
                    borderColor: theme.colors.primaryBorder,
                  },
                ]}
              >
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{ color: theme.colors.primary, fontSize: 12 }}
                >
                  Details
                </Typography>
                <AppIcon
                  name="arrow-right"
                  size={12}
                  color={theme.colors.primary}
                />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      activeOpacity={0.92}
      onPress={handleCardPress}
      style={styles.touchable}
    >
      <Card
        variant="outlined"
        padding={0}
        style={[
          styles.card,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
          },
        ]}
      >
        {/* Top Accent Strip with Booking Ref and Status Badge */}
        <View
          style={[
            styles.topMetaBar,
            {
              backgroundColor: theme.colors.surface,
              borderBottomColor: theme.colors.borderLight,
            },
          ]}
        >
          <View style={styles.refContainer}>
            <AppIcon
              name="ticket"
              size={12}
              color={theme.colors.textSecondary}
            />
            <Typography
              variant="caption"
              weight="bold"
              style={[styles.refText, { color: theme.colors.textSecondary }]}
            >
              #{booking.bookingReference || 'RESERVATION'}
            </Typography>
          </View>

          <View
            style={[
              styles.statusPill,
              {
                backgroundColor: statusConfig.bg,
                borderColor: statusConfig.border,
              },
            ]}
          >
            <View
              style={[
                styles.statusDot,
                { backgroundColor: statusConfig.glowDot },
              ]}
            />
            <Typography
              variant="caption"
              weight="bold"
              style={[styles.statusText, { color: statusConfig.color }]}
            >
              {statusConfig.label}
            </Typography>
          </View>
        </View>

        {/* Business Branding & Header Section */}
        <View style={styles.headerSection}>
          <View style={styles.thumbnailWrapper}>
            <Image
              source={{ uri: coverUrl }}
              style={styles.thumbnail}
              resizeMode="cover"
            />
            <View style={styles.emojiBadge}>
              <Typography variant="caption" style={{ fontSize: 11 }}>
                {categoryMeta.emoji}
              </Typography>
            </View>
          </View>

          <View style={styles.headerInfo}>
            <Typography
              variant="caption"
              weight="bold"
              style={[styles.categoryTag, { color: theme.colors.accent }]}
            >
              {categoryMeta.label.toUpperCase()}
            </Typography>

            <Typography
              variant="title"
              weight="bold"
              numberOfLines={1}
              style={[styles.bizName, { color: theme.colors.textPrimary }]}
            >
              {resolvedBizName}
            </Typography>

            <View style={styles.trustRow}>
              <AppIcon name="shield" size={11} color={theme.colors.success} />
              <Typography
                variant="caption"
                style={[
                  styles.trustText,
                  { color: theme.colors.textSecondary },
                ]}
              >
                Instant Check-in Pass • Verified Partner
              </Typography>
            </View>
          </View>
        </View>

        {/* Perforation Divider */}
        <View style={styles.perforationRow}>
          <View
            style={[
              styles.perforationCutoutLeft,
              { backgroundColor: theme.colors.background },
            ]}
          />
          <View
            style={[
              styles.perforationDashedLine,
              {
                borderColor: theme.colors.borderLight,
              },
            ]}
          />
          <View
            style={[
              styles.perforationCutoutRight,
              { backgroundColor: theme.colors.background },
            ]}
          />
        </View>

        {/* Reservation Specs Matrix */}
        <View style={styles.specsContainer}>
          <View
            style={[
              styles.specsCard,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderLight,
              },
            ]}
          >
            {/* Column 1: Date */}
            <View style={styles.specColumn}>
              <View style={styles.specIconTitle}>
                <AppIcon
                  name="calendar"
                  size={12}
                  color={theme.colors.accent}
                />
                <Typography
                  variant="caption"
                  weight="bold"
                  style={[
                    styles.specLabel,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  CHECK-IN
                </Typography>
              </View>
              <Typography
                variant="body"
                weight="bold"
                style={[styles.specValue, { color: theme.colors.textPrimary }]}
                numberOfLines={1}
              >
                {formattedDate}
              </Typography>
              <Typography
                variant="caption"
                style={[styles.specSub, { color: theme.colors.textSecondary }]}
              >
                {dayOfWeek}
              </Typography>
            </View>

            <View
              style={[
                styles.specDivider,
                {
                  backgroundColor: theme.colors.borderLight,
                },
              ]}
            />

            {/* Column 2: Unit / Room */}
            <View style={[styles.specColumn, { flex: 1.3 }]}>
              <View style={styles.specIconTitle}>
                <AppIcon name="tag" size={12} color={theme.colors.accent} />
                <Typography
                  variant="caption"
                  weight="bold"
                  style={[
                    styles.specLabel,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  SERVICE / UNIT
                </Typography>
              </View>
              <Typography
                variant="body"
                weight="bold"
                style={[styles.specValue, { color: theme.colors.textPrimary }]}
                numberOfLines={1}
              >
                {resolvedServiceName}
              </Typography>
              <Typography
                variant="caption"
                style={[styles.specSub, { color: theme.colors.textSecondary }]}
              >
                Reserved Option
              </Typography>
            </View>

            <View
              style={[
                styles.specDivider,
                {
                  backgroundColor: theme.colors.borderLight,
                },
              ]}
            />

            {/* Column 3: Guests */}
            <View style={styles.specColumn}>
              <View style={styles.specIconTitle}>
                <AppIcon name="users" size={12} color={theme.colors.accent} />
                <Typography
                  variant="caption"
                  weight="bold"
                  style={[
                    styles.specLabel,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  PARTY
                </Typography>
              </View>
              <Typography
                variant="body"
                weight="bold"
                style={[styles.specValue, { color: theme.colors.textPrimary }]}
                numberOfLines={1}
              >
                {(booking as any)?.guestCount ||
                  (booking as any)?.requestedDates?.partySize ||
                  (booking as any)?.requestedDates?.quantity ||
                  1}{' '}
                {((booking as any)?.guestCount ||
                  (booking as any)?.requestedDates?.partySize ||
                  (booking as any)?.requestedDates?.quantity ||
                  1) === 1
                  ? 'Guest'
                  : 'Guests'}
              </Typography>
              <Typography
                variant="caption"
                style={[styles.specSub, { color: theme.colors.textSecondary }]}
              >
                {normalizedStatus === 'ACCEPTED' ||
                normalizedStatus === 'CONFIRMED' ||
                normalizedStatus === 'COMPLETED'
                  ? 'Confirmed'
                  : 'Requested'}
              </Typography>
            </View>
          </View>

          {/* Optional Booking Note Bubble */}
          {booking?.notes ||
          (booking as any)?.travelerNote ||
          (booking as any)?.requestedDates?.notes ? (
            <View
              style={[
                styles.noteBanner,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.borderLight,
                },
              ]}
            >
              <AppIcon
                name="file-text"
                size={11}
                color={theme.colors.textSecondary}
              />
              <Typography
                variant="caption"
                style={[styles.noteText, { color: theme.colors.textSecondary }]}
                numberOfLines={1}
              >
                Note:{' '}
                {booking?.notes ||
                  (booking as any)?.travelerNote ||
                  (booking as any)?.requestedDates?.notes}
              </Typography>
            </View>
          ) : null}

          {/* Rejection / Cancellation / Decline Reason Banner */}
          {(normalizedStatus === 'DECLINED' ||
            normalizedStatus === 'REJECTED' ||
            normalizedStatus === 'CANCELLED' ||
            normalizedStatus === 'EXPIRED') &&
          (booking.rejectionReason ||
            (booking as any).cancellationReason ||
            (booking as any).vendorNote ||
            (booking as any).reason) ? (
            <View
              style={[
                styles.rejectionNoticeBox,
                {
                  backgroundColor: theme.colors.dangerBg,
                  borderColor: theme.colors.dangerLight,
                },
              ]}
            >
              <AppIcon
                name="alert-circle"
                size={12}
                color={theme.colors.danger}
              />
              <Typography
                variant="caption"
                weight="medium"
                style={{
                  color: theme.colors.danger,
                  flex: 1,
                  fontSize: 11,
                  lineHeight: 15,
                }}
                numberOfLines={2}
              >
                Reason:{' '}
                {booking.rejectionReason ||
                  (booking as any).cancellationReason ||
                  (booking as any).vendorNote ||
                  (booking as any).reason}
              </Typography>
            </View>
          ) : null}

          {/* Completed Stay / Experience Badge */}
          {normalizedStatus === 'COMPLETED' ? (
            <View
              style={[
                styles.completedNoticeBox,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <AppIcon
                name="check-circle"
                size={12}
                color={theme.colors.accent}
              />
              <Typography
                variant="caption"
                weight="bold"
                style={{
                  color: theme.colors.accent,
                  fontSize: 11,
                }}
              >
                Stay Concluded • Itinerary Completed
              </Typography>
            </View>
          ) : null}
        </View>

        {/* Footer: Price & Action CTA */}
        <View
          style={[
            styles.footer,
            {
              borderTopColor: theme.colors.borderLight,
            },
          ]}
        >
          <View style={styles.priceContainer}>
            <Typography
              variant="caption"
              weight="bold"
              style={[styles.priceLabel, { color: theme.colors.textSecondary }]}
            >
              TOTAL RESERVATION
            </Typography>
            <View style={styles.priceValueRow}>
              <Typography
                variant="h3"
                weight="bold"
                style={[styles.priceValue, { color: theme.colors.textPrimary }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                {formattedPrice}
              </Typography>
              {normalizedStatus === 'ACCEPTED' ||
              normalizedStatus === 'CONFIRMED' ||
              normalizedStatus === 'COMPLETED' ? (
                <View
                  style={[
                    styles.guaranteedPill,
                    {
                      backgroundColor: theme.colors.successBg,
                    },
                  ]}
                >
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={{ color: theme.colors.success, fontSize: 10 }}
                  >
                    ✓ Locked
                  </Typography>
                </View>
              ) : normalizedStatus === 'REQUESTED' ||
                normalizedStatus === 'PENDING' ? (
                <View
                  style={[
                    styles.guaranteedPill,
                    {
                      backgroundColor: theme.colors.warningBg,
                    },
                  ]}
                >
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={{ color: theme.colors.warning, fontSize: 10 }}
                  >
                    Pending
                  </Typography>
                </View>
              ) : null}
            </View>
          </View>

          {/* Action CTAs */}
          <View style={styles.actionButtonsRow}>
            {isVendor &&
              (normalizedStatus === 'REQUESTED' ||
                normalizedStatus === 'PENDING') && (
                <>
                  {onCancel && (
                    <TouchableOpacity
                      onPress={handleCancelPress}
                      style={[
                        styles.vendorDeclineBtn,
                        { borderColor: theme.colors.danger },
                      ]}
                    >
                      <Typography
                        variant="caption"
                        weight="bold"
                        style={{ color: theme.colors.danger }}
                      >
                        Decline
                      </Typography>
                    </TouchableOpacity>
                  )}
                  {onAccept && (
                    <TouchableOpacity
                      onPress={handleAcceptPress}
                      style={[
                        styles.vendorAcceptBtn,
                        { backgroundColor: theme.colors.success },
                      ]}
                    >
                      <Typography
                        variant="caption"
                        weight="bold"
                        style={{ color: theme.colors.accentOn }}
                      >
                        Accept
                      </Typography>
                    </TouchableOpacity>
                  )}
                </>
              )}

            {!isVendor && (
              <>
                {(normalizedStatus === 'REQUESTED' ||
                  normalizedStatus === 'PENDING') &&
                  onCancel && (
                    <TouchableOpacity
                      onPress={handleCancelPress}
                      style={[
                        styles.cancelBtn,
                        {
                          borderColor: theme.colors.dangerLight,
                          backgroundColor: theme.colors.dangerBg,
                        },
                      ]}
                    >
                      <Typography
                        variant="caption"
                        weight="bold"
                        style={{ color: theme.colors.danger, fontSize: 11 }}
                      >
                        Cancel
                      </Typography>
                    </TouchableOpacity>
                  )}

                <View
                  style={[
                    styles.primaryCtaBtn,
                    {
                      backgroundColor:
                        normalizedStatus === 'ACCEPTED' ||
                        normalizedStatus === 'CONFIRMED'
                          ? theme.colors.success
                          : theme.colors.accent,
                    },
                  ]}
                >
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={{
                      color: theme.colors.accentOn,
                      fontSize: 12,
                      letterSpacing: 0.2,
                    }}
                  >
                    {normalizedStatus === 'ACCEPTED' ||
                    normalizedStatus === 'CONFIRMED'
                      ? 'Voucher'
                      : normalizedStatus === 'COMPLETED'
                        ? 'Receipt'
                        : 'Details'}
                  </Typography>
                  <AppIcon
                    name="arrow-right"
                    size={12}
                    color={theme.colors.accentOn}
                    style={{ marginLeft: 4 }}
                  />
                </View>
              </>
            )}
          </View>
        </View>
      </Card>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  touchable: {
    marginBottom: 16,
  },
  card: {
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.14,
        shadowRadius: 16,
      },
      android: {
        elevation: 4,
      },
      default: {},
    }),
  },
  topMetaBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  refContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  refText: {
    fontSize: 11,
    letterSpacing: 0.5,
    fontFamily: Platform.select({
      ios: 'Menlo',
      android: 'monospace',
      default: 'monospace',
    }),
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    gap: 5,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontSize: 10,
    letterSpacing: 0.5,
  },
  headerSection: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
  },
  thumbnailWrapper: {
    width: 58,
    height: 58,
    borderRadius: 14,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#141416',
  },
  thumbnail: {
    width: '100%',
    height: '100%',
  },
  emojiBadge: {
    position: 'absolute',
    bottom: 3,
    right: 3,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    borderRadius: 8,
    paddingHorizontal: 3,
    paddingVertical: 1,
  },
  headerInfo: {
    flex: 1,
    marginLeft: 14,
  },
  categoryTag: {
    fontSize: 10,
    letterSpacing: 0.8,
    marginBottom: 2,
  },
  bizName: {
    fontSize: 17,
    letterSpacing: -0.3,
  },
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 4,
  },
  trustText: {
    fontSize: 11,
  },
  perforationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 20,
    position: 'relative',
    marginVertical: 2,
  },
  perforationCutoutLeft: {
    width: 16,
    height: 16,
    borderRadius: 8,
    marginLeft: -8,
  },
  perforationDashedLine: {
    flex: 1,
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    marginHorizontal: 4,
  },
  perforationCutoutRight: {
    width: 16,
    height: 16,
    borderRadius: 8,
    marginRight: -8,
  },
  specsContainer: {
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  specsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
  },
  specColumn: {
    flex: 1,
  },
  specIconTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 3,
  },
  specLabel: {
    fontSize: 9,
    letterSpacing: 0.5,
  },
  specValue: {
    fontSize: 13,
  },
  specSub: {
    fontSize: 10,
    marginTop: 1,
  },
  specDivider: {
    width: 1,
    height: 32,
    marginHorizontal: 8,
  },
  noteBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    gap: 6,
  },
  noteText: {
    fontSize: 11,
    flex: 1,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  priceContainer: {
    flex: 1,
    marginRight: 8,
  },
  priceLabel: {
    fontSize: 9,
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  priceValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  priceValue: {
    fontSize: 18,
    letterSpacing: -0.4,
  },
  guaranteedPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  actionButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cancelBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  primaryCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  vendorDeclineBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  vendorAcceptBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  rejectionNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 6,
  },
  completedNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 6,
  },
  vendorCard: {
    flexDirection: 'row',
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.08,
        shadowRadius: 12,
      },
      android: {
        elevation: 2,
      },
      default: {},
    }),
  },
  vendorStatusAccent: {
    width: 4,
  },
  vendorCardInner: {
    flex: 1,
    padding: 16,
    gap: 12,
  },
  vendorHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  vendorGuestAvatar: {
    width: 42,
    height: 42,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vendorHeaderMeta: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  vendorGuestNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  vendorGuestName: {
    fontSize: 15,
    flexShrink: 1,
  },
  verifiedTripBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  vendorServiceThumb: {
    width: 48,
    height: 48,
    borderRadius: 12,
  },
  vendorStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  vendorQuickDeclinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  vendorSpecGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderRadius: 14,
    borderWidth: 1,
    padding: 10,
    rowGap: 10,
    columnGap: 8,
  },
  vendorSpecCell: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  vendorSpecTextCol: {
    flex: 1,
    minWidth: 0,
  },
  vendorActionBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  vendorPillBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: 9999,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
  },
});
