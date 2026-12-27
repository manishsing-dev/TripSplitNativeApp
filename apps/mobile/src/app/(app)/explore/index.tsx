// apps/mobile/src/app/(app)/explore/index.tsx
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  TouchableOpacity,
  Platform,
  Image,
  ListRenderItem,
  Linking,
  ScrollView,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Location from 'expo-location';
import { LinearGradient } from 'expo-linear-gradient';
import { tabularNumbersStyle } from '@tripsplit/design-system';
import { useTheme } from '../../../providers/ThemeProvider';
import { Typography } from '../../../components/ui/Typography';
import { GlobalBackground } from '../../../components/ui/GlobalBackground';
import { EmptyState } from '../../../components/ui/EmptyState';
import AppIcon from '../../../components/common/AppIcon';
import {
  ServiceCardSkeleton,
  UniversalServiceCard,
} from '../../../components/local';
import {
  useNearbyBusinesses,
  useDestinationBusinesses,
  useMasterDestinations,
  useDiscoverFilters,
  useMasterBootstrap,
} from '../../../hooks/useLocal';
import { useMyTrips } from '../../../hooks/useTrips';
import { useWishlistStore } from '../../../stores/wishlist.store';
import { Business } from '../../../types/local.types';
import { appAlert } from '../../../utils/dialog';
import { haptics } from '../../../utils/haptics';
import { resolveMediaUri } from '../../../utils/formatters';
import { getBusinessSpotlightPicks } from '../../../utils/businessSelectors';
import {
  CATEGORY_GROUPS,
  ExploreCityPicker,
  ExploreFilterSheet,
  DEFAULT_EXPLORE_FILTERS,
  applyExploreFilters,
  countActiveFilters,
  FilterState,
  getBusinessDistanceKm,
  BentoSearchCard,
  type BentoSearchState,
} from './components';

// Default fallback coordinates: Goa (15.2993, 74.1240)
const DEFAULT_COORDS = { lat: 15.2993, lng: 74.124 };

const DEFAULT_FILTERS: FilterState = DEFAULT_EXPLORE_FILTERS;

/** Cross-platform location fetcher (Native Expo Location + Web Geolocation) */
async function fetchUserLocation(): Promise<{
  lat: number;
  lng: number;
} | null> {
  try {
    if (
      Platform.OS === 'web' &&
      typeof navigator !== 'undefined' &&
      navigator.geolocation
    ) {
      return await new Promise(resolve => {
        navigator.geolocation.getCurrentPosition(
          pos =>
            resolve({
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
            }),
          () => resolve(null),
          { timeout: 8000, enableHighAccuracy: true },
        );
      });
    }

    if (
      Location &&
      typeof Location.requestForegroundPermissionsAsync === 'function'
    ) {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (
        status === 'granted' &&
        typeof Location.getCurrentPositionAsync === 'function'
      ) {
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        if (loc?.coords) {
          return { lat: loc.coords.latitude, lng: loc.coords.longitude };
        }
      }
    }
  } catch (err) {
    console.log('Location detection failed, using fallback', err);
  }
  return null;
}

export interface TripPrefillContext {
  tripId: string;
  title: string;
  city?: string;
  checkIn?: string;
  checkOut?: string;
  guests?: string;
}

export function extractTripPrefillParams(trip: any): TripPrefillContext | null {
  if (!trip) return null;
  const tripId = trip._id || trip.id;
  if (!tripId) return null;
  const rawCity =
    trip.destination?.city ||
    trip.destination?.name ||
    trip.city ||
    (typeof trip.destination === 'string'
      ? trip.destination.split(',')[0].trim()
      : undefined);
  const startRaw = trip.startDate || trip.dates?.startDate;
  const endRaw = trip.endDate || trip.dates?.endDate;
  const membersCount = Array.isArray(trip.members)
    ? trip.members.length
    : trip.memberCount || trip.guestsCount;

  return {
    tripId: String(tripId),
    title: trip.title || trip.name || 'Trip',
    city: rawCity ? String(rawCity).trim() : undefined,
    checkIn: startRaw ? String(startRaw).slice(0, 10) : undefined,
    checkOut: endRaw ? String(endRaw).slice(0, 10) : undefined,
    guests: membersCount ? String(membersCount) : undefined,
  };
}

