import React, { useState, useCallback, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  RefreshControl,
  ScrollView,
  Platform,
  Pressable,
  Image,
  TouchableOpacity,
  useWindowDimensions,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  FadeInDown,
  FadeInUp,
  Layout,
} from 'react-native-reanimated';

import GlobalLoader from '../../../components/common/GlobalLoader';
import { useTheme } from '../../../providers/ThemeProvider';
import { useMyTrips, useLatestTrip, useUnreadCount } from '../../../hooks';
import { usePendingInvitations } from '../../../hooks/useInvitations';
import { useAdminJoinRequests } from '../../../hooks/useJoinRequests';
import { useAuthStore } from '../../../stores/auth.store';
import { useResponsive } from '../../../hooks/useResponsive';
import { ModeSwitch } from '../../../components/navigation/ModeSwitch';
import { haptics } from '../../../utils/haptics';
import { safeFormatCurrency } from '../../../utils/formatters';

import { GlobalBackground } from '../../../components/ui/GlobalBackground';
import { Avatar } from '../../../components/ui/Avatar';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Container } from '../../../components/ui/Container';
import { Grid } from '../../../components/ui/Grid';
import { Card } from '../../../components/ui/Card';
import { TripCard } from '../../../components/ui/TripCard';
import {
  TripsTableView,
  TripsViewToggle,
  type TripsViewMode,
} from '../../../components/trips/TripsTableView';
import { mapTripToCardUI } from '../../../mappers/trip.mapper';
import { SponsoredTripCard } from '../../../components/ads/SponsoredTripCard';
import { AdMobBanner } from '../../../components/ads/AdMobBanner';
import { useAds } from '../../../hooks/useAds';
import { insertAdsIntoList, isAdItem } from '../../../utils/insertAdsIntoList';
import {
  SearchFilterModal,
  SearchFilters,
} from '../../../components/trips/SearchFilterModal';
import { FinanceStreakCard } from '../../../components/finance/FinanceStreakCard';
import AppIcon from '../../../components/common/AppIcon';
import { TripTabs } from '../../../components/ui/TripTabs';
import { ContextualHint } from '../../../components/common/ContextualHint';
import { EmailVerificationBanner } from '../../../components/common/EmailVerificationBanner';
import type { Theme } from '../../../theme';

// ─── Constants ───────────────────────────────────────────────
const FILTERS = [
  { key: 'active', label: 'Active', icon: 'zap' },
  { key: undefined, label: 'All Trips', icon: 'globe' },
  { key: 'planning', label: 'Planning', icon: 'calendar' },
  { key: 'completed', label: 'Completed', icon: 'check-circle' },
  { key: 'archived', label: 'Archived', icon: 'archive' },
] as const;

const QUICK_ACTIONS = [
  {
    icon: 'camera',
    label: 'Split Bill',
    sub: 'Face-tap OCR',
    route: '/(app)/receipts/upload',
  },
  {
    icon: 'plus',
    label: 'New Trip',
    sub: 'Plan adventure',
    route: '/create-trip',
  },
  {
    icon: 'map',
    label: 'Blueprints',
    sub: 'Clone plans',
    route: '/community',
  },
  {
    icon: 'ticket',
    label: '3D Passes',
    sub: 'Offline keycards',
    route: '/(app)/bookings',
  },
  {
    icon: 'credit-card',
    label: 'Settle Up',
    sub: 'Clear balances',
    route: '/(app)/settlements',
  },
];

const TRAVEL_VIBES = [
  {
    id: 'beach',
    label: 'Beach & Sunsets',
    sub: 'Goa · Bali · Gokarna',
    emoji: '🌴',
    image:
      'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=400&auto=format&fit=crop&q=80',
    query: 'Goa',
  },
  {
    id: 'mountain',
    label: 'Alpine Treks',
    sub: 'Manali · Spiti · Leh',
    emoji: '🏔️',
    image:
      'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=400&auto=format&fit=crop&q=80',
    query: 'Manali',
  },
  {
    id: 'cafe',
    label: 'Cozy Cafes',
    sub: 'Artisan brew & brunch',
    emoji: '☕',
    image:
      'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?w=400&auto=format&fit=crop&q=80',
    query: 'Cafe',
  },
  {
    id: 'adventure',
    label: 'Wild Waves',
    sub: 'Surfing & rapids',
    emoji: '🏄',
    image:
      'https://images.unsplash.com/photo-1502680390469-be75c86b636f?w=400&auto=format&fit=crop&q=80',
    query: 'Adventure',
  },
  {
    id: 'nightlife',
    label: 'Rooftop Beats',
    sub: 'Sunset cocktails & gigs',
    emoji: '🍸',
    image:
      'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=400&auto=format&fit=crop&q=80',
    query: 'Nightlife',
  },
  {
    id: 'backpacking',
    label: 'Backpacking',
    sub: 'Hostels & budget splits',
    emoji: '🎒',
    image:
      'https://images.unsplash.com/photo-1488646953014-85cb44e25828?w=400&auto=format&fit=crop&q=80',
    query: 'Backpacking',
  },
];

