import {
  reviewServiceListingPrice,
  formatListingPrice,
} from '../../../../../utils/listingPrice';
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  Platform,
} from 'react-native';
import { useTheme } from '../../../../../providers/ThemeProvider';
import AppIcon from '../../../../../components/common/AppIcon';
import {
  BusinessReview,
  BusinessService,
} from '../../../../../types/local.types';
import { haptics } from '../../../../../utils/haptics';

interface ServiceListItemProps {
  service: BusinessService;
  reviews?: BusinessReview[];
  isOwnListing?: boolean;
  onViewDetails: (service: BusinessService) => void;
  onBook: (service: BusinessService) => void;
}

export function ServiceListItem({
  service,
  reviews,
  isOwnListing = false,
  onViewDetails,
  onBook,
}: ServiceListItemProps) {
  const theme = useTheme();
  const [imageError, setImageError] = useState(false);

  const sName =
    service.serviceName || (service as any).name || 'Room / Package';
  const price = reviewServiceListingPrice(service);
  const unit = price?.unit ?? '';
  const attrs = service.attributes || {};
  const isRoom =
    service.serviceType === 'room' ||
    (service as any).type === 'room' ||
    attrs.roomType ||
    attrs.bedType;
  const isDining =
    service.serviceType === 'table' ||
    service.serviceType === 'menu_item' ||
    (service as any).type === 'dining';
  const isRental =
    service.serviceType === 'rental_unit' || (service as any).type === 'rental';

  const defaultRoomThumb =
    'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=600&q=80';
  const defaultDiningThumb =
    'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=600&q=80';
  const defaultGeneralThumb =
    'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=600&q=80';

  const fallbackUri = isRoom
    ? defaultRoomThumb
    : isDining
      ? defaultDiningThumb
      : defaultGeneralThumb;

  const displayImageUri =
    !imageError && (service.images?.[0]?.url || attrs.imageUrl || attrs.image)
      ? service.images?.[0]?.url || attrs.imageUrl || attrs.image
      : fallbackUri;

  // Curated room-specific reviews
  const roomReviews = (reviews || []).filter(
    r =>
      r.serviceId === service.id ||
      (r.serviceName &&
        (r.serviceName.toLowerCase() === sName.toLowerCase() ||
          sName.toLowerCase().includes(r.serviceName.toLowerCase()))),
  );
  const roomRating =
    roomReviews.length > 0
      ? (
          roomReviews.reduce((sum, r) => sum + (r.rating || 5), 0) /
          roomReviews.length
        ).toFixed(1)
      : null;

  // Curated specs summary
  const specsList: string[] = [];
  if (isRoom) {
    if (attrs.bedType) specsList.push(attrs.bedType);
    if (attrs.maxGuests || attrs.capacity)
      specsList.push(`${attrs.maxGuests || attrs.capacity} Guests`);
    if (attrs.roomSize) specsList.push(attrs.roomSize);
    if (attrs.view) specsList.push(`${attrs.view} View`);
  } else if (isDining) {
    if (attrs.cuisine) specsList.push(attrs.cuisine);
    if (attrs.dietary) specsList.push(attrs.dietary);
    if (attrs.servesCount) specsList.push(`Serves ${attrs.servesCount}`);
  } else if (isRental) {
    if (attrs.vehicleModel || attrs.model)
      specsList.push(attrs.vehicleModel || attrs.model);
    if (attrs.transmission) specsList.push(attrs.transmission);
    if (attrs.fuelType) specsList.push(attrs.fuelType);
  } else {
    if (attrs.duration) specsList.push(attrs.duration);
    if (attrs.difficulty) specsList.push(attrs.difficulty);
  }

  const specsText =
    specsList.length > 0
      ? specsList.join(' · ')
      : service.description
        ? service.description
        : '';

  // Highlight key perk only when backed by real attributes
  const perkTag = isRoom
    ? attrs.breakfastIncluded
      ? 'Breakfast included'
      : attrs.cancellationPolicy === 'flexible'
        ? 'Free cancellation'
        : null
    : isDining && attrs.chefSpecial
      ? "Chef's special"
      : null;

  return (
    <TouchableOpacity
      activeOpacity={0.92}
      onPress={() => {
        haptics.light();
        onViewDetails(service);
      }}
      style={[
        styles.cardContainer,
        {
          backgroundColor: theme.colors.card,
          borderColor: theme.colors.border,
        },
      ]}
    >
      <View style={styles.topRow}>
        {/* Left: Clean Thumbnail (no unreadable overlay text) */}
        <View
          style={[
            styles.thumbnailWrapper,
            { backgroundColor: theme.colors.surface },
          ]}
        >
          <Image
            source={{ uri: displayImageUri }}
            style={styles.thumbnail}
            resizeMode="cover"
            onError={() => setImageError(true)}
          />
        </View>

        {/* Right: Info Column */}
        <View style={styles.infoCol}>
          <View style={styles.titleRatingRow}>
            <Text
              style={[
                styles.serviceTitle,
                {
                  color: theme.colors.textPrimary,
                  fontWeight: '700',
                },
              ]}
              numberOfLines={1}
            >
              {sName}
            </Text>
            {roomRating ? (
              <View style={styles.roomRatingPill}>
                <AppIcon name="star" size={10} color={theme.colors.warning} />
                <Text style={styles.roomRatingText}>{roomRating}</Text>
              </View>
            ) : null}
          </View>

          {specsText ? (
            <Text
              style={[styles.specsText, { color: theme.colors.textSecondary }]}
              numberOfLines={2}
            >
              {specsText}
            </Text>
          ) : null}

          {perkTag ? (
            <View style={styles.perkBadge}>
              <AppIcon name="check" size={11} color={theme.colors.success} />
              <Text
                style={[styles.perkText, { color: theme.colors.success }]}
                numberOfLines={1}
              >
                {perkTag}
              </Text>
            </View>
          ) : null}

          {/* Pricing Row */}
          <View style={styles.priceRow}>
            <View>
              <Text
                style={[
                  styles.priceValue,
                  {
                    color: theme.colors.textPrimary,
                    fontWeight: '800',
                  },
                ]}
              >
                {formatListingPrice(price)}
                <Text
                  style={[
                    styles.priceUnit,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {' '}
                  {unit ? '/ ' + unit.replace(/^per\s+|^\//i, '') : ''}
                </Text>
              </Text>
              <Text
                style={[styles.taxesText, { color: theme.colors.textTertiary }]}
              >
                {(service as any).taxesIncluded === false
                  ? 'Plus applicable taxes'
                  : 'Taxes included'}
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* Action Footer: Symmetrically Aligned View Details & Reserve */}
      <View
        style={[
          styles.actionFooter,
          {
            borderTopColor: theme.colors.borderLight,
          },
        ]}
      >
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => {
            haptics.light();
            onViewDetails(service);
          }}
          style={[
            styles.viewDetailsBtn,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.borderLight,
            },
          ]}
        >
          <Text
            style={[
              styles.viewDetailsText,
              { color: theme.colors.textPrimary },
            ]}
          >
            View Details
          </Text>
          <AppIcon
            name="chevron-right"
            size={14}
            color={theme.colors.textSecondary}
          />
        </TouchableOpacity>

        {isOwnListing ? (
          <View
            style={[
              styles.reserveBtn,
              {
                backgroundColor: theme.colors.surface,
                borderWidth: 1,
                borderColor: theme.colors.borderLight,
                shadowOpacity: 0,
                elevation: 0,
              },
            ]}
          >
            <Text
              style={[
                styles.reserveBtnText,
                { color: theme.colors.textSecondary },
              ]}
            >
              Your Business
            </Text>
          </View>
        ) : (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => {
              haptics.selection();
              onBook(service);
            }}
            style={[
              styles.reserveBtn,
              { backgroundColor: theme.colors.positive },
            ]}
          >
            <Text
              style={[styles.reserveBtnText, { color: theme.colors.white }]}
            >
              Reserve
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  cardContainer: {
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.08,
        shadowRadius: 8,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  topRow: {
    flexDirection: 'row',
    padding: 12,
    gap: 12,
  },
  thumbnailWrapper: {
    width: 104,
    height: 104,
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
  },
  thumbnail: {
    width: '100%',
    height: '100%',
  },
  badgeOverlay: {
    position: 'absolute',
    top: 6,
    left: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeOverlayText: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  infoCol: {
    flex: 1,
    justifyContent: 'space-between',
  },
  titleRatingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  roomRatingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.3)',
  },
  roomRatingText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#D97706',
  },
  serviceTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  specsText: {
    fontSize: 12,
    marginTop: 2,
  },
  perkBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  perkText: {
    fontSize: 11,
    fontWeight: '600',
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  priceValue: {
    fontSize: 16,
    fontWeight: '800',
  },
  priceUnit: {
    fontSize: 11,
    fontWeight: '500',
  },
  taxesText: {
    fontSize: 10,
    marginTop: 1,
  },
  actionFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    gap: 10,
  },
  viewDetailsBtn: {
    flex: 1,
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: 12,
    borderWidth: 1,
  },
  viewDetailsText: {
    fontSize: 13,
    fontWeight: '700',
  },
  reserveBtn: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10B981',
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 2,
  },
  reserveBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
