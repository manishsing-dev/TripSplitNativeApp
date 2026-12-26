import React, { useMemo, useState } from 'react';
import {
  View,
  StyleSheet,
  Platform,
  TouchableOpacity,
  Text,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  interpolate,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import { useTheme } from '../../../../providers/ThemeProvider';
import { Typography } from '../../../../components/ui/Typography';
import { GlassCard } from '../../../../components/ui/GlassCard';
import AppIcon from '../../../../components/common/AppIcon';
import { BookingRequest } from '../../../../types/local.types';
import { formatBookingSnapshotMoney } from '../../../../utils/bookingSnapshotMoney';
import { haptics } from '../../../../utils/haptics';
import { showToast } from '../../../../utils/toast';
import { getSessionEpoch, getSyncAccountId } from '../../../../db/sessionEpoch';

export function isFulfillmentUnlocked(status?: string): boolean {
  const s = (status || '').toUpperCase();
  return s === 'CONFIRMED' || s === 'COMPLETED';
}

interface BookingVoucherPassProps {
  booking: BookingRequest;
  isOfflineSaved?: boolean;
}

export function BookingVoucherPass({
  booking,
  isOfflineSaved = false,
}: BookingVoucherPassProps) {
  const theme = useTheme();
  const epoch = getSessionEpoch();
  const [isFlipped, setIsFlipped] = useState(false);
  const flipProgress = useSharedValue(0);
  const showOfflinePill =
    isOfflineSaved ||
    Boolean((booking as { _isOfflineCached?: boolean })._isOfflineCached);

  const toggleFlip = () => {
    haptics.medium();
    const target = flipProgress.value === 0 ? 1 : 0;
    flipProgress.value = withSpring(target, {
      damping: 18,
      stiffness: 150,
      mass: 0.8,
    });
    setIsFlipped(target === 1);
  };

  const frontAnimatedStyle = useAnimatedStyle(() => {
    const rotateY = interpolate(flipProgress.value, [0, 1], [0, 180]);
    return {
      transform: [{ perspective: 1200 }, { rotateY: `${rotateY}deg` }],
      backfaceVisibility: 'hidden',
    };
  });

  const backAnimatedStyle = useAnimatedStyle(() => {
    const rotateY = interpolate(flipProgress.value, [0, 1], [180, 360]);
    return {
      transform: [{ perspective: 1200 }, { rotateY: `${rotateY}deg` }],
      backfaceVisibility: 'hidden',
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
    };
  });

  // Extract date cleanly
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

  const { formattedDate, dayOfWeek, year } = useMemo(() => {
    if (!rawDate) {
      return {
        formattedDate: 'Confirmed Date',
        dayOfWeek: 'Check-in',
        year: '2026',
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
        const y = d.getFullYear().toString();
        return {
          formattedDate: monthDay,
          dayOfWeek: day.toUpperCase(),
          year: y,
        };
      }
    } catch {}
    return {
      formattedDate: rawDate,
      dayOfWeek: 'CHECK-IN',
      year: '',
    };
  }, [rawDate]);

  const resolvedServiceName =
    booking?.serviceName ||
    (booking as any)?.service?.serviceName ||
    (booking as any)?.service?.name ||
    'Standard Reservation';

  const formattedPrice = useMemo(
    () =>
      formatBookingSnapshotMoney(
        booking?.priceSnapshotMinor,
        booking?.currency,
      ),
    [booking?.priceSnapshotMinor, booking?.currency],
  );

  const bookingRef =
    (booking as any)?.bookingReference ||
    booking.reservation?.bookingReference ||
    'Reference unavailable';

  const normalizedStatus = (booking?.status || '').toUpperCase();
  const isCompleted = normalizedStatus === 'COMPLETED';
  const hasVerifiedVoucher = Boolean(
    booking.reservation?.id &&
    booking.reservation.bookingRequestId === booking.id &&
    ['CONFIRMED', 'COMPLETED'].includes(
      String(booking.reservation.status).toUpperCase(),
    ),
  );
  const isKeyUnlocked =
    hasVerifiedVoucher &&
    ['CONFIRMED', 'ACCEPTED', 'CHECKED_IN'].includes(normalizedStatus);
  const isPending =
    normalizedStatus === 'REQUESTED' ||
    normalizedStatus === 'PENDING' ||
    normalizedStatus === 'AWAITING_HOST_ACCEPTANCE' ||
    !normalizedStatus;
  const isInactive =
    normalizedStatus === 'CANCELLED' ||
    normalizedStatus === 'DECLINED' ||
    normalizedStatus === 'REJECTED';

  const copyCredential = async (label: string, value: string) => {
    if (
      !getSyncAccountId() ||
      epoch !== getSessionEpoch() ||
      !hasVerifiedVoucher
    )
      return;
    haptics.selection();
    await Clipboard.setStringAsync(value);
    if (epoch === getSessionEpoch()) showToast.success(`${label} Copied! 📋`);
  };

  return (
    <View style={styles.container}>
      {/* 3D Flippable Card Container */}
      <View style={styles.flipWrapper}>
        {/* FRONT SIDE: LUXURY BOARDING PASS */}
        <Animated.View style={[frontAnimatedStyle]}>
          <GlassCard
            variant="prominent"
            padding="none"
            style={[
              styles.passContainer,
              {
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.borderLight,
              },
            ]}
          >
            {/* Pass Header Label */}
            <View
              style={[
                styles.passTopBar,
                {
                  backgroundColor: theme.colors.surface,
                  borderBottomColor: theme.colors.borderLight,
                },
              ]}
            >
              <View style={styles.passHeaderLeft}>
                <AppIcon name="award" size={14} color={theme.colors.primary} />
                <Typography
                  variant="caption"
                  weight="bold"
                  style={[
                    styles.passOverline,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  OFFICIAL RESERVATION PASS
                </Typography>
                {showOfflinePill ? (
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                      paddingHorizontal: 7,
                      paddingVertical: 2,
                      borderRadius: 999,
                      borderWidth: 1,
                      backgroundColor: theme.colors.successBg,
                      borderColor: theme.colors.successBorder,
                    }}
                  >
                    <AppIcon
                      name="wifi-off"
                      size={10}
                      color={theme.colors.success}
                    />
                    <Text
                      style={{
                        color: theme.colors.success,
                        fontSize: 10,
                        fontWeight: '700',
                      }}
                    >
                      Saved Offline
                    </Text>
                  </View>
                ) : null}
              </View>

              {isCompleted ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={toggleFlip}
                  style={[
                    styles.flipBtn,
                    {
                      backgroundColor: theme.isDark
                        ? 'rgba(16, 185, 129, 0.15)'
                        : '#ECFDF5',
                      borderColor: theme.isDark
                        ? 'rgba(16, 185, 129, 0.35)'
                        : '#A7F3D0',
                      borderWidth: 1,
                    },
                  ]}
                >
                  <AppIcon name="check-circle" size={12} color="#10B981" />
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={{ color: '#10B981', marginLeft: 4, fontSize: 11 }}
                  >
                    Completed Pass ↻
                  </Typography>
                </TouchableOpacity>
              ) : isKeyUnlocked ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={toggleFlip}
                  style={[
                    styles.flipBtn,
                    {
                      backgroundColor: theme.isDark
                        ? 'rgba(16, 185, 129, 0.15)'
                        : '#ECFDF5',
                      borderColor: theme.isDark
                        ? 'rgba(16, 185, 129, 0.35)'
                        : '#A7F3D0',
                      borderWidth: 1,
                    },
                  ]}
                >
                  <AppIcon name="key" size={12} color="#10B981" />
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={{ color: '#10B981', marginLeft: 4, fontSize: 11 }}
                  >
                    Digital Key ↻
                  </Typography>
                </TouchableOpacity>
              ) : isPending ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={toggleFlip}
                  style={[
                    styles.flipBtn,
                    {
                      backgroundColor: theme.isDark
                        ? 'rgba(245, 158, 11, 0.15)'
                        : '#FEF3C7',
                      borderColor: theme.isDark
                        ? 'rgba(245, 158, 11, 0.35)'
                        : '#FDE68A',
                      borderWidth: 1,
                    },
                  ]}
                >
                  <AppIcon name="lock" size={12} color="#F59E0B" />
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={{ color: '#F59E0B', marginLeft: 4, fontSize: 11 }}
                  >
                    Key Locked ↻
                  </Typography>
                </TouchableOpacity>
              ) : (
                <View
                  style={[
                    styles.flipBtn,
                    {
                      backgroundColor: 'rgba(239, 68, 68, 0.1)',
                      borderColor: 'rgba(239, 68, 68, 0.25)',
                      borderWidth: 1,
                    },
                  ]}
                >
                  <AppIcon name="slash" size={12} color="#EF4444" />
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={{ color: '#EF4444', marginLeft: 4, fontSize: 11 }}
                  >
                    Pass Void
                  </Typography>
                </View>
              )}
            </View>

            {/* 3-Column Luxury Reservation Spec Matrix */}
            <View style={styles.specsMatrix}>
              {/* Column 1: Check-in Date */}
              <View style={styles.matrixColumn}>
                <View style={styles.columnIconTitle}>
                  <AppIcon
                    name="calendar"
                    size={13}
                    color={theme.colors.primary}
                  />
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={[
                      styles.columnLabel,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    CHECK-IN
                  </Typography>
                </View>
                <Typography
                  variant="title"
                  weight="extrabold"
                  style={[
                    styles.columnMainVal,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  {formattedDate}
                </Typography>
                <Typography
                  variant="caption"
                  weight="medium"
                  style={[
                    styles.columnSubVal,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {dayOfWeek} {year}
                </Typography>
              </View>

              <View
                style={[
                  styles.matrixDivider,
                  { backgroundColor: theme.colors.borderLight },
                ]}
              />

              {/* Column 2: Suite / Reserved Option */}
              <View style={[styles.matrixColumn, { flex: 1.25 }]}>
                <View style={styles.columnIconTitle}>
                  <AppIcon name="tag" size={13} color={theme.colors.primary} />
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={[
                      styles.columnLabel,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    SUITE / OPTION
                  </Typography>
                </View>
                <Typography
                  variant="title"
                  weight="extrabold"
                  numberOfLines={1}
                  style={[
                    styles.columnMainVal,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  {resolvedServiceName}
                </Typography>
                <Typography
                  variant="caption"
                  weight="medium"
                  style={[
                    styles.columnSubVal,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  Dedicated Unit
                </Typography>
              </View>

              <View
                style={[
                  styles.matrixDivider,
                  { backgroundColor: theme.colors.borderLight },
                ]}
              />

              {/* Column 3: Party Size */}
              <View style={styles.matrixColumn}>
                <View style={styles.columnIconTitle}>
                  <AppIcon
                    name="users"
                    size={13}
                    color={theme.colors.primary}
                  />
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={[
                      styles.columnLabel,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    PARTY
                  </Typography>
                </View>
                <Typography
                  variant="title"
                  weight="extrabold"
                  style={[
                    styles.columnMainVal,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  {booking?.guestCount || 1}
                </Typography>
                <Typography
                  variant="caption"
                  weight="medium"
                  style={[
                    styles.columnSubVal,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {(booking?.guestCount || 1) === 1 ? 'Guest' : 'Guests'}
                </Typography>
              </View>
            </View>

            {/* Perforation Cutouts / Boarding Pass Separator */}
            <View style={styles.perforationRow}>
              <View
                style={[
                  styles.cutoutLeft,
                  { backgroundColor: theme.colors.background },
                ]}
              />
              <View
                style={[
                  styles.dashedLine,
                  { borderColor: theme.colors.borderLight },
                ]}
              />
              <View
                style={[
                  styles.cutoutRight,
                  { backgroundColor: theme.colors.background },
                ]}
              />
            </View>

            {/* Traveler Notes (if available) */}
            {booking?.notes ? (
              <View style={styles.notesSection}>
                <View
                  style={[
                    styles.notesBubble,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.borderLight,
                    },
                  ]}
                >
                  <AppIcon
                    name="file-text"
                    size={13}
                    color={theme.colors.textSecondary}
                  />
                  <View style={{ flex: 1 }}>
                    <Typography
                      variant="caption"
                      weight="bold"
                      style={{
                        color: theme.colors.textPrimary,
                        marginBottom: 2,
                      }}
                    >
                      Special Guest Requests:
                    </Typography>
                    <Typography
                      variant="caption"
                      style={{
                        color: theme.colors.textSecondary,
                        lineHeight: 16,
                      }}
                    >
                      {booking.notes}
                    </Typography>
                  </View>
                </View>
              </View>
            ) : null}

            {/* Rejection / Decline Reason Banner */}
            {(normalizedStatus === 'DECLINED' ||
              normalizedStatus === 'REJECTED') && (
              <View style={styles.noticeSection}>
                <View
                  style={[
                    styles.declineReasonBox,
                    {
                      backgroundColor: theme.colors.dangerBg,
                      borderColor: theme.colors.dangerLight,
                    },
                  ]}
                >
                  <View style={styles.noticeHeaderRow}>
                    <AppIcon
                      name="alert-circle"
                      size={15}
                      color={theme.colors.danger}
                    />
                    <Typography
                      variant="caption"
                      weight="bold"
                      style={{ color: theme.colors.danger, fontSize: 12 }}
                    >
                      Host Reservation Notice
                    </Typography>
                  </View>
                  <Typography
                    variant="body"
                    weight="medium"
                    style={{
                      color: theme.colors.danger,
                      marginTop: 4,
                      fontSize: 12,
                      lineHeight: 17,
                    }}
                  >
                    "
                    {booking.rejectionReason ||
                      (booking as any).reason ||
                      'The host was unable to accommodate this reservation request for the requested dates.'}
                    "
                  </Typography>
                  <Typography
                    variant="caption"
                    style={{
                      color: theme.colors.textSecondary,
                      marginTop: 6,
                      fontSize: 11,
                    }}
                  >
                    No charges were debited. You can browse other available
                    stays nearby.
                  </Typography>
                </View>
              </View>
            )}

            {/* Cancellation Notice Banner */}
            {normalizedStatus === 'CANCELLED' && (
              <View style={styles.noticeSection}>
                <View
                  style={[
                    styles.declineReasonBox,
                    {
                      backgroundColor: theme.colors.dangerBg,
                      borderColor: theme.colors.dangerLight,
                    },
                  ]}
                >
                  <View style={styles.noticeHeaderRow}>
                    <AppIcon
                      name="x-circle"
                      size={15}
                      color={theme.colors.danger}
                    />
                    <Typography
                      variant="caption"
                      weight="bold"
                      style={{ color: theme.colors.danger, fontSize: 12 }}
                    >
                      Reservation Cancelled
                    </Typography>
                  </View>
                  <Typography
                    variant="body"
                    weight="medium"
                    style={{
                      color: theme.colors.danger,
                      marginTop: 4,
                      fontSize: 12,
                      lineHeight: 17,
                    }}
                  >
                    "
                    {booking.rejectionReason ||
                      (booking as any).reason ||
                      (booking as any).cancellationReason ||
                      'This reservation was cancelled. The rate hold and guest voucher have been released.'}
                    "
                  </Typography>
                  <Typography
                    variant="caption"
                    style={{
                      color: theme.colors.textSecondary,
                      marginTop: 6,
                      fontSize: 11,
                    }}
                  >
                    The check-in voucher is void. You can browse other available
                    stays or rebook anytime.
                  </Typography>
                </View>
              </View>
            )}

            {/* Completed Stay / Experience Badge */}
            {normalizedStatus === 'COMPLETED' && (
              <View style={styles.noticeSection}>
                <View
                  style={[
                    styles.completedPassBox,
                    {
                      backgroundColor: theme.colors.primaryBg,
                      borderColor: theme.colors.borderLight,
                    },
                  ]}
                >
                  <View style={styles.noticeHeaderRow}>
                    <AppIcon
                      name="award"
                      size={15}
                      color={theme.colors.primary}
                    />
                    <Typography
                      variant="caption"
                      weight="bold"
                      style={{ color: theme.colors.primary, fontSize: 12 }}
                    >
                      Stay & Itinerary Concluded
                    </Typography>
                  </View>
                  <Typography
                    variant="caption"
                    style={{
                      color: theme.colors.textSecondary,
                      marginTop: 4,
                      fontSize: 11,
                      lineHeight: 16,
                    }}
                  >
                    This verified booking has been fulfilled. You can split this
                    expense with your trip group or view past voucher
                    credentials.
                  </Typography>
                </View>
              </View>
            )}

            {/* Pass Footer: Price Breakdown & Locked Rate Guarantee */}
            <View
              style={[
                styles.passFooter,
                {
                  backgroundColor: theme.colors.surface,
                  borderTopColor: theme.colors.borderLight,
                },
              ]}
            >
              <View>
                <Typography
                  variant="caption"
                  weight="bold"
                  style={[
                    styles.priceOverline,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  TOTAL RESERVATION RATE
                </Typography>
                <Typography
                  variant="h2"
                  weight="extrabold"
                  style={{
                    color: theme.colors.textPrimary,
                    letterSpacing: -0.5,
                  }}
                >
                  {formattedPrice}
                </Typography>
              </View>

              <View
                style={[
                  styles.guaranteedBadge,
                  {
                    backgroundColor: theme.colors.successBg,
                    borderColor:
                      theme.colors.successBorder || theme.colors.successLight,
                  },
                ]}
              >
                <AppIcon
                  name="check-circle"
                  size={13}
                  color={theme.colors.success}
                />
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{ color: theme.colors.success, fontSize: 11 }}
                >
                  Locked Rate Guaranteed
                </Typography>
              </View>
            </View>
          </GlassCard>
        </Animated.View>

        {/* BACK SIDE: 3D DIGITAL KEYCARD & OFFLINE VAULT PASS */}
        <Animated.View style={[backAnimatedStyle]}>
          <GlassCard
            variant="prominent"
            padding="none"
            style={[
              styles.passContainer,
              {
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.borderLight,
                height: '100%',
              },
            ]}
          >
            <LinearGradient
              colors={['#0F172A', '#1E293B']}
              style={{ flex: 1, padding: 18 }}
            >
              {/* Top Header & Flip Back */}
              <View style={styles.backTopBar}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={{ fontSize: 18, marginRight: 6 }}>
                    {isCompleted
                      ? '✓'
                      : isKeyUnlocked
                        ? '🔑'
                        : isInactive
                          ? '✕'
                          : '🔒'}
                  </Text>
                  <View>
                    <Typography
                      variant="body"
                      weight="bold"
                      style={{ color: '#FFFFFF', fontSize: 15 }}
                    >
                      {isCompleted
                        ? 'Completed Stay & Credentials'
                        : isKeyUnlocked
                          ? 'Digital Room Key & Vault'
                          : isInactive
                            ? 'Inactive Room Vault'
                            : 'Encrypted Room Vault'}
                    </Typography>
                    <Typography
                      variant="caption"
                      weight="bold"
                      style={{
                        color: isCompleted
                          ? '#10B981'
                          : isKeyUnlocked
                            ? '#10B981'
                            : isInactive
                              ? '#EF4444'
                              : '#F59E0B',
                        fontSize: 10,
                        letterSpacing: 0.5,
                      }}
                    >
                      {isCompleted
                        ? '• COMPLETED & ARCHIVED'
                        : isKeyUnlocked
                          ? '• ACTIVE & VERIFIED'
                          : isInactive
                            ? '• VOID & INACTIVE'
                            : '• AWAITING HOST ACCEPTANCE'}
                    </Typography>
                  </View>
                </View>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={toggleFlip}
                  style={styles.flipBackPill}
                >
                  <AppIcon name="rotate-ccw" size={12} color="#38BDF8" />
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={{ color: '#38BDF8', marginLeft: 4 }}
                  >
                    Pass ↺
                  </Typography>
                </TouchableOpacity>
              </View>

              {/* Conditional Content: Unlocked vs Locked Vault */}
              {isKeyUnlocked || (isCompleted && hasVerifiedVoucher) ? (
                (() => {
                  const fp = booking.fulfillmentPayload;
                  if (fp?.mode === 'OTP_START_END') {
                    return (
                      <>
                        <View style={styles.vaultKeyBox}>
                          <Typography
                            variant="caption"
                            weight="bold"
                            style={{ color: '#94A3B8' }}
                          >
                            4-DIGIT RIDE START OTP
                          </Typography>
                          <View style={styles.vaultCodeRow}>
                            <Typography
                              variant="h2"
                              weight="bold"
                              style={{ color: '#34D399', letterSpacing: 6 }}
                            >
                              {fp.rideStartOtp || '—'}
                            </Typography>
                            {fp.rideStartOtp ? (
                              <TouchableOpacity
                                activeOpacity={0.8}
                                onPress={() =>
                                  copyCredential(
                                    'Ride Start OTP',
                                    fp.rideStartOtp!,
                                  )
                                }
                                style={styles.copySmallBtn}
                              >
                                <AppIcon name="copy" size={13} color="#fff" />
                                <Typography
                                  variant="caption"
                                  weight="bold"
                                  style={{ color: '#fff', marginLeft: 4 }}
                                >
                                  Copy
                                </Typography>
                              </TouchableOpacity>
                            ) : null}
                          </View>
                        </View>

                        <View style={styles.wifiBox}>
                          <Typography
                            variant="caption"
                            style={{ color: '#94A3B8' }}
                          >
                            DISPATCHED VEHICLE & DRIVER
                          </Typography>
                          <Typography
                            variant="body"
                            weight="bold"
                            style={{ color: '#fff', marginTop: 2 }}
                          >
                            {[fp.vehicleModel, fp.vehiclePlate]
                              .filter(Boolean)
                              .join(' · ') || 'Driver Assigned'}
                          </Typography>
                          {fp.driverName ? (
                            <Typography
                              variant="caption"
                              style={{ color: '#CBD5E1', marginTop: 2 }}
                            >
                              Driver: {fp.driverName}
                              {fp.driverPhone ? ` (${fp.driverPhone})` : ''}
                            </Typography>
                          ) : null}
                        </View>
                      </>
                    );
                  }

                  if (fp?.mode === 'QR_CHECKIN') {
                    return (
                      <>
                        <View style={styles.vaultKeyBox}>
                          <Typography
                            variant="caption"
                            weight="bold"
                            style={{ color: '#94A3B8' }}
                          >
                            QR CHECK-IN REFERENCE
                          </Typography>
                          <View style={styles.vaultCodeRow}>
                            <Typography
                              variant="h2"
                              weight="bold"
                              style={{ color: '#38BDF8', letterSpacing: 2 }}
                            >
                              {fp.qrReference || booking.bookingReference}
                            </Typography>
                            <TouchableOpacity
                              activeOpacity={0.8}
                              onPress={() =>
                                copyCredential(
                                  'QR Reference',
                                  fp.qrReference || booking.bookingReference,
                                )
                              }
                              style={styles.copySmallBtn}
                            >
                              <AppIcon name="copy" size={13} color="#fff" />
                              <Typography
                                variant="caption"
                                weight="bold"
                                style={{ color: '#fff', marginLeft: 4 }}
                              >
                                Copy
                              </Typography>
                            </TouchableOpacity>
                          </View>
                        </View>

                        <View style={styles.wifiBox}>
                          <Typography
                            variant="caption"
                            style={{ color: '#94A3B8' }}
                          >
                            MEETING POINT & CHECK-IN WINDOW
                          </Typography>
                          <Typography
                            variant="body"
                            weight="bold"
                            style={{ color: '#fff', marginTop: 2 }}
                          >
                            {fp.meetingPoint || booking.businessName}
                          </Typography>
                          {fp.checkInWindow ? (
                            <Typography
                              variant="caption"
                              style={{ color: '#CBD5E1', marginTop: 2 }}
                            >
                              Window: {fp.checkInWindow}
                            </Typography>
                          ) : null}
                        </View>
                      </>
                    );
                  }

                  if (fp?.mode === 'DELIVERY_PROOF') {
                    return (
                      <View style={styles.vaultKeyBox}>
                        <Typography
                          variant="caption"
                          weight="bold"
                          style={{ color: '#94A3B8' }}
                        >
                          HANDOFF REFERENCE
                        </Typography>
                        <Typography
                          variant="h2"
                          weight="bold"
                          style={{ color: '#34D399', marginTop: 4 }}
                        >
                          {fp.reference || booking.bookingReference}
                        </Typography>
                        {fp.instructions ? (
                          <Typography
                            variant="caption"
                            style={{ color: '#CBD5E1', marginTop: 4 }}
                          >
                            {fp.instructions}
                          </Typography>
                        ) : null}
                      </View>
                    );
                  }

                  const doorPin = fp?.vaultPin;
                  const wifiSsid = fp?.wifiSsid;
                  const wifiPassword = fp?.wifiPassword;
                  return (
                    <>
                      {/* Smart Lock Door Code */}
                      <View style={styles.vaultKeyBox}>
                        <Typography
                          variant="caption"
                          weight="bold"
                          style={{ color: '#94A3B8' }}
                        >
                          KEYLESS SMART LOCK ACCESS PIN
                        </Typography>
                        <View style={styles.vaultCodeRow}>
                          <Typography
                            variant="h2"
                            weight="bold"
                            style={{ color: '#34D399', letterSpacing: 4 }}
                          >
                            {doorPin ? `#${doorPin}` : booking.bookingReference}
                          </Typography>
                          {doorPin ? (
                            <TouchableOpacity
                              activeOpacity={0.8}
                              onPress={() =>
                                copyCredential('Door PIN', doorPin)
                              }
                              style={styles.copySmallBtn}
                            >
                              <AppIcon name="copy" size={13} color="#fff" />
                              <Typography
                                variant="caption"
                                weight="bold"
                                style={{ color: '#fff', marginLeft: 4 }}
                              >
                                Copy
                              </Typography>
                            </TouchableOpacity>
                          ) : null}
                        </View>
                        {fp?.exactAddress ? (
                          <Typography
                            variant="caption"
                            style={{ color: '#CBD5E1', marginTop: 4 }}
                          >
                            {fp.exactAddress}
                          </Typography>
                        ) : null}
                      </View>

                      {/* High Speed Wi-Fi Credentials */}
                      <View style={styles.wifiBox}>
                        <View
                          style={{
                            flexDirection: 'row',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                          }}
                        >
                          <View style={{ flex: 1 }}>
                            <Typography
                              variant="caption"
                              style={{ color: '#94A3B8' }}
                            >
                              GUEST WI-FI NETWORK
                            </Typography>
                            <Typography
                              variant="body"
                              weight="bold"
                              style={{ color: '#fff' }}
                            >
                              {wifiSsid ||
                                `${booking.businessCategory || 'Host'}_Guest_WiFi`}
                            </Typography>
                            {fp?.checkInInstructions ? (
                              <Typography
                                variant="caption"
                                style={{ color: '#CBD5E1', marginTop: 3 }}
                              >
                                {fp.checkInInstructions}
                              </Typography>
                            ) : null}
                          </View>
                          {wifiPassword ? (
                            <TouchableOpacity
                              activeOpacity={0.8}
                              onPress={() =>
                                copyCredential('Wi-Fi Password', wifiPassword)
                              }
                              style={styles.copySmallBtn}
                            >
                              <AppIcon name="wifi" size={13} color="#38BDF8" />
                              <Typography
                                variant="caption"
                                weight="bold"
                                style={{ color: '#38BDF8', marginLeft: 4 }}
                              >
                                Copy Key
                              </Typography>
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      </View>
                    </>
                  );
                })()
              ) : (
                /* LOCKED LUXURY VAULT FOR PENDING RESERVATIONS */
                <View style={styles.lockedVaultContainer}>
                  {/* Encrypted PIN Card */}
                  <View style={styles.lockedBox}>
                    <View style={styles.lockedBoxHeader}>
                      <AppIcon name="lock" size={13} color="#F59E0B" />
                      <Typography
                        variant="caption"
                        weight="bold"
                        style={{ color: '#FCD34D', fontSize: 11 }}
                      >
                        KEYLESS SMART LOCK ACCESS PIN
                      </Typography>
                    </View>
                    <View style={styles.vaultCodeRow}>
                      <Typography
                        variant="h2"
                        weight="bold"
                        style={{
                          color: 'rgba(255,255,255,0.4)',
                          letterSpacing: 6,
                        }}
                      >
                        • • • •
                      </Typography>
                      <View style={styles.lockedBadge}>
                        <AppIcon name="shield" size={11} color="#F59E0B" />
                        <Typography
                          variant="caption"
                          weight="bold"
                          style={{
                            color: '#F59E0B',
                            fontSize: 10,
                            marginLeft: 4,
                          }}
                        >
                          Protected
                        </Typography>
                      </View>
                    </View>
                    <Typography
                      variant="caption"
                      style={{ color: '#94A3B8', marginTop: 4, fontSize: 11 }}
                    >
                      Door PIN code generates upon host reservation
                      confirmation.
                    </Typography>
                  </View>

                  {/* Encrypted Wi-Fi Box */}
                  <View style={styles.lockedBox}>
                    <View style={styles.lockedBoxHeader}>
                      <AppIcon name="wifi" size={13} color="#38BDF8" />
                      <Typography
                        variant="caption"
                        weight="bold"
                        style={{ color: '#7DD3FC', fontSize: 11 }}
                      >
                        HIGH-SPEED GUEST WI-FI ACCESS
                      </Typography>
                    </View>
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginTop: 4,
                      }}
                    >
                      <Typography
                        variant="body"
                        weight="medium"
                        style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13 }}
                      >
                        Encrypted Wi-Fi Credential
                      </Typography>
                      <Typography
                        variant="caption"
                        weight="bold"
                        style={{ color: '#64748B', letterSpacing: 3 }}
                      >
                        ••••••••
                      </Typography>
                    </View>
                  </View>

                  {/* Verification Timeline Steps */}
                  <View style={styles.timelineCard}>
                    <View style={styles.timelineStep}>
                      <View
                        style={[
                          styles.timelineDot,
                          { backgroundColor: '#10B981' },
                        ]}
                      >
                        <AppIcon name="check" size={10} color="#FFFFFF" />
                      </View>
                      <Typography
                        variant="caption"
                        weight="bold"
                        style={{
                          color: '#E2E8F0',
                          marginLeft: 8,
                          fontSize: 11,
                        }}
                      >
                        1. Reservation Request Sent
                      </Typography>
                    </View>
                    <View style={styles.timelineLine} />
                    <View style={styles.timelineStep}>
                      <View
                        style={[
                          styles.timelineDot,
                          { backgroundColor: '#F59E0B' },
                        ]}
                      >
                        <AppIcon name="clock" size={10} color="#FFFFFF" />
                      </View>
                      <Typography
                        variant="caption"
                        weight="bold"
                        style={{
                          color: '#FCD34D',
                          marginLeft: 8,
                          fontSize: 11,
                        }}
                      >
                        2. Awaiting Host Review & Acceptance
                      </Typography>
                    </View>
                    <View style={styles.timelineLine} />
                    <View style={styles.timelineStep}>
                      <View
                        style={[
                          styles.timelineDot,
                          { backgroundColor: 'rgba(255,255,255,0.2)' },
                        ]}
                      >
                        <AppIcon name="key" size={10} color="#94A3B8" />
                      </View>
                      <Typography
                        variant="caption"
                        weight="medium"
                        style={{
                          color: '#94A3B8',
                          marginLeft: 8,
                          fontSize: 11,
                        }}
                      >
                        3. Digital Key PIN & Wi-Fi Decrypts
                      </Typography>
                    </View>
                  </View>
                </View>
              )}

              {/* Offline Check-in Stamp Badge */}
              <View style={styles.passportSealRow}>
                <View style={styles.waxSeal}>
                  <Text style={{ fontSize: 24 }}>🛡️</Text>
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={{ color: '#FCD34D' }}
                  >
                    100% OFFLINE VAULT SECURED
                  </Typography>
                  <Typography
                    variant="caption"
                    style={{ color: '#94A3B8', fontSize: 11 }}
                  >
                    Ref: {bookingRef} · Stored securely on your device
                  </Typography>
                </View>
              </View>
            </LinearGradient>
          </GlassCard>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    marginBottom: 16,
  },
  flipWrapper: {
    position: 'relative',
    width: '100%',
  },
  passContainer: {
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.16,
        shadowRadius: 20,
      },
      android: {
        elevation: 6,
      },
      default: {},
    }),
  },
  passTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  passHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  passOverline: {
    fontSize: 11,
    letterSpacing: 0.8,
  },
  flipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
  },
  specsMatrix: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 18,
  },
  matrixColumn: {
    flex: 1,
  },
  columnIconTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 4,
  },
  columnLabel: {
    fontSize: 10,
    letterSpacing: 0.6,
  },
  columnMainVal: {
    fontSize: 16,
    letterSpacing: -0.2,
  },
  columnSubVal: {
    fontSize: 11,
    marginTop: 2,
  },
  matrixDivider: {
    width: 1,
    height: 42,
    marginHorizontal: 10,
  },
  perforationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 20,
    position: 'relative',
  },
  cutoutLeft: {
    width: 20,
    height: 20,
    borderRadius: 10,
    marginLeft: -10,
  },
  dashedLine: {
    flex: 1,
    borderBottomWidth: 1.5,
    borderStyle: 'dashed',
    marginHorizontal: 6,
  },
  cutoutRight: {
    width: 20,
    height: 20,
    borderRadius: 10,
    marginRight: -10,
  },
  notesSection: {
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  noticeSection: {
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  declineReasonBox: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  completedPassBox: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  noticeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  notesBubble: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  passFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderTopWidth: 1,
  },
  priceOverline: {
    fontSize: 10,
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  guaranteedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  backTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  flipBackPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
    backgroundColor: 'rgba(56, 189, 248, 0.15)',
  },
  vaultKeyBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  vaultCodeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  copySmallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  wifiBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  passportSealRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(252, 211, 77, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(252, 211, 77, 0.25)',
  },
  waxSeal: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(252, 211, 77, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockedVaultContainer: {
    gap: 10,
    marginVertical: 4,
  },
  lockedBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.25)',
  },
  lockedBoxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  lockedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
  },
  timelineCard: {
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  timelineStep: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  timelineDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineLine: {
    width: 2,
    height: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    marginLeft: 8,
    marginVertical: 2,
  },
});
