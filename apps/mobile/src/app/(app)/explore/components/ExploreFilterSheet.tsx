import {
  reviewBusinessListingPrice,
  sortListingPricesWithinCurrency,
  listingPriceMatchesBucket,
  verifiedListingPriceBucket,
} from '../../../../utils/listingPrice';
import { serverCurrencyExponent } from '../../../../utils/bookingSnapshotMoney';
import React from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTheme } from '../../../../providers/ThemeProvider';
import { BottomSheet } from '../../../../components/ui/BottomSheet';
import { Typography } from '../../../../components/ui/Typography';
import { Button } from '../../../../components/ui/Button';
import AppIcon from '../../../../components/common/AppIcon';
import { haptics } from '../../../../utils/haptics';
import {
  Business,
  type DiscoverFilterOption,
} from '../../../../types/local.types';
import {
  useDiscoverFilters,
  useMasterBootstrap,
} from '../../../../hooks/useLocal';
import {
  CATEGORY_GROUPS,
  getBusinessDistanceKm,
  matchesCategory,
} from './categoryMatching';

export type SortOption =
  'recommended' | 'rating' | 'distance' | 'price_asc' | 'price_desc';

export type PriceRangeOption = 'all' | 'budget' | 'mid' | 'luxury';
export type RatingOption = 'all' | '4.0' | '4.5';

export interface FilterState {
  category: string;
  radiusKm: number;
  sortBy: SortOption;
  rating: RatingOption;
  priceRange: PriceRangeOption;
  verifiedOnly: boolean;
  instantOnly: boolean;
  zeroPlatformFeeOnly?: boolean;
  freeCancelOnly?: boolean;
  stayAmenities?: string[];
  vehicleClasses?: string[];
  timeWindows?: string[];
  guideLanguage?: string;
}

export const DEFAULT_EXPLORE_FILTERS: FilterState = {
  category: 'all',
  radiusKm: 25,
  sortBy: 'recommended',
  rating: 'all',
  priceRange: 'all',
  verifiedOnly: false,
  instantOnly: false,
  zeroPlatformFeeOnly: false,
  freeCancelOnly: false,
  stayAmenities: [],
  vehicleClasses: [],
  timeWindows: [],
  guideLanguage: 'all',
};

export interface ExploreFilterSheetProps {
  visible: boolean;
  onClose: () => void;
  filters: FilterState;
  onUpdateFilters: (newFilters: FilterState) => void;
  onResetFilters: () => void;
  isNearbyMode: boolean;
  resultsCount: number;
}

