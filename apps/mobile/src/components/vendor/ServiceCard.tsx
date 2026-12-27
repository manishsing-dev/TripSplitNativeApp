// src/components/vendor/ServiceCard.tsx
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  Platform,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../../providers/ThemeProvider';
import { Typography } from '../ui/Typography';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import AppIcon from '../common/AppIcon';
import { getServiceFallbackImage } from '../../constants/serviceCatalog';
import { savedVendorServicePrice } from '../../utils/vendorServicePrice';
import {
  bookingSnapshotMoney,
  formatBookingSnapshotMoney,
} from '../../utils/bookingSnapshotMoney';
import { useMasterBootstrap } from '../../hooks/useLocal';

export interface ServiceCardProps {
  service: any;
  isVendor?: boolean;
  reviews?: any[];
  businessRating?: number;
  onDelete?: () => void;
  onEdit?: () => void;
  onDuplicate?: () => void;
  onToggleStatus?: (nextStatus: 'published' | 'paused') => void;
  onArchive?: () => void;
  onBook?: () => void;
  onWriteReview?: () => void;
}

export function ServiceCard({
  service,
  isVendor = false,
  reviews,
  businessRating,
  onDelete,
  onEdit,
  onDuplicate,
  onToggleStatus,
  onArchive,
  onBook,
  onWriteReview,
}: ServiceCardProps) {
  const theme = useTheme();
  const { cancellationPolicies, getOptionById, resolveLabel } =
    useMasterBootstrap();
  const [imageFailed, setImageFailed] = useState(false);
  const [showAllReviews, setShowAllReviews] = useState(false);

  // Compute matching reviews: specific to this service, or overall business reviews if none specific
  const rawReviewsList: any[] =
    Array.isArray(reviews) && reviews.length > 0
      ? reviews
      : Array.isArray(service.reviews)
        ? service.reviews
        : [];

  const specificReviews = rawReviewsList.filter(
    (r: any) =>
      r.serviceId &&
      (r.serviceId === service.id || r.serviceId === service.serviceId),
  );

  const serviceReviews =
    specificReviews.length > 0 ? specificReviews : rawReviewsList;

  const reviewCount = serviceReviews.length;
  const avgRating =
    reviewCount > 0
      ? (
          serviceReviews.reduce(
            (sum: number, r: any) => sum + (Number(r.rating) || 0),
            0,
          ) / reviewCount
        ).toFixed(1)
      : businessRating
        ? Number(businessRating).toFixed(1)
        : null;

  const sName = service.serviceName || service.name || 'Standard Service';
  const saved = savedVendorServicePrice(service);
  const priceLabel = !saved
    ? 'Price unavailable'
    : saved.minor === 0
      ? 'Price on request'
      : formatBookingSnapshotMoney(saved.minor, saved.currency);
  const original = saved
    ? bookingSnapshotMoney(
        service.originalPriceMinor ?? service.compareAtPriceMinor,
        saved.currency,
      )
    : null;
  const originalPrice =
    original && saved && original.minor > saved.minor && saved.minor > 0
      ? original
      : null;
  const discountPercent =
    originalPrice && saved
      ? Math.round(
          ((originalPrice.minor - saved.minor) / originalPrice.minor) * 100,
        )
      : null;
  const unit =
    service.priceUnit ||
    (service.serviceType === 'room' ? 'per night' : 'per person');
  const attrs = service.attributes || {};

  // Resolve Image: Service uploaded image -> attributes.imageUrl -> intelligent fallback
  const primaryImage =
    Array.isArray(service.images) && service.images.length > 0
      ? typeof service.images[0] === 'string'
        ? service.images[0]
        : service.images[0]?.url
      : attrs.imageUrl || attrs.image || service.imageUrl;

  const fallbackImage = getServiceFallbackImage(
    service.serviceType,
    attrs.roomType,
    attrs.cuisine,
  );

  const displayImageUri =
    !imageFailed && primaryImage ? primaryImage : fallbackImage;

  const isRoom =
    service.serviceType === 'room' ||
    service.serviceType === 'stay' ||
    service.serviceType === 'accommodation';
  const isDining =
    service.serviceType === 'table' ||
    service.serviceType === 'menu_item' ||
    service.serviceType === 'dining';
  const isRental =
    service.serviceType === 'rental_unit' || service.serviceType === 'rental';
  const isTour =
    service.serviceType === 'tour' || service.serviceType === 'activity';

  const resolvedPolicyKey =
    attrs.cancellationPolicy === 'flexible'
      ? 'flexible_24h'
      : attrs.cancellationPolicy;
  const matchedPolicy = resolvedPolicyKey
    ? cancellationPolicies.find(p => p.policyKey === resolvedPolicyKey) ||
      getOptionById(resolvedPolicyKey, 'policy')
    : undefined;
  const cancellationInclusionLabel = matchedPolicy
    ? resolveLabel(
        matchedPolicy as any,
        undefined,
        (matchedPolicy as any).summary || (matchedPolicy as any).displayName,
      )
    : attrs.cancellationPolicy === 'flexible'
      ? 'Free Cancellation (before 24h)'
      : undefined;

  // Inclusions: only explicit attributes or configured flags (never fabricated)
  const rawInclusions: string[] =
    Array.isArray(attrs.inclusions) && attrs.inclusions.length > 0
      ? attrs.inclusions
      : [
          ...(attrs.breakfastIncluded ? ['Breakfast included'] : []),
          ...(cancellationInclusionLabel ? [cancellationInclusionLabel] : []),
        ];

  const rawAmenities: string[] = Array.isArray(attrs.amenities)
    ? attrs.amenities
    : [];

  const cardTitleColor = theme.colors.textPrimary;
  const cardSubtitleColor = theme.colors.textSecondary;
  const cardSpecLabelColor = theme.colors.textTertiary;
  const cardSpecValueColor = theme.colors.textPrimary;
  const specBoxBg = theme.colors.surfaceElevated;
  const specBoxBorder = theme.colors.border;
  const amenityBg = theme.colors.surfaceElevated;
  const amenityBorder = theme.colors.border;
  const amenityTextColor = theme.colors.textSecondary;
  const mainPriceColor = theme.colors.textPrimary;
  const taxesColor = theme.colors.textSecondary;
  const inclusionNormalColor = theme.colors.textSecondary;

  return (
    <View
      style={[
        styles.cardContainer,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          shadowColor: theme.colors.textPrimary,
        },
      ]}
    >
      {/* Hero Image */}
      <View
        style={[
          styles.imageWrapper,
          { backgroundColor: theme.colors.surfaceElevated },
        ]}
      >
        <Image
          source={{ uri: displayImageUri }}
          style={styles.heroImage}
          resizeMode="cover"
          onError={() => setImageFailed(true)}
        />
        <LinearGradient
          colors={['rgba(0,0,0,0.4)', 'transparent', 'rgba(0,0,0,0.7)']}
          style={StyleSheet.absoluteFill}
        />

        {/* Top-Left Category & Room Type Pill */}
        <View style={styles.topBadgeLeft}>
          <View style={styles.categoryPill}>
            <Text
              style={[styles.categoryPillText, { color: theme.colors.white }]}
            >
              {isRoom
                ? `🛏️ ${attrs.roomType || 'HOTEL ROOM'}`
                : isDining
                  ? `🍽️ ${attrs.cuisine || 'DINING'}`
                  : isRental
                    ? `🚗 ${attrs.vehicleType || 'RENTAL'}`
                    : `🎒 ${service.serviceType?.toUpperCase() || 'SERVICE'}`}
            </Text>
          </View>
        </View>

        {/* Top-Right Cancellation / Confirmation */}
        {(isRoom && attrs.cancellationPolicy === 'flexible') || !isRoom ? (
          <View style={styles.topBadgeRight}>
            <View
              style={[
                styles.cancellationPill,
                { backgroundColor: theme.colors.positive },
              ]}
            >
              <Text
                style={[
                  styles.cancellationPillText,
                  { color: theme.colors.white },
                ]}
              >
                {isRoom ? '✓ FREE CANCELLATION' : 'AVAILABLE'}
              </Text>
            </View>
          </View>
        ) : null}

        {/* Bottom Banner inside Image: Title on Left, Floating Price Pill on Right */}
        <View style={styles.imageBottomHeroRow}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Typography
              variant="h3"
              weight="bold"
              style={[styles.heroOverlayTitle, { color: theme.colors.white }]}
              numberOfLines={2}
            >
              {sName}
            </Typography>
            <Text style={styles.heroOverlaySubtitle}>
              {attrs.roomType ||
                attrs.cuisine ||
                attrs.vehicleType ||
                service.category ||
                'Service'}
            </Text>
          </View>

          {/* Floating Price Pill */}
          <View
            style={[
              styles.imagePricePill,
              { backgroundColor: theme.colors.surface },
            ]}
          >
            <Text
              style={[
                styles.imagePricePillText,
                { color: theme.colors.textPrimary },
              ]}
            >
              {priceLabel}
            </Text>
          </View>
        </View>
      </View>

      {/* ─────────────────────────────────────────────────────────────
       * 2. TITLE & SUBTITLE
       * ───────────────────────────────────────────────────────────── */}
      <View style={styles.bodyContent}>
        {/* Subtle detail subtitle */}
        {isRoom && (
          <Typography
            variant="caption"
            style={{ color: cardSubtitleColor, marginBottom: 8 }}
          >
            {attrs.roomType ? `${attrs.roomType} · ` : ''}
            {attrs.hasAc !== false ? 'Air Conditioned' : 'Non-AC'} · Attached
            Bathroom
            {attrs.viewType ? ` · ${attrs.viewType}` : ' · City/Garden View'}
          </Typography>
        )}

        {isDining && (
          <Typography
            variant="caption"
            style={{ color: cardSubtitleColor, marginTop: 2, marginBottom: 8 }}
          >
            {attrs.cuisine ? `${attrs.cuisine} Cuisine · ` : ''}
            {attrs.mealPeriod ? `${attrs.mealPeriod} · ` : ''}
            {attrs.isVeg
              ? 'Pure Veg'
              : attrs.isVeg === false
                ? 'Non-Veg'
                : 'Freshly Prepared'}
          </Typography>
        )}

        {/* ─────────────────────────────────────────────────────────────
         * 3. IMAGE 4 LUXURY 4-COLUMN FACILITY SPEC GRID
         * (Size/Type | Price | Capacity | Design/Class)
         * ───────────────────────────────────────────────────────────── */}
        <View
          style={[
            styles.specStrip,
            {
              backgroundColor: specBoxBg,
              borderColor: specBoxBorder,
            },
          ]}
        >
          {/* Col 1: Size / Type */}
          <View style={styles.specColumn}>
            <Text
              style={[styles.specColumnLabel, { color: cardSpecLabelColor }]}
            >
              Size
            </Text>
            <Text
              style={[styles.specColumnValue, { color: cardSpecValueColor }]}
              numberOfLines={1}
            >
              {attrs.floorArea ||
                attrs.roomType ||
                (isDining
                  ? 'Dine-In'
                  : isRental
                    ? attrs.vehicleType || 'Sedan'
                    : 'Medium')}
            </Text>
          </View>

          <View style={styles.specDivider} />

          {/* Col 2: Price */}
          <View style={styles.specColumn}>
            <Text
              style={[styles.specColumnLabel, { color: cardSpecLabelColor }]}
            >
              Price
            </Text>
            <Text
              style={[styles.specColumnValue, { color: cardSpecValueColor }]}
              numberOfLines={1}
            >
              {priceLabel}
            </Text>
          </View>

          <View style={styles.specDivider} />

          {/* Col 3: Capacity / Apartment */}
          <View style={styles.specColumn}>
            <Text
              style={[styles.specColumnLabel, { color: cardSpecLabelColor }]}
            >
              Capacity
            </Text>
            <Text
              style={[styles.specColumnValue, { color: cardSpecValueColor }]}
              numberOfLines={1}
            >
              {attrs.maxGuests
                ? `${attrs.maxGuests} Guests`
                : isDining
                  ? attrs.servingSize || '2 Guests'
                  : '2 Guests'}
            </Text>
          </View>

          <View style={styles.specDivider} />

          {/* Col 4: Design / Class */}
          <View style={styles.specColumn}>
            <Text
              style={[styles.specColumnLabel, { color: cardSpecLabelColor }]}
            >
              Design
            </Text>
            <Text
              style={[styles.specColumnValue, { color: cardSpecValueColor }]}
              numberOfLines={1}
            >
              {attrs.design || attrs.tier || 'Luxury'}
            </Text>
          </View>
        </View>

        {/* Image 4 Metadata Key Details List */}
        <View style={styles.metaDetailsList}>
          <View style={styles.metaDetailItem}>
            <AppIcon name="map-pin" size={13} color={cardSpecLabelColor} />
            <Text
              style={[styles.metaDetailText, { color: cardSubtitleColor }]}
              numberOfLines={1}
            >
              {service.location || 'On-Site Business Location'}
            </Text>
          </View>
          <View style={styles.metaDetailItem}>
            <AppIcon name="home" size={13} color={cardSpecLabelColor} />
            <Text
              style={[styles.metaDetailText, { color: cardSubtitleColor }]}
              numberOfLines={1}
            >
              {attrs.bedType ? `${attrs.bedType} · ` : ''}
              {attrs.roomType ||
                (isDining
                  ? 'Table Reservation'
                  : service.category || 'Hospitality Experience')}
            </Text>
          </View>
          <View style={styles.metaDetailItem}>
            <AppIcon name="tag" size={13} color={cardSpecLabelColor} />
            <Text
              style={[styles.metaDetailText, { color: cardSubtitleColor }]}
              numberOfLines={1}
            >
              Standard Rate ({unit}) · Direct Confirmation
            </Text>
          </View>
        </View>

        {/* ─────────────────────────────────────────────────────────────
         * 4. GOIBIBO SIGNATURE GREEN INCLUSIONS LIST
         * ───────────────────────────────────────────────────────────── */}
        {rawInclusions.length > 0 && (
          <View style={styles.inclusionsBox}>
            {rawInclusions.map((inc, idx) => {
              const isHighlight =
                inc.toLowerCase().includes('breakfast') ||
                inc.toLowerCase().includes('free cancellation');
              return (
                <View key={idx} style={styles.inclusionLine}>
                  <AppIcon
                    name="check"
                    size={14}
                    color={theme.colors.positive}
                  />
                  <Text
                    style={[
                      styles.inclusionText,
                      {
                        color: isHighlight
                          ? theme.colors.positive
                          : inclusionNormalColor,
                        fontWeight: isHighlight ? '700' : '500',
                      },
                    ]}
                  >
                    {inc}
                  </Text>
                </View>
              );
            })}
          </View>
        )}

        {/* Description if present */}
        {service.description ? (
          <Typography
            variant="caption"
            style={{
              color: cardSubtitleColor,
              marginTop: 8,
              lineHeight: 18,
            }}
          >
            {service.description}
          </Typography>
        ) : null}

        {/* Room Amenities Chips */}
        {rawAmenities.length > 0 && (
          <View style={styles.amenitiesWrap}>
            {rawAmenities.slice(0, 5).map((am, idx) => (
              <View
                key={idx}
                style={[
                  styles.amenityChip,
                  {
                    backgroundColor: amenityBg,
                    borderColor: amenityBorder,
                  },
                ]}
              >
                <Text
                  style={[styles.amenityChipText, { color: amenityTextColor }]}
                >
                  {am}
                </Text>
              </View>
            ))}
            {rawAmenities.length > 5 && (
              <Text
                style={[styles.amenityPlusText, { color: cardSubtitleColor }]}
              >
                +{rawAmenities.length - 5} more
              </Text>
            )}
          </View>
        )}
        {/* ─────────────────────────────────────────────────────────────
         * GUEST REVIEWS & RATINGS SECTION
         * ───────────────────────────────────────────────────────────── */}
        <View
          style={[
            styles.reviewCardSection,
            {
              backgroundColor: specBoxBg,
              borderColor: specBoxBorder,
            },
          ]}
        >
          <View style={styles.reviewCardHeader}>
            <View
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
            >
              <AppIcon name="star" size={15} color={theme.colors.warning} />
              <Typography
                variant="caption"
                weight="bold"
                style={{ color: cardTitleColor, fontSize: 13 }}
              >
                {avgRating ? `${avgRating} / 5.0 Rating` : 'Customer Reviews'}
              </Typography>
              <Typography
                variant="caption"
                style={{ color: cardSpecLabelColor, fontSize: 11 }}
              >
                ({reviewCount} {reviewCount === 1 ? 'review' : 'reviews'})
              </Typography>
            </View>

            {!isVendor && onWriteReview && (
              <TouchableOpacity
                onPress={onWriteReview}
                style={{ paddingVertical: 2 }}
              >
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{ color: theme.colors.accent, fontSize: 11 }}
                >
                  + Review
                </Typography>
              </TouchableOpacity>
            )}
          </View>

          {serviceReviews.length > 0 ? (
            <View style={{ marginTop: 8, gap: 8 }}>
              {(showAllReviews
                ? serviceReviews
                : serviceReviews.slice(0, 1)
              ).map((rev: any) => (
                <View
                  key={rev.id || Math.random().toString()}
                  style={[
                    styles.reviewCardItem,
                    {
                      backgroundColor: theme.colors.surfaceElevated,
                      borderColor: specBoxBorder,
                    },
                  ]}
                >
                  <View style={styles.reviewItemRow}>
                    <View
                      style={{ flexDirection: 'row', alignItems: 'center' }}
                    >
                      <AppIcon
                        name="star"
                        size={13}
                        color={theme.colors.warning}
                      />
                      <Typography
                        variant="caption"
                        weight="bold"
                        style={{
                          color: cardTitleColor,
                          marginLeft: 4,
                          fontSize: 12,
                        }}
                      >
                        {rev.rating} / 5
                      </Typography>
                    </View>
                    <Badge
                      label={
                        rev.provenance === 'VERIFIED_BOOKING' ||
                        rev.provenance === 'verified_booking'
                          ? '✓ Verified Stay'
                          : 'Direct Review'
                      }
                      variant={
                        rev.provenance === 'VERIFIED_BOOKING' ||
                        rev.provenance === 'verified_booking'
                          ? 'verified'
                          : 'neutral'
                      }
                    />
                  </View>

                  {rev.comment ? (
                    <Typography
                      variant="caption"
                      style={{
                        color: cardSubtitleColor,
                        marginTop: 4,
                        fontSize: 12,
                        lineHeight: 17,
                        fontStyle: 'italic',
                      }}
                    >
                      "{rev.comment}"
                    </Typography>
                  ) : null}

                  {rev.vendorReply && (
                    <View
                      style={[
                        styles.reviewVendorReply,
                        {
                          backgroundColor: theme.colors.surfaceElevated,
                        },
                      ]}
                    >
                      <Typography
                        variant="caption"
                        weight="bold"
                        style={{ color: cardTitleColor, fontSize: 10 }}
                      >
                        Vendor Response:
                      </Typography>
                      <Typography
                        variant="caption"
                        style={{
                          color: cardSubtitleColor,
                          fontSize: 11,
                          marginTop: 1,
                        }}
                      >
                        {typeof rev.vendorReply === 'string'
                          ? rev.vendorReply
                          : rev.vendorReply.replyText || rev.vendorReply.reply}
                      </Typography>
                    </View>
                  )}
                </View>
              ))}

              {serviceReviews.length > 1 && (
                <TouchableOpacity
                  onPress={() => setShowAllReviews(!showAllReviews)}
                  style={{ alignSelf: 'center', paddingTop: 2 }}
                >
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={{ color: theme.colors.accent, fontSize: 11 }}
                  >
                    {showAllReviews
                      ? 'Show Less'
                      : `View all ${serviceReviews.length} reviews`}
                  </Typography>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <Typography
              variant="caption"
              style={{
                color: cardSpecLabelColor,
                marginTop: 4,
                fontSize: 11,
                fontStyle: 'italic',
              }}
            >
              No reviews given for this service yet. Be the first to share your
              experience!
            </Typography>
          )}
        </View>

        <View style={styles.separator} />

        {/* ─────────────────────────────────────────────────────────────
         * PRICING ROW (Real Discount if set, Final Price, Honest Tax Note)
         * ───────────────────────────────────────────────────────────── */}
        <View style={styles.pricingRow}>
          <View style={styles.priceContainer}>
            {originalPrice && discountPercent ? (
              <View
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
              >
                <Text
                  style={[
                    styles.strikePrice,
                    { color: theme.colors.textTertiary },
                  ]}
                >
                  {formatBookingSnapshotMoney(
                    originalPrice.minor,
                    originalPrice.currency,
                  )}
                </Text>
                <View
                  style={[
                    styles.discountBadge,
                    { backgroundColor: `${theme.colors.positive}22` },
                  ]}
                >
                  <Text
                    style={[
                      styles.discountBadgeText,
                      { color: theme.colors.positive },
                    ]}
                  >
                    {discountPercent}% OFF
                  </Text>
                </View>
              </View>
            ) : null}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'baseline',
                marginTop: 2,
              }}
            >
              <Text style={[styles.mainPrice, { color: mainPriceColor }]}>
                {priceLabel}
              </Text>
              <Text style={[styles.priceUnit, { color: cardSubtitleColor }]}>
                {' '}
                / {unit}
              </Text>
            </View>
            <Text style={[styles.taxNote, { color: taxesColor }]}>
              {service.taxesIncluded
                ? 'Includes taxes & fees'
                : 'Taxes & fees shown at checkout'}
            </Text>
          </View>

          {/* Action Button */}
          <View style={styles.actionsWrap}>
            {isVendor ? (
              <View style={{ alignItems: 'flex-end', gap: 8 }}>
                <View
                  style={{
                    flexDirection: 'row',
                    gap: 6,
                    flexWrap: 'wrap',
                    justifyContent: 'flex-end',
                  }}
                >
                  {(() => {
                    const st = String(
                      service.status ||
                        (service.isAvailable === false
                          ? 'paused'
                          : 'published'),
                    ).toLowerCase();
                    const isPublished = st === 'published';
                    return (
                      <TouchableOpacity
                        onPress={() =>
                          onToggleStatus?.(isPublished ? 'paused' : 'published')
                        }
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: 999,
                          borderWidth: 1,
                          borderColor: isPublished
                            ? `${theme.colors.positive}55`
                            : theme.colors.borderStrong,
                          backgroundColor: theme.colors.surfaceElevated,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: isPublished
                              ? theme.colors.positive
                              : st === 'draft'
                                ? theme.colors.textSecondary
                                : theme.colors.warning,
                          }}
                        >
                          {st === 'published'
                            ? 'Published · Pause'
                            : st === 'draft'
                              ? 'Draft · Publish'
                              : 'Paused · Publish'}
                        </Text>
                      </TouchableOpacity>
                    );
                  })()}
                </View>

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {onDuplicate && (
                    <TouchableOpacity
                      onPress={onDuplicate}
                      accessibilityLabel="Duplicate service"
                      style={[
                        styles.actionIconButton,
                        {
                          borderColor: theme.colors.borderStrong,
                          backgroundColor: theme.colors.surfaceElevated,
                        },
                      ]}
                    >
                      <AppIcon
                        name="copy"
                        size={15}
                        color={theme.colors.textPrimary}
                      />
                    </TouchableOpacity>
                  )}
                  {(onArchive || onDelete) && (
                    <TouchableOpacity
                      onPress={onArchive || onDelete}
                      accessibilityLabel="Archive service"
                      style={[
                        styles.actionIconButton,
                        {
                          borderColor: `${theme.colors.negative}66`,
                          backgroundColor: theme.colors.surfaceElevated,
                        },
                      ]}
                    >
                      <AppIcon
                        name={onArchive ? 'archive' : 'trash-2'}
                        size={15}
                        color={theme.colors.negative}
                      />
                    </TouchableOpacity>
                  )}
                  {onEdit && (
                    <TouchableOpacity
                      onPress={onEdit}
                      accessibilityLabel="Edit service"
                      style={[
                        styles.actionIconButton,
                        {
                          borderColor: theme.colors.accent,
                          backgroundColor: theme.colors.surfaceElevated,
                        },
                      ]}
                    >
                      <AppIcon
                        name="edit-3"
                        size={15}
                        color={theme.colors.accent}
                      />
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            ) : (
              onBook && (
                <Button
                  title={
                    isRoom
                      ? 'Reserve Room'
                      : isDining
                        ? 'Book Table'
                        : isRental
                          ? 'Rent Vehicle'
                          : 'Book Now'
                  }
                  variant="primary"
                  size="sm"
                  onPress={onBook}
                  style={{ minWidth: 120 }}
                />
              )
            )}
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cardContainer: {
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 20,
    ...Platform.select({
      ios: {
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.12,
        shadowRadius: 12,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  imageWrapper: {
    width: '100%',
    height: 185,
    position: 'relative',
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  topBadgeLeft: {
    position: 'absolute',
    top: 12,
    left: 12,
    zIndex: 2,
  },
  categoryPill: {
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  categoryPillText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  topBadgeRight: {
    position: 'absolute',
    top: 12,
    right: 12,
    zIndex: 2,
  },
  cancellationPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  cancellationPillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  imageBottomHeroRow: {
    position: 'absolute',
    bottom: 12,
    left: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    zIndex: 2,
  },
  heroOverlayTitle: {
    fontSize: 20,
    fontStyle: 'italic',
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  heroOverlaySubtitle: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  imagePricePill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 3,
  },
  imagePricePillText: {
    fontSize: 14,
    fontWeight: '800',
  },
  bodyContent: {
    padding: 16,
  },
  specStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginVertical: 10,
  },
  specColumn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  specColumnLabel: {
    fontSize: 10,
    textTransform: 'uppercase',
    fontWeight: '600',
    letterSpacing: 0.4,
    marginBottom: 3,
  },
  specColumnValue: {
    fontSize: 12,
    fontWeight: '700',
  },
  specDivider: {
    width: 1,
    height: 24,
    backgroundColor: 'rgba(150, 150, 150, 0.2)',
  },
  metaDetailsList: {
    marginTop: 6,
    marginBottom: 10,
    gap: 7,
  },
  metaDetailItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metaDetailText: {
    fontSize: 12,
    fontWeight: '500',
    flex: 1,
  },
  inclusionsBox: {
    marginTop: 6,
    marginBottom: 8,
    gap: 4,
  },
  inclusionLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  inclusionText: {
    fontSize: 12,
  },
  amenitiesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    alignItems: 'center',
    marginTop: 8,
  },
  amenityChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  amenityChipText: {
    fontSize: 11,
    fontWeight: '500',
  },
  amenityPlusText: {
    fontSize: 11,
    fontWeight: '600',
    marginLeft: 4,
  },
  separator: {
    height: 1,
    backgroundColor: 'rgba(150, 150, 150, 0.15)',
    marginVertical: 12,
  },
  pricingRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  priceContainer: {
    flex: 1,
  },
  strikePrice: {
    fontSize: 12,
    textDecorationLine: 'line-through',
  },
  discountBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  discountBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  currencySymbol: {
    fontSize: 16,
    fontWeight: '800',
  },
  mainPrice: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  priceUnit: {
    fontSize: 12,
    fontWeight: '500',
  },
  taxNote: {
    fontSize: 10,
    marginTop: 2,
  },
  actionsWrap: {
    marginLeft: 12,
    alignItems: 'flex-end',
  },
  actionIconButton: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewCardSection: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 10,
  },
  reviewCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  reviewCardItem: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 8,
  },
  reviewItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  reviewVendorReply: {
    marginTop: 6,
    padding: 6,
    borderRadius: 6,
  },
});
