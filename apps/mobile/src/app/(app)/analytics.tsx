import {
  selectedRangeSummary,
  selectCurrencyAnalytics,
  yearlyCurrencyAnalytics,
  formatVerifiedReportMoney,
} from '../../utils/reportMoney';
import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Platform,
  useWindowDimensions,
  Pressable,
  RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, Stack } from 'expo-router';

import {
  useQuickStats,
  useUserAnalytics,
  useYearlySummary,
} from '../../hooks/useAnalytics';
import { useDashboard } from '../../hooks/useDashboard';
import { useTheme } from '../../providers/ThemeProvider';
import { haptics } from '../../utils/haptics';

import AppIcon from '../../components/common/AppIcon';
import GlobalLoader from '../../components/common/GlobalLoader';
import { GlobalBackground } from '../../components/ui/GlobalBackground';
import { EmptyState } from '../../components/ui/EmptyState';
import { Card } from '../../components/ui/Card';
import { TripTabs } from '../../components/ui/TripTabs';
import { typeScale } from '@tripsplit/design-system';
import { useAds } from '../../hooks/useAds';
import { useAdPlacement } from '../../hooks/useAdPlacement';
import { TravelAffiliateCard } from '../../components/ads/TravelAffiliateCard';
import { AdMobBanner } from '../../components/ads/AdMobBanner';
import type { Theme } from '../../theme';

// ─── Category Configuration ──────────────────────────────────
const CATEGORY_CONFIG: Record<
  string,
  { icon: string; color: string; bg: string; label: string }
> = {
  food: {
    icon: 'utensils',
    color: '#F43F5E',
    bg: '#FFE4E6',
    label: 'Food & Dining',
  },
  stay: {
    icon: 'hotel',
    color: '#8B5CF6',
    bg: '#EDE9FE',
    label: 'Accommodation',
  },
  transport: {
    icon: 'car',
    color: '#06B6D4',
    bg: '#CFFAFE',
    label: 'Transport',
  },
  activity: {
    icon: 'zap',
    color: '#10B981',
    bg: '#ECFDF5',
    label: 'Activities',
  },
  shopping: {
    icon: 'shopping-bag',
    color: '#F59E0B',
    bg: '#FEF3C7',
    label: 'Shopping',
  },
  health: {
    icon: 'heart-pulse',
    color: '#EF4444',
    bg: '#FEE2E2',
    label: 'Health',
  },
  bills: { icon: 'file-text', color: '#6366F1', bg: '#EEF2FF', label: 'Bills' },
  other: { icon: 'tag', color: '#71717A', bg: '#F4F4F5', label: 'Other' },
};

function getStartDate(range: '1M' | '3M' | '6M' | '1Y' | 'ALL'): string {
  const now = new Date();
  switch (range) {
    case '1M':
      return new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString();
    case '3M':
      return new Date(now.getFullYear(), now.getMonth() - 3, 1).toISOString();
    case '6M':
      return new Date(now.getFullYear(), now.getMonth() - 6, 1).toISOString();
    case '1Y':
      return new Date(now.getFullYear() - 1, now.getMonth(), 1).toISOString();
    default:
      return '';
  }
}

// ============================================================
// MAIN SCREEN
// ============================================================

