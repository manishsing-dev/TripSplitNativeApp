import React, {
  useState,
  useMemo,
  useEffect,
  useRef,
  useCallback,
} from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Platform,
  Animated,
} from 'react-native';
import { router } from 'expo-router';
import { useTheme } from '../../providers/ThemeProvider';
import { Typography } from '../ui/Typography';
import { Badge } from '../ui/Badge';
import { Card } from '../ui/Card';
import AppIcon from '../common/AppIcon';
import GlobalLoader from '../common/GlobalLoader';
import { useNearbyBusinesses } from '../../hooks/useLocal';
import { Business } from '../../types/local.types';
import {
  reviewBusinessListingPrice,
  formatListingPrice,
} from '../../utils/listingPrice';
import { haptics } from '../../utils/haptics';

type CategoryKey = 'ALL' | 'STAY' | 'DINING' | 'RENTAL' | 'ACTIVITY';

const CATEGORY_CHIPS: ReadonlyArray<{
  key: CategoryKey;
  label: string;
  emoji: string;
}> = [
  { key: 'ALL', label: 'All', emoji: '✨' },
  { key: 'STAY', label: 'Stays', emoji: '🏨' },
  { key: 'DINING', label: 'Dining', emoji: '🍽️' },
  { key: 'RENTAL', label: 'Rentals', emoji: '🛵' },
  { key: 'ACTIVITY', label: 'Activities', emoji: '🏄' },
];

const CATEGORY_GROUPS: Record<Exclude<CategoryKey, 'ALL'>, string[]> = {
  STAY: ['STAY', 'HOTEL', 'RESORT', 'HOMESTAY', 'HOSTEL'],
  DINING: ['DINING', 'RESTAURANT', 'CAFE', 'BAKERY'],
  RENTAL: ['RENTAL', 'BIKE_RENTAL', 'CAR_RENTAL', 'CAB', 'TAXI'],
  ACTIVITY: ['ACTIVITY', 'TOUR_GUIDE', 'TOUR_OPERATOR', 'ACTIVITY_PROVIDER'],
};

const FALLBACK_IMAGE =
  'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=600';

function matchCategoryGroup(
  rawCategory?: string,
): Exclude<CategoryKey, 'ALL'> | null {
  const normalized = (rawCategory || '').toUpperCase().trim();
  for (const [groupKey, values] of Object.entries(CATEGORY_GROUPS) as Array<
    [Exclude<CategoryKey, 'ALL'>, string[]]
  >) {
    if (values.includes(normalized)) {
      return groupKey;
    }
  }
  return null;
}

