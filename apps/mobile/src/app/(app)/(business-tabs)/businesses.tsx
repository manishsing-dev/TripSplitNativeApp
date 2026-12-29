import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  RefreshControl,
  Pressable,
  StyleSheet,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../providers/ThemeProvider';
import {
  useVendorBusinessesDirectory,
  useVendorDashboardSummary,
  useVendorSession,
} from '../../../hooks/useLocal';
import { BusinessShellHeader } from '../../../components/navigation/BusinessShellHeader';
import {
  Button,
  EmptyState,
  RetryErrorState,
  SearchBar,
  Skeleton,
} from '../../../components/ui';
import {
  CompactFilterToolbar,
  CompactFilterGroup,
} from '../../../components/ui/CompactFilterToolbar';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue';
import { VendorListingCard } from '../vendor/components/VendorListingCard';
import AppIcon from '../../../components/common/AppIcon';
import { haptics } from '../../../utils/haptics';
import type { Business } from '../../../types/local.types';

type FilterTabKey = 'ALL' | 'VERIFIED' | 'REVIEW';

export default function BusinessListTabScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<FilterTabKey>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebouncedValue(
    searchQuery.trim().toLowerCase(),
    200,
  );

  const {
    data: sessionData,
    isLoading: isSessionLoading,
    isError: sessionError,
    refetch: refetchSession,
  } = useVendorSession();
  const hasVendor = !!(sessionData?.hasVendorAccount && sessionData?.vendor);
  const { data: dashboardSummary } = useVendorDashboardSummary(hasVendor);
  const {
    data: businessesPageData,
    isLoading,
    isFetching,
    isRefetching,
    error,
    refetch,
    hasNextPage: hasMore,
    fetchNextPage,
  } = useVendorBusinessesDirectory({
    limit: 20,
    search: debouncedSearch || undefined,
    verified:
      filter === 'VERIFIED' ? true : filter === 'REVIEW' ? false : undefined,
    enabled: hasVendor,
    vendorId: sessionData?.vendor?.id,
  });
  const businesses = businessesPageData?.items ?? [];
  const counts = useMemo(() => {
    if (dashboardSummary)
      return {
        all: dashboardSummary.businessesCount,
        verified: dashboardSummary.verifiedCount,
        review: dashboardSummary.underReviewCount,
      };
    const total = debouncedSearch
      ? undefined
      : businessesPageData?.pagination.total;
    return {
      all: filter === 'ALL' ? total : undefined,
      verified: filter === 'VERIFIED' ? total : undefined,
      review: filter === 'REVIEW' ? total : undefined,
    };
  }, [dashboardSummary, debouncedSearch, businessesPageData, filter]);

  const filtered = businesses;

  const handleRefresh = () => {
    refetchSession();
    refetch();
  };

  const addButton = (
    <Pressable
      onPress={() => {
        haptics.light();
        router.push('/(app)/vendor/business/create' as any);
      }}
      accessibilityRole="button"
      accessibilityLabel="Add Business"
      style={({ pressed }) => [
        styles.addCta,
        { backgroundColor: theme.colors.businessAccent },
        pressed && { opacity: 0.8 },
      ]}
    >
      <AppIcon name="plus" size={14} color={theme.colors.businessAccentOn} />
      <Text
        style={[styles.addCtaText, { color: theme.colors.businessAccentOn }]}
      >
        Add
      </Text>
    </Pressable>
  );

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      <BusinessShellHeader
        title="Businesses"
        subtitle={
          counts.all === undefined
            ? 'Listing count unavailable'
            : `${counts.all} managed`
        }
        rightSlot={hasVendor && !sessionError ? addButton : undefined}
      />

      {((counts.all ?? 0) > 0 ||
        businesses.length > 0 ||
        filter !== 'ALL' ||
        searchQuery.length > 0) && (
        <View
          style={[styles.filterBar, { borderBottomColor: theme.colors.border }]}
        >
          <CompactFilterToolbar
            search={
              <SearchBar
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search businesses by name or city..."
                onClear={() => setSearchQuery('')}
              />
            }
            activeCount={Number(filter !== 'ALL')}
            onReset={() => setFilter('ALL')}
            title="Business filters"
          >
            <CompactFilterGroup<FilterTabKey>
              label="Verification status"
              value={filter}
              onChange={setFilter}
              options={[
                {
                  id: 'ALL',
                  label:
                    counts.all === undefined ? 'All' : `All (${counts.all})`,
                },
                {
                  id: 'VERIFIED',
                  label:
                    counts.verified === undefined
                      ? 'Verified'
                      : `Verified (${counts.verified})`,
                },
                {
                  id: 'REVIEW',
                  label:
                    counts.review === undefined
                      ? 'Not verified'
                      : `Not verified (${counts.review})`,
                },
              ]}
            />
          </CompactFilterToolbar>
        </View>
      )}

      {sessionError || (!isSessionLoading && !sessionData) ? (
        <RetryErrorState
          title="Could not verify business session"
          message="Retry to verify your current partner account."
          onRetry={handleRefresh}
        />
      ) : isLoading || isSessionLoading ? (
        <View style={styles.loadingWrap}>
          <Skeleton height={180} borderRadius={20} />
          <Skeleton height={180} borderRadius={20} />
        </View>
      ) : error ? (
        <View style={styles.stateWrap}>
          <RetryErrorState
            title="Could not load businesses"
            message={
              (error as any)?.message ||
              'Please check your connection and try again.'
            }
            onRetry={handleRefresh}
            isRetrying={isRefetching}
          />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item, idx) =>
            item.id || (item as any)._id || String(idx)
          }
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 16) + 92 },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={handleRefresh}
              tintColor={theme.colors.businessAccent}
              colors={[theme.colors.businessAccent]}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon="business"
              title={
                filter === 'ALL'
                  ? 'No businesses yet'
                  : 'No businesses in this filter'
              }
              description={
                filter === 'ALL'
                  ? 'Add your hotel, cafe, rental, or activity to reach travelers.'
                  : 'Switch filters to view your other businesses.'
              }
              actionLabel={
                hasVendor
                  ? filter === 'ALL'
                    ? 'Add Business'
                    : 'Show All'
                  : 'Retry'
              }
              onAction={() =>
                !hasVendor
                  ? handleRefresh()
                  : filter === 'ALL'
                    ? router.push('/(app)/vendor/business/create' as any)
                    : setFilter('ALL')
              }
            />
          }
          renderItem={({ item }) => {
            const bizId = item.id || (item as any)._id;
            return (
              <VendorListingCard
                business={item}
                onManage={id =>
                  router.push(`/(app)/vendor/business/${id || bizId}` as any)
                }
                onPreview={id =>
                  router.push(
                    `/explore/business/${id || bizId}?preview=vendor` as any,
                  )
                }
              />
            );
          }}
          ListFooterComponent={
            hasMore ? (
              <View style={{ paddingTop: 12 }}>
                <Button
                  title={isFetching ? 'Loading...' : 'Load More Businesses'}
                  variant="outline"
                  onPress={() => void fetchNextPage()}
                  disabled={isFetching}
                />
              </View>
            ) : null
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  filterBar: {
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  searchWrap: {
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  loadingWrap: {
    padding: 16,
    gap: 14,
  },
  stateWrap: {
    padding: 16,
  },
  listContent: {
    padding: 16,
  },
  addCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    minHeight: 34,
  },
  addCtaText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