export default function AnalyticsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const isDesktop = width >= 860;
  const styles = useMemo(
    () => createStyles(theme, isDesktop),
    [theme, isDesktop],
  );

  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [timeRange, setTimeRange] = useState<'1M' | '3M' | '6M' | '1Y' | 'ALL'>(
    '3M',
  );
  const [refreshing, setRefreshing] = useState(false);
  const [selectedCurrency, setSelectedCurrency] = useState<string>();

  // Ads & Placement Lifecycle
  const { isAdFree } = useAds();

  // Trigger interstitial ad controlled by session frequency manager on entrance
  useAdPlacement('analytics', { autoTriggerOnMount: true, delayMs: 600 });

  // Queries
  const { refetch: refetchDashboard } = useDashboard();

  const {
    data: rawAnalyticsData,
    isLoading: analyticsLoading,
    isError: analyticsError,
    refetch: refetchAnalytics,
    isRefetching: analyticsRefetching,
  } = useUserAnalytics({
    groupBy: 'month',
    ...(timeRange !== 'ALL' && { startDate: getStartDate(timeRange) }),
  });

  const {
    data: rawYearlyData,
    isError: yearlyError,
    refetch: refetchYearly,
  } = useYearlySummary(selectedYear);

  // ── Safe Data Normalization ────────────────────────────────
  const analyticsPayload = useMemo(() => {
    return rawAnalyticsData?.data || rawAnalyticsData || {};
  }, [rawAnalyticsData]);
  const selectedReport = useMemo(
    () => selectCurrencyAnalytics(analyticsPayload, selectedCurrency),
    [analyticsPayload, selectedCurrency],
  );
  const analytics = selectedReport.report || {};
  const rangeSummary = selectedRangeSummary(analytics);
  const yearly = yearlyError
    ? null
    : yearlyCurrencyAnalytics(
        rawYearlyData?.data || rawYearlyData,
        rangeSummary?.currency,
      );
  const categories = analytics?.categories || [];
  const monthlySpending = analytics?.monthlySpending || [];
  const dailySpending = analytics?.dailySpending || [];
  const tripBreakdown = analytics?.tripBreakdown || [];
  const dayPattern = analytics?.dayOfWeekPattern || [];
  const highestExpense = analytics?.highestExpense;
  const lowestExpense = analytics?.lowestExpense;

  const totalSpent = rangeSummary?.totalSpent ?? 0;
  const totalTransactions = rangeSummary?.totalExpenses ?? 0;
  const avgPerDay = rangeSummary?.averagePerDay ?? null;
  const reportCurrency = rangeSummary?.currency;
  const money = (value: unknown, currency = reportCurrency) =>
    formatVerifiedReportMoney(value, currency) ?? 'Amount unavailable';

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    haptics.light();
    await Promise.all([
      refetchAnalytics(),
      refetchYearly(),
      refetchDashboard(),
    ]);
    setRefreshing(false);
  }, [refetchAnalytics, refetchYearly, refetchDashboard]);

  // Max spend for proportional scaling
  const maxMonthSpend = useMemo(() => {
    if (!monthlySpending.length) return 1;
    return Math.max(
      ...monthlySpending.map((m: any) => Number(m.totalAmount) || 0),
      1,
    );
  }, [monthlySpending]);

  const maxDayPatternSpend = useMemo(() => {
    if (!dayPattern.length) return 1;
    return Math.max(
      ...dayPattern.map((d: any) => Number(d.totalAmount) || 0),
      1,
    );
  }, [dayPattern]);

  const hasData =
    totalTransactions > 0 ||
    totalSpent !== 0 ||
    categories.length > 0 ||
    monthlySpending.length > 0;

  if (analyticsLoading && !rangeSummary) {
    return (
      <GlobalBackground>
        <View style={styles.loadingContainer}>
          <GlobalLoader
            variant="inline"
            size="large"
            color={theme.colors.primary}
          />
          <Text
            style={[styles.loadingText, { color: theme.colors.textSecondary }]}
          >
            Synthesizing spending intelligence…
          </Text>
        </View>
      </GlobalBackground>
    );
  }

  if (analyticsError || (!rangeSummary && !selectedReport.knownEmpty)) {
    return (
      <GlobalBackground>
        <View style={styles.loadingContainer}>
          <Text
            accessibilityRole="alert"
            style={[styles.loadingText, { color: theme.colors.textSecondary }]}
          >
            Selected date totals unavailable. Currency totals could not be
            verified.
          </Text>
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: 12,
              justifyContent: 'center',
            }}
          >
            {(['1M', '3M', '6M', '1Y', 'ALL'] as const).map(range => (
              <Pressable
                key={range}
                accessibilityRole="button"
                accessibilityState={{ selected: timeRange === range }}
                onPress={() => setTimeRange(range)}
              >
                <Text style={{ color: theme.colors.primary }}>{range}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => refetchAnalytics()}
          >
            <Text style={{ color: theme.colors.primary }}>Retry</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => router.back()}>
            <Text style={{ color: theme.colors.primary }}>Go back</Text>
          </Pressable>
        </View>
      </GlobalBackground>
    );
  }

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <GlobalBackground />
      </View>

      {/* Sticky Header */}
      <View
        style={[
          styles.headerBar,
          { paddingTop: Platform.OS === 'web' ? 20 : insets.top + 10 },
        ]}
      >
        <View style={styles.headerInner}>
          <View style={styles.headerLeft}>
            <Pressable
              onPress={() => {
                haptics.light();
                router.back();
              }}
              style={({ pressed }) => [
                styles.iconBtn,
                { backgroundColor: theme.colors.surface },
                pressed && { opacity: 0.7 },
              ]}
              hitSlop={8}
            >
              <AppIcon
                name="arrow-left"
                size={18}
                color={theme.colors.textPrimary}
              />
            </Pressable>

            <View>
              <Text
                style={[
                  styles.headerTitle,
                  { color: theme.colors.textPrimary },
                ]}
              >
                Financial Intelligence
              </Text>
              <Text
                style={[styles.headerSub, { color: theme.colors.textTertiary }]}
              >
                {analyticsPayload.offlineSnapshot
                  ? 'Cached spending · offline'
                  : reportCurrency
                    ? `Spending in ${reportCurrency} · selected dates`
                    : 'Spending · selected dates'}
              </Text>
            </View>
          </View>

          <Pressable
            onPress={onRefresh}
            style={({ pressed }) => [
              styles.iconBtn,
              { backgroundColor: theme.colors.surface },
              pressed && { opacity: 0.7 },
            ]}
            hitSlop={8}
          >
            <AppIcon
              name="refresh-cw"
              size={15}
              color={theme.colors.textSecondary}
            />
          </Pressable>
        </View>
      </View>

      {/* Main Content Body */}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + 80 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing || analyticsRefetching}
            onRefresh={onRefresh}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        }
      >
        <View style={styles.mainWrapper}>
          {/* Timeframe Filter Pills */}
          <Card variant="outlined" padding={12} style={styles.filterBarCard}>
            <Text
              style={[
                styles.filterBarLabel,
                { color: theme.colors.textTertiary },
              ]}
            >
              TIMEFRAME
            </Text>
            <TripTabs<'1M' | '3M' | '6M' | '1Y' | 'ALL'>
              tabs={[
                { id: '1M', label: '1M' },
                { id: '3M', label: '3M' },
                { id: '6M', label: '6M' },
                { id: '1Y', label: '1Y' },
                { id: 'ALL', label: 'ALL' },
              ]}
              activeTab={timeRange}
              onChange={setTimeRange}
              variant="segmented"
              size="sm"
            />
          </Card>

          {selectedReport.currencies.length > 1 && (
            <Card variant="outlined" padding={12} style={styles.filterBarCard}>
              <Text
                style={[
                  styles.filterBarLabel,
                  { color: theme.colors.textTertiary },
                ]}
              >
                REPORT CURRENCY (totals are separate)
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {selectedReport.currencies.map(currency => (
                  <Pressable
                    key={currency}
                    accessibilityRole="button"
                    accessibilityState={{
                      selected: currency === reportCurrency,
                    }}
                    onPress={() => setSelectedCurrency(currency)}
                    style={{
                      padding: 10,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor:
                        currency === reportCurrency
                          ? theme.colors.primary
                          : theme.colors.border,
                    }}
                  >
                    <Text style={{ color: theme.colors.textPrimary }}>
                      {currency}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </Card>
          )}

          {/* AdMob Banner Slot for Free Users */}
          {!isAdFree && (
            <AdMobBanner
              placementId="analytics_top_banner"
              style={{ marginVertical: 4 }}
            />
          )}

          {!hasData ? (
            <EmptyState
              icon="📊"
              title="No expenses in selected dates"
              description="No spending was recorded in this date range. Change the timeframe to see other dates."
              actionLabel="Log Expense"
              onAction={() => router.push('/(app)/expenses/new' as any)}
            />
          ) : (
            <>
              {/* ── TOP BENTO EXECUTIVE STRIP ── */}
              <View
                style={[
                  styles.bentoTopStrip,
                  isDesktop && styles.desktopBentoStrip,
                ]}
              >
                <View style={styles.metricsRow}>
                  {/* Tile 1: Total Spent */}
                  <Card
                    variant="outlined"
                    padding={14}
                    style={styles.metricTile}
                  >
                    <View style={styles.metricHeaderRow}>
                      <View
                        style={[
                          styles.iconAura,
                          {
                            backgroundColor: theme.colors.surfaceElevated,
                            borderColor: theme.colors.border,
                            borderWidth: 1,
                          },
                        ]}
                      >
                        <AppIcon
                          name="credit-card"
                          size={14}
                          color={theme.colors.negative}
                        />
                      </View>
                      <Text
                        style={[
                          styles.metricTag,
                          { color: theme.colors.textSecondary },
                        ]}
                      >
                        TOTAL OUTFLOW
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.metricValue,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      {money(totalSpent)}
                    </Text>
                    <Text
                      style={[
                        styles.metricSub,
                        { color: theme.colors.textTertiary },
                      ]}
                    >
                      {totalTransactions} total entries
                    </Text>
                  </Card>

                  {/* Tile 2: Daily Burn Rate */}
                  <Card
                    variant="outlined"
                    padding={14}
                    style={styles.metricTile}
                  >
                    <View style={styles.metricHeaderRow}>
                      <View
                        style={[
                          styles.iconAura,
                          {
                            backgroundColor: theme.colors.surfaceElevated,
                            borderColor: theme.colors.border,
                            borderWidth: 1,
                          },
                        ]}
                      >
                        <AppIcon
                          name="activity"
                          size={14}
                          color={theme.colors.positive}
                        />
                      </View>
                      <Text
                        style={[
                          styles.metricTag,
                          { color: theme.colors.textSecondary },
                        ]}
                      >
                        BURN RATE / DAY
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.metricValue,
                        { color: theme.colors.positive },
                      ]}
                    >
                      {money(avgPerDay)}
                    </Text>
                    <Text
                      style={[
                        styles.metricSub,
                        { color: theme.colors.textTertiary },
                      ]}
                    >
                      Daily average
                    </Text>
                  </Card>
                </View>

                <View style={styles.metricsRow}>
                  {/* Tile 3: Peak Single Expense */}
                  <Card
                    variant="outlined"
                    padding={14}
                    style={styles.metricTile}
                  >
                    <View style={styles.metricHeaderRow}>
                      <View
                        style={[
                          styles.iconAura,
                          {
                            backgroundColor: theme.colors.surfaceElevated,
                            borderColor: theme.colors.border,
                            borderWidth: 1,
                          },
                        ]}
                      >
                        <AppIcon
                          name="arrow-up-right"
                          size={14}
                          color={theme.colors.accent}
                        />
                      </View>
                      <Text
                        style={[
                          styles.metricTag,
                          { color: theme.colors.textSecondary },
                        ]}
                      >
                        PEAK SINGLE COST
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.metricValue,
                        { color: theme.colors.textPrimary },
                      ]}
                      numberOfLines={1}
                    >
                      {money(
                        highestExpense?.amountBase,
                        highestExpense?.baseCurrency || reportCurrency,
                      )}
                    </Text>
                    <Text
                      style={[
                        styles.metricSub,
                        { color: theme.colors.textTertiary },
                      ]}
                      numberOfLines={1}
                    >
                      {highestExpense?.title || 'No single peak recorded'}
                    </Text>
                  </Card>

                  {/* Tile 4: Lowest Transaction */}
                  <Card
                    variant="outlined"
                    padding={14}
                    style={styles.metricTile}
                  >
                    <View style={styles.metricHeaderRow}>
                      <View
                        style={[
                          styles.iconAura,
                          {
                            backgroundColor: theme.colors.surfaceElevated,
                            borderColor: theme.colors.border,
                            borderWidth: 1,
                          },
                        ]}
                      >
                        <AppIcon
                          name="arrow-down-left"
                          size={14}
                          color={theme.colors.warning}
                        />
                      </View>
                      <Text
                        style={[
                          styles.metricTag,
                          { color: theme.colors.textSecondary },
                        ]}
                      >
                        MIN TRANSACTION
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.metricValue,
                        { color: theme.colors.textPrimary },
                      ]}
                      numberOfLines={1}
                    >
                      {money(
                        lowestExpense?.amountBase,
                        lowestExpense?.baseCurrency || reportCurrency,
                      )}
                    </Text>
                    <Text
                      style={[
                        styles.metricSub,
                        { color: theme.colors.textTertiary },
                      ]}
                      numberOfLines={1}
                    >
                      {lowestExpense?.title || 'Base entry'}
                    </Text>
                  </Card>
                </View>
              </View>

              {/* ── 2-COLUMN RESPONSIVE BENTO SPLIT ── */}
              <View
                style={[styles.bentoSplit, isDesktop && styles.desktopSplit]}
              >
                {/* ── LEFT COLUMN: CATEGORY MATRIX & MONTHLY CADENCE ── */}
                <View style={[styles.bentoColumn, isDesktop && { flex: 1.25 }]}>
                  {/* Category Breakdown Panel */}
                  {categories.length > 0 && (
                    <Card
                      variant="outlined"
                      padding={18}
                      style={styles.panelCard}
                    >
                      <View style={styles.panelHeader}>
                        <View
                          style={[
                            styles.panelIconWrap,
                            {
                              backgroundColor: theme.colors.surfaceElevated,
                              borderColor: theme.colors.border,
                              borderWidth: 1,
                            },
                          ]}
                        >
                          <AppIcon
                            name="pie-chart"
                            size={16}
                            color={theme.colors.accent}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[
                              styles.panelTitle,
                              { color: theme.colors.textPrimary },
                            ]}
                          >
                            Spending by Category
                          </Text>
                          <Text
                            style={[
                              styles.panelSub,
                              { color: theme.colors.textTertiary },
                            ]}
                          >
                            Categorical allocation across trips
                          </Text>
                        </View>
                      </View>

                      <View style={styles.categoryList}>
                        {categories.map((c: any) => {
                          const config =
                            CATEGORY_CONFIG[c.category?.toLowerCase()] ||
                            CATEGORY_CONFIG.other;
                          const percent = Number(c.percentage || 0);

                          return (
                            <View key={c.category} style={styles.categoryRow}>
                              <View style={styles.categoryTopLine}>
                                <View style={styles.categoryLabelGroup}>
                                  <View
                                    style={[
                                      styles.catIconWrap,
                                      {
                                        backgroundColor:
                                          theme.colors.surfaceElevated,
                                        borderColor: theme.colors.border,
                                        borderWidth: 1,
                                      },
                                    ]}
                                  >
                                    <AppIcon
                                      name={config.icon as any}
                                      size={14}
                                      color={theme.colors.accent}
                                    />
                                  </View>
                                  <Text
                                    style={[
                                      styles.categoryName,
                                      { color: theme.colors.textPrimary },
                                    ]}
                                  >
                                    {config.label}
                                  </Text>
                                  <Text
                                    style={[
                                      styles.categoryCount,
                                      { color: theme.colors.textTertiary },
                                    ]}
                                  >
                                    ({c.count} tx)
                                  </Text>
                                </View>

                                <View style={styles.categoryAmountGroup}>
                                  <Text
                                    style={[
                                      styles.categoryAmount,
                                      { color: theme.colors.textPrimary },
                                    ]}
                                  >
                                    {money(
                                      c.totalAmount,
                                      c.currency || reportCurrency,
                                    )}
                                  </Text>
                                  <Text
                                    style={[
                                      styles.categoryPercent,
                                      { color: theme.colors.accent },
                                    ]}
                                  >
                                    {percent.toFixed(1)}%
                                  </Text>
                                </View>
                              </View>

                              {/* Progress Track */}
                              <View
                                style={[
                                  styles.progressTrack,
                                  {
                                    backgroundColor:
                                      theme.colors.surfaceElevated,
                                  },
                                ]}
                              >
                                <View
                                  style={[
                                    styles.progressFill,
                                    {
                                      width: `${Math.max(percent, 2)}%`,
                                      backgroundColor: theme.colors.accent,
                                    },
                                  ]}
                                />
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    </Card>
                  )}

                  {/* Monthly Outflow Rhythm */}
                  {monthlySpending.length > 0 && (
                    <Card
                      variant="outlined"
                      padding={18}
                      style={styles.panelCard}
                    >
                      <View style={styles.panelHeader}>
                        <View
                          style={[
                            styles.panelIconWrap,
                            {
                              backgroundColor: theme.colors.surfaceElevated,
                              borderColor: theme.colors.border,
                              borderWidth: 1,
                            },
                          ]}
                        >
                          <AppIcon
                            name="bar-chart-2"
                            size={16}
                            color={theme.colors.accent}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[
                              styles.panelTitle,
                              { color: theme.colors.textPrimary },
                            ]}
                          >
                            Monthly Outflow Rhythm
                          </Text>
                          <Text
                            style={[
                              styles.panelSub,
                              { color: theme.colors.textTertiary },
                            ]}
                          >
                            Recorded monthly volume ({reportCurrency})
                          </Text>
                        </View>
                      </View>

                      <View style={styles.barsContainer}>
                        {monthlySpending.slice(-6).map((m: any, i: number) => {
                          const val = Number(m.totalAmount || 0);
                          const heightPct = Math.max(
                            (val / maxMonthSpend) * 100,
                            4,
                          );

                          return (
                            <View key={m.month || i} style={styles.barColumn}>
                              <Text
                                style={[
                                  styles.barValueText,
                                  { color: theme.colors.textSecondary },
                                ]}
                              >
                                {val >= 1000
                                  ? `${(val / 1000).toFixed(0)}k`
                                  : val}
                              </Text>

                              <View
                                style={[
                                  styles.barTrack,
                                  {
                                    backgroundColor:
                                      theme.colors.surfaceElevated,
                                  },
                                ]}
                              >
                                <View
                                  style={[
                                    styles.barFill,
                                    {
                                      height: `${heightPct}%`,
                                      backgroundColor: theme.colors.accent,
                                    },
                                  ]}
                                />
                              </View>

                              <Text
                                style={[
                                  styles.barLabelText,
                                  { color: theme.colors.textTertiary },
                                ]}
                              >
                                {m.monthName ||
                                  m.month?.slice(5) ||
                                  `M${i + 1}`}
                              </Text>
                            </View>
                          );
                        })}
                      </View>
                    </Card>
                  )}
                </View>

                {/* ── RIGHT COLUMN: TRIP BREAKDOWN & HABITS ── */}
                <View style={[styles.bentoColumn, isDesktop && { flex: 1 }]}>
                  {/* Trip Breakdown Panel */}
                  {tripBreakdown.length > 0 && (
                    <Card
                      variant="outlined"
                      padding={18}
                      style={styles.panelCard}
                    >
                      <View style={styles.panelHeader}>
                        <View
                          style={[
                            styles.panelIconWrap,
                            {
                              backgroundColor: theme.colors.surfaceElevated,
                              borderColor: theme.colors.border,
                              borderWidth: 1,
                            },
                          ]}
                        >
                          <AppIcon
                            name="map"
                            size={16}
                            color={theme.colors.positive}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[
                              styles.panelTitle,
                              { color: theme.colors.textPrimary },
                            ]}
                          >
                            Spending by Expedition
                          </Text>
                          <Text
                            style={[
                              styles.panelSub,
                              { color: theme.colors.textTertiary },
                            ]}
                          >
                            Active & completed trip distribution (
                            {reportCurrency})
                          </Text>
                        </View>
                      </View>

                      <View style={styles.tripList}>
                        {tripBreakdown.map((t: any) => (
                          <Pressable
                            key={t.tripId}
                            onPress={() =>
                              router.push(`/(app)/trips/${t.tripId}` as any)
                            }
                            style={[
                              styles.tripItem,
                              {
                                backgroundColor: theme.colors.surfaceElevated,
                                borderColor: theme.colors.border,
                              },
                            ]}
                          >
                            <View style={styles.tripLeft}>
                              <Text
                                style={[
                                  styles.tripTitle,
                                  { color: theme.colors.textPrimary },
                                ]}
                                numberOfLines={1}
                              >
                                {t.tripTitle || 'Expedition'}
                              </Text>
                              <Text
                                style={[
                                  styles.tripMeta,
                                  { color: theme.colors.textTertiary },
                                ]}
                              >
                                {t.count} expenses · {t.memberCount || 2}{' '}
                                members
                              </Text>
                            </View>

                            <View style={styles.tripRight}>
                              <Text
                                style={[
                                  styles.tripAmount,
                                  { color: theme.colors.textPrimary },
                                ]}
                              >
                                {money(
                                  t.totalAmount,
                                  t.baseCurrency ||
                                    t.currency ||
                                    reportCurrency,
                                )}
                              </Text>
                              <Text
                                style={[
                                  styles.tripPercent,
                                  { color: theme.colors.accent },
                                ]}
                              >
                                {Number(t.percentage || 0).toFixed(0)}% of total
                              </Text>
                            </View>
                          </Pressable>
                        ))}
                      </View>
                    </Card>
                  )}

                  {/* Day of Week Habits */}
                  {dayPattern.length > 0 && (
                    <Card
                      variant="outlined"
                      padding={18}
                      style={styles.panelCard}
                    >
                      <View style={styles.panelHeader}>
                        <View
                          style={[
                            styles.panelIconWrap,
                            {
                              backgroundColor: theme.colors.surfaceElevated,
                              borderColor: theme.colors.border,
                              borderWidth: 1,
                            },
                          ]}
                        >
                          <AppIcon
                            name="calendar"
                            size={16}
                            color={theme.colors.accent}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[
                              styles.panelTitle,
                              { color: theme.colors.textPrimary },
                            ]}
                          >
                            Weekly Spending Habits
                          </Text>
                          <Text
                            style={[
                              styles.panelSub,
                              { color: theme.colors.textTertiary },
                            ]}
                          >
                            Intensity by day of the week
                          </Text>
                        </View>
                      </View>

                      <View style={styles.dayBarsRow}>
                        {dayPattern.map((d: any, i: number) => {
                          const val = Number(d.totalAmount || 0);
                          const heightPct = Math.max(
                            (val / maxDayPatternSpend) * 100,
                            4,
                          );

                          return (
                            <View key={d.day || i} style={styles.dayBarCol}>
                              <View
                                style={[
                                  styles.dayBarTrack,
                                  {
                                    backgroundColor:
                                      theme.colors.surfaceElevated,
                                  },
                                ]}
                              >
                                <View
                                  style={[
                                    styles.dayBarFill,
                                    {
                                      height: `${heightPct}%`,
                                      backgroundColor:
                                        val > 0
                                          ? theme.colors.accent
                                          : theme.colors.border,
                                    },
                                  ]}
                                />
                              </View>
                              <Text
                                style={[
                                  styles.dayLabel,
                                  { color: theme.colors.textSecondary },
                                ]}
                              >
                                {d.day?.slice(0, 3)}
                              </Text>
                            </View>
                          );
                        })}
                      </View>
                    </Card>
                  )}

                  {/* Year-over-Year Delta Tile */}
                  {yearly?.yearOverYear &&
                    Number.isFinite(yearly.yearOverYear.changePercent) && (
                      <Card
                        variant="outlined"
                        padding={18}
                        style={styles.panelCard}
                      >
                        <View style={styles.panelHeader}>
                          <View
                            style={[
                              styles.panelIconWrap,
                              {
                                backgroundColor: theme.colors.surfaceElevated,
                                borderColor: theme.colors.border,
                                borderWidth: 1,
                              },
                            ]}
                          >
                            <AppIcon
                              name="trending-up"
                              size={16}
                              color={theme.colors.accent}
                            />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text
                              style={[
                                styles.panelTitle,
                                { color: theme.colors.textPrimary },
                              ]}
                            >
                              Year-over-Year Velocity
                            </Text>
                            <Text
                              style={[
                                styles.panelSub,
                                { color: theme.colors.textTertiary },
                              ]}
                            >
                              Comparison vs previous calendar year (
                              {reportCurrency})
                            </Text>
                          </View>
                        </View>

                        <View style={styles.yoyBlock}>
                          <View style={styles.yoyDeltaRow}>
                            <Text
                              style={[
                                styles.yoyDeltaValue,
                                { color: theme.colors.positive },
                              ]}
                            >
                              {yearly.yearOverYear.trend === 'up' ? '↑' : '↓'}
                              {yearly.yearOverYear.changePercent}%
                            </Text>
                            <Text
                              style={[
                                styles.yoyDeltaLabel,
                                { color: theme.colors.textSecondary },
                              ]}
                            >
                              relative pace change in {selectedYear}
                            </Text>
                          </View>
                        </View>
                      </Card>
                    )}

                  {/* Contextual Affiliate Banner & Pro Upgrade for Free Users */}
                  {!isAdFree && (
                    <View style={{ marginTop: 14 }}>
                      <AdMobBanner
                        placementId="analytics_bottom_banner"
                        style={{ marginBottom: 10 }}
                      />
                      <TravelAffiliateCard compact />

                      <Card
                        variant="outlined"
                        padding={16}
                        style={{ marginTop: 14 }}
                      >
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: 12,
                          }}
                        >
                          <View style={{ flex: 1, minWidth: 200 }}>
                            <View
                              style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 6,
                                marginBottom: 4,
                              }}
                            >
                              <AppIcon
                                name="sparkles"
                                size={14}
                                color={theme.colors.accent}
                              />
                              <Text
                                style={{
                                  fontSize: 13,
                                  fontWeight: '700',
                                  color: theme.colors.accent,
                                }}
                              >
                                TRIPSPLIT PRO
                              </Text>
                            </View>
                            <Text
                              style={{
                                fontSize: 14,
                                fontWeight: '700',
                                color: theme.colors.textPrimary,
                              }}
                            >
                              Enjoy 100% Ad-Free Intelligence
                            </Text>
                            <Text
                              style={{
                                fontSize: 12,
                                color: theme.colors.textSecondary,
                                marginTop: 2,
                              }}
                            >
                              Get unlimited AI receipt scanning, custom export
                              reports, and zero advertisements forever.
                            </Text>
                          </View>
                          <Pressable
                            onPress={() => router.push('/(app)/plans' as any)}
                            style={({ pressed }) => [
                              {
                                paddingVertical: 10,
                                paddingHorizontal: 16,
                                borderRadius: 12,
                                backgroundColor: theme.colors.accent,
                                opacity: pressed ? 0.85 : 1,
                              },
                            ]}
                          >
                            <Text
                              style={{
                                color: theme.colors.accentOn,
                                fontWeight: '700',
                                fontSize: 13,
                              }}
                            >
                              Upgrade →
                            </Text>
                          </Pressable>
                        </View>
                      </Card>
                    </View>
                  )}
                </View>
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