function formatCategoryLabel(rawCategory?: string): string {
  if (!rawCategory) return 'Spot';
  return rawCategory
    .toLowerCase()
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

interface LocationVendorSuggestionsProps {
  latitude?: number;
  longitude?: number;
  locationName?: string;
  radiusKm?: number;
  title?: string;
  onAddToNotes?: (business: Business) => void;
  compact?: boolean;
}

export function LocationVendorSuggestions({
  latitude,
  longitude,
  locationName,
  radiusKm = 15,
  title,
  onAddToNotes,
  compact = false,
}: LocationVendorSuggestionsProps) {
  const theme = useTheme();
  const [selectedCategory, setSelectedCategory] = useState<CategoryKey>('ALL');
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Subtle pulse animation for skeleton loading cards
  const pulseAnim = useRef(new Animated.Value(0.45)).current;

  const hasCoords =
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    !isNaN(latitude) &&
    !isNaN(longitude) &&
    (latitude !== 0 || longitude !== 0);

  const { data: businesses = [], isLoading } = useNearbyBusinesses(
    hasCoords ? latitude : undefined,
    hasCoords ? longitude : undefined,
    radiusKm,
  );

  useEffect(() => {
    if (!isLoading) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.85,
          duration: 750,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.45,
          duration: 750,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [isLoading, pulseAnim]);

  // Single-pass computation for both category counts and filtered items
  const { categoryCounts, filteredBusinesses } = useMemo(() => {
    const counts: Record<CategoryKey, number> = {
      ALL: businesses.length,
      STAY: 0,
      DINING: 0,
      RENTAL: 0,
      ACTIVITY: 0,
    };

    const filtered: Business[] = [];

    businesses.forEach((b: any) => {
      const group = matchCategoryGroup(b.category);
      if (group) {
        counts[group] += 1;
      }
      if (selectedCategory === 'ALL' || group === selectedCategory) {
        filtered.push(b);
      }
    });

    return { categoryCounts: counts, filteredBusinesses: filtered };
  }, [businesses, selectedCategory]);

  const handleSelectCategory = useCallback((key: CategoryKey) => {
    haptics.selection();
    setSelectedCategory(key);
  }, []);

  const handleAddBusiness = useCallback(
    (business: Business, id: string) => {
      if (!onAddToNotes) return;
      haptics.success();
      setAddedIds(prev => ({ ...prev, [id]: true }));
      onAddToNotes(business);
    },
    [onAddToNotes],
  );

  if (!hasCoords) {
    return null;
  }

  const cardWidth = compact ? 216 : 254;
  const cardGap = 12;
  const imageHeight = compact ? 98 : 122;

  const headerTitle =
    title ||
    (locationName
      ? `Verified Spots Near ${locationName}`
      : 'Verified Spots Near Your Pin');

  return (
    <View style={styles.container}>
      {/* Section Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View
            style={[
              styles.iconBadge,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <AppIcon name="compass" size={16} color={theme.colors.accent} />
          </View>
          <View style={styles.headerTextWrap}>
            <Typography
              variant="body"
              weight="bold"
              numberOfLines={1}
              style={{ color: theme.colors.textPrimary, letterSpacing: -0.2 }}
            >
              {headerTitle}
            </Typography>
            <Typography
              variant="caption"
              numberOfLines={1}
              style={{ color: theme.colors.textSecondary, marginTop: 1 }}
            >
              Curated local partners • Within {radiusKm} km
            </Typography>
          </View>
        </View>

        {!isLoading && businesses.length > 0 && (
          <Badge label={`${businesses.length} Verified`} variant="verified" />
        )}
      </View>

      {/* Category Filter Pills */}
      {!isLoading && businesses.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryChipsScroll}
        >
          {CATEGORY_CHIPS.map(chip => {
            const count = categoryCounts[chip.key];
            const isSelected = selectedCategory === chip.key;
            const isEmpty = count === 0 && chip.key !== 'ALL';

            return (
              <TouchableOpacity
                key={chip.key}
                activeOpacity={0.78}
                onPress={() => handleSelectCategory(chip.key)}
                style={[
                  styles.categoryChip,
                  {
                    backgroundColor: isSelected
                      ? theme.colors.accent
                      : theme.colors.surface,
                    borderColor: isSelected
                      ? theme.colors.accent
                      : theme.colors.border,
                    opacity: isEmpty && !isSelected ? 0.55 : 1,
                  },
                ]}
              >
                <Typography
                  variant="caption"
                  weight={isSelected ? 'bold' : 'medium'}
                  style={{
                    color: isSelected
                      ? theme.colors.accentOn
                      : theme.colors.textSecondary,
                    fontSize: 12,
                  }}
                >
                  {chip.emoji} {chip.label}
                </Typography>

                {count > 0 && (
                  <View
                    style={[
                      styles.chipCountPill,
                      {
                        backgroundColor: isSelected
                          ? 'rgba(0, 0, 0, 0.16)'
                          : theme.colors.surfaceElevated,
                      },
                    ]}
                  >
                    <Typography
                      variant="caption"
                      weight="bold"
                      style={{
                        color: isSelected
                          ? theme.colors.accentOn
                          : theme.colors.textSecondary,
                        fontSize: 10,
                      }}
                    >
                      {count}
                    </Typography>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {/* High-End Skeleton Loading State */}
      {isLoading && (
        <View>
          <View style={styles.loadingStatusRow}>
            <GlobalLoader
              variant="inline"
              size="small"
              color={theme.colors.accent}
            />
            <Typography
              variant="caption"
              style={{ color: theme.colors.textSecondary, marginLeft: 8 }}
            >
              Scanning within {radiusKm} km for stays, dining & experiences...
            </Typography>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            scrollEnabled={false}
            contentContainerStyle={styles.scrollList}
          >
            {[0, 1].map(item => (
              <Animated.View
                key={item}
                style={[
                  styles.suggestionCard,
                  {
                    width: cardWidth,
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.borderLight,
                    opacity: pulseAnim,
                  },
                ]}
              >
                <View
                  style={[
                    styles.skeletonBlock,
                    {
                      height: imageHeight,
                      backgroundColor: theme.colors.borderLight,
                    },
                  ]}
                />
                <View style={styles.cardDetails}>
                  <View
                    style={[
                      styles.skeletonLine,
                      {
                        width: '72%',
                        height: 14,
                        backgroundColor: theme.colors.borderLight,
                      },
                    ]}
                  />
                  <View
                    style={[
                      styles.skeletonLine,
                      {
                        width: '45%',
                        height: 11,
                        marginTop: 8,
                        backgroundColor: theme.colors.borderLight,
                      },
                    ]}
                  />
                  <View
                    style={[
                      styles.cardFooter,
                      { borderTopColor: theme.colors.borderLight },
                    ]}
                  >
                    <View
                      style={[
                        styles.skeletonLine,
                        {
                          width: 68,
                          height: 12,
                          backgroundColor: theme.colors.borderLight,
                        },
                      ]}
                    />
                    <View
                      style={[
                        styles.skeletonLine,
                        {
                          width: 78,
                          height: 24,
                          borderRadius: 8,
                          backgroundColor: theme.colors.borderLight,
                        },
                      ]}
                    />
                  </View>
                </View>
              </Animated.View>
            ))}
          </ScrollView>
        </View>
      )}

      {/* Empty Area State */}
      {!isLoading && businesses.length === 0 && (
        <Card variant="outlined" padding={16} style={styles.emptyCard}>
          <View style={styles.emptyContent}>
            <View
              style={[
                styles.emptyIconCircle,
                { backgroundColor: `${theme.colors.textTertiary}14` },
              ]}
            >
              <AppIcon
                name="map-pin"
                size={18}
                color={theme.colors.textSecondary}
              />
            </View>
            <View style={styles.emptyTextContainer}>
              <Typography
                variant="caption"
                weight="bold"
                style={{ color: theme.colors.textPrimary }}
              >
                No verified partners right at this pin yet
              </Typography>
              <Typography
                variant="caption"
                style={{
                  color: theme.colors.textTertiary,
                  marginTop: 2,
                  lineHeight: 16,
                }}
              >
                You can still save this coordinate and explore up to 50 km in
                the Explore tab.
              </Typography>
            </View>
          </View>
        </Card>
      )}

      {/* Empty Filtered Category State with 1-Tap Reset */}
      {!isLoading &&
        businesses.length > 0 &&
        filteredBusinesses.length === 0 && (
          <Card variant="outlined" padding={16} style={styles.noCategoryCard}>
            <View style={styles.noCategoryRow}>
              <Typography
                variant="caption"
                style={{ color: theme.colors.textSecondary, flex: 1 }}
              >
                No {selectedCategory.toLowerCase()} spots within {radiusKm} km.
              </Typography>
              <TouchableOpacity
                onPress={() => handleSelectCategory('ALL')}
                style={[
                  styles.resetFilterBtn,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{ color: theme.colors.accent, fontSize: 11 }}
                >
                  Show All ({businesses.length})
                </Typography>
              </TouchableOpacity>
            </View>
          </Card>
        )}

      {/* Horizontal Snapping Vendor Carousel */}
      {!isLoading && filteredBusinesses.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          snapToInterval={cardWidth + cardGap}
          snapToAlignment="start"
          contentContainerStyle={styles.scrollList}
        >
          {filteredBusinesses.map((business: any) => {
            const coverMedia =
              business.media?.find(
                (m: any) =>
                  m.mediaType === 'cover' || m.moderationStatus === 'APPROVED',
              ) || business.media?.[0];

            const isImageFailed = failedImages[business.id];
            const imageUrl =
              !isImageFailed && coverMedia?.url
                ? coverMedia.url
                : FALLBACK_IMAGE;

            const isAdded = Boolean(addedIds[business.id]);

            return (
              <TouchableOpacity
                key={business.id}
                activeOpacity={0.9}
                onPress={() => {
                  haptics.light();
                  router.push(`/(app)/explore/business/${business.id}` as any);
                }}
                style={[
                  styles.suggestionCard,
                  {
                    width: cardWidth,
                    backgroundColor: theme.colors.surface,
                    borderColor: isAdded
                      ? theme.colors.accent
                      : theme.colors.border,
                  },
                ]}
              >
                {/* Cover Media & Floating Badges */}
                <View style={[styles.imageWrapper, { height: imageHeight }]}>
                  <Image
                    source={{ uri: imageUrl }}
                    style={styles.image}
                    resizeMode="cover"
                    onError={() =>
                      setFailedImages(prev => ({
                        ...prev,
                        [business.id]: true,
                      }))
                    }
                  />

                  {/* Top Row Overlay: Category & Rating */}
                  <View style={styles.imageTopOverlay}>
                    <View style={styles.categoryPill}>
                      <Typography
                        variant="caption"
                        weight="bold"
                        style={styles.categoryPillText}
                      >
                        {formatCategoryLabel(business.category)}
                      </Typography>
                    </View>

                    {business.rating !== undefined && business.rating > 0 && (
                      <View style={styles.floatingRatingPill}>
                        <AppIcon name="star" size={11} color="#FBBF24" />
                        <Typography
                          variant="caption"
                          weight="bold"
                          style={styles.floatingRatingText}
                        >
                          {Number(business.rating).toFixed(1)}
                        </Typography>
                      </View>
                    )}
                  </View>

                  {/* Bottom Left Overlay: Distance */}
                  {business.distanceKm !== undefined && (
                    <View style={styles.distancePill}>
                      <AppIcon name="map-pin" size={10} color="#E2E8F0" />
                      <Typography
                        variant="caption"
                        weight="medium"
                        style={styles.distancePillText}
                      >
                        {Number(business.distanceKm).toFixed(1)} km away
                      </Typography>
                    </View>
                  )}
                </View>

                {/* Card Body */}
                <View style={styles.cardDetails}>
                  <Typography
                    variant="body"
                    weight="bold"
                    numberOfLines={1}
                    style={{
                      color: theme.colors.textPrimary,
                      fontSize: compact ? 14 : 15,
                      letterSpacing: -0.2,
                    }}
                  >
                    {business.businessName}
                  </Typography>

                  {business.shortDescription || business.address ? (
                    <Typography
                      variant="caption"
                      numberOfLines={1}
                      style={{
                        color: theme.colors.textSecondary,
                        marginTop: 2,
                        fontSize: 11,
                      }}
                    >
                      {business.shortDescription || business.address}
                    </Typography>
                  ) : null}

                  {/* Price & Quick Action Footer */}
                  <View
                    style={[
                      styles.cardFooter,
                      { borderTopColor: theme.colors.borderLight },
                    ]}
                  >
                    <View style={styles.priceColumn}>
                      {reviewBusinessListingPrice(business) ? (
                        <>
                          <Typography
                            variant="caption"
                            style={{
                              color: theme.colors.textTertiary,
                              fontSize: 10,
                            }}
                          >
                            Starting from
                          </Typography>
                          <Typography
                            variant="caption"
                            weight="bold"
                            style={{
                              color: theme.colors.textPrimary,
                              fontSize: 13,
                            }}
                          >
                            {formatListingPrice(
                              reviewBusinessListingPrice(business),
                            )}
                          </Typography>
                        </>
                      ) : (
                        <Typography
                          variant="caption"
                          weight="medium"
                          style={{
                            color: theme.colors.textTertiary,
                            fontSize: 11,
                          }}
                        >
                          Rates on request
                        </Typography>
                      )}
                    </View>

                    {onAddToNotes && (
                      <TouchableOpacity
                        activeOpacity={0.75}
                        onPress={e => {
                          e.stopPropagation();
                          handleAddBusiness(business, business.id);
                        }}
                        style={[
                          styles.addNoteBtn,
                          {
                            backgroundColor: isAdded
                              ? theme.colors.accent
                              : theme.colors.surfaceElevated,
                            borderWidth: 1,
                            borderColor: isAdded
                              ? theme.colors.accent
                              : theme.colors.border,
                          },
                        ]}
                      >
                        <AppIcon
                          name={isAdded ? 'check' : 'plus'}
                          size={12}
                          color={
                            isAdded
                              ? theme.colors.accentOn
                              : theme.colors.accent
                          }
                        />
                        <Typography
                          variant="caption"
                          weight="bold"
                          style={{
                            color: isAdded
                              ? theme.colors.accentOn
                              : theme.colors.accent,
                            fontSize: 11,
                            marginLeft: 4,
                          }}
                        >
                          {isAdded ? 'Added' : 'Add to Notes'}
                        </Typography>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 14,
    marginBottom: 6,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  headerTextWrap: {
    flex: 1,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  categoryChipsScroll: {
    paddingVertical: 4,
    gap: 8,
    marginBottom: 8,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    gap: 6,
  },
  chipCountPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
    minWidth: 18,
    alignItems: 'center',
  },
  loadingStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  skeletonBlock: {
    width: '100%',
  },
  skeletonLine: {
    borderRadius: 6,
  },
  emptyCard: {
    marginTop: 4,
    borderRadius: 14,
  },
  emptyContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  emptyIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyTextContainer: {
    flex: 1,
    marginLeft: 12,
  },
  noCategoryCard: {
    marginTop: 4,
    borderRadius: 12,
  },
  noCategoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  resetFilterBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  scrollList: {
    paddingVertical: 6,
    gap: 12,
  },
  suggestionCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.08,
        shadowRadius: 10,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  imageWrapper: {
    width: '100%',
    position: 'relative',
    backgroundColor: '#141416',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  imageTopOverlay: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  categoryPill: {
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  categoryPillText: {
    color: '#FFFFFF',
    fontSize: 10,
    letterSpacing: 0.2,
  },
  floatingRatingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    gap: 3,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  floatingRatingText: {
    color: '#FFFFFF',
    fontSize: 10,
  },
  distancePill: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
    gap: 4,
  },
  distancePillText: {
    color: '#F8FAFC',
    fontSize: 10,
  },
  cardDetails: {
    padding: 12,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  priceColumn: {
    flex: 1,
    marginRight: 8,
  },
  addNoteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
});