export default function ExploreScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { data: myTripsData } = useMyTrips();
  const userTrips = useMemo(() => {
    const raw =
      myTripsData?.pages?.flatMap((p: any) => p?.trips || []) ||
      (myTripsData as any)?.trips ||
      [];
    return Array.isArray(raw) ? raw.slice(0, 8) : [];
  }, [myTripsData]);
  const [activeTripContext, setActiveTripContext] =
    useState<TripPrefillContext | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeMode, setActiveMode] = useState<'nearby' | 'destination'>(
    'nearby',
  );
  const [selectedCity, setSelectedCity] = useState<string>('Goa');
  const [selectedCountry, setSelectedCountry] = useState<string>('India');
  const [bentoSearch, setBentoSearch] = useState<BentoSearchState>({
    checkInDate: new Date(),
    checkOutDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
    guests: 2,
    units: 1,
    slotWindow: 'Anytime',
  });

  // Filter State & Retention Toggles
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [showPerPersonSplit, setShowPerPersonSplit] = useState(false);
  const favoriteIds = useWishlistStore(s => s.favoriteIds);

  // Sticky Scroll Reveal (60fps Reanimated interpolation)
  const scrollY = useSharedValue(0);
  const scrollHandler = useAnimatedScrollHandler({
    onScroll: event => {
      scrollY.value = event.contentOffset.y;
    },
  });
  const stickyHeaderStyle = useAnimatedStyle(() => {
    const opacity = interpolate(
      scrollY.value,
      [150, 220],
      [0, 1],
      Extrapolation.CLAMP,
    );
    const translateY = interpolate(
      scrollY.value,
      [150, 220],
      [-14, 0],
      Extrapolation.CLAMP,
    );
    return {
      opacity,
      transform: [{ translateY }],
    };
  });

  // User Location State
  const [userCoords, setUserCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [isLiveGPS, setIsLiveGPS] = useState(false);
  const [isLocating, setIsLocating] = useState(false);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Auto-detect GPS location on mount
  useEffect(() => {
    let isMounted = true;
    setIsLocating(true);
    fetchUserLocation().then(coords => {
      if (!isMounted) return;
      setIsLocating(false);
      if (coords) {
        setUserCoords(coords);
        setIsLiveGPS(true);
        setActiveMode('nearby');
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  const handleRequestGPS = useCallback(async () => {
    haptics.medium();
    setIsLocating(true);
    const coords = await fetchUserLocation();
    setIsLocating(false);
    if (coords) {
      setUserCoords(coords);
      setIsLiveGPS(true);
      setActiveMode('nearby');
    } else {
      appAlert(
        'GPS Location',
        'Could not access current GPS coordinates. Showing spots in default location (Goa), or explore by popular destination cities.',
      );
      if (!userCoords) {
        setUserCoords(DEFAULT_COORDS);
      }
      setActiveMode('nearby');
    }
  }, [userCoords]);

  const effectiveCoords = userCoords || DEFAULT_COORDS;

  // --- Nearby businesses (GPS mode) ---
  const {
    data: nearbyBusinesses = [],
    isLoading: isLoadingNearby,
    refetch: refetchNearby,
  } = useNearbyBusinesses(
    activeMode === 'nearby' ? effectiveCoords.lat : undefined,
    activeMode === 'nearby' ? effectiveCoords.lng : undefined,
    filters.radiusKm,
  );

  // --- Destination businesses (City mode) ---
  const {
    data: destBusinesses = [],
    isLoading: isLoadingDest,
    refetch: refetchDest,
  } = useDestinationBusinesses(
    activeMode === 'destination' ? selectedCity : undefined,
    selectedCountry,
  );

  const { data: destinations = [] } = useMasterDestinations();

  const activeList: Business[] = useMemo(() => {
    const list = activeMode === 'nearby' ? nearbyBusinesses : destBusinesses;
    return Array.isArray(list) ? list : [];
  }, [activeMode, nearbyBusinesses, destBusinesses]);

  const {
    priceBuckets,
    quickFilters,
    resolveLabel,
    filters: discoverPriceConfig,
  } = useDiscoverFilters();
  const { activeBusinessCategories } = useMasterBootstrap();

  // Filter & Sort Logic (Unified with ExploreFilterSheet)
  const displayBusinesses = useMemo(
    () =>
      applyExploreFilters(activeList, {
        filters,
        query: debouncedQuery,
        activeMode,
        effectiveCoords,
        priceBuckets,
        priceCurrency: discoverPriceConfig?.currency,
      }),
    [
      activeList,
      debouncedQuery,
      filters,
      activeMode,
      effectiveCoords,
      priceBuckets,
      discoverPriceConfig?.currency,
    ],
  );

  const exploreCategories = useMemo(() => {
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

  // Active filter count calculation
  const activeFilterCount = useMemo(
    () => countActiveFilters(filters),
    [filters],
  );

  const effectiveSplitCount = useMemo(
    () =>
      Math.max(
        1,
        Number(activeTripContext?.guests || bentoSearch.guests || 1) || 1,
      ),
    [activeTripContext?.guests, bentoSearch.guests],
  );

  const savedBusinesses = useMemo(() => {
    if (!favoriteIds.length) return [];
    return activeList.filter(
      b =>
        favoriteIds.includes(b.id) ||
        (b.services?.[0]?.id && favoriteIds.includes(b.services[0].id)),
    );
  }, [activeList, favoriteIds]);

  const fallbackTopPicks = useMemo(
    () =>
      [...activeList]
        .sort((a, b) => (b.rating || 0) - (a.rating || 0))
        .slice(0, 4),
    [activeList],
  );

  const activeChipList = useMemo(() => {
    const chips: { key: string; label: string; onClear: () => void }[] = [];
    if (filters.category !== 'all') {
      chips.push({
        key: 'cat',
        label: filters.category,
        onClear: () => setFilters(p => ({ ...p, category: 'all' })),
      });
    }
    if (filters.zeroPlatformFeeOnly) {
      chips.push({
        key: 'fee',
        label: '₹0 Platform Fee',
        onClear: () => setFilters(p => ({ ...p, zeroPlatformFeeOnly: false })),
      });
    }
    if (filters.freeCancelOnly) {
      chips.push({
        key: 'cancel',
        label: 'Free Cancel',
        onClear: () => setFilters(p => ({ ...p, freeCancelOnly: false })),
      });
    }
    if (filters.rating !== 'all') {
      chips.push({
        key: 'rating',
        label: `${filters.rating}★+`,
        onClear: () => setFilters(p => ({ ...p, rating: 'all' })),
      });
    }
    if (filters.instantOnly) {
      chips.push({
        key: 'instant',
        label: 'Instant Confirm',
        onClear: () => setFilters(p => ({ ...p, instantOnly: false })),
      });
    }
    if (filters.verifiedOnly) {
      chips.push({
        key: 'verified',
        label: 'Verified Portfolio',
        onClear: () => setFilters(p => ({ ...p, verifiedOnly: false })),
      });
    }
    if (filters.priceRange !== 'all') {
      chips.push({
        key: 'budget',
        label: filters.priceRange,
        onClear: () => setFilters(p => ({ ...p, priceRange: 'all' })),
      });
    }
    return chips;
  }, [filters]);

  const handleResetFilters = useCallback(() => {
    haptics.success();
    setFilters(DEFAULT_FILTERS);
    setSearchQuery('');
  }, []);

  const isLoading = activeMode === 'nearby' ? isLoadingNearby : isLoadingDest;

  const onRefresh = useCallback(async () => {
    if (activeMode === 'nearby') {
      await refetchNearby();
    } else {
      await refetchDest();
    }
  }, [activeMode, refetchNearby, refetchDest]);

  // Spotlight Picks (Curated > 4.5 rating)
  const spotlightPicks = useMemo(
    () => getBusinessSpotlightPicks(activeList),
    [activeList],
  );

  // Key extractor
  const keyExtractor = useCallback((item: Business, index: number) => {
    return item?.id || `biz-${index}`;
  }, []);

  const buildBusinessRoute = useCallback(
    (businessId: string) => {
      const qp = new URLSearchParams();
      if (activeTripContext) {
        qp.set('tripId', activeTripContext.tripId);
      }
      const checkInStr =
        activeTripContext?.checkIn ||
        bentoSearch.checkInDate.toISOString().slice(0, 10);
      const checkOutStr =
        activeTripContext?.checkOut ||
        bentoSearch.checkOutDate.toISOString().slice(0, 10);
      const guestsStr = activeTripContext?.guests || String(bentoSearch.guests);
      qp.set('checkIn', checkInStr);
      qp.set('checkOut', checkOutStr);
      qp.set('guests', guestsStr);
      return `/(app)/explore/business/${businessId}?${qp.toString()}`;
    },
    [activeTripContext, bentoSearch],
  );

  // Card render item (Card A — Editorial Inset Photo)
  const renderBusinessItem: ListRenderItem<Business> = useCallback(
    ({ item }) => {
      if (!item) return null;
      const distKm =
        activeMode === 'nearby'
          ? getBusinessDistanceKm(item, effectiveCoords)
          : null;
      return (
        <View style={styles.cardWrapper}>
          <UniversalServiceCard
            variant="editorial"
            business={item}
            service={item.services?.[0]}
            showDistance={activeMode === 'nearby'}
            distanceKm={distKm}
            splitCount={effectiveSplitCount}
            showPerPerson={Boolean(activeTripContext) && showPerPersonSplit}
            onPress={() => {
              haptics.light();
              router.push(buildBusinessRoute(item.id) as any);
            }}
          />
        </View>
      );
    },
    [
      activeMode,
      activeTripContext,
      buildBusinessRoute,
      effectiveCoords,
      effectiveSplitCount,
      showPerPersonSplit,
    ],
  );

  const heroBannerImage = useMemo(() => {
    const firstWithPhoto = spotlightPicks.find(
      s => s.coverImageUrl || s.media?.[0]?.url,
    );
    return (
      firstWithPhoto?.coverImageUrl ||
      firstWithPhoto?.media?.[0]?.url ||
      'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?w=1200&auto=format&fit=crop&q=80'
    );
  }, [spotlightPicks]);

  // List Header Component (Banner + Overlapping 3-Tile Bento + Categories + Top Picks Carousel)
  const renderListHeader = useMemo(() => {
    const heroPadTop = insets.top + (Platform.OS === 'web' ? 14 : 8);
    return (
      <View style={styles.listHeaderContainer}>
        {/* Atmospheric Top Banner */}
        <View style={styles.heroBannerWrap}>
          <Image
            source={{ uri: heroBannerImage }}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
          />
          <LinearGradient
            colors={[
              'rgba(0,0,0,0.58)',
              'rgba(0,0,0,0.22)',
              'rgba(0,0,0,0.72)',
            ]}
            style={StyleSheet.absoluteFill}
          />
          <View style={[styles.heroTopActions, { paddingTop: heroPadTop }]}>
            <View style={styles.heroModeRow}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => {
                  haptics.selection();
                  setActiveMode(prev =>
                    prev === 'nearby' ? 'destination' : 'nearby',
                  );
                }}
                style={styles.heroGlassPill}
              >
                <AppIcon
                  name={activeMode === 'nearby' ? 'navigation' : 'map-pin'}
                  size={13}
                  color={theme.colors.white}
                />
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{ color: theme.colors.white, fontSize: 11 }}
                >
                  {activeMode === 'nearby'
                    ? isLiveGPS
                      ? 'Near Me (Live)'
                      : 'Near Me'
                    : selectedCity}
                </Typography>
              </TouchableOpacity>
            </View>

            <View style={styles.heroActionBtns}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => {
                  haptics.light();
                  router.push('/(app)/bookings' as any);
                }}
                accessibilityLabel="My Reservations"
                style={styles.heroIconBtn}
              >
                <AppIcon name="calendar" size={16} color={theme.colors.white} />
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => {
                  haptics.light();
                  router.push('/(app)/explore/compare' as any);
                }}
                accessibilityLabel="Compare Spots"
                style={styles.heroIconBtn}
              >
                <AppIcon name="columns" size={16} color={theme.colors.white} />
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => {
                  haptics.light();
                  setIsFilterModalOpen(true);
                }}
                accessibilityLabel="Filter"
                style={styles.heroGlassPill}
              >
                <AppIcon name="sliders" size={13} color={theme.colors.white} />
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{ color: theme.colors.white, fontSize: 11 }}
                >
                  Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                </Typography>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.heroCopyWrap}>
            <Typography
              variant="caption"
              weight="bold"
              style={{
                color: 'rgba(255,255,255,0.85)',
                letterSpacing: 1,
                fontSize: 10,
              }}
            >
              DISCOVER · VERIFIED SANCTUARIES
            </Typography>
            <Typography
              variant="h2"
              weight="bold"
              style={{ color: theme.colors.white, fontSize: 22 }}
            >
              Find your next escape.
            </Typography>
          </View>
        </View>

        {/* Overlapping 3-Tile Bento Search Card */}
        <View style={styles.bentoOverlapWrap}>
          {isLoading && activeList.length === 0 ? (
            <ServiceCardSkeleton variant="bento" />
          ) : (
            <BentoSearchCard
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              activeMode={activeMode}
              selectedCity={selectedCity}
              selectedCountry={selectedCountry}
              selectedCategory={filters.category}
              searchState={bentoSearch}
              onChangeSearchState={setBentoSearch}
              activeTripTitle={activeTripContext?.title}
              onClearTrip={() => setActiveTripContext(null)}
              activeFilterCount={activeFilterCount}
              onOpenFilterModal={() => setIsFilterModalOpen(true)}
              onToggleMode={mode => {
                setActiveMode(mode);
                if (mode === 'nearby') handleRequestGPS();
              }}
              onSelectDestination={dest => {
                setSelectedCity(dest.city);
                setSelectedCountry(dest.country || 'India');
                setActiveMode('destination');
              }}
              onRequestGps={handleRequestGPS}
              onPressSearch={() => {
                if (activeMode === 'nearby') refetchNearby();
                else refetchDest();
              }}
            />
          )}
        </View>

        {/* One-Thumb Horizontal Quick Filter Rail */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.quickFilterRail}
          testID="explore-quick-filter-rail"
        >
          <TouchableOpacity
            activeOpacity={0.82}
            onPress={() => {
              haptics.light();
              setIsFilterModalOpen(true);
            }}
            style={[
              styles.quickFilterPill,
              {
                backgroundColor:
                  activeFilterCount > 0
                    ? theme.colors.primaryBg
                    : theme.colors.surface,
                borderColor:
                  activeFilterCount > 0
                    ? theme.colors.primaryBorder
                    : theme.colors.border,
              },
            ]}
          >
            <AppIcon
              name="sliders"
              size={13}
              color={
                activeFilterCount > 0
                  ? theme.colors.primary
                  : theme.colors.textPrimary
              }
            />
            <Typography
              variant="caption"
              weight="bold"
              style={{
                color:
                  activeFilterCount > 0
                    ? theme.colors.primary
                    : theme.colors.textPrimary,
                fontSize: 12,
              }}
            >
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </Typography>
          </TouchableOpacity>

          {quickFilters.map(qf => {
            const active =
              qf.id === 'zero_fee'
                ? Boolean(filters.zeroPlatformFeeOnly)
                : qf.id === 'free_cancel'
                  ? Boolean(filters.freeCancelOnly)
                  : qf.id === 'top_rated'
                    ? filters.rating === '4.5'
                    : qf.id === 'instant'
                      ? filters.instantOnly
                      : qf.id === 'verified'
                        ? filters.verifiedOnly
                        : false;
            const handleQuickPress = () => {
              if (qf.id === 'zero_fee') {
                setFilters(p => ({
                  ...p,
                  zeroPlatformFeeOnly: !p.zeroPlatformFeeOnly,
                }));
              } else if (qf.id === 'free_cancel') {
                setFilters(p => ({
                  ...p,
                  freeCancelOnly: !p.freeCancelOnly,
                }));
              } else if (qf.id === 'top_rated') {
                setFilters(p => ({
                  ...p,
                  rating: p.rating === '4.5' ? 'all' : '4.5',
                }));
              } else if (qf.id === 'instant') {
                setFilters(p => ({ ...p, instantOnly: !p.instantOnly }));
              } else if (qf.id === 'verified') {
                setFilters(p => ({ ...p, verifiedOnly: !p.verifiedOnly }));
              }
            };
            return (
              <TouchableOpacity
                key={qf.id}
                activeOpacity={0.82}
                onPress={() => {
                  haptics.selection();
                  handleQuickPress();
                }}
                style={[
                  styles.quickFilterPill,
                  {
                    backgroundColor: active
                      ? theme.colors.primaryBg
                      : theme.colors.surface,
                    borderColor: active
                      ? theme.colors.primaryBorder
                      : theme.colors.border,
                  },
                ]}
              >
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
                  {resolveLabel(qf)}
                </Typography>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Horizontal Category Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryScroll}
        >
          {exploreCategories.map(cat => {
            const isSelected = (filters.category || 'all') === cat.id;
            return (
              <TouchableOpacity
                key={cat.id}
                activeOpacity={0.8}
                onPress={() => {
                  haptics.selection();
                  setFilters(prev => ({
                    ...prev,
                    category: prev.category === cat.id ? 'all' : cat.id,
                  }));
                }}
                style={[
                  styles.categoryChip,
                  {
                    backgroundColor: isSelected
                      ? theme.colors.primary
                      : theme.colors.surface,
                    borderColor: isSelected
                      ? theme.colors.primary
                      : theme.colors.border,
                  },
                ]}
              >
                <Typography variant="caption" style={{ fontSize: 12 }}>
                  {cat.emoji}
                </Typography>
                <Typography
                  variant="caption"
                  weight={isSelected ? 'bold' : 'medium'}
                  style={{
                    color: isSelected
                      ? theme.colors.accentOn
                      : theme.colors.textPrimary,
                    fontSize: 12,
                  }}
                >
                  {cat.label}
                </Typography>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Plan for Trip Quick Selector + Per-Person Group Split Toggle */}
        <View style={styles.planForTripContainer}>
          {userTrips.length > 0 ? (
            <View style={styles.planForTripWrap}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.planForTripScroll}
              >
                <View style={styles.planLabelPill}>
                  <AppIcon
                    name="briefcase"
                    size={12}
                    color={theme.colors.accent}
                  />
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={{ color: theme.colors.accent, fontSize: 11 }}
                  >
                    Plan for Trip
                  </Typography>
                </View>
                {userTrips.map((trip: any) => {
                  const prefill = extractTripPrefillParams(trip);
                  if (!prefill) return null;
                  const isSelected =
                    activeTripContext?.tripId === prefill.tripId;
                  return (
                    <TouchableOpacity
                      key={prefill.tripId}
                      activeOpacity={0.8}
                      onPress={() => {
                        haptics.selection();
                        if (isSelected) {
                          setActiveTripContext(null);
                          setShowPerPersonSplit(false);
                        } else {
                          setActiveTripContext(prefill);
                          if (prefill.city) {
                            setSelectedCity(prefill.city);
                            setActiveMode('destination');
                          }
                        }
                      }}
                      style={[
                        styles.planTripChip,
                        {
                          backgroundColor: isSelected
                            ? theme.colors.accent
                            : theme.colors.surface,
                          borderColor: isSelected
                            ? theme.colors.accent
                            : theme.colors.border,
                        },
                      ]}
                    >
                      <Typography
                        variant="caption"
                        weight={isSelected ? 'bold' : 'medium'}
                        style={{
                          color: isSelected
                            ? theme.colors.accentOn
                            : theme.colors.textPrimary,
                          fontSize: 11,
                        }}
                      >
                        {prefill.title}
                        {prefill.city ? ` · ${prefill.city}` : ''}
                      </Typography>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {activeTripContext ? (
                <View style={styles.splitToggleRow}>
                  <Typography
                    variant="caption"
                    style={{ color: theme.colors.textSecondary, fontSize: 11 }}
                  >
                    Group Price View ({effectiveSplitCount}{' '}
                    {effectiveSplitCount === 1 ? 'traveler' : 'travelers'})
                  </Typography>
                  <TouchableOpacity
                    activeOpacity={0.84}
                    onPress={() => {
                      haptics.selection();
                      setShowPerPersonSplit(prev => !prev);
                    }}
                    testID="explore-split-price-toggle"
                    style={[
                      styles.splitTogglePill,
                      {
                        backgroundColor: showPerPersonSplit
                          ? theme.colors.primaryBg
                          : theme.colors.surfaceMuted,
                        borderColor: showPerPersonSplit
                          ? theme.colors.primaryBorder
                          : theme.colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.splitToggleText,
                        tabularNumbersStyle,
                        {
                          color: showPerPersonSplit
                            ? theme.colors.primary
                            : theme.colors.textPrimary,
                        },
                      ]}
                    >
                      {showPerPersonSplit
                        ? `/ Person (÷${effectiveSplitCount})`
                        : 'Total Price'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>

        {/* Saved Quick-Resume Strip ("Saved to Compare") */}
        {savedBusinesses.length > 0 ? (
          <View style={styles.savedStripSection} testID="explore-saved-strip">
            <View style={[styles.spotlightHeader, styles.paddedInner]}>
              <Typography
                variant="caption"
                weight="bold"
                style={{ color: theme.colors.textPrimary, fontSize: 12 }}
              >
                Saved to Compare ({savedBusinesses.length})
              </Typography>
              <TouchableOpacity
                onPress={() =>
                  router.push(
                    `/(app)/explore/compare?ids=${savedBusinesses
                      .map(s => s.id)
                      .join(',')}` as any,
                  )
                }
              >
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{ color: theme.colors.primary, fontSize: 12 }}
                >
                  Compare all →
                </Typography>
              </TouchableOpacity>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.savedStripScroll}
            >
              {savedBusinesses.map(saved => {
                const thumb = resolveMediaUri(
                  saved.coverImageUrl || saved.media?.[0]?.url,
                );
                return (
                  <TouchableOpacity
                    key={`saved-${saved.id}`}
                    activeOpacity={0.85}
                    onPress={() =>
                      router.push(buildBusinessRoute(saved.id) as any)
                    }
                    style={[
                      styles.savedMiniCard,
                      {
                        backgroundColor: theme.colors.surface,
                        borderColor: theme.colors.border,
                      },
                    ]}
                  >
                    {thumb ? (
                      <Image
                        source={{ uri: thumb }}
                        style={styles.savedMiniThumb}
                        resizeMode="cover"
                      />
                    ) : (
                      <View
                        style={[
                          styles.savedMiniThumb,
                          {
                            backgroundColor: theme.colors.surfaceMuted,
                            alignItems: 'center',
                            justifyContent: 'center',
                          },
                        ]}
                      >
                        <AppIcon
                          name="heart"
                          size={14}
                          color={theme.colors.primary}
                        />
                      </View>
                    )}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Typography
                        variant="caption"
                        weight="bold"
                        numberOfLines={1}
                        style={{
                          color: theme.colors.textPrimary,
                          fontSize: 12,
                        }}
                      >
                        {saved.businessName}
                      </Typography>
                      <Typography
                        variant="caption"
                        numberOfLines={1}
                        style={{
                          color: theme.colors.textSecondary,
                          fontSize: 10,
                        }}
                      >
                        {saved.city || saved.category}
                      </Typography>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* Removable Active Filter Chips */}
        {activeChipList.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.activeChipsScroll}
          >
            {activeChipList.map(chip => (
              <TouchableOpacity
                key={chip.key}
                activeOpacity={0.82}
                onPress={() => {
                  haptics.selection();
                  chip.onClear();
                }}
                style={[
                  styles.activeFilterChip,
                  {
                    backgroundColor: theme.colors.primaryBg,
                    borderColor: theme.colors.primaryBorder,
                  },
                ]}
              >
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{ color: theme.colors.primary, fontSize: 11 }}
                >
                  {chip.label}
                </Typography>
                <AppIcon name="x" size={11} color={theme.colors.primary} />
              </TouchableOpacity>
            ))}
          </ScrollView>
        ) : null}

        {/* Destination City Carousel (in Destination Mode) */}
        {activeMode === 'destination' && (
          <View style={styles.paddedInner}>
            <ExploreCityPicker
              selectedCity={selectedCity}
              onSelectCity={setSelectedCity}
              destinations={destinations as any[]}
            />
          </View>
        )}

        {/* Top Picks for You Horizontal Snapping Carousel (Card B — Immersive) */}
        {isLoading && activeList.length === 0 ? (
          <View style={styles.spotlightSection}>
            <View style={[styles.spotlightHeader, styles.paddedInner]}>
              <Typography
                variant="body"
                weight="bold"
                style={{ color: theme.colors.textPrimary }}
              >
                Top Picks for You
              </Typography>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.spotlightList}
            >
              <ServiceCardSkeleton variant="immersive" />
              <ServiceCardSkeleton variant="immersive" />
            </ScrollView>
          </View>
        ) : !debouncedQuery.trim() && spotlightPicks.length > 0 ? (
          <View style={styles.spotlightSection}>
            <View style={[styles.spotlightHeader, styles.paddedInner]}>
              <Typography
                variant="body"
                weight="bold"
                style={{ color: theme.colors.textPrimary, fontSize: 16 }}
              >
                Top Picks for You
              </Typography>
              <Typography
                variant="caption"
                weight="semibold"
                onPress={() => {
                  haptics.selection();
                  setFilters(prev => ({ ...prev, sortBy: 'rating' }));
                }}
                style={{ color: theme.colors.primary, fontSize: 12 }}
              >
                See all
              </Typography>
            </View>

            <FlatList
              horizontal
              data={spotlightPicks}
              keyExtractor={spot => `top-pick-${spot.id}`}
              showsHorizontalScrollIndicator={false}
              snapToInterval={298}
              snapToAlignment="start"
              decelerationRate="fast"
              contentContainerStyle={styles.spotlightList}
              renderItem={({ item: spot }) => (
                <UniversalServiceCard
                  variant="immersive"
                  cardWidth={286}
                  business={spot}
                  service={spot.services?.[0]}
                  onPress={() => {
                    haptics.light();
                    router.push(buildBusinessRoute(spot.id) as any);
                  }}
                />
              )}
            />
          </View>
        ) : null}

        {/* Editorial Feed Section Header */}
        <View style={[styles.feedSectionHeader, styles.paddedInner]}>
          <Typography
            variant="caption"
            weight="bold"
            style={{
              color: theme.colors.textPrimary,
              fontSize: 13,
              letterSpacing: 0.3,
              textTransform: 'uppercase',
            }}
          >
            {activeMode === 'nearby'
              ? `Places Nearby (${displayBusinesses.length})`
              : `Verified in ${selectedCity} (${displayBusinesses.length})`}
          </Typography>

          {displayBusinesses.length > 0 && (
            <Typography
              variant="caption"
              style={{ color: theme.colors.textTertiary, fontSize: 11 }}
            >
              {filters.sortBy === 'rating'
                ? 'Highest Rated'
                : filters.sortBy === 'price_asc'
                  ? 'Lowest Price'
                  : filters.sortBy === 'price_desc'
                    ? 'Highest Price'
                    : filters.sortBy === 'distance'
                      ? 'Nearest'
                      : 'Recommended'}
            </Typography>
          )}
        </View>

        {isLoading && displayBusinesses.length === 0 ? (
          <View style={styles.paddedInner}>
            <ServiceCardSkeleton variant="editorial" />
            <ServiceCardSkeleton variant="editorial" />
          </View>
        ) : null}
      </View>
    );
  }, [
    activeChipList,
    activeFilterCount,
    activeList.length,
    activeMode,
    activeTripContext,
    bentoSearch,
    buildBusinessRoute,
    debouncedQuery,
    destinations,
    displayBusinesses.length,
    effectiveSplitCount,
    filters.category,
    filters.freeCancelOnly,
    filters.instantOnly,
    filters.rating,
    filters.sortBy,
    filters.verifiedOnly,
    filters.zeroPlatformFeeOnly,
    handleRequestGPS,
    heroBannerImage,
    insets.top,
    isLiveGPS,
    isLoading,
    refetchDest,
    refetchNearby,
    savedBusinesses,
    searchQuery,
    selectedCity,
    showPerPersonSplit,
    spotlightPicks,
    theme,
    userTrips,
  ]);

  // Zero-dead-end Empty state component with Clear Filters + Fallback Top Picks
  const renderEmptyState = useMemo(() => {
    if (isLoading) return null;
    return (
      <View style={styles.emptyRecoveryWrap}>
        <EmptyState
          icon="search"
          title={`No verified places found${
            activeMode === 'nearby'
              ? ` within ${filters.radiusKm} km`
              : ` in ${selectedCity}`
          }`}
          description="Try clearing a filter or exploring top-rated options below."
          actionLabel="Clear Filters"
          onAction={handleResetFilters}
        />

        {fallbackTopPicks.length > 0 ? (
          <View style={styles.fallbackSection}>
            <Typography
              variant="body"
              weight="bold"
              style={{
                color: theme.colors.textPrimary,
                fontSize: 15,
                marginBottom: 10,
              }}
            >
              Popular Top Picks Instead
            </Typography>
            {fallbackTopPicks.map(spot => (
              <View key={`fallback-${spot.id}`} style={{ marginBottom: 12 }}>
                <UniversalServiceCard
                  variant="editorial"
                  business={spot}
                  service={spot.services?.[0]}
                  splitCount={effectiveSplitCount}
                  showPerPerson={
                    Boolean(activeTripContext) && showPerPersonSplit
                  }
                  onPress={() => {
                    haptics.light();
                    router.push(buildBusinessRoute(spot.id) as any);
                  }}
                />
              </View>
            ))}
          </View>
        ) : null}
      </View>
    );
  }, [
    activeMode,
    activeTripContext,
    buildBusinessRoute,
    effectiveSplitCount,
    fallbackTopPicks,
    filters.radiusKm,
    handleResetFilters,
    isLoading,
    selectedCity,
    showPerPersonSplit,
    theme.colors.textPrimary,
  ]);

  return (
    <View style={styles.container}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <GlobalBackground />
      </View>
      <View style={styles.contentWrapper}>
        {/* Smooth Sticky Compact Search/Filter Header on Scroll */}
        <Animated.View
          testID="explore-sticky-header"
          pointerEvents="box-none"
          style={[
            styles.stickyHeader,
            {
              paddingTop: Math.max(insets.top, 12) + 4,
              backgroundColor: theme.colors.surface,
              borderBottomColor: theme.colors.border,
            },
            stickyHeaderStyle,
          ]}
        >
          <View style={styles.stickyHeaderRow}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => {
                haptics.light();
                setActiveMode(prev =>
                  prev === 'nearby' ? 'destination' : 'nearby',
                );
              }}
              style={styles.stickySummaryBtn}
            >
              <AppIcon name="map-pin" size={14} color={theme.colors.primary} />
              <Text
                numberOfLines={1}
                style={[
                  styles.stickySummaryText,
                  { color: theme.colors.textPrimary },
                ]}
              >
                {activeMode === 'nearby' ? 'Near Me' : selectedCity} •{' '}
                {filters.category === 'all' ? 'All' : filters.category}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => {
                haptics.light();
                setIsFilterModalOpen(true);
              }}
              style={[
                styles.stickyFilterBtn,
                {
                  backgroundColor:
                    activeFilterCount > 0
                      ? theme.colors.primaryBg
                      : theme.colors.surfaceMuted,
                  borderColor:
                    activeFilterCount > 0
                      ? theme.colors.primaryBorder
                      : theme.colors.border,
                },
              ]}
            >
              <AppIcon
                name="sliders"
                size={13}
                color={
                  activeFilterCount > 0
                    ? theme.colors.primary
                    : theme.colors.textPrimary
                }
              />
              <Text
                style={[
                  styles.stickyFilterText,
                  {
                    color:
                      activeFilterCount > 0
                        ? theme.colors.primary
                        : theme.colors.textPrimary,
                  },
                ]}
              >
                Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
              </Text>
            </TouchableOpacity>
          </View>
        </Animated.View>

        {/* ── Virtualized Feed (60 FPS FlatList with Bento Banner Header) ── */}
        <Animated.FlatList<Business>
          data={displayBusinesses}
          keyExtractor={keyExtractor}
          renderItem={renderBusinessItem}
          onScroll={scrollHandler}
          scrollEventThrottle={16}
          initialNumToRender={4}
          maxToRenderPerBatch={4}
          windowSize={5}
          removeClippedSubviews={Platform.OS !== 'web'}
          ListHeaderComponent={renderListHeader}
          ListEmptyComponent={renderEmptyState}
          refreshControl={
            <RefreshControl
              refreshing={isLoading}
              onRefresh={onRefresh}
              tintColor={theme.colors.primary}
              colors={[theme.colors.primary]}
            />
          }
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.feedContent,
            { paddingBottom: Math.max(insets.bottom, 16) + 92 },
          ]}
        />

        {/* ── 4. Clean Floating "View on Map" Pill ── */}
        {displayBusinesses.length > 0 && (
          <View style={styles.floatingMapPillWrapper} pointerEvents="box-none">
            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() => {
                haptics.medium();
                const first = displayBusinesses[0];
                const lat =
                  first?.latitude ?? (first?.location as any)?.latitude;
                const lng =
                  first?.longitude ?? (first?.location as any)?.longitude;
                if (lat && lng) {
                  Linking.openURL(`https://maps.google.com/?q=${lat},${lng}`);
                } else {
                  appAlert(
                    'Map Explorer',
                    `Viewing ${displayBusinesses.length} verified spots in ${selectedCity}.`,
                  );
                }
              }}
              style={[
                styles.floatingMapPill,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.borderLight,
                  bottom: insets.bottom + 16,
                },
              ]}
            >
              <AppIcon name="map" size={15} color={theme.colors.primary} />
              <Typography
                variant="caption"
                weight="bold"
                style={{
                  color: theme.colors.textPrimary,
                  fontSize: 13,
                  marginLeft: 6,
                  marginRight: 4,
                }}
              >
                View on map
              </Typography>
              <AppIcon
                name="chevron-right"
                size={14}
                color={theme.colors.textSecondary}
              />
            </TouchableOpacity>
          </View>
        )}

        {/* ── 5. Category-Adaptive Filter Bottom Sheet ── */}
        <ExploreFilterSheet
          visible={isFilterModalOpen}
          onClose={() => setIsFilterModalOpen(false)}
          filters={filters}
          onUpdateFilters={setFilters}
          onResetFilters={handleResetFilters}
          isNearbyMode={activeMode === 'nearby'}
          resultsCount={displayBusinesses.length}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  contentWrapper: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  feedContent: {
    paddingTop: 0,
  },
  listHeaderContainer: {
    paddingBottom: 6,
  },
  heroBannerWrap: {
    height: 196,
    position: 'relative',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 44,
    zIndex: 1,
    overflow: 'hidden',
  },
  heroTopActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 2,
  },
  heroModeRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  heroActionBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  heroGlassPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(0,0,0,0.48)',
    borderColor: 'rgba(255,255,255,0.2)',
    borderWidth: 1,
    paddingHorizontal: 11,
    height: 34,
    borderRadius: 999,
  },
  heroIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.48)',
    borderColor: 'rgba(255,255,255,0.2)',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCopyWrap: {
    gap: 2,
    zIndex: 2,
  },
  bentoOverlapWrap: {
    marginTop: -28,
    paddingHorizontal: 16,
    zIndex: 2,
  },
  quickFilterRail: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 2,
    gap: 8,
  },
  quickFilterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  stickyHeader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 50,
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  stickyHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  stickySummaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  stickySummaryText: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  stickyFilterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  stickyFilterText: {
    fontSize: 12,
    fontWeight: '700',
  },
  planForTripContainer: {
    minHeight: 8,
  },
  splitToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 8,
  },
  splitTogglePill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  splitToggleText: {
    fontSize: 11,
  },
  savedStripSection: {
    marginTop: 8,
    marginBottom: 4,
  },
  savedStripScroll: {
    paddingHorizontal: 16,
    gap: 10,
  },
  savedMiniCard: {
    width: 176,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: 16,
    borderWidth: 1,
  },
  savedMiniThumb: {
    width: 42,
    height: 42,
    borderRadius: 11,
  },
  activeChipsScroll: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 2,
    gap: 8,
  },
  activeFilterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  emptyRecoveryWrap: {
    paddingHorizontal: 16,
    gap: 16,
  },
  fallbackSection: {
    marginTop: 8,
  },
  categoryScroll: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
    gap: 8,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  paddedInner: {
    paddingHorizontal: 16,
  },
  cardWrapper: {
    paddingHorizontal: 16,
    marginBottom: 14,
  },
  spotlightSection: {
    marginVertical: 10,
  },
  spotlightHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  spotlightList: {
    paddingHorizontal: 16,
    gap: 12,
    paddingVertical: 2,
  },
  spotlightCard: {
    width: 220,
    height: 140,
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
  },
  spotlightImage: {
    width: '100%',
    height: '100%',
  },
  spotlightTopPill: {
    position: 'absolute',
    top: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 12,
  },
  spotlightBottom: {
    position: 'absolute',
    bottom: 8,
    left: 10,
    right: 10,
  },
  spotlightTitle: {
    color: '#FFFFFF',
    fontSize: 13,
  },
  spotlightMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  spotlightCity: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 11,
  },
  spotlightPrice: {
    color: '#34D399',
    fontSize: 11,
  },
  feedSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 8,
  },
  floatingMapPillWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    zIndex: 90,
  },
  floatingMapPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 24,
    borderWidth: 1,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.15,
        shadowRadius: 10,
      },
      android: {
        elevation: 6,
      },
    }),
  },
  planForTripWrap: {
    paddingVertical: 6,
  },
  planForTripScroll: {
    paddingHorizontal: 16,
    gap: 8,
    alignItems: 'center',
  },
  planLabelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  planTripChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
});