// ─── Helpers ─────────────────────────────────────────────────
function getGreeting(): { emoji: string; text: string } {
  const hour = new Date().getHours();
  if (hour < 6) return { emoji: '🌙', text: 'Good Night' };
  if (hour < 12) return { emoji: '🌅', text: 'Good Morning' };
  if (hour < 17) return { emoji: '☀️', text: 'Good Afternoon' };
  if (hour < 21) return { emoji: '🌇', text: 'Good Evening' };
  return { emoji: '🌙', text: 'Good Night' };
}

function stripFloat(value: number | string): number {
  return Math.round(Number(value) || 0);
}

// ─── Notification Button ─────────────────────────────────────
function NotifButton({
  icon,
  count,
  onPress,
}: {
  icon: string;
  count: number;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        notifStyles(theme).btn,
        {
          backgroundColor: theme.colors.surfaceElevated,
          borderColor: theme.colors.border,
        },
        pressed && { opacity: 0.75, transform: [{ scale: 0.96 }] },
      ]}
      hitSlop={8}
    >
      <AppIcon name={icon as any} size={18} color={theme.colors.textPrimary} />
      {count > 0 && (
        <View style={notifStyles(theme).badge}>
          <Text style={notifStyles(theme).badgeText}>
            {count > 99 ? '99+' : count}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

// ─── Travel Vibe & Mood Stories Rail ─────────────────────────
function TravelVibeStories({
  onSelectVibe,
}: {
  onSelectVibe: (query: string) => void;
}) {
  const theme = useTheme();

  return (
    <View style={{ marginBottom: 18 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 10,
        }}
      >
        <Text
          style={{
            fontSize: 12,
            fontWeight: '800',
            letterSpacing: 0.6,
            color: theme.colors.textSecondary,
            textTransform: 'uppercase',
          }}
        >
          Travel Vibes & Moods
        </Text>
        <Text
          style={{
            fontSize: 11,
            fontWeight: '600',
            color: theme.colors.primary,
          }}
        >
          Swipe Moods ✨
        </Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -16 }}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 14 }}
      >
        {TRAVEL_VIBES.map(vibe => (
          <TouchableOpacity
            key={vibe.id}
            activeOpacity={0.85}
            onPress={() => {
              haptics.light();
              onSelectVibe(vibe.query);
            }}
            style={{ alignItems: 'center', width: 72 }}
          >
            {/* Story Circle with Gradient Ring */}
            <LinearGradient
              colors={['#8B5CF6', '#EC4899', '#F59E0B']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={{
                width: 66,
                height: 66,
                borderRadius: 33,
                padding: 2.5,
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <View
                style={{
                  width: '100%',
                  height: '100%',
                  borderRadius: 31,
                  overflow: 'hidden',
                  backgroundColor: theme.colors.surface,
                }}
              >
                <Image
                  source={{ uri: vibe.image }}
                  style={{ width: '100%', height: '100%' }}
                  resizeMode="cover"
                />
              </View>
            </LinearGradient>

            {/* Emoji Pill */}
            <View
              style={{
                position: 'absolute',
                top: 48,
                backgroundColor: theme.colors.surface,
                borderRadius: 10,
                paddingHorizontal: 4,
                paddingVertical: 1,
                borderWidth: 1,
                borderColor: theme.isDark
                  ? 'rgba(255,255,255,0.1)'
                  : 'rgba(0,0,0,0.08)',
              }}
            >
              <Text style={{ fontSize: 10 }}>{vibe.emoji}</Text>
            </View>

            {/* Label */}
            <Text
              style={{
                fontSize: 11,
                fontWeight: '700',
                color: theme.colors.textPrimary,
                textAlign: 'center',
                marginTop: 8,
              }}
              numberOfLines={1}
            >
              {vibe.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
}

// ─── Bento Quick Actions Cluster ─────────────────────────────
function BentoQuickActions({ onOpenSearch }: { onOpenSearch: () => void }) {
  const theme = useTheme();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -16 }}
      contentContainerStyle={[
        bentoStyles(theme).actionsGrid,
        { paddingHorizontal: 16 },
      ]}
    >
      {QUICK_ACTIONS.map(action => (
        <Card
          key={action.label}
          onPress={() => {
            haptics.light();
            if ((action as any).action === 'openSearch') onOpenSearch();
            else router.push((action as any).route as any);
          }}
          style={bentoStyles(theme).actionCard}
          variant="outlined"
          padding={12}
        >
          <View
            style={[
              bentoStyles(theme).actionIconWrap,
              { backgroundColor: theme.colors.accent },
            ]}
          >
            <AppIcon
              name={action.icon as any}
              size={18}
              color={theme.colors.accentOn}
            />
          </View>
          <View
            style={[
              bentoStyles(theme).actionTextWrap,
              { backgroundColor: 'transparent' },
            ]}
          >
            <Text
              style={[
                bentoStyles(theme).actionLabel,
                { color: theme.colors.textPrimary },
              ]}
            >
              {action.label}
            </Text>
            <Text
              style={[
                bentoStyles(theme).actionSub,
                { color: theme.colors.textTertiary },
              ]}
            >
              {action.sub}
            </Text>
          </View>
        </Card>
      ))}
    </ScrollView>
  );
}

// ─── Bento Stats Card Strip ──────────────────────────────────
function BentoStatsCard({
  stats,
  tripsCount,
}: {
  stats: any;
  tripsCount: number;
}) {
  const theme = useTheme();

  const statItems = [
    {
      icon: 'map-pin',
      iconColor: theme.colors.accent,
      label: 'ACTIVE TRIPS',
      value: stripFloat(stats.activeTripsCount),
      sub: `${stats.totalCountries || 0} countr${stats.totalCountries === 1 ? 'y' : 'ies'}`,
    },
    {
      icon: 'credit-card',
      iconColor: theme.colors.negative,
      label: 'TOTAL SPENT',
      value: `₹${stripFloat(stats.totalSpentBase).toLocaleString('en-IN')}`,
      sub: 'Across all trips',
    },
    {
      icon: 'users',
      iconColor: theme.colors.positive,
      label: 'TRAVEL CREW',
      value: stripFloat(stats.totalTravelers),
      sub: `In ${tripsCount} adventure${tripsCount !== 1 ? 's' : ''}`,
    },
  ];

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -16 }}
      contentContainerStyle={[
        bentoStyles(theme).statsGrid,
        { paddingHorizontal: 16 },
      ]}
    >
      {statItems.map(item => (
        <Card
          key={item.label}
          style={bentoStyles(theme).statTile}
          variant="outlined"
          padding={14}
        >
          <View style={bentoStyles(theme).statTopRow}>
            <View
              style={[
                bentoStyles(theme).statIconWrap,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <AppIcon
                name={item.icon as any}
                size={14}
                color={item.iconColor}
              />
            </View>
            <Text
              style={[
                bentoStyles(theme).statLabel,
                { color: theme.colors.textSecondary },
              ]}
            >
              {item.label}
            </Text>
          </View>
          <Text
            style={[
              bentoStyles(theme).statValue,
              { color: theme.colors.textPrimary },
            ]}
          >
            {item.value}
          </Text>
          <Text
            style={[
              bentoStyles(theme).statSub,
              { color: theme.colors.textTertiary },
            ]}
          >
            {item.sub}
          </Text>
        </Card>
      ))}
    </ScrollView>
  );
}

// ─── Filter Tab Bar ──────────────────────────────────────────
function FilterTabBar({
  active,
  onChange,
}: {
  active: string | undefined;
  onChange: (key: string | undefined) => void;
}) {
  const tabs = React.useMemo(
    () =>
      FILTERS.map(f => ({
        id: f.key ?? 'all',
        label: f.label,
        icon: f.icon,
      })),
    [],
  );

  return (
    <View style={{ marginBottom: 16 }}>
      <TripTabs
        tabs={tabs}
        activeTab={active ?? 'all'}
        onChange={val => onChange(val === 'all' ? undefined : val)}
        variant="segmented"
        size="sm"
        scrollable
      />
    </View>
  );
}

// ─── Featured Trip + Momentum Row ────────────────────────────
function FeaturedRow({
  featuredTrip,
  onTripPress,
}: {
  featuredTrip: any;
  onTripPress: () => void;
}) {
  const theme = useTheme();
  const { isDesktop } = useResponsive();

  const destination =
    featuredTrip.destination || featuredTrip.title || 'Adventure';
  const coverUrl =
    featuredTrip.coverPhoto ||
    featuredTrip.imageUrl ||
    'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=800&auto=format&fit=crop&q=80';

  return (
    <View
      style={[
        featuredStyles(theme).container,
        isDesktop && featuredStyles(theme).desktopContainer,
      ]}
    >
      {/* Featured Living Expedition Card */}
      <View style={[featuredStyles(theme).column, isDesktop && { flex: 1.4 }]}>
        <View style={featuredStyles(theme).sectionHeader}>
          <View>
            <Text
              style={[
                featuredStyles(theme).sectionTitle,
                { color: theme.colors.textPrimary },
              ]}
            >
              Living Expedition
            </Text>
            <Text
              style={[
                featuredStyles(theme).sectionSub,
                { color: theme.colors.textTertiary },
              ]}
            >
              Your active group voyage & instant tools
            </Text>
          </View>
        </View>

        {/* Living Boarding Pass Ticket Card */}
        <TouchableOpacity
          activeOpacity={0.92}
          onPress={onTripPress}
          style={{
            borderRadius: 22,
            overflow: 'hidden',
            borderWidth: 1,
            borderColor: theme.isDark
              ? 'rgba(255,255,255,0.1)'
              : 'rgba(0,0,0,0.06)',
            backgroundColor: theme.colors.surface,
          }}
        >
          {/* Card Top Cover with Ambient Gradient */}
          <View style={{ height: 140, width: '100%' }}>
            <Image
              source={{ uri: coverUrl }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
            <LinearGradient
              colors={['rgba(0,0,0,0.1)', 'rgba(0,0,0,0.85)']}
              style={StyleSheet.absoluteFill}
            />

            {/* Top Badge Row */}
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                padding: 12,
              }}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  backgroundColor: 'rgba(0,0,0,0.6)',
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                  borderRadius: 20,
                }}
              >
                <View
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 3.5,
                    backgroundColor: '#10B981',
                  }}
                />
                <Text
                  style={{
                    color: '#FFFFFF',
                    fontSize: 10,
                    fontWeight: '800',
                    letterSpacing: 0.5,
                  }}
                >
                  ACTIVE EXPEDITION
                </Text>
              </View>

              <View
                style={{
                  backgroundColor: 'rgba(0,0,0,0.6)',
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                  borderRadius: 20,
                }}
              >
                <Text
                  style={{ color: '#FBBF24', fontSize: 11, fontWeight: '700' }}
                >
                  🌅 Day Canvas
                </Text>
              </View>
            </View>

            {/* Destination Title on Cover */}
            <View
              style={{
                position: 'absolute',
                bottom: 12,
                left: 14,
                right: 14,
              }}
            >
              <Text
                style={{
                  color: '#FFFFFF',
                  fontSize: 21,
                  fontWeight: '900',
                  letterSpacing: -0.5,
                }}
                numberOfLines={1}
              >
                {featuredTrip.title || destination}
              </Text>
              <Text
                style={{
                  color: 'rgba(255,255,255,0.82)',
                  fontSize: 12,
                  fontWeight: '600',
                  marginTop: 2,
                }}
              >
                📍 {destination} · {featuredTrip.members?.length || 4} Travelers
              </Text>
            </View>
          </View>

          {/* Quick Tactile Tool Dock inside the Card */}
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-around',
              alignItems: 'center',
              paddingVertical: 10,
              paddingHorizontal: 8,
              borderTopWidth: 1,
              borderTopColor: theme.isDark
                ? 'rgba(255,255,255,0.06)'
                : 'rgba(0,0,0,0.05)',
              backgroundColor: theme.isDark
                ? 'rgba(255,255,255,0.02)'
                : 'rgba(0,0,0,0.01)',
            }}
          >
            <TouchableOpacity
              onPress={e => {
                e.stopPropagation();
                haptics.light();
                router.push(`/(app)/trips/${featuredTrip._id}`);
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
                paddingVertical: 6,
                paddingHorizontal: 10,
                borderRadius: 10,
                backgroundColor: theme.colors.surfaceElevated,
                borderWidth: 1,
                borderColor: theme.colors.border,
              }}
            >
              <Text style={{ fontSize: 13 }}>🎴</Text>
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '700',
                  color: theme.colors.textPrimary,
                }}
              >
                Swipe Deck
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={e => {
                e.stopPropagation();
                haptics.light();
                router.push({
                  pathname: '/(app)/receipts/upload',
                  params: { tripId: featuredTrip._id },
                } as any);
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
                paddingVertical: 6,
                paddingHorizontal: 10,
                borderRadius: 10,
                backgroundColor: theme.colors.surfaceElevated,
                borderWidth: 1,
                borderColor: theme.colors.border,
              }}
            >
              <Text style={{ fontSize: 13 }}>🧾</Text>
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '700',
                  color: theme.colors.textPrimary,
                }}
              >
                Split Bill
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={e => {
                e.stopPropagation();
                haptics.light();
                router.push('/(app)/bookings');
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
                paddingVertical: 6,
                paddingHorizontal: 10,
                borderRadius: 10,
                backgroundColor: theme.colors.surfaceElevated,
                borderWidth: 1,
                borderColor: theme.colors.border,
              }}
            >
              <Text style={{ fontSize: 13 }}>🎫</Text>
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '700',
                  color: theme.colors.accent,
                }}
              >
                3D Passes
              </Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </View>

      {/* Finance Momentum Streak Tile */}
      <View style={[featuredStyles(theme).column, isDesktop && { flex: 1 }]}>
        <View style={featuredStyles(theme).sectionHeader}>
          <View>
            <Text
              style={[
                featuredStyles(theme).sectionTitle,
                { color: theme.colors.textPrimary },
              ]}
            >
              Spending Momentum
            </Text>
            <Text
              style={[
                featuredStyles(theme).sectionSub,
                { color: theme.colors.textTertiary },
              ]}
            >
              Budget habit tracker & streaks
            </Text>
          </View>
        </View>
        <FinanceStreakCard limit={100} />
      </View>
    </View>
  );
}

