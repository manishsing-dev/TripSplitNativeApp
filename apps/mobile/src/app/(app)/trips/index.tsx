import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  StyleSheet,
  RefreshControl,
  Platform,
  Pressable,
  useWindowDimensions,
  FlatList,
  TextInput,
  Image,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';

import AppIcon from '../../../components/common/AppIcon';
import GlobalLoader from '../../../components/common/GlobalLoader';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ErrorBoundary } from '../../../components/ui/ErrorBoundary';
import { GlobalBackground } from '../../../components/ui/GlobalBackground';
import { TripTabs } from '../../../components/ui/TripTabs';
import { Typography } from '../../../components/ui/Typography';
import {
  TripsTableView,
  TripsViewToggle,
  type TripsViewMode,
} from '../../../components/trips/TripsTableView';
import { useMyTrips } from '../../../hooks';
import { mapTripToCardUI } from '../../../mappers/trip.mapper';
import { TripCardUI } from '../../../mappers/trip.presentation';
import { useTheme } from '../../../providers/ThemeProvider';
import type { Theme } from '../../../theme';
import { ITrip } from '../../../types/trip.types';
import { haptics } from '../../../utils/haptics';
import { GUARANTEED_FALLBACK_COVER } from '../../../utils/tripImage';

const FILTERS = [
  { id: 'active', label: 'Active' },
  { id: 'all', label: 'All Trips' },
  { id: 'planning', label: 'Planning' },
  { id: 'completed', label: 'Completed' },
  { id: 'archived', label: 'Archived' },
] as const;

const VALID_FILTER_IDS = new Set<string>(FILTERS.map(f => f.id));

function normalizeFilterParam(value: unknown): string {
  if (typeof value !== 'string') return 'active';
  const normalized = value.trim().toLowerCase();
  return VALID_FILTER_IDS.has(normalized) ? normalized : 'active';
}

