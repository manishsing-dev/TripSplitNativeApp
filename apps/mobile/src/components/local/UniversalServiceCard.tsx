import React, { useMemo } from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { motion, tabularNumbersStyle } from '@tripsplit/design-system';
import { useTheme } from '../../providers/ThemeProvider';
import AppIcon from '../common/AppIcon';
import {
  reviewBusinessListingPrice,
  reviewServiceListingPrice,
  formatListingShare,
} from '../../utils/listingPrice';
import { savedVendorServicePrice } from '../../utils/vendorServicePrice';
import { haptics } from '../../utils/haptics';
import { useWishlistStore } from '../../stores/wishlist.store';
import type {
  Business,
  BusinessService,
  ServiceBlueprint,
} from '../../types/local.types';

export interface SpecCell {
  icon: string;
  label: string;
}

export interface UniversalServiceCardProps {
  variant?: 'editorial' | 'immersive';
  business?: Business;
  service?: BusinessService;
  blueprint?: ServiceBlueprint | null;
  onPress: () => void;
  onActionPress?: () => void;
  ctaLabel?: string;
  cardWidth?: number;
  showDistance?: boolean;
  distanceKm?: number | null;
  splitCount?: number;
  showPerPerson?: boolean;
  style?: ViewStyle;
}

const PRESS_SCALE = motion?.pressScale ?? 0.98;
const TABULAR_NUMS = tabularNumbersStyle ?? {
  fontVariant: ['tabular-nums'] as const,
  fontWeight: '700' as const,
};

function resolveVerticalType(
  business?: Business,
  service?: BusinessService,
  blueprint?: ServiceBlueprint | null,
): 'STAY' | 'TAXI' | 'TOUR' | 'RENTAL' {
  const mode = String(blueprint?.schedulingMode || '').toUpperCase();
  if (mode === 'ROUTE_DISPATCH') return 'TAXI';
  if (mode === 'TIME_SLOT') return 'TOUR';

  const cat = String(
    service?.serviceType || business?.category || 'hotel',
  ).toLowerCase();

  if (
    ['cab', 'taxi', 'transport', 'airport_transfer', 'shuttle'].some(k =>
      cat.includes(k),
    )
  ) {
    return 'TAXI';
  }
  if (
    [
      'tour',
      'guide',
      'activity',
      'attraction',
      'experience',
      'dining',
      'restaurant',
      'table',
    ].some(k => cat.includes(k))
  ) {
    return 'TOUR';
  }
  if (
    ['rental', 'bike', 'car_rental', 'scooter', 'gear'].some(k =>
      cat.includes(k),
    )
  ) {
    return 'RENTAL';
  }
  return 'STAY';
}

function resolveCategoryIcon(
  vertical: 'STAY' | 'TAXI' | 'TOUR' | 'RENTAL',
): string {
  switch (vertical) {
    case 'TAXI':
      return 'car';
    case 'TOUR':
      return 'compass';
    case 'RENTAL':
      return 'navigation';
    default:
      return 'bed';
  }
}

