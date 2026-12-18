import {
  dashboardBalances,
  dashboardMoney,
  type DashboardBalance,
} from '../../../formatters/dashboardBalances';
import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Platform,
  Pressable,
  ScrollView,
  Image,
  Dimensions,
  TextInput,
  FlatList,
  ActivityIndicator,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { format } from 'date-fns';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { GlobalBackground } from '../../../components/ui/GlobalBackground';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { EmptyState } from '../../../components/ui/EmptyState';
import { TabBar } from '../../../components/ui/TabBar';
import { GlassCard } from '../../../components/ui/GlassCard';
import { Card } from '../../../components/ui/Card';
import { AmountText } from '../../../components/ui/AmountText';
import { typeScale } from '@tripsplit/design-system';
import { Grid } from '../../../components/ui/Grid';
import { useInfiniteMyExpenses, useMyTrips } from '../../../hooks';
import { useDashboard } from '../../../hooks/useDashboard';
import { useAuthStore } from '../../../stores/auth.store';
import { useTheme } from '../../../providers/ThemeProvider';
import { useResponsive } from '../../../hooks/useResponsive';
import { haptics } from '../../../utils/haptics';
import { showConfirmDialog } from '../../../utils/dialog';
import AppIcon from '../../../components/common/AppIcon';
import GlobalLoader from '../../../components/common/GlobalLoader';
import { CustomDatePickerModal } from '../../../components/common/CustomDatePickerModal';
import { ExpenseDetailsModal } from '../../../components/trips/Expenses/ExpenseDetailsModal';
import { ExpenseCard } from '../../../components/ui/ExpenseCard';
import { SponsoredExpenseRow } from '../../../components/ads/SponsoredExpenseRow';
import { SponsoredTripCard } from '../../../components/ads/SponsoredTripCard';
import { AdMobBanner } from '../../../components/ads/AdMobBanner';
import { useAds } from '../../../hooks/useAds';
import { insertAdsIntoList, isAdItem } from '../../../utils/insertAdsIntoList';
import type { Theme } from '../../../theme';

const { width: windowWidth } = Dimensions.get('window');

// ============================================================
// HELPERS
// ============================================================

function safeDate(value: any): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return d instanceof Date && !isNaN(d.getTime()) ? d : null;
}

const toISODate = (d: Date) => d.toISOString().split('T')[0];

type DateFilterPreset =
  | 'all'
  | 'today'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom';

function getPresetRange(
  preset: DateFilterPreset,
  customStart: Date | null,
  customEnd: Date | null,
) {
  const now = new Date();
  switch (preset) {
    case 'today':
      return { startDate: toISODate(now), endDate: toISODate(now) };
    case 'this_week': {
      const start = new Date(now);
      const day = start.getDay();
      start.setDate(start.getDate() - (day === 0 ? 6 : day - 1));
      return { startDate: toISODate(start), endDate: toISODate(now) };
    }
    case 'this_month': {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      return { startDate: toISODate(start), endDate: toISODate(now) };
    }
    case 'last_month': {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      return { startDate: toISODate(start), endDate: toISODate(end) };
    }
    case 'this_year': {
      const start = new Date(now.getFullYear(), 0, 1);
      return { startDate: toISODate(start), endDate: toISODate(now) };
    }
    case 'custom':
      return {
        startDate: customStart ? toISODate(customStart) : undefined,
        endDate: customEnd ? toISODate(customEnd) : undefined,
      };
    default:
      return {};
  }
}

const FILTER_OPTIONS = [
  { label: 'All', value: 'all' as const },
  { label: 'You Owe', value: 'you_owe' as const },
  { label: 'You Paid', value: 'you_paid' as const },
  { label: 'Unsettled', value: 'unsettled' as const },
  { label: 'Settled', value: 'settled' as const },
];

const DATE_PRESETS: { key: DateFilterPreset; label: string; icon: string }[] = [
  { key: 'all', label: 'All Time', icon: 'globe' },
  { key: 'today', label: 'Today', icon: 'sun' },
  { key: 'this_week', label: 'This Week', icon: 'calendar' },
  { key: 'this_month', label: 'This Month', icon: 'calendar' },
  { key: 'last_month', label: 'Last Month', icon: 'clock' },
  { key: 'this_year', label: 'This Year', icon: 'compass' },
  { key: 'custom', label: 'Custom Range', icon: 'sliders' },
];

// ============================================================
// BENTO STATS SUMMARY
// ============================================================