function collectSearchableTokens(b: Business): string {
  const svcAttrs = (b.services || [])
    .map(s =>
      [
        s.serviceName,
        s.serviceType,
        s.description,
        JSON.stringify(s.attributes || {}),
      ]
        .filter(Boolean)
        .join(' '),
    )
    .join(' ');
  const rawAmenities = Array.isArray((b as any).amenities)
    ? (b as any).amenities.join(' ')
    : '';
  return [
    b.businessName,
    b.category,
    b.description,
    rawAmenities,
    JSON.stringify((b as any).attributes || {}),
    svcAttrs,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

export function isStayCategory(cat: string): boolean {
  const c = (cat || 'all').toLowerCase();
  return (
    c === 'all' ||
    c === 'stay' ||
    ['hotel', 'resort', 'homestay', 'hostel'].includes(c)
  );
}

export function isTransportCategory(cat: string): boolean {
  const c = (cat || 'all').toLowerCase();
  return (
    c === 'all' ||
    c === 'rental' ||
    c === 'cab' ||
    ['cab', 'car_rental', 'bike_rental'].includes(c)
  );
}

export function isTourOrDiningCategory(cat: string): boolean {
  const c = (cat || 'all').toLowerCase();
  return (
    c === 'all' ||
    c === 'activity' ||
    c === 'dining' ||
    [
      'tour_guide',
      'tour_operator',
      'activity_provider',
      'restaurant',
      'cafe',
      'bakery',
    ].includes(c)
  );
}

export function countActiveFilters(filters: FilterState): number {
  let count = 0;
  if (filters.category !== 'all') count++;
  if (filters.radiusKm !== 25) count++;
  if (filters.sortBy !== 'recommended') count++;
  if (filters.rating !== 'all') count++;
  if (filters.priceRange !== 'all') count++;
  if (filters.verifiedOnly) count++;
  if (filters.instantOnly) count++;
  if (filters.zeroPlatformFeeOnly) count++;
  if (filters.freeCancelOnly) count++;
  if (filters.stayAmenities?.length) count += filters.stayAmenities.length;
  if (filters.vehicleClasses?.length) count += filters.vehicleClasses.length;
  if (filters.timeWindows?.length) count += filters.timeWindows.length;
  if (filters.guideLanguage && filters.guideLanguage !== 'all') count++;
  return count;
}

export function applyExploreFilters(
  source: Business[],
  options: {
    filters: FilterState;
    query?: string;
    activeMode: 'nearby' | 'destination';
    effectiveCoords: { lat: number; lng: number };
    priceBuckets?: DiscoverFilterOption[];
    priceCurrency?: string;
  },
): Business[] {
  const {
    filters,
    query = '',
    activeMode,
    effectiveCoords,
    priceBuckets,
    priceCurrency,
  } = options;
  let items = [...source];

  const cleanQuery = query.trim().toLowerCase();
  if (cleanQuery.length > 0) {
    items = items.filter(
      b =>
        b.businessName?.toLowerCase().includes(cleanQuery) ||
        b.city?.toLowerCase().includes(cleanQuery) ||
        b.category?.toLowerCase().includes(cleanQuery) ||
        b.address?.toLowerCase().includes(cleanQuery) ||
        b.description?.toLowerCase().includes(cleanQuery),
    );
  }

  if (filters.category && filters.category !== 'all') {
    items = items.filter(b => matchesCategory(b.category, filters.category));
  }

  if (activeMode === 'nearby') {
    items = items.filter(b => {
      const dist = getBusinessDistanceKm(b, effectiveCoords);
      if (dist === null) return true;
      return dist <= filters.radiusKm;
    });
  }

  if (filters.verifiedOnly) {
    items = items.filter(
      b =>
        Boolean((b as any).isVerified) ||
        String(b.verificationStatus || '').toUpperCase() === 'VERIFIED',
    );
  }

  if (filters.instantOnly) {
    items = items.filter(
      b =>
        (b.priceMinor && b.priceMinor > 0) ||
        (b.services && b.services.length > 0),
    );
  }

  if (filters.zeroPlatformFeeOnly) {
    items = items.filter(b => {
      const fee = (b as any).platformFeeMinor;
      return fee == null || Number(fee) === 0;
    });
  }

  if (filters.freeCancelOnly) {
    items = items.filter(b => {
      const policy = String(
        (b as any).cancellationPolicy ||
          (b.services?.[0] as any)?.cancellationPolicy ||
          'FLEXIBLE',
      ).toUpperCase();
      return policy.includes('FREE') || policy.includes('FLEX');
    });
  }

  if (filters.rating === '4.0') {
    items = items.filter(b => (b.rating || 0) >= 4.0);
  } else if (filters.rating === '4.5') {
    items = items.filter(b => (b.rating || 0) >= 4.5);
  }

  if (filters.priceRange !== 'all') {
    const selectedBucket = priceBuckets?.find(b => b.id === filters.priceRange);
    // Minor-unit bounds belong to the explicit discover currency. An unknown
    // price or different denomination is not a verified match for a budget.
    items =
      serverCurrencyExponent(priceCurrency) === null ||
      !verifiedListingPriceBucket(selectedBucket)
        ? []
        : items.filter(b =>
            listingPriceMatchesBucket(
              reviewBusinessListingPrice(b),
              priceCurrency,
              selectedBucket,
            ),
          );
  }

  if (filters.stayAmenities?.length) {
    items = items.filter(b => {
      const hay = collectSearchableTokens(b);
      return filters.stayAmenities!.every(amenity => {
        if (amenity === 'wifi')
          return (
            hay.includes('wifi') ||
            hay.includes('wi-fi') ||
            hay.includes('haswifi":true')
          );
        if (amenity === 'breakfast') return hay.includes('breakfast');
        if (amenity === 'pool') return hay.includes('pool');
        if (amenity === 'ac')
          return (
            hay.includes('"ac":true') ||
            hay.includes('air condition') ||
            hay.includes(' ac ')
          );
        if (amenity === 'smart_lock')
          return (
            hay.includes('smart') ||
            hay.includes('self check') ||
            hay.includes('keypad')
          );
        return hay.includes(amenity);
      });
    });
  }

  if (filters.vehicleClasses?.length) {
    items = items.filter(b => {
      const hay = collectSearchableTokens(b);
      return filters.vehicleClasses!.every(cls => {
        if (cls === 'two_wheeler')
          return (
            hay.includes('bike') ||
            hay.includes('scooter') ||
            hay.includes('2-wheel')
          );
        if (cls === 'tempo')
          return hay.includes('tempo') || hay.includes('traveller');
        if (cls === 'ac_only')
          return hay.includes('ac') || hay.includes('air condition');
        if (cls === 'zero_deposit')
          return hay.includes('zero deposit') || hay.includes('no deposit');
        return hay.includes(cls);
      });
    });
  }

  if (filters.timeWindows?.length) {
    items = items.filter(b => {
      const hay = collectSearchableTokens(b);
      return filters.timeWindows!.some(slot => hay.includes(slot));
    });
  }

  if (filters.guideLanguage && filters.guideLanguage !== 'all') {
    const lang = filters.guideLanguage.toLowerCase();
    items = items.filter(b => {
      const hay = collectSearchableTokens(b);
      return hay.includes(lang);
    });
  }

  if (filters.sortBy === 'rating') {
    items.sort((a, b) => (b.rating || 0) - (a.rating || 0));
  } else if (filters.sortBy === 'distance' && activeMode === 'nearby') {
    items.sort((a, b) => {
      const distA = getBusinessDistanceKm(a, effectiveCoords) ?? 9999;
      const distB = getBusinessDistanceKm(b, effectiveCoords) ?? 9999;
      return distA - distB;
    });
  } else if (
    filters.sortBy === 'price_asc' ||
    filters.sortBy === 'price_desc'
  ) {
    items = sortListingPricesWithinCurrency(
      items,
      reviewBusinessListingPrice,
      filters.sortBy === 'price_asc',
    );
  } else {
    items.sort((a, b) => {
      if (a.isSponsored && !b.isSponsored) return -1;
      if (!a.isSponsored && b.isSponsored) return 1;
      return (b.rating || 0) - (a.rating || 0);
    });
  }

  return items;
}

export function ExploreFilterSheet({
  visible,
  onClose,
  filters,
  onUpdateFilters,
  onResetFilters,
  isNearbyMode,
  resultsCount,
}: ExploreFilterSheetProps) {
  const theme = useTheme();
  const {
    priceBuckets,
    filters: discoverPriceConfig,
    categoryFilters,
    ratingThresholds,
    sortOptions,
    radiusOptionsKm,
    resolveLabel,
  } = useDiscoverFilters();
  const { activeBusinessCategories } = useMasterBootstrap();
  const priceCurrency =
    serverCurrencyExponent(discoverPriceConfig?.currency) === null
      ? null
      : discoverPriceConfig?.currency;
  const verifiedPriceBuckets = priceBuckets.filter(
    p => p.id === 'all' || (priceCurrency && verifiedListingPriceBucket(p)),
  );

  const experienceCategoryOptions = React.useMemo(() => {
    const knownAliases = new Set(
      CATEGORY_GROUPS.flatMap(g => g.aliases.map(a => a.toLowerCase())),
    );
    const dynamicExtras = activeBusinessCategories
      .filter(c => !knownAliases.has((c.slug || '').toLowerCase()))
      .map(c => ({
        id: c.slug,
        label: resolveLabel(c, undefined, c.name),
        emoji: typeof c.metadata?.emoji === 'string' ? c.metadata.emoji : '✨',
      }));
    return [
      ...CATEGORY_GROUPS.map(g => ({
        ...g,
        label: resolveLabel(g.id, undefined, g.label),
      })),
      ...dynamicExtras,
    ];
  }, [activeBusinessCategories, resolveLabel]);

  const stayAmenityOptions = categoryFilters?.DATE_RANGE || [];
  const vehicleClassOptions = categoryFilters?.ROUTE_DISPATCH || [];
  const timeWindowOptions = categoryFilters?.TIME_SLOT?.timeWindows || [];
  const guideLanguageOptions = React.useMemo(
    () => [
      {
        id: 'all',
        slug: 'all',
        label: 'Any Language',
        isActive: true,
        sortOrder: 0,
      },
      ...(categoryFilters?.TIME_SLOT?.guideLanguages || []),
    ],
    [categoryFilters?.TIME_SLOT?.guideLanguages],
  );

  const toggleMulti = (
    key: 'stayAmenities' | 'vehicleClasses' | 'timeWindows',
    val: string,
  ) => {
    haptics.selection();
    const current = filters[key] || [];
    const next = current.includes(val)
      ? current.filter(v => v !== val)
      : [...current, val];
    onUpdateFilters({ ...filters, [key]: next });
  };

  const showStaySection = isStayCategory(filters.category);
  const showTransportSection = isTransportCategory(filters.category);
  const showToursSection = isTourOrDiningCategory(filters.category);

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Smart Filters"
      subtitle="Refine stays, transport & experiences"
      snapPoints={['84%', '94%']}
      scrollable={false}
      backgroundStyle={{
        backgroundColor: theme.colors.surface,
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
      }}
      footer={
        <View
          style={[
            styles.footer,
            {
              borderTopColor: theme.colors.border,
              backgroundColor: theme.colors.surface,
            },
          ]}
        >
          <Button
            title="Reset"
            variant="secondary"
            size="lg"
            onPress={() => {
              haptics.light();
              onResetFilters();
            }}
            style={styles.resetBtn}
          />
          <Button
            title={`Show ${resultsCount} Results`}
            variant="primary"
            size="lg"
            onPress={() => {
              haptics.medium();
              onClose();
            }}
            style={styles.applyBtn}
          />
        </View>
      }
      testID="explore-filter-sheet"
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollBody}
      >
        {/* 1. Experience Category */}
        <View style={styles.section}>
          <Typography
            variant="caption"
            weight="bold"
            style={[styles.sectionTitle, { color: theme.colors.textSecondary }]}
          >
            EXPERIENCE CATEGORY
          </Typography>

          <View style={styles.chipWrap}>
            {experienceCategoryOptions.map(item => {
              const isSelected = filters.category === item.id;
              return (
                <TouchableOpacity
                  key={item.id}
                  activeOpacity={0.8}
                  onPress={() => {
                    haptics.selection();
                    onUpdateFilters({ ...filters, category: item.id });
                  }}
                  style={[
                    styles.pillChip,
                    {
                      backgroundColor: isSelected
                        ? theme.colors.primaryBg
                        : theme.colors.surfaceMuted,
                      borderColor: isSelected
                        ? theme.colors.primaryBorder
                        : theme.colors.border,
                    },
                  ]}
                >
                  <Typography variant="caption" style={{ fontSize: 13 }}>
                    {item.emoji}
                  </Typography>
                  <Typography
                    variant="caption"
                    weight={isSelected ? 'bold' : 'medium'}
                    style={{
                      color: isSelected
                        ? theme.colors.primary
                        : theme.colors.textPrimary,
                      fontSize: 12,
                    }}
                  >
                    {item.label}
                  </Typography>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* 2. Search Distance (Nearby Mode Only) */}
        {isNearbyMode ? (
          <View style={styles.section}>
            <View style={styles.sectionTitleRow}>
              <Typography
                variant="caption"
                weight="bold"
                style={[
                  styles.sectionTitle,
                  { color: theme.colors.textSecondary, marginBottom: 0 },
                ]}
              >
                SEARCH DISTANCE
              </Typography>
              <Typography
                variant="caption"
                weight="bold"
                style={{ color: theme.colors.primary }}
              >
                Within {filters.radiusKm} km
              </Typography>
            </View>

            <View style={styles.segmentedRow}>
              {radiusOptionsKm.map(r => {
                const isSelected = filters.radiusKm === r;
                return (
                  <TouchableOpacity
                    key={r}
                    onPress={() => {
                      haptics.selection();
                      onUpdateFilters({ ...filters, radiusKm: r });
                    }}
                    style={[
                      styles.segmentBtn,
                      {
                        backgroundColor: isSelected
                          ? theme.colors.primaryBg
                          : theme.colors.surfaceMuted,
                        borderColor: isSelected
                          ? theme.colors.primaryBorder
                          : theme.colors.border,
                      },
                    ]}
                  >
                    <Typography
                      variant="caption"
                      weight={isSelected ? 'bold' : 'medium'}
                      style={{
                        color: isSelected
                          ? theme.colors.primary
                          : theme.colors.textPrimary,
                        fontSize: 12,
                      }}
                    >
                      {r} km
                    </Typography>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* 3. Sort By */}
        <View style={styles.section}>
          <Typography
            variant="caption"
            weight="bold"
            style={[styles.sectionTitle, { color: theme.colors.textSecondary }]}
          >
            SORT BY
          </Typography>
          <View style={styles.chipWrap}>
            {sortOptions
              .filter(s => (isNearbyMode ? true : s.id !== 'distance'))
              .map(s => {
                const isSelected = filters.sortBy === s.id;
                return (
                  <TouchableOpacity
                    key={s.id}
                    onPress={() => {
                      haptics.selection();
                      onUpdateFilters({
                        ...filters,
                        sortBy: s.id as SortOption,
                      });
                    }}
                    style={[
                      styles.pillChip,
                      {
                        backgroundColor: isSelected
                          ? theme.colors.primaryBg
                          : theme.colors.surfaceMuted,
                        borderColor: isSelected
                          ? theme.colors.primaryBorder
                          : theme.colors.border,
                      },
                    ]}
                  >
                    <AppIcon
                      name={(s.icon || 'sparkles') as any}
                      size={13}
                      color={
                        isSelected
                          ? theme.colors.primary
                          : theme.colors.textSecondary
                      }
                    />
                    <Typography
                      variant="caption"
                      weight={isSelected ? 'bold' : 'medium'}
                      style={{
                        color: isSelected
                          ? theme.colors.primary
                          : theme.colors.textPrimary,
                        fontSize: 12,
                      }}
                    >
                      {s.id === 'price_asc'
                        ? 'Price low to high (within currency)'
                        : s.id === 'price_desc'
                          ? 'Price high to low (within currency)'
                          : resolveLabel(s)}
                    </Typography>
                  </TouchableOpacity>
                );
              })}
          </View>
        </View>

        {/* 4. Budget Presets */}
        <View style={styles.section}>
          <Typography
            variant="caption"
            weight="bold"
            style={[styles.sectionTitle, { color: theme.colors.textSecondary }]}
          >
            {priceCurrency
              ? 'BUDGET PRESETS · ' + priceCurrency
              : 'BUDGET PRESETS UNAVAILABLE'}
          </Typography>
          <View style={styles.priceGrid}>
            {verifiedPriceBuckets.map(p => {
              const isSelected = filters.priceRange === p.id;
              return (
                <TouchableOpacity
                  key={p.id}
                  activeOpacity={0.8}
                  onPress={() => {
                    haptics.selection();
                    onUpdateFilters({
                      ...filters,
                      priceRange: p.id as PriceRangeOption,
                    });
                  }}
                  style={[
                    styles.priceCard,
                    {
                      backgroundColor: isSelected
                        ? theme.colors.primaryBg
                        : theme.colors.surfaceMuted,
                      borderColor: isSelected
                        ? theme.colors.primaryBorder
                        : theme.colors.border,
                    },
                  ]}
                >
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={{
                      color: isSelected
                        ? theme.colors.primary
                        : theme.colors.textPrimary,
                      fontSize: 12,
                    }}
                  >
                    {resolveLabel(p)}
                  </Typography>
                  <Typography
                    variant="caption"
                    style={{
                      color: theme.colors.textSecondary,
                      fontSize: 10,
                      marginTop: 2,
                    }}
                  >
                    {p.sub || ''}
                  </Typography>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* 5. Minimum Rating */}
        <View style={styles.section}>
          <Typography
            variant="caption"
            weight="bold"
            style={[styles.sectionTitle, { color: theme.colors.textSecondary }]}
          >
            MINIMUM RATING
          </Typography>
          <View style={styles.segmentedRow}>
            {ratingThresholds.map(r => {
              const isSelected = filters.rating === r.id;
              return (
                <TouchableOpacity
                  key={r.id}
                  onPress={() => {
                    haptics.selection();
                    onUpdateFilters({
                      ...filters,
                      rating: r.id as RatingOption,
                    });
                  }}
                  style={[
                    styles.segmentBtn,
                    {
                      backgroundColor: isSelected
                        ? theme.colors.primaryBg
                        : theme.colors.surfaceMuted,
                      borderColor: isSelected
                        ? theme.colors.primaryBorder
                        : theme.colors.border,
                    },
                  ]}
                >
                  <Typography
                    variant="caption"
                    weight={isSelected ? 'bold' : 'medium'}
                    style={{
                      color: isSelected
                        ? theme.colors.primary
                        : theme.colors.textPrimary,
                      fontSize: 12,
                    }}
                  >
                    {resolveLabel(r)}
                  </Typography>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* 6. Category-Adaptive: Stays (DATE_RANGE) */}
        {showStaySection ? (
          <View style={styles.section} testID="filter-section-stays">
            <Typography
              variant="caption"
              weight="bold"
              style={[
                styles.sectionTitle,
                { color: theme.colors.textSecondary },
              ]}
            >
              STAY AMENITIES & CHECK-IN
            </Typography>
            <View style={styles.chipWrap}>
              {stayAmenityOptions.map(opt => {
                const active = Boolean(filters.stayAmenities?.includes(opt.id));
                return (
                  <TouchableOpacity
                    key={opt.id}
                    onPress={() => toggleMulti('stayAmenities', opt.id)}
                    style={[
                      styles.pillChip,
                      {
                        backgroundColor: active
                          ? theme.colors.primaryBg
                          : theme.colors.surfaceMuted,
                        borderColor: active
                          ? theme.colors.primaryBorder
                          : theme.colors.border,
                      },
                    ]}
                  >
                    <AppIcon
                      name={(opt.icon || 'check') as any}
                      size={13}
                      color={
                        active
                          ? theme.colors.primary
                          : theme.colors.textSecondary
                      }
                    />
                    <Typography
                      variant="caption"
                      weight={active ? 'bold' : 'medium'}
                      style={{
                        color: active
                          ? theme.colors.primary
                          : theme.colors.textPrimary,
                        fontSize: 12,
                      }}
                    >
                      {resolveLabel(opt)}
                    </Typography>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* 7. Category-Adaptive: Taxis & Rentals (ROUTE_DISPATCH / Rentals) */}
        {showTransportSection ? (
          <View style={styles.section} testID="filter-section-transport">
            <Typography
              variant="caption"
              weight="bold"
              style={[
                styles.sectionTitle,
                { color: theme.colors.textSecondary },
              ]}
            >
              TAXIS & RENTALS
            </Typography>
            <View style={styles.chipWrap}>
              {vehicleClassOptions.map(opt => {
                const active = Boolean(
                  filters.vehicleClasses?.includes(opt.id),
                );
                return (
                  <TouchableOpacity
                    key={opt.id}
                    onPress={() => toggleMulti('vehicleClasses', opt.id)}
                    style={[
                      styles.pillChip,
                      {
                        backgroundColor: active
                          ? theme.colors.primaryBg
                          : theme.colors.surfaceMuted,
                        borderColor: active
                          ? theme.colors.primaryBorder
                          : theme.colors.border,
                      },
                    ]}
                  >
                    <AppIcon
                      name={(opt.icon || 'car') as any}
                      size={13}
                      color={
                        active
                          ? theme.colors.primary
                          : theme.colors.textSecondary
                      }
                    />
                    <Typography
                      variant="caption"
                      weight={active ? 'bold' : 'medium'}
                      style={{
                        color: active
                          ? theme.colors.primary
                          : theme.colors.textPrimary,
                        fontSize: 12,
                      }}
                    >
                      {resolveLabel(opt)}
                    </Typography>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* 8. Category-Adaptive: Tours & Dining (TIME_SLOT) */}
        {showToursSection ? (
          <View style={styles.section} testID="filter-section-tours">
            <Typography
              variant="caption"
              weight="bold"
              style={[
                styles.sectionTitle,
                { color: theme.colors.textSecondary },
              ]}
            >
              TOURS & DINING SLOTS
            </Typography>
            <View style={styles.chipWrap}>
              {timeWindowOptions.map(opt => {
                const active = Boolean(filters.timeWindows?.includes(opt.id));
                return (
                  <TouchableOpacity
                    key={opt.id}
                    onPress={() => toggleMulti('timeWindows', opt.id)}
                    style={[
                      styles.pillChip,
                      {
                        backgroundColor: active
                          ? theme.colors.primaryBg
                          : theme.colors.surfaceMuted,
                        borderColor: active
                          ? theme.colors.primaryBorder
                          : theme.colors.border,
                      },
                    ]}
                  >
                    <AppIcon
                      name={(opt.icon || 'clock') as any}
                      size={13}
                      color={
                        active
                          ? theme.colors.primary
                          : theme.colors.textSecondary
                      }
                    />
                    <Typography
                      variant="caption"
                      weight={active ? 'bold' : 'medium'}
                      style={{
                        color: active
                          ? theme.colors.primary
                          : theme.colors.textPrimary,
                        fontSize: 12,
                      }}
                    >
                      {resolveLabel(opt)}
                    </Typography>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={[styles.chipWrap, { marginTop: 10 }]}>
              {guideLanguageOptions.map(lang => {
                const active = (filters.guideLanguage || 'all') === lang.id;
                return (
                  <TouchableOpacity
                    key={lang.id}
                    onPress={() => {
                      haptics.selection();
                      onUpdateFilters({ ...filters, guideLanguage: lang.id });
                    }}
                    style={[
                      styles.pillChip,
                      {
                        backgroundColor: active
                          ? theme.colors.primaryBg
                          : theme.colors.surfaceMuted,
                        borderColor: active
                          ? theme.colors.primaryBorder
                          : theme.colors.border,
                      },
                    ]}
                  >
                    <AppIcon
                      name="globe"
                      size={12}
                      color={
                        active
                          ? theme.colors.primary
                          : theme.colors.textSecondary
                      }
                    />
                    <Typography
                      variant="caption"
                      weight={active ? 'bold' : 'medium'}
                      style={{
                        color: active
                          ? theme.colors.primary
                          : theme.colors.textPrimary,
                        fontSize: 12,
                      }}
                    >
                      {resolveLabel(lang)}
                    </Typography>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* 9. Trust & Booking Guarantees */}
        <View style={styles.section}>
          <Typography
            variant="caption"
            weight="bold"
            style={[styles.sectionTitle, { color: theme.colors.textSecondary }]}
          >
            TRUST & GUARANTEES
          </Typography>

          <View
            style={[
              styles.toggleCard,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <View style={styles.toggleTextCol}>
              <View style={styles.toggleRowHeader}>
                <AppIcon name="shield" size={15} color={theme.colors.success} />
                <Typography
                  variant="body"
                  weight="bold"
                  style={{
                    color: theme.colors.textPrimary,
                    fontSize: 13,
                    marginLeft: 6,
                  }}
                >
                  Verified Organization Only
                </Typography>
              </View>
              <Typography
                variant="caption"
                style={{
                  color: theme.colors.textSecondary,
                  fontSize: 11,
                  marginTop: 2,
                }}
              >
                Show KYB-verified storefronts & portfolios only
              </Typography>
            </View>

            <Switch
              value={filters.verifiedOnly}
              onValueChange={val => {
                haptics.selection();
                onUpdateFilters({ ...filters, verifiedOnly: val });
              }}
              trackColor={{
                false: theme.colors.border,
                true: theme.colors.primary,
              }}
              thumbColor={theme.colors.white}
            />
          </View>

          <View
            style={[
              styles.toggleCard,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                marginTop: 8,
              },
            ]}
          >
            <View style={styles.toggleTextCol}>
              <View style={styles.toggleRowHeader}>
                <AppIcon name="zap" size={15} color={theme.colors.primary} />
                <Typography
                  variant="body"
                  weight="bold"
                  style={{
                    color: theme.colors.textPrimary,
                    fontSize: 13,
                    marginLeft: 6,
                  }}
                >
                  Instant Confirm Only
                </Typography>
              </View>
              <Typography
                variant="caption"
                style={{
                  color: theme.colors.textSecondary,
                  fontSize: 11,
                  marginTop: 2,
                }}
              >
                Ready for instant quotes & immediate booking
              </Typography>
            </View>

            <Switch
              value={filters.instantOnly}
              onValueChange={val => {
                haptics.selection();
                onUpdateFilters({ ...filters, instantOnly: val });
              }}
              trackColor={{
                false: theme.colors.border,
                true: theme.colors.primary,
              }}
              thumbColor={theme.colors.white}
            />
          </View>
        </View>
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheetRadius: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  scrollBody: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 24,
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 11,
    letterSpacing: 0.8,
    marginBottom: 10,
    textTransform: 'uppercase',
  },
  sectionTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pillChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  segmentedRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  priceGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  priceCard: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 14,
    borderWidth: 1,
  },
  toggleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  toggleTextCol: {
    flex: 1,
    paddingRight: 10,
  },
  toggleRowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: Platform.OS === 'web' ? 1 : StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 10,
  },
  resetBtn: {
    minWidth: 96,
    borderRadius: 9999,
  },
  applyBtn: {
    flex: 1,
    borderRadius: 9999,
  },
});

export default ExploreFilterSheet;