export function buildBlueprintSpecs(
  business?: Business,
  service?: BusinessService,
  blueprint?: ServiceBlueprint | null,
): SpecCell[] {
  const attrs = {
    ...((business as any)?.attributes || {}),
    ...(service?.attributes || {}),
  } as Record<string, any>;
  const vertical = resolveVerticalType(business, service, blueprint);

  if (vertical === 'TAXI') {
    const seats = attrs.seats || attrs.maxCapacity || service?.maxCapacity || 4;
    const ac =
      attrs.ac === false || attrs.hasAc === false
        ? 'Non-AC'
        : attrs.vehicleClass || 'AC Sedan';
    const luggage = attrs.luggage || attrs.luggageBags || '2 Bags';
    const verifiedPlate =
      attrs.verifiedPlate || attrs.vehiclePlate
        ? `Plate ${attrs.vehiclePlate || 'Verified'}`
        : 'Verified driver';
    return [
      { icon: 'users', label: `${seats} seats` },
      { icon: 'car', label: String(ac) },
      { icon: 'briefcase', label: String(luggage) },
      { icon: 'shield', label: verifiedPlate },
    ];
  }

  if (vertical === 'TOUR') {
    const maxPax =
      attrs.maxPax || attrs.maxGroupSize || service?.maxCapacity || 8;
    const duration = attrs.duration || attrs.durationHours || '3 hrs';
    const langs = Array.isArray(attrs.languages)
      ? attrs.languages.slice(0, 2).join(', ')
      : attrs.language || 'English, Hindi';
    const slotText = attrs.nextSlot || attrs.departureTime || 'Morning slots';
    return [
      { icon: 'users', label: `Up to ${maxPax} pax` },
      { icon: 'clock', label: String(duration) },
      { icon: 'globe', label: String(langs) },
      { icon: 'calendar', label: String(slotText) },
    ];
  }

  if (vertical === 'RENTAL') {
    const gear =
      attrs.helmetsIncluded !== false ? 'Helmets incl.' : 'Gear ready';
    const deposit = attrs.securityDeposit
      ? `${attrs.securityDeposit} deposit`
      : 'Low deposit';
    const fuel = attrs.fuelPolicy || attrs.mileagePolicy || 'Unlimited km';
    const instant = 'Instant book';
    return [
      { icon: 'shield', label: gear },
      { icon: 'credit-card', label: String(deposit) },
      { icon: 'navigation', label: String(fuel) },
      { icon: 'check-circle', label: instant },
    ];
  }

  // STAY / Hotel default
  const maxGuests = attrs.maxGuests || service?.maxCapacity || 2;
  const bedType = attrs.bedType || attrs.roomType || 'King bed';
  const amenities: string[] = Array.isArray((business as any)?.amenities)
    ? (business as any).amenities
    : [];
  const breakfastOrHighlight =
    attrs.breakfastIncluded ||
    amenities.some(a => /breakfast|meal/i.test(String(a)))
      ? 'Breakfast included'
      : amenities[0] || 'Free Wi-Fi';
  const cancelPolicy =
    attrs.freeCancellation === false
      ? 'Standard policy'
      : attrs.cancellationPolicy || 'Free cancellation';

  return [
    { icon: 'users', label: `${maxGuests} guests` },
    { icon: 'bed', label: String(bedType) },
    { icon: 'coffee', label: String(breakfastOrHighlight) },
    { icon: 'calendar', label: String(cancelPolicy) },
  ];
}

function resolveDefaultCta(
  vertical: 'STAY' | 'TAXI' | 'TOUR' | 'RENTAL',
): string {
  switch (vertical) {
    case 'TAXI':
      return 'Book Ride';
    case 'TOUR':
      return 'Select Slot';
    case 'RENTAL':
      return 'Rent Now';
    default:
      return 'Reserve Room';
  }
}