// ============================================================
// PREMIUM TRIP CARD
// ============================================================
function PremiumTripCard({
  trip,
  onPress,
  width,
}: {
  trip: TripCardUI;
  onPress: () => void;
  width: number;
}) {
  const theme = useTheme();
  const styles = useMemo(() => getStyles(theme), [theme]);
  const isLive = trip.status === 'active';
  const [imgSrc, setImgSrc] = useState(
    trip.coverImage || GUARANTEED_FALLBACK_COVER,
  );

  useEffect(() => {
    setImgSrc(trip.coverImage || GUARANTEED_FALLBACK_COVER);
  }, [trip.coverImage]);

  return (
    <View style={{ width, marginBottom: theme.spacing[4] }}>
      <Card
        variant="outlined"
        padding={0}
        style={styles.tripCard}
        accessibilityLabel={`Open trip ${trip.title}`}
        onPress={() => {
          if (!trip.id) return;
          haptics.light();
          onPress();
        }}
      >
        {/* Hero Image Section */}
        <View style={styles.heroWrap}>
          <Image
            source={{ uri: imgSrc }}
            style={styles.heroImage}
            resizeMode="cover"
            onError={() => {
              if (imgSrc !== GUARANTEED_FALLBACK_COVER) {
                setImgSrc(GUARANTEED_FALLBACK_COVER);
              }
            }}
          />
          <LinearGradient
            colors={['rgba(0,0,0,0.1)', 'rgba(0,0,0,0.7)']}
            locations={[0.35, 1]}
            style={StyleSheet.absoluteFill}
          />

          {/* Top Badges */}
          <View style={styles.heroTop}>
            <View
              style={[
                styles.statusBadge,
                {
                  borderColor: isLive
                    ? theme.colors.success
                    : 'rgba(255,255,255,0.22)',
                },
              ]}
            >
              {isLive ? (
                <View
                  style={[
                    styles.liveDot,
                    { backgroundColor: theme.colors.success },
                  ]}
                />
              ) : null}
              <Typography
                variant="caption"
                weight="bold"
                style={{ color: '#FFFFFF' }}
              >
                {trip.statusLabel}
              </Typography>
            </View>
            {trip.memberCount > 0 ? (
              <View style={styles.memberBadge}>
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{ color: '#FFFFFF' }}
                >
                  {trip.memberCount}{' '}
                  {trip.memberCount === 1 ? 'member' : 'members'}
                </Typography>
              </View>
            ) : null}
          </View>

          {/* Bottom Metadata */}
          <View style={styles.heroBottom}>
            <Typography
              variant="h2"
              weight="bold"
              style={{ color: '#FFFFFF', marginBottom: 4 }}
              numberOfLines={1}
            >
              {trip.title}
            </Typography>
            <View style={styles.heroMetaRow}>
              <Typography
                variant="caption"
                weight="semibold"
                style={{ color: 'rgba(255,255,255,0.92)' }}
              >
                {trip.dateRange}
              </Typography>
              {trip.duration ? (
                <>
                  <Typography
                    variant="caption"
                    style={{ color: 'rgba(255,255,255,0.75)' }}
                  >
                    •
                  </Typography>
                  <Typography
                    variant="caption"
                    weight="semibold"
                    style={{ color: 'rgba(255,255,255,0.92)' }}
                  >
                    {trip.duration}
                  </Typography>
                </>
              ) : null}
              {trip.stopCountLabel !== 'No Stops' ? (
                <>
                  <Typography
                    variant="caption"
                    style={{ color: 'rgba(255,255,255,0.75)' }}
                  >
                    •
                  </Typography>
                  <Typography
                    variant="caption"
                    weight="semibold"
                    style={{ color: 'rgba(255,255,255,0.92)' }}
                  >
                    {trip.stopCountLabel}
                  </Typography>
                </>
              ) : null}
            </View>
          </View>
        </View>

        {/* Financial Summary */}
        <View style={styles.financialWrap}>
          <View style={styles.financialRow}>
            <View style={{ flex: 1 }}>
              <Typography
                variant="caption"
                weight="bold"
                color="textTertiary"
                style={{ textTransform: 'uppercase', marginBottom: 2 }}
              >
                Spent
              </Typography>
              <Typography
                variant="body"
                weight="bold"
                color={trip.isOverBudget ? 'danger' : 'textPrimary'}
              >
                {trip.spentDisplay}{' '}
                <Typography variant="caption" color="textTertiary">
                  of {trip.budgetDisplay}
                </Typography>
              </Typography>
            </View>
            <AppIcon
              name="chevron-right"
              size={20}
              color={theme.colors.textTertiary}
            />
          </View>

          {/* Progress Bar */}
          <View
            style={[
              styles.progressTrack,
              { backgroundColor: theme.colors.surfaceElevated },
            ]}
          >
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.min(Math.max(trip.progressValue, 0), 100)}%`,
                  backgroundColor: trip.isOverBudget
                    ? theme.colors.negative
                    : theme.colors.accent,
                },
              ]}
            />
          </View>
        </View>
      </Card>
    </View>
  );
}

// ============================================================
// FILTER CHIPS
// ============================================================
function FilterChips({
  activeFilter,
  setFilter,
}: {
  activeFilter: string;
  setFilter: (f: string) => void;
}) {
  const tabs = useMemo(
    () => FILTERS.map(f => ({ id: f.id, label: f.label })),
    [],
  );

  return (
    <View style={{ paddingBottom: 4 }}>
      <TripTabs
        tabs={tabs}
        activeTab={activeFilter}
        onChange={setFilter}
        variant="segmented"
        size="sm"
        scrollable
      />
    </View>
  );
}

// ============================================================
// SEARCH BAR
// ============================================================
function SearchBar({
  query,
  setQuery,
}: {
  query: string;
  setQuery: (q: string) => void;
}) {
  const theme = useTheme();
  const styles = useMemo(() => getStyles(theme), [theme]);

  return (
    <View style={styles.searchWrap}>
      <AppIcon
        name="search"
        size={18}
        color={theme.colors.textTertiary}
        style={styles.searchIcon}
      />
      <TextInput
        style={[styles.searchInput, { color: theme.colors.textPrimary }]}
        placeholder="Search trips..."
        placeholderTextColor={theme.colors.textTertiary}
        value={query}
        onChangeText={setQuery}
        returnKeyType="search"
        clearButtonMode="while-editing"
        testID="all-trips-search-input"
      />
      {query.length > 0 ? (
        <Pressable
          onPress={() => setQuery('')}
          style={styles.searchClearBtn}
          accessibilityLabel="Clear search"
          hitSlop={8}
        >
          <AppIcon
            name="close-circle"
            size={18}
            color={theme.colors.textTertiary}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

// ============================================================
// STATES (EMPTY / FILTERED / ERROR / SKELETON)
// ============================================================
function EmptyState({ onCreateTrip }: { onCreateTrip: () => void }) {
  const theme = useTheme();
  const styles = useMemo(() => getStyles(theme), [theme]);

  return (
    <View style={styles.emptyStateWrap} testID="all-trips-empty">
      <Card variant="outlined" padding={24} style={styles.stateCard}>
        <Typography
          variant="h2"
          weight="bold"
          color="textPrimary"
          align="center"
        >
          No trips yet
        </Typography>
        <Typography
          variant="bodySm"
          color="textSecondary"
          align="center"
          style={styles.stateBody}
        >
          Your next adventure starts here. Create a trip to track shared
          expenses, plan stops, and split bills with your crew.
        </Typography>
        <Button
          title="Create Trip"
          onPress={onCreateTrip}
          leftIcon={
            <AppIcon name="add" size={18} color={theme.colors.accentOn} />
          }
          size="md"
          testID="all-trips-create-btn"
        />
      </Card>
    </View>
  );
}

function FilteredEmptyState({ onReset }: { onReset: () => void }) {
  const theme = useTheme();
  const styles = useMemo(() => getStyles(theme), [theme]);

  return (
    <View style={styles.emptyStateWrap} testID="all-trips-filtered-empty">
      <Card variant="outlined" padding={24} style={styles.stateCard}>
        <Typography
          variant="h3"
          weight="bold"
          color="textPrimary"
          align="center"
        >
          No matching trips
        </Typography>
        <Typography
          variant="bodySm"
          color="textSecondary"
          align="center"
          style={styles.stateBody}
        >
          No trips match your current filter or search query.
        </Typography>
        <Button
          title="Reset Filters"
          variant="secondary"
          onPress={onReset}
          size="md"
          testID="all-trips-reset-filters-btn"
        />
      </Card>
    </View>
  );
}

function ErrorState({
  message,
  onRetry,
  onCreateTrip,
}: {
  message?: string;
  onRetry: () => void;
  onCreateTrip: () => void;
}) {
  const theme = useTheme();
  const styles = useMemo(() => getStyles(theme), [theme]);

  return (
    <View style={styles.emptyStateWrap} testID="all-trips-error">
      <Card variant="outlined" padding={24} style={styles.stateCard}>
        <Typography variant="h3" weight="bold" color="danger" align="center">
          Couldn't load trips
        </Typography>
        <Typography
          variant="bodySm"
          color="textSecondary"
          align="center"
          style={styles.stateBody}
        >
          {message && message.trim().length > 0
            ? message
            : 'Check your internet connection and try again.'}
        </Typography>
        <View style={styles.errorActionsRow}>
          <Button
            title="Try Again"
            onPress={onRetry}
            size="md"
            testID="all-trips-retry-btn"
          />
          <Button
            title="Create Trip"
            variant="outline"
            onPress={onCreateTrip}
            size="md"
          />
        </View>
      </Card>
    </View>
  );
}

function SkeletonLoader({ width, index }: { width: number; index: number }) {
  const theme = useTheme();
  const styles = useMemo(() => getStyles(theme), [theme]);

  return (
    <View
      style={{ width, marginBottom: theme.spacing[4] }}
      testID={`all-trips-skeleton-${index}`}
    >
      <Card variant="outlined" padding={0} style={styles.tripCard}>
        <View
          style={[
            styles.heroWrap,
            { backgroundColor: theme.colors.surfaceElevated },
          ]}
        />
        <View style={styles.financialWrap}>
          <View
            style={{
              width: '45%',
              height: 16,
              backgroundColor: theme.colors.surfaceElevated,
              borderRadius: 6,
              marginBottom: 12,
            }}
          />
          <View
            style={{
              width: '100%',
              height: 6,
              backgroundColor: theme.colors.surfaceElevated,
              borderRadius: 3,
            }}
          />
        </View>
      </Card>
    </View>
  );
}

// ============================================================
// MAIN COMPONENT
// ============================================================
export function TripsListScreen() {
  const theme = useTheme();
  const styles = useMemo(() => getStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const [containerWidth, setContainerWidth] = useState(windowWidth);

  const params = useLocalSearchParams<{
    status?: string;
    filter?: string;
    searchName?: string;
  }>();

  const initialFilter = normalizeFilterParam(params?.status ?? params?.filter);
  const initialSearch =
    typeof params?.searchName === 'string' ? params.searchName : '';

  const [activeFilter, setActiveFilter] = useState<string>(initialFilter);
  const [viewMode, setViewMode] = useState<TripsViewMode>('cards');
  const [searchQuery, setSearchQuery] = useState<string>(initialSearch);

  useEffect(() => {
    setContainerWidth(windowWidth);
  }, [windowWidth]);

  useEffect(() => {
    const nextFilter = normalizeFilterParam(params?.status ?? params?.filter);
    if (params?.status || params?.filter) {
      setActiveFilter(nextFilter);
    }
    if (typeof params?.searchName === 'string') {
      setSearchQuery(params.searchName);
    }
  }, [params?.status, params?.filter, params?.searchName]);

  const {
    data: rawData,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useMyTrips({
    status: activeFilter === 'all' ? undefined : activeFilter,
    includeArchived: activeFilter === 'archived',
  });

  // Dynamic responsive grid calculation
  const contentWidth = Math.min(containerWidth, 1600);
  const padding = theme.spacing[4] * 2;
  const gap = theme.spacing[4];

  const numColumns = useMemo(() => {
    if (contentWidth >= 1440) return 4;
    if (contentWidth >= 1024) return 3;
    if (contentWidth >= 640) return 2;
    return 1;
  }, [contentWidth]);

  const cardWidth = useMemo(() => {
    const availableSpace = Math.max(
      contentWidth - padding - (numColumns - 1) * gap,
      200,
    );
    return Math.floor(availableSpace / numColumns);
  }, [contentWidth, padding, numColumns, gap]);

  // Process Data Layer -> Presentation Layer
  const tripsUI: TripCardUI[] = useMemo(() => {
    if (!rawData) return [];
    let trips: ITrip[] = [];

    if (Array.isArray((rawData as { pages?: unknown[] }).pages)) {
      (rawData as { pages: unknown[] }).pages.forEach(page => {
        if (
          page &&
          typeof page === 'object' &&
          Array.isArray((page as { trips?: ITrip[] }).trips)
        ) {
          trips.push(...(page as { trips: ITrip[] }).trips);
        } else if (Array.isArray(page)) {
          trips.push(...page);
        }
      });
    } else if (Array.isArray(rawData)) {
      trips = rawData;
    } else if (rawData && typeof rawData === 'object') {
      const recordData = rawData as unknown as Record<string, unknown>;
      const dataObj =
        recordData.data !== undefined ? recordData.data : recordData;
      if (Array.isArray(dataObj)) {
        trips = dataObj as ITrip[];
      } else if (
        dataObj &&
        typeof dataObj === 'object' &&
        Array.isArray((dataObj as { trips?: ITrip[] }).trips)
      ) {
        trips = (dataObj as { trips: ITrip[] }).trips;
      }
    }

    return trips
      .filter((t): t is ITrip => Boolean(t && typeof t === 'object'))
      .map(t => mapTripToCardUI(t));
  }, [rawData]);

  // Apply Filters & Search
  const filteredTrips = useMemo(() => {
    let result = tripsUI;
    if (activeFilter !== 'all') {
      result = result.filter(t => t.status === activeFilter);
    }
    if (searchQuery.trim().length > 0) {
      const q = searchQuery.trim().toLowerCase();
      result = result.filter(t => t.title.toLowerCase().includes(q));
    }
    return result;
  }, [tripsUI, activeFilter, searchQuery]);

  const handleCreateTrip = () => {
    haptics.light();
    router.push('/(app)/create-trip' as any);
  };

  const handleBack = () => {
    haptics.light();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(app)/(tabs)/dashboard' as any);
    }
  };

  const showErrorState = isError && tripsUI.length === 0;
  const tripCountLabel =
    filteredTrips.length === 1
      ? '1 trip shown'
      : `${filteredTrips.length} trips shown`;

  const listHeaderNode = (
    <View style={styles.headerArea}>
      <View style={styles.headerTop}>
        <View style={styles.headerLeft}>
          <Pressable
            style={({ pressed }) => [
              styles.iconBtn,
              pressed && { opacity: 0.7 },
            ]}
            onPress={handleBack}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            hitSlop={8}
            testID="all-trips-back-btn"
          >
            <AppIcon
              name="arrow-left"
              size={20}
              color={theme.colors.textPrimary}
            />
          </Pressable>
          <View>
            <Typography variant="h2" weight="bold" color="textPrimary">
              Trips
            </Typography>
            <Typography variant="caption" color="textTertiary">
              {isLoading ? 'Loading your expeditions...' : tripCountLabel}
            </Typography>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TripsViewToggle value={viewMode} onChange={setViewMode} />
          <Pressable
            style={({ pressed }) => [
              styles.iconBtn,
              pressed && { opacity: 0.7 },
            ]}
            onPress={handleCreateTrip}
            accessibilityRole="button"
            accessibilityLabel="Create trip"
            hitSlop={8}
            testID="all-trips-header-add-btn"
          >
            <AppIcon name="add" size={22} color={theme.colors.accent} />
          </Pressable>
        </View>
      </View>

      <SearchBar query={searchQuery} setQuery={setSearchQuery} />
      <FilterChips activeFilter={activeFilter} setFilter={setActiveFilter} />
    </View>
  );

  const isTableMode =
    viewMode === 'table' &&
    !isLoading &&
    !showErrorState &&
    filteredTrips.length > 0;
  const effectiveCols = isTableMode ? 1 : numColumns;

  return (
    <GlobalBackground>
      <View
        style={[styles.container, { paddingTop: insets.top }]}
        onLayout={e => {
          const w = Math.floor(e.nativeEvent.layout.width);
          if (w > 0 && Math.abs(w - containerWidth) > 5) {
            setContainerWidth(w);
          }
        }}
      >
        <FlatList
          ListHeaderComponent={listHeaderNode}
          keyboardShouldPersistTaps="handled"
          data={
            isLoading
              ? ([1, 2, 3, 4] as unknown as TripCardUI[])
              : showErrorState
                ? []
                : isTableMode
                  ? ([{ id: '__table__' }] as unknown as TripCardUI[])
                  : filteredTrips
          }
          keyExtractor={(item, index) =>
            isLoading
              ? `skeleton-${index}`
              : isTableMode
                ? 'trips-table-row'
                : `${(item as TripCardUI).id || 'trip'}-${index}`
          }
          ListEmptyComponent={
            isLoading ? null : showErrorState ? (
              <ErrorState
                message={error instanceof Error ? error.message : undefined}
                onRetry={() => refetch()}
                onCreateTrip={handleCreateTrip}
              />
            ) : tripsUI.length > 0 || activeFilter !== 'all' ? (
              <FilteredEmptyState
                onReset={() => {
                  setActiveFilter('all');
                  setSearchQuery('');
                }}
              />
            ) : (
              <EmptyState onCreateTrip={handleCreateTrip} />
            )
          }
          ListFooterComponent={
            isFetchingNextPage ? (
              <View style={{ paddingVertical: 24, alignItems: 'center' }}>
                <GlobalLoader
                  variant="inline"
                  size="small"
                  color={theme.colors.accent}
                />
              </View>
            ) : null
          }
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: insets.bottom + 40 },
          ]}
          numColumns={effectiveCols}
          key={`trips-${viewMode}-${effectiveCols}`}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isFetching && !isLoading}
              onRefresh={() => refetch()}
              tintColor={theme.colors.accent}
              colors={[theme.colors.accent]}
            />
          }
          columnWrapperStyle={
            effectiveCols > 1 ? styles.columnWrapper : undefined
          }
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage) {
              fetchNextPage();
            }
          }}
          onEndReachedThreshold={0.4}
          renderItem={({ item, index }) => {
            if (isLoading) {
              return <SkeletonLoader width={cardWidth} index={index} />;
            }
            if (isTableMode) {
              return (
                <TripsTableView
                  trips={filteredTrips}
                  onPressTrip={id => router.push(`/(app)/trips/${id}` as any)}
                />
              );
            }
            const trip = item as TripCardUI;
            return (
              <PremiumTripCard
                trip={trip}
                width={cardWidth}
                onPress={() => router.push(`/(app)/trips/${trip.id}` as any)}
              />
            );
          }}
        />
      </View>
    </GlobalBackground>
  );
}

export default function AllTripsScreen() {
  const [boundaryKey, setBoundaryKey] = useState(0);

  return (
    <ErrorBoundary
      title="Unable to open All Trips"
      description="Something went wrong while loading your trips. Tap Try Again to reload this screen."
      onReset={() => setBoundaryKey(k => k + 1)}
    >
      <TripsListScreen key={boundaryKey} />
    </ErrorBoundary>
  );
}

// ============================================================
// STYLES
// ============================================================
function getStyles(theme: Theme) {
  return StyleSheet.create({
    container: { flex: 1 },
    headerArea: {
      paddingHorizontal: theme.spacing[4],
      paddingTop: theme.spacing[2],
      paddingBottom: theme.spacing[2],
      alignSelf: 'center',
      width: '100%',
      maxWidth: 1600,
    },
    headerTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: theme.spacing[3],
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing[3],
      flex: 1,
    },
    iconBtn: {
      width: 44,
      height: 44,
      borderRadius: theme.borderRadius.full,
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },

    searchWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.colors.surface,
      borderRadius: theme.borderRadius.lg,
      paddingHorizontal: theme.spacing[3],
      height: 46,
      marginBottom: theme.spacing[3],
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    searchIcon: { marginRight: theme.spacing[2] },
    searchInput: {
      flex: 1,
      fontSize: 15,
      height: '100%',
      ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
    },
    searchClearBtn: { padding: theme.spacing[1] },

    scrollContent: {
      paddingHorizontal: theme.spacing[4],
      paddingTop: theme.spacing[2],
      alignSelf: 'center',
      width: '100%',
      maxWidth: 1600,
    },
    columnWrapper: { gap: theme.spacing[4], justifyContent: 'flex-start' },

    emptyStateWrap: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: theme.spacing[8],
    },
    stateCard: {
      width: '100%',
      maxWidth: 440,
      alignItems: 'center',
      gap: theme.spacing[3],
    },
    stateBody: {
      textAlign: 'center',
      marginBottom: theme.spacing[2],
    },
    errorActionsRow: {
      flexDirection: 'row',
      gap: theme.spacing[3],
      flexWrap: 'wrap',
      justifyContent: 'center',
    },

    tripCard: {
      overflow: 'hidden',
    },
    heroWrap: {
      width: '100%',
      height: 200,
      position: 'relative',
      backgroundColor: theme.colors.surfaceElevated,
    },
    heroImage: { width: '100%', height: '100%' },
    heroTop: {
      position: 'absolute',
      top: theme.spacing[4],
      left: theme.spacing[4],
      right: theme.spacing[4],
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    statusBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: theme.borderRadius.full,
      backgroundColor: 'rgba(10, 12, 16, 0.78)',
      borderWidth: 1,
    },
    liveDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    memberBadge: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: theme.borderRadius.full,
      backgroundColor: 'rgba(10, 12, 16, 0.72)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.2)',
    },
    heroBottom: {
      position: 'absolute',
      bottom: theme.spacing[4],
      left: theme.spacing[4],
      right: theme.spacing[4],
    },
    heroMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      flexWrap: 'wrap',
    },

    financialWrap: { padding: theme.spacing[4] },
    financialRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: theme.spacing[3],
    },
    progressTrack: {
      height: 6,
      borderRadius: 3,
      overflow: 'hidden',
      width: '100%',
    },
    progressFill: { height: '100%', borderRadius: 3 },
  });
}