// ─── Main Screen Component ───────────────────────────────────
export default function HomeScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { isDesktop, isMobile, width, isLandscape } = useResponsive();
  const styles = homeStyles(theme);

  const [filter, setFilter] = useState<string | undefined>('active');
  const [viewMode, setViewMode] = useState<TripsViewMode>('cards');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchFilters, setSearchFilters] = useState<SearchFilters>({
    searchName: '',
    searchUser: '',
    dateRange: 'all',
  });

  const params = useLocalSearchParams<{
    searchName?: string;
    searchUser?: string;
    dateRange?: SearchFilters['dateRange'];
    status?: string;
    openSearch?: string;
  }>();

  useEffect(() => {
    if (params.openSearch === 'true') {
      setIsSearchOpen(true);
    }
    if (
      params.searchName ||
      params.searchUser ||
      params.dateRange ||
      params.status
    ) {
      setSearchFilters({
        searchName: params.searchName || '',
        searchUser: params.searchUser || '',
        dateRange: params.dateRange || 'all',
        status: params.status,
      });
      if (params.status) {
        setFilter(params.status === 'all' ? undefined : params.status);
      }
    }
  }, [
    params.openSearch,
    params.searchName,
    params.searchUser,
    params.dateRange,
    params.status,
  ]);

  const { user } = useAuthStore();
  const { data: latestTrip } = useLatestTrip();
  const tripFilters = useMemo(
    () => ({
      status: searchFilters.status || filter,
      includeArchived: (searchFilters.status || filter) === 'archived',
      searchName: searchFilters.searchName,
      searchUser: searchFilters.searchUser,
      dateRange: searchFilters.dateRange,
    }),
    [
      filter,
      searchFilters.status,
      searchFilters.searchName,
      searchFilters.searchUser,
      searchFilters.dateRange,
    ],
  );

  const {
    data,
    isLoading,
    isRefetching,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useMyTrips(tripFilters);
  const { data: unread = 0 } = useUnreadCount();
  const { data: invitations } = usePendingInvitations();
  const { data: adminRequests } = useAdminJoinRequests();

  const invitationCount =
    (invitations?.length || 0) + (adminRequests?.length || 0);
  const userName = user?.displayName || 'Traveler';
  const firstName = userName.split(' ')[0];
  const trips = useMemo(
    () => data?.pages.flatMap(page => page?.trips || []) || [],
    [data],
  );
  const stats = data?.pages[0]?.stats || {
    activeTripsCount: 0,
    totalSpentBase: 0,
    totalCountries: 0,
    totalTravelers: 0,
  };

  const { isAdFree } = useAds();
  const greeting = getGreeting();
  const featuredTrip =
    viewMode === 'table'
      ? null
      : !filter
        ? latestTrip || (trips.length > 0 ? trips[0] : null)
        : filter === 'active'
          ? latestTrip && (latestTrip.status || '').toLowerCase() === 'active'
            ? latestTrip
            : trips[0] || null
          : null;
  const otherTrips =
    viewMode === 'table'
      ? trips
      : trips.filter(t => t._id !== featuredTrip?._id);
  const tableTripsUI = useMemo(
    () => trips.map(t => mapTripToCardUI(t)),
    [trips],
  );
  const otherTripsWithAds = useMemo(() => {
    return insertAdsIntoList(otherTrips, 3, isAdFree);
  }, [otherTrips, isAdFree]);

  const handleRefresh = useCallback(() => {
    haptics.light();
    refetch();
  }, [refetch]);

  const gridCols = isDesktop ? (width >= 1400 ? 3 : 2) : 1;

  if (isLoading && trips.length === 0) {
    return (
      <GlobalBackground>
        <View style={styles.loadingWrap}>
          <GlobalLoader
            variant="inline"
            size="large"
            color={theme.colors.primary}
          />
          <Text
            style={[styles.loadingText, { color: theme.colors.textSecondary }]}
          >
            Loading your journeys…
          </Text>
        </View>
      </GlobalBackground>
    );
  }

  return (
    <View style={styles.root}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <GlobalBackground />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop:
              Platform.OS === 'web'
                ? 20
                : isLandscape
                  ? insets.top + 4
                  : insets.top + 10,
            paddingBottom: insets.bottom + 80,
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={handleRefresh}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        }
        onMomentumScrollEnd={e => {
          const isAtBottom =
            e.nativeEvent.layoutMeasurement.height +
              e.nativeEvent.contentOffset.y >=
            e.nativeEvent.contentSize.height - 40;
          if (isAtBottom && hasNextPage && !isFetchingNextPage) {
            fetchNextPage();
          }
        }}
      >
        <View style={[styles.mainWrapper, isDesktop && styles.desktopWrapper]}>
          <EmailVerificationBanner />

          {/* ── PROMINENT TRAVELER / BUSINESS MODE SWITCH ── */}
          <View style={{ alignItems: 'flex-end', marginBottom: 8 }}>
            <ModeSwitch compact />
          </View>

          {/* ── TOP HEADER ──────────────────────────── */}
          <View style={[styles.header, isLandscape && styles.headerLandscape]}>
            <View style={styles.headerLeft}>
              {isLandscape ? (
                // Compact single-line greeting for landscape
                <View
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
                >
                  <Text
                    style={[
                      styles.greetingNameCompact,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    {firstName}
                  </Text>
                  <Text
                    style={[
                      styles.greetingSub,
                      { color: theme.colors.textTertiary },
                    ]}
                  >
                    {greeting.text} {greeting.emoji}
                  </Text>
                </View>
              ) : (
                <>
                  <Text
                    style={[
                      styles.greetingSub,
                      { color: theme.colors.textTertiary },
                    ]}
                  >
                    {greeting.text} {greeting.emoji}
                  </Text>
                  <Text
                    style={[
                      styles.greetingName,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    {firstName}
                  </Text>
                  <Text
                    style={[
                      styles.greetingStats,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    {stats.activeTripsCount} active expeditions ·{' '}
                    {stats.totalTravelers} travel crew
                  </Text>
                </>
              )}
            </View>

            <View style={styles.headerRight}>
              <Pressable
                onPress={() => {
                  haptics.light();
                  setIsSearchOpen(true);
                }}
                style={({ pressed }) => [
                  notifStyles(theme).btn,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderColor: theme.colors.border,
                  },
                  pressed && { opacity: 0.75, transform: [{ scale: 0.96 }] },
                ]}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Search trips"
              >
                <AppIcon
                  name="search"
                  size={17}
                  color={theme.colors.textSecondary}
                />
              </Pressable>

              <NotifButton
                icon="mail"
                count={invitationCount}
                onPress={() => {
                  haptics.light();
                  router.push('/(app)/requests');
                }}
              />
              <NotifButton
                icon="bell"
                count={unread}
                onPress={() => {
                  haptics.light();
                  router.push('/(app)/notifications');
                }}
              />
              <Pressable
                onPress={() => {
                  haptics.light();
                  router.push('/(app)/profile');
                }}
                style={({ pressed }) => pressed && { opacity: 0.8 }}
              >
                <Avatar
                  url={user?.photoURL || undefined}
                  fallback={firstName.charAt(0)}
                  size="md"
                  online
                />
              </Pressable>
            </View>
          </View>

          {/* ── CONTEXTUAL HINT (hidden in landscape to save vertical space) ── */}
          {!isLandscape && (
            <ContextualHint
              storageKey="trips_overview"
              icon="compass"
              title="Trips keep everything organized"
              message="Trips group your shared travel crew, split expenses, itinerary, and debt balances together."
            />
          )}

          {/* ── TRAVEL VIBE & MOOD STORIES RAIL ── */}
          <TravelVibeStories
            onSelectVibe={(query: string) => {
              setSearchFilters(prev => ({ ...prev, searchName: query }));
              setIsSearchOpen(true);
            }}
          />

          {/* ── BENTO QUICK ACTIONS (4 TILES) ──────── */}
          <View style={styles.sectionBlock}>
            <BentoQuickActions onOpenSearch={() => setIsSearchOpen(true)} />
          </View>

          {/* ── BENTO TRAVEL METRICS (3 TILES) ─────── */}
          {trips.length > 0 && (
            <View style={styles.sectionBlock}>
              <BentoStatsCard stats={stats} tripsCount={trips.length} />
            </View>
          )}

          {/* ── FEATURED TRIP + STREAK ROW ─────────── */}
          {featuredTrip && (
            <FeaturedRow
              featuredTrip={featuredTrip}
              onTripPress={() => {
                haptics.light();
                router.push(`/(app)/trips/${featuredTrip._id}`);
              }}
            />
          )}

          {/* ── ALL TRIPS EXPLORER ─────────────────── */}
          <View style={styles.tripsSection}>
            <View style={styles.sectionHeaderRow}>
              <View>
                <Text
                  style={[
                    styles.sectionHeading,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  All Expeditions
                </Text>
                <Text
                  style={[
                    styles.sectionSubHeading,
                    { color: theme.colors.textTertiary },
                  ]}
                >
                  {trips.length} registered{' '}
                  {trips.length === 1 ? 'trip' : 'trips'}
                </Text>
              </View>

              <View
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
              >
                <TripsViewToggle value={viewMode} onChange={setViewMode} />
                <Pressable
                  onPress={() => {
                    haptics.light();
                    router.push('/(app)/trips');
                  }}
                  style={styles.viewAllBtn}
                >
                  <Text
                    style={[
                      styles.viewAllText,
                      { color: theme.colors.primary },
                    ]}
                  >
                    View All
                  </Text>
                  <AppIcon
                    name="arrow-right"
                    size={14}
                    color={theme.colors.primary}
                  />
                </Pressable>
              </View>
            </View>

            {/* Filter Tab Bar */}
            <FilterTabBar active={filter} onChange={setFilter} />

            {/* Active search filter badge */}
            {(Boolean(searchFilters.searchName.trim()) ||
              Boolean(searchFilters.searchUser.trim()) ||
              searchFilters.dateRange !== 'all') && (
              <View
                style={[
                  styles.activeSearchBanner,
                  {
                    backgroundColor: `${theme.colors.primary}12`,
                    borderColor: `${theme.colors.primary}30`,
                  },
                ]}
              >
                <View style={styles.activeSearchBannerLeft}>
                  <AppIcon
                    name="filter"
                    size={14}
                    color={theme.colors.primary}
                  />
                  <Text
                    style={[
                      styles.activeSearchBannerText,
                      { color: theme.colors.primary },
                    ]}
                    numberOfLines={1}
                  >
                    Active:{' '}
                    {[
                      searchFilters.searchName &&
                        `"${searchFilters.searchName}"`,
                      searchFilters.searchUser &&
                        `member: "${searchFilters.searchUser}"`,
                      searchFilters.dateRange !== 'all' &&
                        searchFilters.dateRange.replace('_', ' '),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    haptics.light();
                    setSearchFilters({
                      searchName: '',
                      searchUser: '',
                      dateRange: 'all',
                      status: undefined,
                    });
                  }}
                  hitSlop={8}
                >
                  <Text
                    style={[
                      styles.activeSearchBannerClear,
                      { color: theme.colors.primary },
                    ]}
                  >
                    Reset
                  </Text>
                </Pressable>
              </View>
            )}

            {otherTrips.length > 0 ? (
              <>
                {viewMode === 'table' ? (
                  <TripsTableView
                    trips={tableTripsUI}
                    onPressTrip={id => router.push(`/(app)/trips/${id}`)}
                  />
                ) : (
                  <Grid cols={gridCols} gap={14}>
                    {otherTripsWithAds.map((item: any, index: number) => {
                      if (isAdItem(item)) {
                        return (
                          <Animated.View
                            key={item.adId}
                            entering={FadeInDown.delay(index * 30)
                              .springify()
                              .damping(18)}
                            layout={Layout.springify()}
                            style={{ minWidth: 0, width: '100%' }}
                          >
                            <SponsoredTripCard />
                          </Animated.View>
                        );
                      }
                      return (
                        <Animated.View
                          key={item._id}
                          entering={FadeInDown.delay(index * 30)
                            .springify()
                            .damping(18)}
                          layout={Layout.springify()}
                          style={{ minWidth: 0 }}
                        >
                          <TripCard
                            trip={item}
                            onPress={() => {
                              haptics.light();
                              router.push(`/(app)/trips/${item._id}`);
                            }}
                          />
                        </Animated.View>
                      );
                    })}
                  </Grid>
                )}

                {hasNextPage && (
                  <View style={styles.loadMoreWrap}>
                    {isFetchingNextPage ? (
                      <GlobalLoader
                        variant="inline"
                        size="small"
                        color={theme.colors.primary}
                      />
                    ) : (
                      <Pressable
                        onPress={() => {
                          haptics.light();
                          fetchNextPage();
                        }}
                        style={[
                          styles.loadMoreBtn,
                          { borderColor: theme.colors.borderLight },
                        ]}
                      >
                        <Text
                          style={[
                            styles.loadMoreText,
                            { color: theme.colors.textPrimary },
                          ]}
                        >
                          Load More Trips
                        </Text>
                      </Pressable>
                    )}
                  </View>
                )}
              </>
            ) : trips.length === 0 ? (
              <Animated.View
                entering={FadeInUp.delay(100).springify().damping(18)}
              >
                <EmptyState
                  icon="✈️"
                  title="No Trips Yet"
                  description="Your next adventure starts here. Create a new trip or join your travel crew with an invite code."
                  actionLabel="Create Trip"
                  onAction={() => {
                    haptics.light();
                    router.push('/create-trip');
                  }}
                  secondaryActionLabel="Join with Invite Code"
                  onSecondaryAction={() => {
                    haptics.light();
                    router.push('/(app)/trips/join');
                  }}
                />
              </Animated.View>
            ) : (
              <Text
                style={[
                  styles.allShownText,
                  { color: theme.colors.textTertiary },
                ]}
              >
                All trips are currently featured above.
              </Text>
            )}

            {/* AdMob Banner Slot for free users */}
            <AdMobBanner style={{ marginTop: 20, marginBottom: 8 }} />
          </View>
        </View>
      </ScrollView>

      {/* Search Modal */}
      <SearchFilterModal
        visible={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        filters={searchFilters}
        onApply={applied => {
          setSearchFilters(applied);
          if (applied.status !== undefined) {
            setFilter(applied.status === 'all' ? undefined : applied.status);
          }
        }}
      />
    </View>
  );
}

// ─── STYLES ──────────────────────────────────────────────────

function homeStyles(theme: Theme) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: 'transparent' },
    scroll: { flex: 1 },
    scrollContent: { paddingHorizontal: 16 },
    mainWrapper: { width: '100%' },
    desktopWrapper: {
      maxWidth: 1400,
      alignSelf: 'center',
      paddingHorizontal: 16,
    },
    loadingWrap: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      gap: 10,
    },
    loadingText: { fontSize: 13, fontWeight: '600' },

    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 20,
    },
    headerLandscape: {
      marginBottom: 10,
      alignItems: 'center',
    },
    headerLeft: { flex: 1 },
    greetingSub: {
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: 0.6,
      textTransform: 'uppercase',
    },
    greetingName: {
      fontSize: 28,
      fontWeight: '900',
      letterSpacing: -0.8,
      marginTop: 2,
    },
    greetingNameCompact: {
      fontSize: 18,
      fontWeight: '900',
      letterSpacing: -0.5,
    },
    greetingStats: {
      fontSize: 12,
      fontWeight: '500',
      marginTop: 4,
    },
    headerRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },

    sectionBlock: {
      marginBottom: 16,
    },
    tripsSection: {
      marginTop: 8,
      marginBottom: 32,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-end',
      marginBottom: 14,
    },
    sectionHeading: {
      fontSize: 20,
      fontWeight: '900',
      letterSpacing: -0.4,
    },
    sectionSubHeading: {
      fontSize: 12,
      fontWeight: '500',
      marginTop: 2,
    },
    viewAllBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingVertical: 4,
      paddingHorizontal: 8,
    },
    viewAllText: {
      fontSize: 13,
      fontWeight: '800',
    },
    loadMoreWrap: {
      paddingVertical: 24,
      alignItems: 'center',
    },
    loadMoreBtn: {
      paddingHorizontal: 20,
      paddingVertical: 10,
      borderRadius: 14,
      borderWidth: 1,
    },
    loadMoreText: {
      fontSize: 13,
      fontWeight: '700',
    },
    allShownText: {
      textAlign: 'center',
      fontSize: 12,
      fontWeight: '500',
      paddingVertical: 24,
    },
    activeSearchBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 14,
      borderWidth: 1,
      marginTop: 10,
      marginBottom: 6,
    },
    activeSearchBannerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      flex: 1,
    },
    activeSearchBannerText: {
      fontSize: 12.5,
      fontWeight: '600',
      flex: 1,
    },
    activeSearchBannerClear: {
      fontSize: 12.5,
      fontWeight: '700',
      marginLeft: 8,
    },
  });
}