export function UniversalServiceCard({
  variant = 'editorial',
  business,
  service,
  blueprint,
  onPress,
  onActionPress,
  ctaLabel,
  cardWidth = 286,
  showDistance = false,
  distanceKm = null,
  splitCount = 1,
  showPerPerson = false,
  style,
}: UniversalServiceCardProps) {
  const theme = useTheme();
  const pressScale = useSharedValue(1);
  const itemId = service?.id || business?.id || 'listing';

  const favoriteIds = useWishlistStore(s => s.favoriteIds);
  const toggleFavorite = useWishlistStore(s => s.toggleFavorite);
  const isFav = favoriteIds.includes(itemId);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  const vertical = useMemo(
    () => resolveVerticalType(business, service, blueprint),
    [business, service, blueprint],
  );
  const specs = useMemo(
    () => buildBlueprintSpecs(business, service, blueprint),
    [business, service, blueprint],
  );

  const mediaUrl = useMemo(() => {
    const svcUrl =
      service?.attributes?.imageUrl || service?.images?.[0]?.url || null;
    if (typeof svcUrl === 'string' && svcUrl.trim()) return svcUrl.trim();
    const coverMedia =
      business?.media?.find(
        m => m.mediaType === 'cover' || m.moderationStatus === 'APPROVED',
      ) || business?.media?.[0];
    const bizUrl = coverMedia?.url || (business as any)?.coverImageUrl;
    return typeof bizUrl === 'string' && bizUrl.trim() ? bizUrl.trim() : null;
  }, [business, service]);

  const title =
    service?.serviceName ||
    service?.name ||
    business?.businessName ||
    'Verified Sanctuary';
  const price = service
    ? reviewServiceListingPrice(service)
    : reviewBusinessListingPrice(business);
  const effectiveSplitDivisor =
    showPerPerson && Number.isSafeInteger(splitCount) && splitCount > 1
      ? splitCount
      : 1;
  const priceText =
    service && savedVendorServicePrice(service)?.minor === 0
      ? 'Price on request'
      : formatListingShare(price, effectiveSplitDivisor);
  const priceUnit = price?.unit;
  const baseFormattedUnit = priceUnit
    ? priceUnit.startsWith('/')
      ? priceUnit
      : '/' + priceUnit
    : '';
  const formattedUnit = !price
    ? ''
    : effectiveSplitDivisor > 1
      ? '/person · estimated split ' + effectiveSplitDivisor + ' ways'
      : baseFormattedUnit;

  const rating = typeof business?.rating === 'number' ? business.rating : 4.8;
  const reviewCount = business?.reviewCount ?? 0;
  const isVerified =
    String(business?.verificationStatus || '').toUpperCase() === 'VERIFIED';
  const resolvedCta = ctaLabel || resolveDefaultCta(vertical);
  const categoryIcon = resolveCategoryIcon(vertical);
  const categoryBadge = (service?.serviceType || business?.category || vertical)
    .replace(/_/g, ' ')
    .toUpperCase();

  const handleToggleWishlist = () => {
    haptics.selection();
    toggleFavorite(itemId);
  };

  const handlePressIn = () => {
    pressScale.value = withSpring(PRESS_SCALE, { damping: 18, stiffness: 280 });
  };

  const handlePressOut = () => {
    pressScale.value = withSpring(1, { damping: 18, stiffness: 280 });
  };

  if (variant === 'immersive') {
    return (
      <Animated.View style={[animatedStyle, { width: cardWidth }, style]}>
        <Pressable
          onPress={() => {
            haptics.light();
            onPress();
          }}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          accessibilityRole="button"
          accessibilityLabel={title}
          style={[
            styles.immersiveCard,
            {
              width: cardWidth,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surfaceMuted,
            },
          ]}
        >
          {mediaUrl ? (
            <Image
              source={{ uri: mediaUrl }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
          ) : (
            <View
              style={[
                StyleSheet.absoluteFill,
                styles.fallbackCanvas,
                { backgroundColor: theme.colors.surfaceMuted },
              ]}
            >
              <AppIcon
                name={categoryIcon}
                size={44}
                color={theme.colors.textTertiary}
              />
            </View>
          )}

          <LinearGradient
            colors={[
              'rgba(0,0,0,0.68)',
              'rgba(0,0,0,0.18)',
              'rgba(0,0,0,0.78)',
            ]}
            style={StyleSheet.absoluteFill}
          />

          {/* Top Row: Title + Price + Rating | Wishlist */}
          <View style={styles.immersiveTopRow}>
            <View style={styles.immersiveTitleCol}>
              <Text
                style={[styles.immersiveTitle, { color: theme.colors.white }]}
                numberOfLines={1}
              >
                {title}
              </Text>
              <View style={styles.immersivePriceRow}>
                <Text
                  style={[
                    styles.immersivePrice,
                    TABULAR_NUMS,
                    { color: theme.colors.white },
                  ]}
                >
                  {priceText}
                </Text>
                <Text
                  style={[
                    styles.immersiveUnit,
                    { color: 'rgba(255,255,255,0.82)' },
                  ]}
                >
                  {' '}
                  {formattedUnit}
                </Text>
              </View>
              {reviewCount === 0 ? (
                <View
                  style={[
                    styles.newListingPill,
                    { backgroundColor: 'rgba(255,255,255,0.22)' },
                  ]}
                >
                  <AppIcon
                    name="sparkles"
                    size={11}
                    color={theme.colors.white}
                  />
                  <Text
                    style={[
                      styles.newListingPillText,
                      { color: theme.colors.white },
                    ]}
                  >
                    New Listing
                  </Text>
                </View>
              ) : (
                <View style={styles.ratingRow}>
                  <AppIcon name="star" size={12} color={theme.colors.warning} />
                  <Text
                    style={[
                      styles.immersiveRating,
                      TABULAR_NUMS,
                      { color: theme.colors.white },
                    ]}
                  >
                    {rating.toFixed(1)}
                  </Text>
                  <Text
                    style={[
                      styles.immersiveReviews,
                      TABULAR_NUMS,
                      { color: 'rgba(255,255,255,0.78)' },
                    ]}
                  >
                    ({reviewCount})
                  </Text>
                </View>
              )}
            </View>

            <TouchableOpacity
              onPress={handleToggleWishlist}
              hitSlop={8}
              accessibilityLabel="Save to wishlist"
              style={styles.immersiveHeartBtn}
            >
              <AppIcon
                name="heart"
                size={16}
                color={isFav ? theme.colors.danger : theme.colors.white}
              />
            </TouchableOpacity>
          </View>

          {/* Bottom Frosted Spec Panel + Full-Width CTA */}
          <View style={styles.immersiveFrostedPanel}>
            <View style={styles.specGrid}>
              {specs.slice(0, 4).map((spec, idx) => (
                <View key={`${spec.label}-${idx}`} style={styles.specCell}>
                  <AppIcon
                    name={spec.icon}
                    size={12}
                    color="rgba(255,255,255,0.9)"
                  />
                  <Text
                    style={[
                      styles.immersiveSpecText,
                      { color: theme.colors.white },
                    ]}
                    numberOfLines={1}
                  >
                    {spec.label}
                  </Text>
                </View>
              ))}
            </View>

            <TouchableOpacity
              activeOpacity={0.86}
              onPress={() => {
                haptics.medium();
                (onActionPress || onPress)();
              }}
              style={[
                styles.immersiveCtaBtn,
                { backgroundColor: theme.colors.surface },
              ]}
            >
              <AppIcon
                name={categoryIcon}
                size={14}
                color={theme.colors.textPrimary}
              />
              <Text
                style={[
                  styles.immersiveCtaText,
                  { color: theme.colors.textPrimary },
                ]}
              >
                {resolvedCta}
              </Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Animated.View>
    );
  }

  // Card A: Editorial Inset-Photo Card
  return (
    <Animated.View style={[animatedStyle, style]}>
      <Pressable
        onPress={() => {
          haptics.light();
          onPress();
        }}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        accessibilityRole="button"
        accessibilityLabel={title}
        style={[
          styles.editorialCard,
          {
            backgroundColor: theme.colors.card,
            borderColor: theme.colors.border,
          },
        ]}
      >
        {/* Inset Photo Container (12px inner margin, borderRadius 16) */}
        <View
          style={[
            styles.insetPhotoWrap,
            { backgroundColor: theme.colors.surfaceMuted },
          ]}
        >
          {mediaUrl ? (
            <Image
              source={{ uri: mediaUrl }}
              style={styles.insetPhoto}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.fallbackCanvas}>
              <AppIcon
                name={categoryIcon}
                size={36}
                color={theme.colors.textTertiary}
              />
            </View>
          )}

          {isVerified || categoryBadge ? (
            <View
              style={[
                styles.topLeftCategoryPill,
                { backgroundColor: 'rgba(0,0,0,0.58)' },
              ]}
            >
              <AppIcon
                name={isVerified ? 'check-circle' : categoryIcon}
                size={11}
                color={isVerified ? theme.colors.success : theme.colors.white}
              />
              <Text
                style={[styles.topLeftBadgeText, { color: theme.colors.white }]}
              >
                {categoryBadge}
              </Text>
            </View>
          ) : null}

          <TouchableOpacity
            onPress={handleToggleWishlist}
            hitSlop={8}
            accessibilityLabel="Save to wishlist"
            style={[
              styles.editorialHeartBtn,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <AppIcon
              name="heart"
              size={15}
              color={isFav ? theme.colors.danger : theme.colors.textPrimary}
            />
          </TouchableOpacity>
        </View>

        {/* Body Content */}
        <View style={styles.editorialBody}>
          <Text
            style={[styles.editorialTitle, { color: theme.colors.textPrimary }]}
            numberOfLines={1}
          >
            {title}
          </Text>

          <View style={styles.editorialMetaRow}>
            {reviewCount === 0 ? (
              <View
                style={[
                  styles.newListingPill,
                  { backgroundColor: theme.colors.primaryBg },
                ]}
              >
                <AppIcon
                  name="sparkles"
                  size={11}
                  color={theme.colors.primary}
                />
                <Text
                  style={[
                    styles.newListingPillText,
                    { color: theme.colors.primary },
                  ]}
                >
                  New Listing
                </Text>
              </View>
            ) : (
              <View style={styles.ratingRow}>
                <AppIcon name="star" size={13} color={theme.colors.warning} />
                <Text
                  style={[
                    styles.editorialRatingScore,
                    TABULAR_NUMS,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  {rating.toFixed(1)}
                </Text>
                <Text
                  style={[
                    styles.editorialReviewsCount,
                    TABULAR_NUMS,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  ({reviewCount})
                </Text>
              </View>
            )}
            {business?.city ? (
              <Text
                style={[
                  styles.locationHint,
                  { color: theme.colors.textSecondary },
                ]}
                numberOfLines={1}
              >
                · {business.city}
                {showDistance && distanceKm != null
                  ? ` (${distanceKm.toFixed(1)} km)`
                  : ''}
              </Text>
            ) : null}
          </View>

          {/* 2x2 Vertical-Aware Icon + Spec Grid */}
          <View style={styles.specGrid}>
            {specs.slice(0, 4).map((spec, idx) => (
              <View key={`${spec.label}-${idx}`} style={styles.specCell}>
                <AppIcon
                  name={spec.icon}
                  size={13}
                  color={theme.colors.textSecondary}
                />
                <Text
                  style={[
                    styles.editorialSpecText,
                    { color: theme.colors.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {spec.label}
                </Text>
              </View>
            ))}
          </View>

          {/* Hairline Divider */}
          <View
            style={[styles.divider, { backgroundColor: theme.colors.border }]}
          />

          {/* Split Footer: Price left | Pill CTA right */}
          <View style={styles.footerRow}>
            <View style={styles.priceBlock}>
              <Text
                style={[
                  styles.editorialPrice,
                  TABULAR_NUMS,
                  { color: theme.colors.textPrimary },
                ]}
              >
                {priceText}
              </Text>
              <Text
                style={[
                  styles.editorialUnit,
                  { color: theme.colors.textSecondary },
                ]}
              >
                {formattedUnit}
              </Text>
            </View>

            <TouchableOpacity
              activeOpacity={0.86}
              onPress={() => {
                haptics.medium();
                (onActionPress || onPress)();
              }}
              style={[
                styles.editorialCtaBtn,
                { backgroundColor: theme.colors.primary },
              ]}
            >
              <AppIcon
                name={categoryIcon}
                size={14}
                color={theme.colors.accentOn}
              />
              <Text
                style={[
                  styles.editorialCtaText,
                  { color: theme.colors.accentOn },
                ]}
              >
                {resolvedCta}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Editorial (Card A)
  editorialCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 12,
  },
  insetPhotoWrap: {
    height: 176,
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
  },
  insetPhoto: {
    width: '100%',
    height: '100%',
  },
  fallbackCanvas: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topLeftCategoryPill: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  topLeftBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  editorialHeartBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editorialBody: {
    paddingTop: 12,
    paddingHorizontal: 4,
    gap: 8,
  },
  editorialTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  editorialMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  newListingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  newListingPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  editorialRatingScore: {
    fontSize: 13,
  },
  editorialReviewsCount: {
    fontSize: 12,
    fontWeight: '500',
  },
  locationHint: {
    flex: 1,
    fontSize: 12,
  },
  specGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 7,
    columnGap: 8,
    marginTop: 2,
  },
  specCell: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  editorialSpecText: {
    fontSize: 12,
    fontWeight: '500',
    flex: 1,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
  },
  footerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  priceBlock: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  editorialPrice: {
    fontSize: 20,
    letterSpacing: -0.4,
  },
  editorialUnit: {
    fontSize: 12,
    fontWeight: '500',
  },
  editorialCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 18,
    minHeight: 42,
    borderRadius: 999,
  },
  editorialCtaText: {
    fontSize: 13,
    fontWeight: '700',
  },

  // Immersive (Card B)
  immersiveCard: {
    height: 312,
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
    justifyContent: 'space-between',
    padding: 14,
  },
  immersiveTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  immersiveTitleCol: {
    flex: 1,
    gap: 2,
  },
  immersiveTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  immersivePriceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  immersivePrice: {
    fontSize: 22,
    letterSpacing: -0.5,
  },
  immersiveUnit: {
    fontSize: 12,
    fontWeight: '500',
  },
  immersiveRating: {
    fontSize: 12,
  },
  immersiveReviews: {
    fontSize: 11,
    fontWeight: '500',
  },
  immersiveHeartBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.44)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  immersiveFrostedPanel: {
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderColor: 'rgba(255,255,255,0.18)',
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    gap: 10,
  },
  immersiveSpecText: {
    fontSize: 11,
    fontWeight: '600',
    flex: 1,
  },
  immersiveCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 40,
    borderRadius: 999,
  },
  immersiveCtaText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