function BentoStatsSummary({
  totalSpent,
  balances,
  theme,
  setFilterType,
}: {
  totalSpent: number;
  balances: DashboardBalance[];
  pendingCount: number;
  theme: Theme;
  setFilterType?: (v: string) => void;
}) {
  return (
    <Card
      variant="outlined"
      padding={14}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <Pressable
        onPress={() => {
          haptics.light();
          setFilterType?.('all');
        }}
        style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: 3 }}
      >
        <Text
          numberOfLines={1}
          style={[
            typeScale.micro,
            { color: theme.colors.textTertiary, letterSpacing: 0.5 },
          ]}
        >
          TOTAL SPENT
        </Text>
        <AmountText amount={totalSpent} polarity="neutral" variant="body" />
      </Pressable>

      <View
        style={{
          width: 1,
          height: 28,
          backgroundColor: theme.colors.border,
          marginHorizontal: 8,
        }}
      />

      <Pressable
        onPress={() => {
          haptics.light();
          setFilterType?.('you_paid');
        }}
        style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: 3 }}
      >
        <Text
          numberOfLines={1}
          style={[
            typeScale.micro,
            { color: theme.colors.textTertiary, letterSpacing: 0.5 },
          ]}
        >
          YOU LENT
        </Text>
        {balances.map(row => (
          <Text
            key={row.baseCurrency}
            style={{ color: theme.colors.textSecondary }}
          >
            {dashboardMoney(row.totalLent, row.baseCurrency)}
          </Text>
        ))}
        {!balances.length && (
          <Text style={{ color: theme.colors.textSecondary }}>—</Text>
        )}
      </Pressable>

      <View
        style={{
          width: 1,
          height: 28,
          backgroundColor: theme.colors.border,
          marginHorizontal: 8,
        }}
      />

      <Pressable
        onPress={() => {
          haptics.light();
          setFilterType?.('you_owe');
        }}
        style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: 3 }}
      >
        <Text
          numberOfLines={1}
          style={[
            typeScale.micro,
            { color: theme.colors.textTertiary, letterSpacing: 0.5 },
          ]}
        >
          YOU OWE
        </Text>
        {balances.map(row => (
          <Text
            key={row.baseCurrency}
            style={{ color: theme.colors.textSecondary }}
          >
            {dashboardMoney(row.totalOwed, row.baseCurrency)}
          </Text>
        ))}
        {!balances.length && (
          <Text style={{ color: theme.colors.textSecondary }}>—</Text>
        )}
      </Pressable>
    </Card>
  );
}

// ============================================================
// SEARCH / FILTER TOOLBAR
// ============================================================

function ExpensesToolbar({
  theme,
  searchQuery,
  setSearchQuery,
  isFocused,
  setIsFocused,
  dateFilterLabel,
  datePreset,
  onOpenDateModal,
  filterType,
  setFilterType,
  totalSpent,
  balances,
  pendingCount,
  showStats,
}: {
  theme: Theme;
  searchQuery: string;
  setSearchQuery: (v: string) => void;
  isFocused: boolean;
  setIsFocused: (v: boolean) => void;
  dateFilterLabel: string;
  datePreset: DateFilterPreset;
  onOpenDateModal: () => void;
  filterType: string;
  setFilterType: (v: string) => void;
  totalSpent: number;
  balances: any;
  pendingCount: number;
  showStats: boolean;
}) {
  return (
    <View style={toolbarStyles(theme).wrap}>
      {/* Title & Date Filter Row */}
      <View style={toolbarStyles(theme).titleRow}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            style={[
              typeScale.title,
              { color: theme.colors.textPrimary, fontWeight: '700' },
            ]}
          >
            Splits
          </Text>
          <Text
            style={[
              typeScale.caption,
              { color: theme.colors.textSecondary, marginTop: 2 },
            ]}
          >
            {pendingCount > 0
              ? `${pendingCount} unsettled expense${pendingCount === 1 ? '' : 's'}`
              : 'All trip expenses settled'}
          </Text>
        </View>

        <Pressable
          onPress={() => {
            haptics.light();
            onOpenDateModal();
          }}
          style={({ pressed }) => [
            toolbarStyles(theme).dateBtn,
            {
              backgroundColor: theme.isDark
                ? theme.colors.surfaceElevated
                : theme.colors.surfaceMuted,
              borderColor:
                datePreset !== 'all'
                  ? theme.colors.accent
                  : theme.colors.border,
            },
            pressed && { opacity: 0.78 },
          ]}
        >
          <AppIcon
            name="calendar"
            size={15}
            color={
              datePreset !== 'all'
                ? theme.colors.accent
                : theme.colors.textSecondary
            }
          />
          <Text
            style={[
              toolbarStyles(theme).dateBtnText,
              {
                color:
                  datePreset !== 'all'
                    ? theme.colors.accent
                    : theme.colors.textPrimary,
              },
            ]}
          >
            {dateFilterLabel}
          </Text>
        </Pressable>
      </View>

      {/* Full-width Search Input */}
      <View
        style={[
          toolbarStyles(theme).searchBox,
          {
            backgroundColor: theme.isDark
              ? theme.colors.surfaceElevated
              : theme.colors.surfaceMuted,
            borderColor: isFocused ? theme.colors.accent : theme.colors.border,
            borderWidth: isFocused ? 1.5 : 1,
          },
        ]}
      >
        <AppIcon
          name="search"
          size={17}
          color={isFocused ? theme.colors.accent : theme.colors.textTertiary}
        />
        <TextInput
          style={[
            toolbarStyles(theme).searchInput,
            { color: theme.colors.textPrimary },
          ]}
          placeholder="Search expenses, trips…"
          placeholderTextColor={theme.colors.textTertiary}
          keyboardAppearance={theme.isDark ? 'dark' : 'light'}
          selectionColor={theme.colors.accent}
          value={searchQuery}
          onChangeText={setSearchQuery}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
        />
        {searchQuery.length > 0 && (
          <Pressable
            onPress={() => {
              haptics.light();
              setSearchQuery('');
            }}
            hitSlop={8}
          >
            <AppIcon name="x" size={16} color={theme.colors.textTertiary} />
          </Pressable>
        )}
      </View>

      {/* Filter Segment Tabs */}
      <View style={{ paddingVertical: 2 }}>
        <TabBar
          tabs={FILTER_OPTIONS.map(opt => ({
            key: opt.value,
            label: opt.label,
          }))}
          activeKey={filterType}
          onTabChange={setFilterType}
          variant="segmented"
          scrollable={true}
        />
      </View>

      {/* 3-Column Summary Strip */}
      {showStats && (
        <BentoStatsSummary
          totalSpent={totalSpent}
          balances={balances}
          pendingCount={pendingCount}
          theme={theme}
          setFilterType={setFilterType}
        />
      )}
    </View>
  );
}

