import React, { useMemo, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { motion, tabularNumbersStyle } from '@tripsplit/design-system';
import { useTheme } from '../../providers/ThemeProvider';
import { Typography } from '../ui/Typography';
import AppIcon from '../common/AppIcon';
import { UniversalServiceCard } from '../local/UniversalServiceCard';
import {
  BookingRequest,
  VendorPayoutsResponse,
  VendorWalletSummary,
} from '../../types/local.types';
import { resolveMediaUri } from '../../utils/formatters';
import {
  formatRecordedMinor,
  vendorRecordedWallet,
} from '../../utils/vendorPayoutReview';
import { haptics } from '../../utils/haptics';

export interface VendorHomeCockpitProps {
  vendorProfile?: any;
  organization?: any;
  businesses: any[];
  dashboardStats?: any;
  walletSummary?: VendorWalletSummary | null;
  payoutsData?: VendorPayoutsResponse | null;
  pendingBookings?: BookingRequest[];
  onAcceptBooking?: (booking: BookingRequest) => void;
  onDeclineBooking?: (booking: BookingRequest) => void;
  onInspectBooking?: (booking: BookingRequest) => void;
  onAddBusiness?: () => void;
  onOpenServices?: (businessId?: string) => void;
  onOpenAvailability?: (businessId?: string) => void;
  onOpenKyc?: (businessId?: string) => void;
  onOpenPayouts?: () => void;
  onOpenBookings?: () => void;
}

const SPRING_PRESS = {
  damping: 20,
  stiffness: 360,
  mass: 0.85,
};

interface QuickActionItem {
  key: string;
  label: string;
  icon: string;
  onPress: () => void;
}

function QuickActionRailTile({
  item,
  accentColor,
}: {
  item: QuickActionItem;
  accentColor: string;
}) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View style={animatedStyle}>
      <Pressable
        onPress={() => {
          haptics.light();
          item.onPress();
        }}
        onPressIn={() => {
          if (!reducedMotion) {
            scale.value = withSpring(motion.pressScale, SPRING_PRESS);
          }
        }}
        onPressOut={() => {
          if (!reducedMotion) {
            scale.value = withSpring(1, SPRING_PRESS);
          }
        }}
        accessibilityRole="button"
        accessibilityLabel={item.label}
        testID={`vendor-cockpit-action-${item.key}`}
        style={[
          styles.quickTile,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
          },
        ]}
      >
        <View
          style={[
            styles.quickTileIconWrap,
            { backgroundColor: theme.colors.primaryBg },
          ]}
        >
          <AppIcon name={item.icon as any} size={18} color={accentColor} />
        </View>
        <Text
          style={[styles.quickTileLabel, { color: theme.colors.textPrimary }]}
          numberOfLines={2}
        >
          {item.label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

export function VendorHomeCockpit({
  vendorProfile,
  organization,
  businesses,
  dashboardStats,
  payoutsData,
  pendingBookings = [],
  onAcceptBooking,
  onDeclineBooking,
  onInspectBooking,
  onAddBusiness,
  onOpenServices,
  onOpenAvailability,
  onOpenKyc,
  onOpenPayouts,
  onOpenBookings,
}: VendorHomeCockpitProps) {
  const theme = useTheme();
  const [previewVisible, setPreviewVisible] = useState(false);

  const activeBiz = businesses[0] || null;
  const activeBizId = activeBiz?.id || activeBiz?._id;

  const rawKycState = String(
    activeBiz?.kycState ||
      activeBiz?.kycStatus ||
      vendorProfile?.kycStatus ||
      (activeBiz?.isVerified ? 'APPROVED_LIVE' : 'PENDING'),
  ).toUpperCase();

  const kycBadge = useMemo(() => {
    if (
      rawKycState.includes('APPROVED') ||
      rawKycState === 'VERIFIED' ||
      rawKycState === 'LIVE'
    ) {
      return {
        label: rawKycState,
        bg: theme.colors.successBg,
        color: theme.colors.success,
        icon: 'check-circle',
      };
    }
    if (
      rawKycState.includes('REJECTED') ||
      rawKycState.includes('EXPIRED') ||
      rawKycState.includes('SUSPENDED')
    ) {
      return {
        label: rawKycState,
        bg: theme.colors.dangerBg,
        color: theme.colors.danger,
        icon: 'alert-circle',
      };
    }
    return {
      label: rawKycState,
      bg: theme.colors.warningBg,
      color: theme.colors.warning,
      icon: 'clock',
    };
  }, [rawKycState, theme]);

  const coverUri = resolveMediaUri(
    activeBiz?.media?.[0]?.url ||
      activeBiz?.coverUrl ||
      organization?.logoUrl ||
      null,
  );

  const orgTitle =
    organization?.displayName ||
    organization?.legalName ||
    vendorProfile?.businessName ||
    activeBiz?.businessName ||
    activeBiz?.name ||
    'Your Hospitality Hub';

  const availablePayoutText = vendorRecordedWallet(
    payoutsData,
    'walletBalanceMinor',
  );
  const escrowHeldText = vendorRecordedWallet(
    payoutsData,
    'pendingEscrowMinor',
  );

  const activeBookingsCount =
    dashboardStats?.activeBookingsCount ??
    dashboardStats?.confirmedBookingsCount ??
    dashboardStats?.pendingBookingsCount ??
    pendingBookings.length ??
    0;

  const avgRatingRaw = Number(
    activeBiz?.rating ?? dashboardStats?.averageRating ?? 0,
  );
  const viewsCount = Number(
    dashboardStats?.totalViews ?? dashboardStats?.viewsCount ?? 0,
  );
  const ratingText = avgRatingRaw > 0 ? `${avgRatingRaw.toFixed(1)} ★` : 'New';

  const previewService = activeBiz?.services?.[0] || undefined;

  const quickActions = useMemo<QuickActionItem[]>(
    () => [
      {
        key: 'add-service',
        label: '+ Add Service',
        icon: 'plus-circle',
        onPress: () =>
          onOpenServices ? onOpenServices(activeBizId) : onAddBusiness?.(),
      },
      {
        key: 'availability',
        label: 'Availability & Slots',
        icon: 'calendar',
        onPress: () => onOpenAvailability?.(activeBizId),
      },
      {
        key: 'kyc',
        label: 'KYC & Legal',
        icon: 'shield',
        onPress: () => onOpenKyc?.(activeBizId),
      },
      {
        key: 'payouts',
        label: 'Payouts & GST',
        icon: 'wallet',
        onPress: () => onOpenPayouts?.(),
      },
    ],
    [
      activeBizId,
      onAddBusiness,
      onOpenAvailability,
      onOpenKyc,
      onOpenPayouts,
      onOpenServices,
    ],
  );

  const visiblePending = pendingBookings.slice(0, 3);

  return (
    <View style={styles.root} testID="vendor-home-cockpit">
      {/* 1. Hero Organization & Business Header Card */}
      <View
        style={[
          styles.heroCard,
          {
            backgroundColor: theme.colors.surfaceElevated,
            borderColor: theme.colors.border,
          },
        ]}
      >
        <View
          style={[
            styles.heroMediaFrame,
            { backgroundColor: theme.colors.surfaceMuted },
          ]}
        >
          {coverUri ? (
            <Image
              source={{ uri: coverUri }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.heroMediaFallback}>
              <AppIcon
                name="store"
                size={36}
                color={theme.colors.textTertiary}
              />
            </View>
          )}
          <LinearGradient
            colors={['rgba(0,0,0,0.08)', 'rgba(0,0,0,0.72)']}
            style={StyleSheet.absoluteFill}
          />

          <View style={styles.heroOverlayTop}>
            <View
              style={[
                styles.orgTrustPill,
                { backgroundColor: 'rgba(0,0,0,0.58)' },
              ]}
            >
              <AppIcon
                name="award"
                size={12}
                color={theme.colors.businessAccent}
              />
              <Text
                style={[styles.orgTrustText, { color: theme.colors.white }]}
              >
                {organization?.slug
                  ? `@${organization.slug}`
                  : 'Verified Partner Org'}
              </Text>
            </View>

            <View
              style={[styles.kycPill, { backgroundColor: kycBadge.bg }]}
              testID="vendor-cockpit-kyc-pill"
            >
              <AppIcon
                name={kycBadge.icon as any}
                size={11}
                color={kycBadge.color}
              />
              <Text style={[styles.kycPillText, { color: kycBadge.color }]}>
                {kycBadge.label}
              </Text>
            </View>
          </View>

          <View style={styles.heroOverlayBottom}>
            <Text
              style={[styles.heroTitle, { color: theme.colors.white }]}
              numberOfLines={1}
            >
              {orgTitle}
            </Text>
            <Text
              style={[styles.heroSubtitle, { color: 'rgba(255,255,255,0.85)' }]}
              numberOfLines={1}
            >
              {activeBiz
                ? `${activeBiz.businessName || activeBiz.name}${activeBiz.city ? ` · ${activeBiz.city}` : ''}`
                : 'Launch your first storefront listing'}
            </Text>
          </View>
        </View>

        <View style={styles.heroFooter}>
          <View style={styles.heroCountWrap}>
            <Typography
              variant="caption"
              style={{ color: theme.colors.textSecondary }}
            >
              {businesses.length}{' '}
              {businesses.length === 1
                ? 'Active Storefront'
                : 'Active Storefronts'}
            </Typography>
          </View>

          <TouchableOpacity
            activeOpacity={0.86}
            onPress={() => {
              haptics.light();
              setPreviewVisible(true);
            }}
            testID="vendor-cockpit-preview-btn"
            style={[
              styles.previewListingBtn,
              {
                backgroundColor: theme.colors.primaryBg,
                borderColor: theme.colors.primaryBorder,
              },
            ]}
          >
            <AppIcon name="eye" size={14} color={theme.colors.primary} />
            <Text
              style={[
                styles.previewListingText,
                { color: theme.colors.primary },
              ]}
            >
              Preview Live Listing
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* 2. 2x2 Bento KPI Grid */}
      <View style={styles.bentoGrid} testID="vendor-cockpit-bento-grid">
        <View
          style={[
            styles.bentoTile,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <View style={styles.bentoTileTop}>
            <Text
              style={[styles.bentoLabel, { color: theme.colors.textSecondary }]}
            >
              Recorded Wallet
            </Text>
            <View
              style={[
                styles.bentoIconDot,
                { backgroundColor: theme.colors.successBg },
              ]}
            >
              <AppIcon name="wallet" size={13} color={theme.colors.success} />
            </View>
          </View>
          <Text
            style={[
              styles.bentoValue,
              tabularNumbersStyle,
              { color: theme.colors.success },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            testID="vendor-kpi-available-payout"
          >
            {availablePayoutText}
          </Text>
        </View>

        <View
          style={[
            styles.bentoTile,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <View style={styles.bentoTileTop}>
            <Text
              style={[styles.bentoLabel, { color: theme.colors.textSecondary }]}
            >
              Recorded Escrow
            </Text>
            <View
              style={[
                styles.bentoIconDot,
                { backgroundColor: theme.colors.warningBg },
              ]}
            >
              <AppIcon name="shield" size={13} color={theme.colors.warning} />
            </View>
          </View>
          <Text
            style={[
              styles.bentoValue,
              tabularNumbersStyle,
              { color: theme.colors.warning },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            testID="vendor-kpi-escrow-held"
          >
            {escrowHeldText}
          </Text>
        </View>

        <View
          style={[
            styles.bentoTile,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <View style={styles.bentoTileTop}>
            <Text
              style={[styles.bentoLabel, { color: theme.colors.textSecondary }]}
            >
              Active Bookings
            </Text>
            <View
              style={[
                styles.bentoIconDot,
                { backgroundColor: theme.colors.primaryBg },
              ]}
            >
              <AppIcon name="calendar" size={13} color={theme.colors.primary} />
            </View>
          </View>
          <Text
            style={[
              styles.bentoValue,
              tabularNumbersStyle,
              { color: theme.colors.textPrimary },
            ]}
            testID="vendor-kpi-active-bookings"
          >
            {String(activeBookingsCount)}
          </Text>
        </View>

        <View
          style={[
            styles.bentoTile,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <View style={styles.bentoTileTop}>
            <Text
              style={[styles.bentoLabel, { color: theme.colors.textSecondary }]}
            >
              Avg Rating & Views
            </Text>
            <View
              style={[
                styles.bentoIconDot,
                { backgroundColor: theme.colors.surfaceMuted },
              ]}
            >
              <AppIcon
                name="star"
                size={13}
                color={theme.colors.businessAccent}
              />
            </View>
          </View>
          <Text
            style={[
              styles.bentoValue,
              tabularNumbersStyle,
              { color: theme.colors.textPrimary },
            ]}
            numberOfLines={1}
            testID="vendor-kpi-rating-views"
          >
            {ratingText} · {viewsCount}
          </Text>
        </View>
      </View>

      {/* 3. Horizontal Quick-Action Rail */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.quickRailContent}
      >
        {quickActions.map(item => (
          <QuickActionRailTile
            key={item.key}
            item={item}
            accentColor={theme.colors.businessAccent}
          />
        ))}
      </ScrollView>

      {/* 4. Pending Action Cards */}
      {visiblePending.length > 0 ? (
        <View style={styles.pendingSection}>
          <View style={styles.pendingHeaderRow}>
            <Typography
              variant="title"
              weight="bold"
              style={{ color: theme.colors.textPrimary }}
            >
              Pending Requests ({pendingBookings.length})
            </Typography>
            {onOpenBookings ? (
              <TouchableOpacity onPress={onOpenBookings}>
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{ color: theme.colors.businessAccent }}
                >
                  View all →
                </Typography>
              </TouchableOpacity>
            ) : null}
          </View>

          {visiblePending.map(booking => {
            const payoutFormatted = formatRecordedMinor(
              booking.priceSnapshotMinor,
              booking.currency,
            );
            return (
              <TouchableOpacity
                key={booking.id || booking.bookingReference}
                activeOpacity={0.9}
                onPress={() => onInspectBooking?.(booking)}
                style={[
                  styles.pendingCard,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                <View style={styles.pendingCardTop}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Typography
                      variant="body"
                      weight="bold"
                      numberOfLines={1}
                      style={{ color: theme.colors.textPrimary }}
                    >
                      {booking.travelerName || 'Traveler Guest'}
                    </Typography>
                    <Typography
                      variant="caption"
                      numberOfLines={1}
                      style={{ color: theme.colors.textSecondary }}
                    >
                      {booking.serviceName ||
                        booking.service?.serviceName ||
                        'Booking Request'}{' '}
                      · {booking.bookingDate}
                    </Typography>
                  </View>

                  <Text
                    style={[
                      styles.pendingPayoutText,
                      tabularNumbersStyle,
                      { color: theme.colors.success },
                    ]}
                  >
                    {payoutFormatted}
                  </Text>
                </View>

                <View style={styles.pendingActionsRow}>
                  {onDeclineBooking ? (
                    <TouchableOpacity
                      onPress={() => {
                        haptics.light();
                        onDeclineBooking(booking);
                      }}
                      style={[
                        styles.pendingPillBtn,
                        {
                          backgroundColor: theme.colors.dangerBg,
                          borderColor: theme.colors.dangerLight,
                        },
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
                  ) : null}

                  {onAcceptBooking ? (
                    <TouchableOpacity
                      onPress={() => {
                        haptics.medium();
                        onAcceptBooking(booking);
                      }}
                      style={[
                        styles.pendingPillBtn,
                        {
                          backgroundColor: theme.colors.success,
                          borderColor: theme.colors.success,
                        },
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
                  ) : null}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}

      {/* Live Traveler Card Preview Modal */}
      <Modal
        visible={previewVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.colors.background,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <View>
                <Typography
                  variant="title"
                  weight="bold"
                  style={{ color: theme.colors.textPrimary }}
                >
                  Live Traveler Card Preview
                </Typography>
                <Typography
                  variant="caption"
                  style={{ color: theme.colors.textSecondary }}
                >
                  Exactly how travelers see your primary listing
                </Typography>
              </View>
              <TouchableOpacity
                onPress={() => setPreviewVisible(false)}
                style={[
                  styles.modalCloseBtn,
                  { backgroundColor: theme.colors.surfaceMuted },
                ]}
              >
                <AppIcon name="x" size={16} color={theme.colors.textPrimary} />
              </TouchableOpacity>
            </View>

            <UniversalServiceCard
              variant="editorial"
              business={
                activeBiz || {
                  id: 'preview-draft',
                  businessName: orgTitle,
                  category: 'stay',
                  city: vendorProfile?.city || 'Your City',
                  reviewCount: 0,
                  isVerified: false,
                }
              }
              service={previewService}
              onPress={() => setPreviewVisible(false)}
              onActionPress={() => setPreviewVisible(false)}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 14,
  },
  heroCard: {
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
    padding: 12,
    gap: 12,
  },
  heroMediaFrame: {
    height: 156,
    borderRadius: 16,
    overflow: 'hidden',
    justifyContent: 'space-between',
    padding: 12,
  },
  heroMediaFallback: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroOverlayTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  orgTrustPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  orgTrustText: {
    fontSize: 11,
    fontWeight: '700',
  },
  kycPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  kycPillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  heroOverlayBottom: {
    gap: 2,
  },
  heroTitle: {
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  heroSubtitle: {
    fontSize: 12,
    fontWeight: '500',
  },
  heroFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 4,
  },
  heroCountWrap: {
    flex: 1,
    minWidth: 120,
    flexShrink: 1,
  },
  previewListingBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9999,
    borderWidth: 1,
    flexShrink: 0,
  },
  previewListingText: {
    fontSize: 12,
    fontWeight: '700',
  },
  bentoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  bentoTile: {
    width: '48%',
    flexGrow: 1,
    minWidth: '46%',
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  bentoTileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  bentoLabel: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  bentoIconDot: {
    width: 26,
    height: 26,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bentoValue: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  quickRailContent: {
    gap: 10,
    paddingVertical: 2,
  },
  quickTile: {
    width: 112,
    borderRadius: 20,
    borderWidth: 1,
    padding: 12,
    gap: 10,
    alignItems: 'flex-start',
  },
  quickTileIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTileLabel: {
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 16,
  },
  pendingSection: {
    gap: 10,
  },
  pendingHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pendingCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  pendingCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  pendingPayoutText: {
    fontSize: 15,
    fontWeight: '800',
  },
  pendingActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  pendingPillBtn: {
    flex: 1,
    minHeight: 36,
    borderRadius: 9999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default VendorHomeCockpit;