function bentoStyles(theme: Theme) {
  return StyleSheet.create({
    // Quick Actions Bento (Horizontal Scroll)
    actionsGrid: {
      flexDirection: 'row',
      gap: 10,
    },
    actionCard: {
      width: 155,
      minWidth: 155,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    actionIconWrap: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    actionTextWrap: {
      flex: 1,
      gap: 1,
    },
    actionLabel: {
      fontSize: 13,
      fontWeight: '800',
      letterSpacing: -0.2,
    },
    actionSub: {
      fontSize: 10,
      fontWeight: '500',
    },

    // Stats Grid
    statsGrid: {
      flexDirection: 'row',
      gap: 10,
    },
    statTile: {
      width: 140,
      minWidth: 140,
      justifyContent: 'space-between',
    },
    statTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 8,
    },
    statIconWrap: {
      width: 26,
      height: 26,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    statLabel: {
      fontSize: 9,
      fontWeight: '800',
      letterSpacing: 0.6,
    },
    statValue: {
      fontSize: 18,
      fontWeight: '900',
      letterSpacing: -0.4,
    },
    statSub: {
      fontSize: 10,
      fontWeight: '500',
      marginTop: 2,
    },
  });
}

function tabBarStyles(theme: Theme) {
  return StyleSheet.create({
    container: {
      marginBottom: 16,
    },
    scrollList: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    tabPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: 7,
      paddingHorizontal: 14,
      borderRadius: 999,
      borderWidth: 1,
    },
    tabLabel: {
      fontSize: 12,
    },
  });
}

function featuredStyles(theme: Theme) {
  return StyleSheet.create({
    container: {
      gap: 16,
      marginBottom: 20,
    },
    desktopContainer: {
      flexDirection: 'row',
      alignItems: 'stretch',
    },
    column: {
      flex: 1,
      gap: 8,
    },
    sectionHeader: {
      marginBottom: 4,
    },
    sectionTitle: {
      fontSize: 16,
      fontWeight: '800',
      letterSpacing: -0.3,
    },
    sectionSub: {
      fontSize: 11,
      fontWeight: '500',
      marginTop: 2,
    },
  });
}

function notifStyles(theme: Theme) {
  return StyleSheet.create({
    btn: {
      width: 40,
      height: 40,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)',

      ...Platform.select({
        web: {
          boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
        } as any,

        default: {
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.06,
          shadowRadius: 6,
        },
      }),
    },
    badge: {
      position: 'absolute',
      top: -3,
      right: -3,
      minWidth: 18,
      height: 18,
      borderRadius: 9,
      backgroundColor: '#EF4444',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 4,
      borderWidth: 2,
      borderColor: theme.colors.background,
    },
    badgeText: {
      color: '#FFFFFF',
      fontSize: 9,
      fontWeight: '900',
    },
  });
}