// ============================================================
// EXPENSE LIST
// ============================================================

function ExpensesList({
  groupedExpenses,
  groupBy,
  theme,
  selectedId,
  onSelect,
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
  isRefetching,
  refetch,
  extraBottomPadding,
}: {
  groupedExpenses: {
    title: string;
    items: any[];
    total: number;
    count: number;
  }[];
  groupBy: string;
  theme: Theme;
  selectedId?: string | null;
  onSelect: (expense: any) => void;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => void;
  isRefetching: boolean;
  refetch: () => void;
  extraBottomPadding?: number;
}) {
  const { isDesktop, isTablet } = useResponsive();
  const { isAdFree } = useAds();

  return (
    <FlatList
      style={{ flex: 1 }}
      data={groupedExpenses}
      keyExtractor={(item, index) => `group-${index}-${item.title}`}
      renderItem={({ item: group, index: groupIdx }) => (
        <View style={listStyles(theme).section}>
          <View style={listStyles(theme).sectionHeader}>
            <View style={listStyles(theme).sectionHeaderLeft}>
              <Text
                style={[
                  listStyles(theme).groupTitle,
                  { color: theme.colors.textPrimary },
                ]}
              >
                {groupBy === 'date' && group.title !== 'Unknown Date'
                  ? format(
                      new Date(`${group.title}T00:00:00`),
                      'EEEE, MMMM d, yyyy',
                    )
                  : group.title}
              </Text>
              <View style={listStyles(theme).countBadge}>
                <Text style={listStyles(theme).countBadgeText}>
                  {group.count}
                </Text>
              </View>
            </View>
            <Text
              style={[
                listStyles(theme).groupTotalText,
                { color: theme.colors.textPrimary },
              ]}
            >
              ₹{group.total.toLocaleString('en-IN')}
            </Text>
          </View>

          <Grid cols={isDesktop ? 3 : isTablet ? 2 : 1} gap={theme.spacing.sm}>
            {insertAdsIntoList(group.items, 4, isAdFree).map(
              (item: any, itemIdx: number) => {
                if (isAdItem(item)) {
                  return (
                    <View
                      key={item.adId}
                      style={{ minWidth: 0, width: '100%' }}
                    >
                      <SponsoredExpenseRow />
                    </View>
                  );
                }
                return (
                  <ExpenseCard
                    key={item._id || `card-${itemIdx}`}
                    expense={item}
                    isSelected={selectedId === item._id}
                    onPress={() => onSelect(item)}
                  />
                );
              },
            )}
          </Grid>

          {/* Featured AdMob Banner after 1st group for free users */}
          {groupIdx === 0 && !isAdFree && (
            <View style={{ marginTop: 14, width: '100%' }}>
              <AdMobBanner />
            </View>
          )}
        </View>
      )}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[{ paddingBottom: extraBottomPadding || 80 }]}
      onEndReached={() => {
        if (hasNextPage && !isFetchingNextPage) fetchNextPage();
      }}
      onEndReachedThreshold={0.5}
      refreshing={isRefetching}
      onRefresh={refetch}
      ListFooterComponent={
        isFetchingNextPage ? (
          <ActivityIndicator
            color={theme.colors.primary}
            style={{ padding: 20 }}
          />
        ) : null
      }
      ListEmptyComponent={
        <EmptyState
          icon="🧾"
          title="No Expenses Found"
          description="Try adjusting your filters or add a new expense to get started."
        />
      }
    />
  );
}

// ============================================================
// MAIN COMPONENT
// ============================================================

