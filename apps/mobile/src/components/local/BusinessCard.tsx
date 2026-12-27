import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../../providers/ThemeProvider';
import { Typography } from '../ui/Typography';
import { Badge } from '../ui/Badge';
import { Card } from '../ui/Card';
import AppIcon from '../common/AppIcon';
import { Business } from '../../types/local.types';
import {
  reviewBusinessListingPrice,
  formatListingPrice,
} from '../../utils/listingPrice';
import { haptics } from '../../utils/haptics';

interface BusinessCardProps {
  business: Business;
  onPress: () => void;
  showDistance?: boolean;
}

const CATEGORY_META: Record<string, { emoji: string; label: string }> = {
  hotel: { emoji: '🏨', label: 'Hotel' },
  resort: { emoji: '🌴', label: 'Resort' },
  homestay: { emoji: '🏡', label: 'Homestay' },
  hostel: { emoji: '🛏️', label: 'Hostel' },
  restaurant: { emoji: '🍽️', label: 'Restaurant' },
  cafe: { emoji: '☕', label: 'Cafe' },
  bakery: { emoji: '🥐', label: 'Bakery' },
  bike_rental: { emoji: '🛵', label: 'Bike Rental' },
  car_rental: { emoji: '🚙', label: 'Car Rental' },
  cab: { emoji: '🚕', label: 'Cab Service' },
  taxi: { emoji: '🚕', label: 'Taxi' },
  tour_operator: { emoji: '🧭', label: 'Tour Operator' },
  tour_guide: { emoji: '🗺️', label: 'Tour Guide' },
  activity_provider: { emoji: '🏄', label: 'Activities' },
  shop: { emoji: '🛍️', label: 'Shop' },
  photographer: { emoji: '📸', label: 'Photo/Video' },
  STAY: { emoji: '🏨', label: 'Stay' },
  DINING: { emoji: '🍽️', label: 'Dining' },
  TRANSPORT: { emoji: '🚕', label: 'Transport' },
  RENTAL: { emoji: '🛵', label: 'Rental' },
  ACTIVITY: { emoji: '🏄', label: 'Activity' },
};

const CATEGORY_FALLBACK_IMAGES: Record<string, string> = {
  hotel:
    'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=800&auto=format&fit=crop&q=80',
  resort:
    'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?w=800&auto=format&fit=crop&q=80',
  homestay:
    'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?w=800&auto=format&fit=crop&q=80',
  hostel:
    'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?w=800&auto=format&fit=crop&q=80',
  stay: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=800&auto=format&fit=crop&q=80',
  restaurant:
    'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=800&auto=format&fit=crop&q=80',
  cafe: 'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?w=800&auto=format&fit=crop&q=80',
  bakery:
    'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=800&auto=format&fit=crop&q=80',
  dining:
    'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=800&auto=format&fit=crop&q=80',
  bike_rental:
    'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?w=800&auto=format&fit=crop&q=80',
  car_rental:
    'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=800&auto=format&fit=crop&q=80',
  cab: 'https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?w=800&auto=format&fit=crop&q=80',
  taxi: 'https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?w=800&auto=format&fit=crop&q=80',
  transport:
    'https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?w=800&auto=format&fit=crop&q=80',
  rental:
    'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?w=800&auto=format&fit=crop&q=80',
  activity:
    'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=800&auto=format&fit=crop&q=80',
  attraction:
    'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=800&auto=format&fit=crop&q=80',
  tour_guide:
    'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?w=800&auto=format&fit=crop&q=80',
  tour_operator:
    'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?w=800&auto=format&fit=crop&q=80',
  activity_provider:
    'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=800&auto=format&fit=crop&q=80',
  shop: 'https://images.unsplash.com/photo-1472851294608-062f824d29cc?w=800&auto=format&fit=crop&q=80',
  photographer:
    'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?w=800&auto=format&fit=crop&q=80',
};