// ─── STYLES ──────────────────────────────────────────────────

function createStyles(theme: Theme, isDesktop: boolean) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: 'transparent' },
    loadingContainer: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 32,
      gap: 10,
    },
    loadingText: { fontSize: 13, fontWeight: '600' },
    scrollView: { flex: 1 },
    scrollContent: {
      paddingTop: 16,
      paddingHorizontal: 16,
    },
    mainWrapper: {
      maxWidth: 1400,
      alignSelf: 'center',
      width: '100%',
      gap: 16,
    },

    // Header Bar
    headerBar: {
      paddingHorizontal: 16,
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
      zIndex: 10,
    },
    headerInner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      maxWidth: 1400,
      alignSelf: 'center',
      width: '100%',
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    iconBtn: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    headerTitle: {
      ...typeScale.title,
      fontSize: 20,
      fontWeight: '700',
    },
    headerSub: {
      ...typeScale.caption,
      marginTop: 1,
    },

    // Timeframe Filter Bar
    filterBarCard: {
      gap: 10,
    },
    filterBarLabel: {
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 0.8,
    },

    // Bento Top Strip (4-Tile)
    bentoTopStrip: {
      gap: 10,
    },
    desktopBentoStrip: {
      flexDirection: 'row',
    },
    metricsRow: {
      flexDirection: 'row',
      gap: 10,
      flex: 1,
    },
    metricTile: {
      flex: 1,
      justifyContent: 'space-between',
      gap: 4,
    },
    metricHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 4,
    },
    iconAura: {
      width: 26,
      height: 26,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    metricTag: {
      fontSize: 9.5,
      fontWeight: '700',
      letterSpacing: 0.5,
    },
    metricValue: {
      ...typeScale.title,
      fontSize: 20,
      fontWeight: '700',
    },
    metricSub: {
      ...typeScale.micro,
    },

    // Bento Split Layout
    bentoSplit: {
      gap: 14,
    },
    desktopSplit: {
      flexDirection: 'row',
      alignItems: 'flex-start',
    },
    bentoColumn: {
      gap: 14,
      width: '100%',
    },

    // Panels
    panelCard: {
      gap: 14,
    },
    panelHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    panelIconWrap: {
      width: 34,
      height: 34,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    panelTitle: {
      fontSize: 15,
      fontWeight: '800',
      letterSpacing: -0.3,
    },
    panelSub: {
      fontSize: 11,
      fontWeight: '500',
      marginTop: 1,
    },

    // Category List
    categoryList: {
      gap: 12,
    },
    categoryRow: {
      gap: 6,
    },
    categoryTopLine: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    categoryLabelGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    catIconWrap: {
      width: 26,
      height: 26,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    categoryName: {
      fontSize: 13,
      fontWeight: '700',
    },
    categoryCount: {
      fontSize: 11,
      fontWeight: '500',
    },
    categoryAmountGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    categoryAmount: {
      fontSize: 13,
      fontWeight: '800',
    },
    categoryPercent: {
      fontSize: 11,
      fontWeight: '800',
      minWidth: 40,
      textAlign: 'right',
    },
    progressTrack: {
      height: 6,
      borderRadius: 3,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: 3,
    },

    // Monthly Bars
    barsContainer: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      height: 160,
      paddingTop: 10,
    },
    barColumn: {
      flex: 1,
      alignItems: 'center',
      height: '100%',
      justifyContent: 'flex-end',
      gap: 6,
    },
    barValueText: {
      fontSize: 9.5,
      fontWeight: '700',
    },
    barTrack: {
      width: '60%',
      maxWidth: 32,
      flex: 1,
      borderRadius: 6,
      justifyContent: 'flex-end',
      overflow: 'hidden',
    },
    barFill: {
      width: '100%',
      borderRadius: 6,
    },
    barLabelText: {
      fontSize: 11,
      fontWeight: '700',
    },

    // Trip Breakdown
    tripList: {
      gap: 8,
    },
    tripItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: 12,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.02)',
    },
    tripLeft: {
      flex: 1,
      gap: 2,
    },
    tripTitle: {
      fontSize: 13,
      fontWeight: '800',
    },
    tripMeta: {
      fontSize: 11,
    },
    tripRight: {
      alignItems: 'flex-end',
      gap: 2,
    },
    tripAmount: {
      fontSize: 13,
      fontWeight: '800',
    },
    tripPercent: {
      fontSize: 10.5,
      fontWeight: '700',
    },

    // Day of Week Bars
    dayBarsRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      height: 120,
      paddingTop: 10,
    },
    dayBarCol: {
      flex: 1,
      alignItems: 'center',
      height: '100%',
      justifyContent: 'flex-end',
      gap: 6,
    },
    dayBarTrack: {
      width: '60%',
      maxWidth: 24,
      flex: 1,
      borderRadius: 4,
      justifyContent: 'flex-end',
      overflow: 'hidden',
    },
    dayBarFill: {
      width: '100%',
      borderRadius: 4,
    },
    dayLabel: {
      fontSize: 10,
      fontWeight: '700',
    },

    // YoY
    yoyBlock: {
      padding: 12,
      borderRadius: 16,
    },
    yoyDeltaRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 8,
    },
    yoyDeltaValue: {
      fontSize: 24,
      fontWeight: '900',
      letterSpacing: -0.6,
    },
    yoyDeltaLabel: {
      fontSize: 12,
      fontWeight: '500',
    },

    // Pro Locked Gateway Styles
    lockedContainer: {
      paddingVertical: 12,
      alignItems: 'center',
      width: '100%',
    },
    lockedCard: {
      width: '100%',
      maxWidth: 640,
      padding: 28,
      borderRadius: 28,
      alignItems: 'center',
      gap: 20,
    },
    lockedIconWrap: {
      marginBottom: 4,
    },
    lockedIconGrad: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#8B5CF6',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.35,
      shadowRadius: 16,
      elevation: 8,
    },
    lockedTextWrap: {
      alignItems: 'center',
      gap: 8,
    },
    proTagBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 99,
      backgroundColor: 'rgba(139, 92, 246, 0.12)',
    },
    proTagText: {
      fontSize: 11,
      fontWeight: '800',
      color: '#8B5CF6',
      letterSpacing: 0.6,
    },
    lockedTitle: {
      fontSize: 22,
      fontWeight: '900',
      textAlign: 'center',
      letterSpacing: -0.5,
    },
    lockedDesc: {
      fontSize: 13.5,
      lineHeight: 20,
      textAlign: 'center',
      maxWidth: 480,
    },
    lockedButtonsRow: {
      width: '100%',
      gap: 12,
      marginTop: 4,
    },
    watchAdBtn: {
      borderRadius: 16,
      borderWidth: 1.5,
      overflow: 'hidden',
    },
    watchAdBtnInner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 14,
      gap: 8,
    },
    watchAdBtnText: {
      fontSize: 14.5,
      fontWeight: '700',
    },
    upgradePlanBtn: {
      borderRadius: 16,
      overflow: 'hidden',
    },
    upgradePlanGrad: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 15,
      gap: 8,
    },
    upgradePlanText: {
      color: '#FFFFFF',
      fontSize: 14.5,
      fontWeight: '700',
    },
    lockedAdPreview: {
      width: '100%',
      marginTop: 8,
    },
  });
}