export default function MyExpensesDashboard() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { isDesktop } = useResponsive();
  const { user } = useAuthStore();

  const [filterType, setFilterType] = useState<string>('all');
  const [groupBy, setGroupBy] = useState('date');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const [isTripSelectorVisible, setIsTripSelectorVisible] = useState(false);

  const [datePreset, setDatePreset] = useState<DateFilterPreset>('all');
  const [customStartDate, setCustomStartDate] = useState<Date | null>(null);
  const [customEndDate, setCustomEndDate] = useState<Date | null>(null);
  const [isDateModalVisible, setIsDateModalVisible] = useState(false);
  const [pickerType, setPickerType] = useState<'start' | 'end' | null>(null);
  const [tempStartDate, setTempStartDate] = useState<Date | null>(null);
  const [tempEndDate, setTempEndDate] = useState<Date | null>(null);

  const [selectedExpense, setSelectedExpense] = useState<any | null>(null);

  const resolvedDateRange = useMemo(
    () => getPresetRange(datePreset, customStartDate, customEndDate),
    [datePreset, customStartDate, customEndDate],
  );

  const dateFilterLabel = useMemo(() => {
    if (datePreset === 'custom') {
      if (customStartDate && customEndDate)
        return `${format(customStartDate, 'MMM d')} – ${format(customEndDate, 'MMM d')}`;
      return 'Custom Range';
    }
    return DATE_PRESETS.find(p => p.key === datePreset)?.label ?? 'All Time';
  }, [datePreset, customStartDate, customEndDate]);

  useEffect(() => {
    if (isDateModalVisible) {
      setTempStartDate(customStartDate);
      setTempEndDate(customEndDate);
    }
  }, [isDateModalVisible]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearchQuery(searchQuery), 400);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const [tripSearch, setTripSearch] = useState('');
  const { data: tripsData, isLoading: isTripsLoading } = useMyTrips({
    includeArchived: false,
  });
  const allTrips = useMemo(
    () => tripsData?.pages?.flatMap((p: any) => p.trips) || [],
    [tripsData],
  );
  const selectableTrips = useMemo(
    () =>
      allTrips.filter((t: any) => !t.isArchived && t.status !== 'cancelled'),
    [allTrips],
  );
  const filteredTrips = useMemo(() => {
    if (!tripSearch.trim()) return selectableTrips;
    const q = tripSearch.toLowerCase();
    return selectableTrips.filter(
      (t: any) =>
        t.title?.toLowerCase().includes(q) ||
        t.destination?.toLowerCase().includes(q),
    );
  }, [selectableTrips, tripSearch]);

  const dashboardFilter = useMemo(
    () => ({
      type: filterType === 'all' ? undefined : filterType,
      isArchived: false,
      startDate: resolvedDateRange.startDate,
      endDate: resolvedDateRange.endDate,
    }),
    [filterType, resolvedDateRange.startDate, resolvedDateRange.endDate],
  );

  const { data: dashboard } = useDashboard(dashboardFilter);

  const expensesFilter = useMemo(
    () => ({
      type: filterType === 'all' ? undefined : filterType,
      isArchived: false,
      sortBy: groupBy,
      search: debouncedSearchQuery,
      startDate: resolvedDateRange.startDate,
      endDate: resolvedDateRange.endDate,
    }),
    [
      filterType,
      groupBy,
      debouncedSearchQuery,
      resolvedDateRange.startDate,
      resolvedDateRange.endDate,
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
  } = useInfiniteMyExpenses(expensesFilter);

  const rawExpenses = useMemo(() => {
    const list =
      data?.pages?.flatMap((page: any) => page?.expenses || []) ?? [];
    const seen = new Set<string>();
    const deduplicated: any[] = [];
    for (const exp of list) {
      if (!exp) continue;
      const key = String(exp._id || exp.id || exp.clientOperationId || '');
      const timeBucket = exp.date
        ? Math.round(new Date(exp.date).getTime() / 180000)
        : 0;
      const fingerprint = `${(exp.title || '').trim().toLowerCase()}_${exp.amountLocal || 0}_${exp.paidBy || ''}_${timeBucket}`;
      if ((key && seen.has(key)) || (fingerprint && seen.has(fingerprint))) {
        continue;
      }
      if (key) seen.add(key);
      if (fingerprint) seen.add(fingerprint);
      deduplicated.push(exp);
    }
    return deduplicated;
  }, [data]);

  const filteredExpenses = useMemo(() => {
    let filtered = rawExpenses;
    if (debouncedSearchQuery) {
      const q = debouncedSearchQuery.toLowerCase();
      filtered = rawExpenses.filter(
        (e: any) =>
          e.title?.toLowerCase().includes(q) ||
          e.tripId?.title?.toLowerCase().includes(q) ||
          e.category?.toLowerCase().includes(q),
      );
    }
    const currentUid = user?.firebaseUid || user?._id;
    return filtered.map((exp: any) => ({
      ...exp,
      currentUserId: currentUid,
      tripName: exp.tripId?.title || 'Untitled Trip',
    }));
  }, [rawExpenses, debouncedSearchQuery, user]);

  const dashboardData = dashboard?.data;
  const balances = dashboardBalances(dashboardData?.balances);
  const totalSpent = data?.pages?.[0]?.totalAmount || 0;
  const pendingCount = rawExpenses.filter((e: any) => !e.isSettled).length;

  const handleDateSelect = useCallback(
    (date: Date) => {
      if (pickerType === 'start') {
        setTempStartDate(date);
        if (!tempEndDate || date > tempEndDate) setTempEndDate(date);
      } else if (pickerType === 'end') {
        setTempEndDate(date);
      }
      setPickerType(null);
    },
    [pickerType, tempEndDate],
  );

  const applyCustomRange = useCallback(() => {
    if (tempStartDate && tempEndDate) {
      setCustomStartDate(tempStartDate);
      setCustomEndDate(tempEndDate);
      setDatePreset('custom');
      setIsDateModalVisible(false);
      haptics.success();
    }
  }, [tempStartDate, tempEndDate]);

  const handleExpensePress = useCallback(
    (expense: any) => {
      if (isDesktop) {
        setSelectedExpense((prev: any) =>
          prev?._id === expense._id ? null : expense,
        );
      } else {
        setSelectedExpense(expense);
      }
      haptics.light();
    },
    [isDesktop],
  );

  const groupExpenses = useCallback((expenses: any[], groupByKey: string) => {
    if (!expenses || expenses.length === 0) return [];
    const groups: { [key: string]: any[] } = {};
    expenses.forEach((expense: any) => {
      let key: string;
      switch (groupByKey) {
        case 'date': {
          const d = safeDate(expense.date);
          key = d ? format(d, 'yyyy-MM-dd') : 'Unknown Date';
          break;
        }
        case 'tripId':
          key = expense.tripName || 'Untitled Trip';
          break;
        case 'paidBy':
          key = expense.paidByName || 'Unknown Payer';
          break;
        default:
          key = 'All';
      }
      if (!groups[key]) groups[key] = [];
      groups[key].push(expense);
    });
    return Object.entries(groups)
      .sort(([a], [b]) =>
        groupByKey === 'date' ? b.localeCompare(a) : a.localeCompare(b),
      )
      .map(([title, items]) => ({
        title,
        items,
        total: items.reduce((s, i) => s + (i.amountLocal || 0), 0),
        count: items.length,
      }));
  }, []);

  const groupedExpenses = useMemo(() => {
    if (!filteredExpenses || filteredExpenses.length === 0) return [];
    return groupExpenses(filteredExpenses, groupBy);
  }, [filteredExpenses, groupBy, groupExpenses]);

  const toolbarProps = {
    theme,
    searchQuery,
    setSearchQuery,
    isFocused,
    setIsFocused,
    dateFilterLabel,
    datePreset,
    onOpenDateModal: () => setIsDateModalVisible(true),
    filterType,
    setFilterType,
    totalSpent,
    balances,
    pendingCount,
    showStats: filteredExpenses.length > 0,
  };

  const listProps = {
    groupedExpenses,
    groupBy,
    theme,
    hasNextPage: !!hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    isRefetching,
    refetch,
  };

  if (isLoading) {
    return (
      <GlobalBackground>
        <View style={mainStyles(theme).loadingWrap}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text
            style={[
              mainStyles(theme).loadingText,
              { color: theme.colors.textSecondary },
            ]}
          >
            Loading your expenses…
          </Text>
        </View>
      </GlobalBackground>
    );
  }

  return (
    <View style={mainStyles(theme).container}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <GlobalBackground />
      </View>

      {isDesktop ? (
        <View
          style={[
            mainStyles(theme).desktopLayout,
            { paddingTop: insets.top + 16 },
          ]}
        >
          <View style={mainStyles(theme).desktopList}>
            <View style={mainStyles(theme).desktopListInner}>
              <ExpensesToolbar {...toolbarProps} />
              <ExpensesList
                {...listProps}
                selectedId={selectedExpense?._id}
                onSelect={handleExpensePress}
              />
            </View>
          </View>
          <ExpenseDetailsModal
            expense={selectedExpense}
            onClose={() => setSelectedExpense(null)}
          />
        </View>
      ) : (
        <View
          style={[
            mainStyles(theme).mobileLayout,
            {
              paddingTop:
                Platform.OS === 'web' ? 16 : Math.max(insets.top, 24) + 10,
            },
          ]}
        >
          <ExpensesToolbar {...toolbarProps} />
          <ExpensesList
            {...listProps}
            selectedId={null}
            onSelect={handleExpensePress}
            extraBottomPadding={Math.max(insets.bottom, 20) + 110}
          />
          <ExpenseDetailsModal
            expense={selectedExpense}
            onClose={() => setSelectedExpense(null)}
          />
        </View>
      )}

      {/* Floating Action Button */}
      <Animated.View
        style={[
          fabStyles(theme).container,
          {
            bottom:
              Platform.OS === 'web' ? 32 : Math.max(insets.bottom, 16) + 72,
          },
        ]}
      >
        <Pressable
          onPress={() => {
            selectableTrips.length === 0 && !isTripsLoading
              ? showConfirmDialog({
                  title: 'No Trips Found',
                  message: 'Please create a trip first to add an expense.',
                  confirmLabel: 'Create Trip',
                  onConfirm: () => router.push('/(app)/create-trip'),
                })
              : setIsTripSelectorVisible(true);
          }}
          onPressIn={() => {
            haptics.light();
          }}
        >
          <View
            style={[
              fabStyles(theme).fab,
              { backgroundColor: theme.colors.accent },
            ]}
          >
            <AppIcon name="plus" size={24} color={theme.colors.accentOn} />
          </View>
        </Pressable>
      </Animated.View>

      {/* Trip Selector BottomSheet */}
      <BottomSheet
        visible={isTripSelectorVisible}
        onClose={() => setIsTripSelectorVisible(false)}
        title="Select Trip"
        subtitle="Choose a trip to add an expense to"
        snapPoints={['70%', '90%']}
        scrollable={false}
        testID="expense-trip-selector-sheet"
      >
        {/* Search Bar for trips */}
        {selectableTrips.length > 2 && (
          <View
            style={[
              modalStyles(theme).tripSearchRow,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderWidth: 1,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <AppIcon
              name="search"
              size={14}
              color={theme.colors.textTertiary}
            />
            <TextInput
              placeholder="Search trips..."
              placeholderTextColor={theme.colors.textTertiary}
              value={tripSearch}
              onChangeText={setTripSearch}
              style={[
                modalStyles(theme).tripSearchInput,
                { color: theme.colors.textPrimary },
              ]}
            />
            {tripSearch.length > 0 && (
              <Pressable onPress={() => setTripSearch('')} hitSlop={6}>
                <AppIcon name="x" size={12} color={theme.colors.textTertiary} />
              </Pressable>
            )}
          </View>
        )}

        <ScrollView
          style={modalStyles(theme).scroll}
          showsVerticalScrollIndicator={false}
        >
          {isTripsLoading ? (
            <View style={{ padding: 24, alignItems: 'center' }}>
              <GlobalLoader
                variant="inline"
                size="small"
                color={theme.colors.primary}
              />
            </View>
          ) : filteredTrips.length === 0 ? (
            <View style={{ padding: 24, alignItems: 'center', gap: 10 }}>
              <Text
                style={{
                  fontSize: 13,
                  color: theme.colors.textTertiary,
                  textAlign: 'center',
                }}
              >
                {tripSearch
                  ? 'No matching trips found.'
                  : 'No trips available. Create a trip to start adding expenses.'}
              </Text>
              <Pressable
                onPress={() => {
                  setIsTripSelectorVisible(false);
                  router.push('/(app)/create-trip');
                }}
                style={{
                  marginTop: 4,
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: 10,
                  backgroundColor: theme.colors.primary,
                }}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: '#FFF',
                  }}
                >
                  Create New Trip
                </Text>
              </Pressable>
            </View>
          ) : (
            filteredTrips.map((trip: any) => {
              const startD = safeDate(trip.startDate);
              const formattedDate = startD
                ? format(startD, 'MMM d, yyyy')
                : 'Date TBD';
              const isPlanning = trip.status === 'planning';
              return (
                <Pressable
                  key={trip._id}
                  onPress={() => {
                    setIsTripSelectorVisible(false);
                    router.push(`/(app)/trips/${trip._id}/add-expense`);
                  }}
                >
                  <View
                    style={[
                      modalStyles(theme).tripOption,
                      { backgroundColor: theme.colors.background },
                    ]}
                  >
                    <Image
                      source={{
                        uri:
                          trip.coverImage ||
                          'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2',
                      }}
                      style={modalStyles(theme).tripImage}
                    />
                    <View style={{ flex: 1 }}>
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <Text
                          style={[
                            modalStyles(theme).tripTitle,
                            { color: theme.colors.textPrimary, flex: 1 },
                          ]}
                          numberOfLines={1}
                        >
                          {trip.title}
                        </Text>
                        {isPlanning && (
                          <View
                            style={{
                              backgroundColor: theme.isDark
                                ? 'rgba(245, 158, 11, 0.2)'
                                : '#FEF3C7',
                              paddingHorizontal: 6,
                              paddingVertical: 2,
                              borderRadius: 6,
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 9,
                                fontWeight: '800',
                                color: '#D97706',
                              }}
                            >
                              PLANNING
                            </Text>
                          </View>
                        )}
                      </View>
                      <Text
                        style={[
                          modalStyles(theme).tripMeta,
                          { color: theme.colors.textTertiary },
                        ]}
                      >
                        {formattedDate} · {trip.members?.length || 1} member
                        {trip.members?.length !== 1 ? 's' : ''}
                      </Text>
                    </View>
                    <AppIcon
                      name="chevron-right"
                      size={16}
                      color={theme.colors.textTertiary}
                    />
                  </View>
                </Pressable>
              );
            })
          )}
        </ScrollView>
      </BottomSheet>

      {/* Date Filter BottomSheet */}
      <BottomSheet
        visible={isDateModalVisible}
        onClose={() => {
          setIsDateModalVisible(false);
          setPickerType(null);
        }}
        title="Filter by Date"
        subtitle="Choose timeframe or specify a custom range"
        snapPoints={['72%', '92%']}
        scrollable={false}
        testID="expense-date-filter-sheet"
      >
        <ScrollView
          style={modalStyles(theme).scroll}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={modalStyles(theme).scrollContent}
        >
          <Text
            style={[
              modalStyles(theme).sectionLabel,
              { color: theme.colors.textTertiary },
            ]}
          >
            QUICK TIMEFRAMES
          </Text>

          {/* 2-Column Bento Preset Grid */}
          <View style={modalStyles(theme).presetsGrid}>
            {DATE_PRESETS.map(preset => {
              const isActive = datePreset === preset.key;
              const isCustom = preset.key === 'custom';

              return (
                <Pressable
                  key={preset.key}
                  style={({ pressed }) => [
                    modalStyles(theme).presetCard,
                    isCustom && modalStyles(theme).presetCardFull,
                    {
                      backgroundColor: isActive
                        ? `${theme.colors.primary}12`
                        : theme.colors.background,
                      borderColor: isActive
                        ? theme.colors.primary
                        : theme.isDark
                          ? 'rgba(255,255,255,0.06)'
                          : 'rgba(15,23,42,0.05)',
                    },
                    pressed && {
                      opacity: 0.85,
                      transform: [{ scale: 0.985 }],
                    },
                  ]}
                  onPress={() => {
                    haptics.light();
                    if (isCustom) {
                      setDatePreset('custom');
                      if (!tempStartDate) setTempStartDate(new Date());
                      if (!tempEndDate) setTempEndDate(new Date());
                    } else {
                      setDatePreset(preset.key);
                      setCustomStartDate(null);
                      setCustomEndDate(null);
                      setTempStartDate(null);
                      setTempEndDate(null);
                      setIsDateModalVisible(false);
                    }
                  }}
                >
                  <View style={modalStyles(theme).presetLeft}>
                    <View
                      style={[
                        modalStyles(theme).presetIconWrap,
                        {
                          backgroundColor: isActive
                            ? theme.colors.primary
                            : theme.isDark
                              ? 'rgba(255,255,255,0.05)'
                              : 'rgba(0,0,0,0.04)',
                        },
                      ]}
                    >
                      <AppIcon
                        name={preset.icon}
                        size={14}
                        color={
                          isActive ? '#FFFFFF' : theme.colors.textSecondary
                        }
                      />
                    </View>
                    <Text
                      style={[
                        modalStyles(theme).presetLabel,
                        {
                          color: isActive
                            ? theme.colors.primary
                            : theme.colors.textPrimary,
                          fontWeight: isActive ? '800' : '600',
                        },
                      ]}
                    >
                      {preset.label}
                    </Text>
                  </View>

                  {isActive && (
                    <View
                      style={[
                        modalStyles(theme).activeRadioDot,
                        { backgroundColor: theme.colors.primary },
                      ]}
                    >
                      <AppIcon name="check" size={10} color="#FFFFFF" />
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>

          {/* Custom Range Drawer */}
          {datePreset === 'custom' && (
            <View style={modalStyles(theme).customSection}>
              <View style={modalStyles(theme).customHeader}>
                <Text
                  style={[
                    modalStyles(theme).sectionLabel,
                    { color: theme.colors.textTertiary, marginBottom: 0 },
                  ]}
                >
                  SPECIFY DATE BOUNDARIES
                </Text>
                {tempStartDate && tempEndDate && (
                  <View style={modalStyles(theme).durationBadge}>
                    <Text style={modalStyles(theme).durationText}>
                      {Math.max(
                        1,
                        Math.ceil(
                          (tempEndDate.getTime() - tempStartDate.getTime()) /
                            (1000 * 60 * 60 * 24),
                        ) + 1,
                      )}{' '}
                      Days
                    </Text>
                  </View>
                )}
              </View>

              {/* Start / End Date Selectors */}
              <View style={modalStyles(theme).datePickerRow}>
                <Pressable
                  onPress={() => {
                    haptics.light();
                    setPickerType('start');
                  }}
                  style={{ flex: 1 }}
                >
                  <View
                    style={[
                      modalStyles(theme).dateCard,
                      { backgroundColor: theme.colors.background },
                    ]}
                  >
                    <Text
                      style={[
                        modalStyles(theme).dateCardLabel,
                        { color: theme.colors.textTertiary },
                      ]}
                    >
                      START DATE
                    </Text>
                    <View style={modalStyles(theme).dateValueRow}>
                      <AppIcon
                        name="calendar"
                        size={13}
                        color={theme.colors.primary}
                      />
                      <Text
                        style={[
                          modalStyles(theme).dateValueText,
                          { color: theme.colors.textPrimary },
                        ]}
                      >
                        {tempStartDate
                          ? format(tempStartDate, 'MMM d, yyyy')
                          : 'Set Start'}
                      </Text>
                    </View>
                  </View>
                </Pressable>

                <View style={modalStyles(theme).dateArrowWrap}>
                  <AppIcon
                    name="arrow-right"
                    size={14}
                    color={theme.colors.textTertiary}
                  />
                </View>

                <Pressable
                  onPress={() => {
                    haptics.light();
                    setPickerType('end');
                  }}
                  style={{ flex: 1 }}
                >
                  <View
                    style={[
                      modalStyles(theme).dateCard,
                      { backgroundColor: theme.colors.background },
                    ]}
                  >
                    <Text
                      style={[
                        modalStyles(theme).dateCardLabel,
                        { color: theme.colors.textTertiary },
                      ]}
                    >
                      END DATE
                    </Text>
                    <View style={modalStyles(theme).dateValueRow}>
                      <AppIcon
                        name="calendar"
                        size={13}
                        color={theme.colors.primary}
                      />
                      <Text
                        style={[
                          modalStyles(theme).dateValueText,
                          { color: theme.colors.textPrimary },
                        ]}
                      >
                        {tempEndDate
                          ? format(tempEndDate, 'MMM d, yyyy')
                          : 'Set End'}
                      </Text>
                    </View>
                  </View>
                </Pressable>
              </View>

              {/* Action Buttons */}
              <View style={modalStyles(theme).customActionRow}>
                <Pressable
                  onPress={() => {
                    haptics.light();
                    setDatePreset('all');
                    setCustomStartDate(null);
                    setCustomEndDate(null);
                    setTempStartDate(null);
                    setTempEndDate(null);
                  }}
                  style={[
                    modalStyles(theme).resetBtn,
                    { borderColor: theme.colors.borderLight },
                  ]}
                >
                  <Text
                    style={[
                      modalStyles(theme).resetBtnText,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    Reset
                  </Text>
                </Pressable>

                <Pressable
                  onPress={applyCustomRange}
                  disabled={!tempStartDate || !tempEndDate}
                  style={[
                    modalStyles(theme).applyBtn,
                    {
                      backgroundColor:
                        !tempStartDate || !tempEndDate
                          ? `${theme.colors.primary}40`
                          : theme.colors.primary,
                    },
                  ]}
                >
                  <Text style={modalStyles(theme).applyBtnText}>
                    Apply Custom Range
                  </Text>
                  <AppIcon name="check" size={14} color="#FFFFFF" />
                </Pressable>
              </View>
            </View>
          )}
        </ScrollView>
      </BottomSheet>

      <CustomDatePickerModal
        visible={pickerType !== null}
        onClose={() => setPickerType(null)}
        onSelectDate={handleDateSelect}
        currentDate={pickerType === 'start' ? tempStartDate : tempEndDate}
        title={pickerType === 'start' ? 'Select Start Date' : 'Select End Date'}
      />
    </View>
  );
}

// ============================================================
// STYLES
// ============================================================

function mainStyles(theme: Theme) {
  return StyleSheet.create({
    loadingWrap: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      gap: 10,
    },
    loadingText: { fontSize: 13, fontWeight: '600' },
    container: { flex: 1, backgroundColor: 'transparent' },
    desktopLayout: {
      flex: 1,
      flexDirection: 'row',
      width: '100%',
      maxWidth: 1400,
      alignSelf: 'center',
    },
    desktopList: { flex: 1 },
    desktopListInner: { flex: 1, paddingHorizontal: 24 },
    mobileLayout: { flex: 1, paddingHorizontal: 16 },
  });
}

function statsStyles(theme: Theme) {
  return StyleSheet.create({
    bentoRow: {
      flexDirection: 'row',
      gap: 10,
      marginVertical: 4,
      paddingHorizontal: 16,
    },
    bentoTile: {
      width: 145,
      minHeight: 74,
      borderRadius: 14,
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderWidth: 1,
      borderColor: theme.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)',
      justifyContent: 'space-between',
    },
    tileHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    tileIconWrap: {
      width: 22,
      height: 22,
      borderRadius: 6,
      alignItems: 'center',
      justifyContent: 'center',
    },
    tileCategoryLabel: {
      fontSize: 9,
      fontWeight: '800',
      letterSpacing: 0.5,
      color: theme.colors.textSecondary,
    },
    tileValue: {
      fontSize: 16,
      fontWeight: '900',
      letterSpacing: -0.3,
      marginTop: 4,
    },
    tileSub: {
      fontSize: 9.5,
      fontWeight: '500',
      marginTop: 1,
    },
  });
}

function toolbarStyles(theme: Theme) {
  return StyleSheet.create({
    wrap: { paddingBottom: 12, gap: 12 },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      borderRadius: 14,
      height: 46,
    },
    searchInput: {
      flex: 1,
      ...typeScale.body,
      fontSize: 15,
      padding: 0,
    },
    dateBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      borderRadius: 999,
      minHeight: 40,
      borderWidth: 1,
    },
    dateBtnText: {
      ...typeScale.caption,
      fontWeight: '600',
    },
  });
}

function listStyles(theme: Theme) {
  return StyleSheet.create({
    section: { marginBottom: 20 },
    sectionHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 10,
      paddingHorizontal: 2,
    },
    sectionHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    groupTitle: {
      fontSize: 14,
      fontWeight: '800',
      letterSpacing: -0.2,
    },
    countBadge: {
      backgroundColor: theme.isDark
        ? 'rgba(255,255,255,0.08)'
        : 'rgba(0,0,0,0.05)',
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 999,
    },
    countBadgeText: {
      fontSize: 10,
      fontWeight: '800',
      color: theme.colors.textSecondary,
    },
    groupTotalText: {
      fontSize: 14,
      fontWeight: '800',
    },
  });
}

function fabStyles(theme: Theme) {
  return StyleSheet.create({
    container: {
      position: 'absolute',
      bottom: Platform.OS === 'web' ? 40 : 80,
      right: Platform.OS === 'web' ? 40 : 20,
      zIndex: 100,
    },
    fab: {
      width: 54,
      height: 54,
      borderRadius: 27,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1.5,
      borderColor: 'rgba(255,255,255,0.25)',
    },
  });
}

function modalStyles(theme: Theme) {
  return StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: 'rgba(15, 23, 42, 0.75)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 16,
    },
    animatedWrap: {
      width: '100%',
      maxWidth: 460,
    },
    content: {
      width: '100%',
      borderRadius: 24,
      padding: 20,
      borderWidth: 1,
      borderColor: theme.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)',
      maxHeight: Platform.OS === 'web' ? ('85vh' as any) : '90%',
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 16,
      paddingBottom: 14,
      borderBottomWidth: 1,
      borderBottomColor: theme.isDark
        ? 'rgba(255,255,255,0.06)'
        : 'rgba(0,0,0,0.04)',
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      flex: 1,
    },
    headerIconAura: {
      width: 36,
      height: 36,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modalTitle: {
      fontSize: 16,
      fontWeight: '800',
      letterSpacing: -0.3,
    },
    modalSub: {
      fontSize: 12,
      fontWeight: '500',
      marginTop: 1,
    },
    closeBtn: {
      width: 30,
      height: 30,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 15,
      backgroundColor: theme.isDark
        ? 'rgba(255,255,255,0.06)'
        : 'rgba(0,0,0,0.04)',
    },
    scroll: {
      maxHeight: 460,
    },
    scrollContent: {
      paddingBottom: 4,
    },
    sectionLabel: {
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.8,
      marginBottom: 10,
    },

    // 2-Column Preset Grid
    presetsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 16,
    },
    presetCard: {
      width: '48.8%',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      paddingVertical: 12,
      borderRadius: 16,
      borderWidth: 1,
    },
    presetCardFull: {
      width: '100%',
    },
    presetLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flex: 1,
    },
    presetIconWrap: {
      width: 28,
      height: 28,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    presetLabel: {
      fontSize: 12,
      letterSpacing: -0.2,
    },
    activeRadioDot: {
      width: 18,
      height: 18,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // Custom Range Section
    customSection: {
      paddingTop: 14,
      borderTopWidth: 1,
      borderTopColor: theme.isDark
        ? 'rgba(255,255,255,0.06)'
        : 'rgba(0,0,0,0.04)',
      gap: 12,
    },
    customHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    durationBadge: {
      backgroundColor: `${theme.colors.accent}18`,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
    },
    durationText: {
      fontSize: 10,
      fontWeight: '800',
      color: theme.colors.accent,
    },
    datePickerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    dateCard: {
      padding: 12,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)',
      gap: 4,
    },
    dateCardLabel: {
      fontSize: 9,
      fontWeight: '800',
      letterSpacing: 0.6,
    },
    dateValueRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    dateValueText: {
      fontSize: 12,
      fontWeight: '800',
    },
    dateArrowWrap: {
      width: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    customActionRow: {
      flexDirection: 'row',
      gap: 8,
      marginTop: 4,
    },
    resetBtn: {
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderRadius: 14,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    resetBtnText: {
      fontSize: 12,
      fontWeight: '700',
    },
    applyBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingVertical: 12,
      borderRadius: 14,
    },
    applyBtnText: {
      color: '#FFFFFF',
      fontSize: 13,
      fontWeight: '800',
    },

    // Trip Selector Modal options
    tripSearchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderRadius: 12,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: theme.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
    },
    tripSearchInput: {
      flex: 1,
      fontSize: 13,
      padding: 0,
    },
    tripOption: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 12,
      borderRadius: 16,
      marginBottom: 8,
      borderWidth: 1,
      borderColor: theme.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)',
    },
    tripImage: {
      width: 46,
      height: 46,
      borderRadius: 12,
      backgroundColor: theme.isDark
        ? 'rgba(255,255,255,0.08)'
        : 'rgba(0,0,0,0.05)',
    },
    tripTitle: {
      fontSize: 14,
      fontWeight: '700',
      letterSpacing: -0.2,
    },
    tripMeta: {
      fontSize: 12,
      marginTop: 2,
    },
  });
}