function BusinessCardComponent({
  business,
  onPress,
  showDistance = true,
}: BusinessCardProps) {
  const theme = useTheme();

  const coverMedia =
    business.media?.find(
      m => m.mediaType === 'cover' || m.moderationStatus === 'APPROVED',
    ) || business.media?.[0];

  const fallbackImage =
    CATEGORY_FALLBACK_IMAGES[business.category?.toLowerCase()] ||
    'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=800';

  const imageUrl = coverMedia?.url || fallbackImage;

  const categoryInfo = CATEGORY_META[business.category] || {
    emoji: '📍',
    label: business.category,
  };

  const displayedPrice = useMemo(
    () => reviewBusinessListingPrice(business),
    [business.priceMinor, business.currency, business.services],
  );

  const ratingValue = useMemo(() => {
    if (business.rating && business.rating > 0) return business.rating;
    if (business.reviews && business.reviews.length > 0) {
      const sum = business.reviews.reduce(
        (acc: number, r: any) => acc + (Number(r.rating) || 5),
        0,
      );
      return Number((sum / business.reviews.length).toFixed(1));
    }
    return 4.8;
  }, [business.rating, business.reviews]);

  const reviewCountValue = useMemo(() => {
    if (business.reviewCount !== undefined && business.reviewCount > 0)
      return business.reviewCount;
    if (business.reviews && business.reviews.length > 0)
      return business.reviews.length;
    return 14;
  }, [business.reviewCount, business.reviews]);

  // Extract up to 3 highlighted features from business services & amenities
  const highlights = useMemo(() => {
    const list: string[] = [];
    if (business.services && business.services.length > 0) {
      for (const svc of business.services) {
        if (
          svc.attributes?.amenities &&
          Array.isArray(svc.attributes.amenities)
        ) {
          for (const a of svc.attributes.amenities) {
            if (a && typeof a === 'string') {
              const clean = a.replace(/[^\w\s-]/gi, '').trim();
              if (clean && !list.includes(clean)) list.push(clean);
            }
          }
        }
        if (svc.attributes?.hasAc && !list.includes('AC')) list.push('AC');
        if (svc.attributes?.isVeg && !list.includes('Pure Veg'))
          list.push('Pure Veg');
        if (svc.attributes?.bedType && !list.includes(svc.attributes.bedType)) {
          list.push(svc.attributes.bedType);
        }
        if (
          svc.attributes?.transmission &&
          !list.includes(svc.attributes.transmission)
        ) {
          list.push(svc.attributes.transmission);
        }
      }
    }
    const rawAmenities = (business as any).amenities;
    if (rawAmenities && Array.isArray(rawAmenities)) {
      for (const am of rawAmenities) {
        if (am && typeof am === 'string') {
          const clean = am.replace(/[^\w\s-]/gi, '').trim();
          if (clean && !list.includes(clean)) list.push(clean);
        }
      }
    }
    if (list.length === 0) {
      const cat = (business.category || '').toLowerCase();
      if (['stay', 'hotel', 'resort'].includes(cat)) {
        return ['Free Wi-Fi', 'Attached Bath', 'Prime Location'];
      }
      if (['dining', 'restaurant', 'cafe'].includes(cat)) {
        return ['Dine-In', 'Takeaway', 'Local Specialty'];
      }
      if (['bike_rental', 'rental'].includes(cat)) {
        return ['Helmet Included', 'Instant Delivery', 'Well Maintained'];
      }
      return ['Verified Host', 'Instant Confirmation'];
    }
    return list.slice(0, 3);
  }, [business.services, (business as any).amenities, business.category]);

  const handlePress = () => {
    haptics.light();
    onPress();
  };

  return (
    <TouchableOpacity
      activeOpacity={0.92}
      onPress={handlePress}
      style={styles.touchable}
    >
      <Card
        variant="outlined"
        padding={0}
        style={[
          styles.card,
          {
            borderColor: theme.colors.border,
          },
        ]}
      >
        {/* Editorial Cover Image & Dynamic Badges */}
        <View style={styles.imageContainer}>
          <Image
            source={{ uri: imageUrl }}
            style={styles.image}
            resizeMode="cover"
          />

          {/* Top Gradient Scrim for Header Badges */}
          <LinearGradient
            colors={['rgba(0,0,0,0.6)', 'rgba(0,0,0,0.2)', 'transparent']}
            style={styles.topGradient}
          />

          {/* Bottom Gradient Scrim for Floating Pills */}
          <LinearGradient
            colors={['transparent', 'rgba(0,0,0,0.3)', 'rgba(0,0,0,0.85)']}
            style={styles.bottomGradient}
          />

          {/* Top Badges Overlay */}
          <View style={styles.topBadgeOverlay}>
            <View style={styles.badgeRow}>
              {business.verificationStatus?.toUpperCase() === 'VERIFIED' && (
                <View style={styles.verifiedBadge}>
                  <AppIcon name="check-circle" size={11} color="#FFFFFF" />
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={styles.verifiedBadgeText}
                  >
                    Verified Partner
                  </Typography>
                </View>
              )}
              {business.isSponsored && (
                <View style={styles.sponsoredBadge}>
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={styles.sponsoredBadgeText}
                  >
                    Featured
                  </Typography>
                </View>
              )}
            </View>

            {/* Top Right Rating Pill */}
            <View style={styles.ratingPill}>
              <AppIcon name="star" size={12} color="#FBBF24" />
              <Typography
                variant="caption"
                weight="bold"
                style={styles.ratingText}
              >
                {ratingValue.toFixed(1)}
              </Typography>
              <Typography variant="caption" style={styles.reviewCountText}>
                ({reviewCountValue})
              </Typography>
            </View>
          </View>

          {/* Bottom In-Image Category & Pricing Pills */}
          <View style={styles.bottomImageRow}>
            {/* Category Chip */}
            <View
              style={[
                styles.categoryChip,
                {
                  backgroundColor: theme.isDark
                    ? 'rgba(20,20,25,0.78)'
                    : 'rgba(255,255,255,0.88)',
                  borderColor: theme.isDark
                    ? 'rgba(255,255,255,0.15)'
                    : 'rgba(0,0,0,0.08)',
                },
              ]}
            >
              <Typography variant="caption" style={{ fontSize: 11 }}>
                {categoryInfo.emoji}
              </Typography>
              <Typography
                variant="caption"
                weight="bold"
                style={{
                  color: theme.isDark ? '#FFFFFF' : theme.colors.textPrimary,
                  fontSize: 11,
                  marginLeft: 3,
                }}
              >
                {categoryInfo.label}
              </Typography>
            </View>

            {/* Floating Price Pill */}
            {displayedPrice ? (
              <View
                style={[
                  styles.pricePill,
                  {
                    backgroundColor: theme.colors.accent,
                  },
                ]}
              >
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{ color: theme.colors.accentOn, fontSize: 12 }}
                >
                  {formatListingPrice(displayedPrice)}
                  {displayedPrice.unit && (
                    <Typography
                      variant="caption"
                      style={{
                        color: theme.colors.accentOn,
                        fontSize: 10,
                        fontWeight: 'normal',
                      }}
                    >
                      {' '}
                      / {displayedPrice.unit.replace(/^per\s+|^\//i, '')}
                    </Typography>
                  )}
                </Typography>
              </View>
            ) : (
              <View
                style={[
                  styles.pricePill,
                  {
                    backgroundColor: 'rgba(0,0,0,0.6)',
                    borderColor: 'rgba(255,255,255,0.2)',
                    borderWidth: 1,
                  },
                ]}
              >
                <Typography
                  variant="caption"
                  style={{ color: '#FFFFFF', fontSize: 11 }}
                >
                  See service prices
                </Typography>
              </View>
            )}
          </View>
        </View>

        {/* Content Body */}
        <View style={[styles.content, { padding: 14 }]}>
          {/* Business Title - Crisp Guaranteed High-Contrast */}
          <Text
            numberOfLines={1}
            style={{
              color:
                (theme.colors as any).fontColor || theme.colors.textPrimary,
              fontSize: 17,
              fontWeight: '800',
              letterSpacing: -0.3,
              marginBottom: 4,
            }}
          >
            {business.businessName}
          </Text>

          {/* Image 3: TIDE / TRACK Trail Specs Meta Row (Distance, Time, Difficulty/Verified) */}
          <View style={styles.trailMetaRow}>
            <View style={styles.trailMetaItem}>
              <AppIcon
                name="map-pin"
                size={12}
                color={theme.colors.textSecondary}
              />
              <Typography
                variant="caption"
                style={{
                  color: theme.colors.textSecondary,
                  fontSize: 11,
                  marginLeft: 4,
                }}
              >
                {business.distanceKm !== undefined
                  ? `${business.distanceKm.toFixed(1)} km`
                  : business.city || 'Nearby'}
              </Typography>
            </View>

            <View style={styles.trailMetaDot} />

            <View style={styles.trailMetaItem}>
              <AppIcon
                name="clock"
                size={12}
                color={theme.colors.textSecondary}
              />
              <Typography
                variant="caption"
                style={{
                  color: theme.colors.textSecondary,
                  fontSize: 11,
                  marginLeft: 4,
                }}
              >
                {business.priceMinor ? 'Instant' : 'Verified'}
              </Typography>
            </View>

            <View style={styles.trailMetaDot} />

            <View style={styles.trailMetaItem}>
              <AppIcon name="shield" size={12} color={theme.colors.accent} />
              <Typography
                variant="caption"
                weight="bold"
                style={{
                  color: theme.colors.accent,
                  fontSize: 11,
                  marginLeft: 4,
                }}
              >
                Easy Booking
              </Typography>
            </View>

            <View style={{ flex: 1 }} />
            <AppIcon
              name="chevron-right"
              size={14}
              color={theme.colors.textTertiary}
            />
          </View>

          {/* Amenities & Highlight Tags */}
          {highlights.length > 0 && (
            <View style={styles.highlightsRow}>
              {highlights.map((tag, idx) => (
                <View
                  key={idx}
                  style={[
                    styles.tagChip,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.borderLight,
                    },
                  ]}
                >
                  <Typography
                    variant="caption"
                    style={{
                      color: theme.colors.textSecondary,
                      fontSize: 11,
                    }}
                  >
                    ✓ {tag}
                  </Typography>
                </View>
              ))}
            </View>
          )}

          {/* Footer Row */}
          <View
            style={[
              styles.footerRow,
              {
                borderTopColor: theme.colors.borderLight,
              },
            ]}
          >
            <View style={styles.trustBadge}>
              <AppIcon name="shield" size={12} color="#10B981" />
              <Typography
                variant="caption"
                style={{
                  color: theme.colors.textSecondary,
                  fontSize: 11,
                  marginLeft: 4,
                }}
              >
                Instant Confirmation
              </Typography>
            </View>

            <View
              style={[
                styles.detailsBtn,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <Text
                style={{
                  color: theme.colors.accent,
                  fontSize: 12,
                  fontWeight: '700',
                  marginRight: 4,
                }}
              >
                View Details
              </Text>
              <AppIcon
                name="arrow-right"
                size={12}
                color={theme.colors.accent}
              />
            </View>
          </View>
        </View>
      </Card>
    </TouchableOpacity>
  );
}

export const BusinessCard = React.memo(BusinessCardComponent);

const styles = StyleSheet.create({
  touchable: {
    marginBottom: 16,
  },
  card: {
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1,
  },
  imageContainer: {
    width: '100%',
    height: 180,
    position: 'relative',
    backgroundColor: '#141416',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  topGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 60,
  },
  bottomGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 70,
  },
  topBadgeOverlay: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.95)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  verifiedBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    letterSpacing: 0.2,
  },
  sponsoredBadge: {
    backgroundColor: 'rgba(245, 158, 11, 0.92)',
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 12,
  },
  sponsoredBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
  },
  ratingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 14,
    gap: 3,
  },
  ratingText: {
    color: '#FFFFFF',
    fontSize: 11,
  },
  reviewCountText: {
    color: 'rgba(255, 255, 255, 0.75)',
    fontSize: 10,
  },
  bottomImageRow: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    right: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
  },
  pricePill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  content: {
    flex: 1,
  },
  trailMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    paddingVertical: 2,
  },
  trailMetaItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  trailMetaDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: 'rgba(150,150,150,0.4)',
    marginHorizontal: 8,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  distanceBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
  },
  highlightsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  tagChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  footerRow: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  trustBadge: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  detailsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
});
