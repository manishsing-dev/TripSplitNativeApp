import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useTheme } from '../../../providers/ThemeProvider';
import { GlobalBackground } from '../../../components/ui/GlobalBackground';
import AppIcon from '../../../components/common/AppIcon';
import { BlueprintCard } from '../../../components/community/BlueprintCard';
import { useCommunityBlueprints } from '../../../hooks/useCommunity';
import { useDebounce } from '../../../hooks/useDebounce';
import { haptics } from '../../../utils/haptics';
import type { CommunityFeedFilters } from '../../../types/community.types';

type FeedFilterKey =
  | 'all'
  | 'weekend'
  | 'mid_trip'
  | 'budget'
  | 'standard'
  | 'luxury'
  | 'verified_stays';

const FEED_FILTERS: Array<{
  key: FeedFilterKey;
  label: string;
  icon: string;
}> = [
  { key: 'all', label: 'All', icon: 'compass' },
  { key: 'weekend', label: 'Weekend 2–3D', icon: 'calendar' },
  { key: 'mid_trip', label: '4–5 Days', icon: 'sun' },
  { key: 'budget', label: 'Budget', icon: 'wallet' },
  { key: 'standard', label: 'Standard', icon: 'layers' },
  { key: 'luxury', label: 'Luxury', icon: 'sparkles' },
  {
    key: 'verified_stays',
    label: 'Wakeru Verified Stays',
    icon: 'shield-check',
  },
];

export default function CommunityBlueprintsFeedScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [searchText, setSearchText] = useState('');
  const [activeFilter, setActiveFilter] = useState<FeedFilterKey>('all');
  const debouncedSearch = useDebounce(searchText, 300);

  const queryFilters = useMemo<CommunityFeedFilters>(() => {
    const f: CommunityFeedFilters = {
      sort: 'popular',
      limit: 20,
    };
    if (debouncedSearch.trim()) {
      f.q = debouncedSearch.trim();
    }
    if (activeFilter === 'weekend') {
      f.minDays = 2;
      f.maxDays = 3;
    } else if (activeFilter === 'mid_trip') {
      f.minDays = 4;
      f.maxDays = 5;
    } else if (activeFilter === 'budget') {
      f.budgetTier = 'BUDGET';
    } else if (activeFilter === 'standard') {
      f.budgetTier = 'STANDARD';
    } else if (activeFilter === 'luxury') {
      f.budgetTier = 'LUXURY';
    } else if (activeFilter === 'verified_stays') {
      f.hasWakeruVendors = true;
    }
    return f;
  }, [debouncedSearch, activeFilter]);

  const { data, isLoading, isRefetching, refetch } =
    useCommunityBlueprints(queryFilters);
  const blueprints = data?.blueprints || [];
  const hasFilters = Boolean(searchText.trim() || activeFilter !== 'all');

  return (
    <GlobalBackground>
      <View
        style={[
          styles.header,
          {
            paddingTop: Math.max(insets.top, 12) + 6,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <View style={styles.titleRow}>
          <Pressable
            onPress={() => router.back()}
            style={[
              styles.backBtn,
              {
                backgroundColor: colors.surfaceMuted,
                borderColor: colors.border,
              },
            ]}
          >
            <AppIcon name="arrow-left" size={18} color={colors.textPrimary} />
          </Pressable>

          <View style={styles.titleCol}>
            <Text style={[styles.eyebrow, { color: colors.primary }]}>
              TRIP TEMPLATES
            </Text>
            <Text
              style={[styles.screenTitle, { color: colors.textPrimary }]}
              numberOfLines={1}
            >
              Explore trip templates
            </Text>
          </View>
        </View>

        {/* Destination Search Bar */}
        <View
          style={[
            styles.searchBox,
            {
              backgroundColor: colors.surfaceMuted,
              borderColor: colors.border,
            },
          ]}
        >
          <AppIcon name="search" size={16} color={colors.textTertiary} />
          <TextInput
            value={searchText}
            onChangeText={setSearchText}
            placeholder="Search destination (Goa, Manali, Bali...)"
            placeholderTextColor={colors.textTertiary}
            style={[styles.searchInput, { color: colors.textPrimary }]}
          />
          {searchText.length > 0 ? (
            <Pressable onPress={() => setSearchText('')}>
              <AppIcon name="x" size={16} color={colors.textTertiary} />
            </Pressable>
          ) : null}
        </View>

        {/* Horizontal Filter Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterPillsRow}
        >
          {FEED_FILTERS.map(pill => {
            const active = activeFilter === pill.key;
            return (
              <Pressable
                key={pill.key}
                onPress={() => {
                  haptics.selection();
                  setActiveFilter(pill.key);
                }}
                style={[
                  styles.filterPill,
                  {
                    backgroundColor: active
                      ? colors.primary
                      : colors.surfaceMuted,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <AppIcon
                  name={pill.icon as any}
                  size={13}
                  color={active ? colors.accentOn : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.filterPillText,
                    {
                      color: active ? colors.accentOn : colors.textSecondary,
                    },
                  ]}
                >
                  {pill.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {isLoading && blueprints.length === 0 ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
            Loading community blueprints...
          </Text>
        </View>
      ) : (
        <FlatList
          data={blueprints}
          keyExtractor={item => item.slug}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 16) + 92 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => refetch()}
              tintColor={colors.primary}
            />
          }
          renderItem={({ item }) => (
            <BlueprintCard
              blueprint={item}
              onPress={() =>
                router.push(`/(app)/community/${item.slug}` as any)
              }
            />
          )}
          ListEmptyComponent={
            <View
              style={[
                styles.emptyCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <View
                style={[
                  styles.emptyIconBox,
                  { backgroundColor: colors.primaryBg },
                ]}
              >
                <AppIcon name="map" size={26} color={colors.primary} />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                {data
                  ? 'No blueprints match this filter yet'
                  : 'Community templates unavailable'}
              </Text>
              <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
                {data
                  ? 'Try clearing search filters or share one of your own Trips as the first blueprint for this destination.'
                  : 'Refresh to check the current community templates.'}
              </Text>
              {!data ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    void refetch();
                  }}
                  style={{ padding: 12 }}
                >
                  <Text style={{ color: colors.primary }}>Try again</Text>
                </Pressable>
              ) : hasFilters ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setSearchText('');
                    setActiveFilter('all');
                  }}
                  style={{ padding: 12 }}
                >
                  <Text style={{ color: colors.primary }}>
                    Clear search and filters
                  </Text>
                </Pressable>
              ) : null}
            </View>
          }
        />
      )}
    </GlobalBackground>
  );
}

const createStyles = (colors: any) =>
  StyleSheet.create({
    header: {
      paddingHorizontal: 16,
      paddingBottom: 12,
      gap: 12,
      borderBottomWidth: 1,
      backgroundColor: colors.background,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    backBtn: {
      width: 38,
      height: 38,
      borderRadius: 12,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    titleCol: {
      flex: 1,
      gap: 2,
    },
    eyebrow: {
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.8,
    },
    screenTitle: {
      fontSize: 20,
      fontWeight: '800',
      letterSpacing: -0.3,
      flexShrink: 1,
    },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      borderWidth: 1,
      borderRadius: 16,
      paddingHorizontal: 12,
      paddingVertical: 9,
    },
    searchInput: {
      flex: 1,
      fontSize: 14,
      paddingVertical: 0,
    },
    filterPillsRow: {
      gap: 8,
      paddingRight: 16,
    },
    filterPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
      borderWidth: 1,
    },
    filterPillText: {
      fontSize: 12,
      fontWeight: '700',
    },
    listContent: {
      padding: 16,
      gap: 16,
    },
    centerBox: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      padding: 24,
    },
    emptyCard: {
      borderRadius: 24,
      borderWidth: 1,
      padding: 24,
      alignItems: 'center',
      gap: 10,
      marginTop: 12,
    },
    emptyIconBox: {
      width: 56,
      height: 56,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyTitle: {
      fontSize: 16,
      fontWeight: '800',
      textAlign: 'center',
    },
    emptySub: {
      fontSize: 13,
      textAlign: 'center',
      lineHeight: 18,
    },
  });
