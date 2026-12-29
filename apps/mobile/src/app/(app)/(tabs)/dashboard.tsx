import { dashboardBalances } from '../../../formatters/dashboardBalances';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Platform,
  Pressable,
  RefreshControl,
  Image,
  useWindowDimensions,
  StatusBar,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { format } from 'date-fns';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';

import { useQueryClient } from '@tanstack/react-query';
import GlobalLoader from '../../../components/common/GlobalLoader';
import { useDashboard } from '../../../hooks/useDashboard';
import { ActionCenterPreview } from '../../../components/dashboard/ActionCenterPreview';
import { currentCollaborationScope } from '../../../hooks/useCollaborationScope';
import { sameNotificationScope } from '../../../utils/notificationReview';
import { dashboardApi } from '../../../services/api/dashboard.api';
import { queryKeys } from '../../../hooks/queryKeys';
import { useTheme } from '../../../providers/ThemeProvider';
import { useAuthStore } from '../../../stores/auth.store';
import { useResponsive } from '../../../hooks/useResponsive';
import { ModeSwitch } from '../../../components/navigation/ModeSwitch';
import { haptics } from '../../../utils/haptics';
import { safeFormatCurrency } from '../../../utils/formatters';

import { GlobalBackground } from '../../../components/ui/GlobalBackground';
import { SeasonalDashboardScene } from '../../../components/theming/SeasonalDashboardScene';
import { GlassCard } from '../../../components/ui/GlassCard';
import { Card } from '../../../components/ui/Card';
import { AmountText } from '../../../components/ui/AmountText';
import { Chip } from '../../../components/ui/Chip';
import { Skeleton } from '../../../components/ui/Skeleton';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { Avatar } from '../../../components/ui/Avatar';
import { AvatarGroup } from '../../../components/ui/AvatarGroup';
import { Badge } from '../../../components/ui/Badge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { SimpleBarChart } from '../../../components/charts/SimpleBarChart';
import AppIcon from '../../../components/common/AppIcon';
import { useUserJourneyState } from '../../../hooks/useUserJourneyState';
import { NewUserDashboard } from '../../../components/dashboard/NewUserDashboard';
import { JoinedTripBanner } from '../../../components/dashboard/JoinedTripBanner';
import { MoneyOverviewWidget } from '../../../components/dashboard/MoneyOverviewWidget';
import {
  getTripCoverImage,
  GUARANTEED_FALLBACK_COVER,
} from '../../../utils/tripImage';
import { BalanceBreakdownModal } from '../../../components/finance/BalanceBreakdownModal';
import {
  SearchFilterModal,
  SearchFilters,
} from '../../../components/trips/SearchFilterModal';
import { useAds } from '../../../hooks/useAds';
import { TravelAffiliateCard } from '../../../components/ads/TravelAffiliateCard';
import type { Theme } from '../../../theme';
import { layout, radius, typeScale } from '@tripsplit/design-system';

// ============================================================
// CONSTANTS
// ============================================================

const CATEGORY_CONFIG: Record<string, { icon: string; label: string }> = {
  food: { icon: 'utensils', label: 'Food & Dining' },
  stay: { icon: 'hotel', label: 'Accommodation' },
  transport: { icon: 'car', label: 'Transport' },
  activity: { icon: 'zap', label: 'Activities' },
  shopping: { icon: 'shopping-bag', label: 'Shopping' },
  health: { icon: 'heart-pulse', label: 'Health' },
  bills: { icon: 'file-text', label: 'Bills' },
  other: { icon: 'tag', label: 'Other' },
};

const ACTION_CONFIG = [
  {
    id: 'expense',
    icon: 'plus-circle',
    label: 'Add Expense',
    sub: 'Log cost',
    route: '/expenses/create',
  },
  {
    id: 'trip',
    icon: 'map',
    label: 'New Trip',
    sub: 'Plan trip',
    route: '/(app)/create-trip',
  },
  {
    id: 'settle',
    icon: 'check-circle',
    label: 'Settle Up',
    sub: 'Balances',
    route: '/(app)/settlements',
  },
  {
    id: 'analytics',
    icon: 'bar-chart-2',
    label: 'Analytics',
    sub: 'Reports',
    route: '/(app)/analytics',
  },
];

// ============================================================
// HELPERS
// ============================================================

function getGreeting(): { emoji: string; text: string } {
  const hour = new Date().getHours();
  if (hour < 6) return { emoji: '🌙', text: 'Good Night' };
  if (hour < 12) return { emoji: '🌅', text: 'Good Morning' };
  if (hour < 17) return { emoji: '☀️', text: 'Good Afternoon' };
  if (hour < 21) return { emoji: '🌇', text: 'Good Evening' };
  return { emoji: '🌙', text: 'Good Night' };
}

function formatDateRange(start?: string, end?: string): string {
  try {
    if (!start || !end) return '';
    return `${format(new Date(start), 'MMM d')} – ${format(new Date(end), 'MMM d')}`;
  } catch {
    return '';
  }
}

// ============================================================
// SUB-COMPONENTS
// ============================================================

function SectionHeader({
  icon,
  title,
  badge,
  action,
  onAction,
}: {
  icon: string;
  title: string;
  badge?: string;
  action?: string;
  onAction?: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={sectionStyles(theme).header}>
      <View style={sectionStyles(theme).left}>
        <View
          style={[
            sectionStyles(theme).iconWrap,
            { backgroundColor: `${theme.colors.primary}12` },
          ]}
        >
          <AppIcon name={icon as any} size={15} color={theme.colors.primary} />
        </View>
        <Text
          style={[
            sectionStyles(theme).title,
            { color: theme.colors.textPrimary },
          ]}
        >
          {title}
        </Text>
        {badge && (
          <View
            style={[
              sectionStyles(theme).badge,
              { backgroundColor: `${theme.colors.primary}15` },
            ]}
          >
            <Text
              style={[
                sectionStyles(theme).badgeText,
                { color: theme.colors.primary },
              ]}
            >
              {badge}
            </Text>
          </View>
        )}
      </View>
      {action && onAction && (
        <Pressable
          onPress={onAction}
          style={sectionStyles(theme).actionBtn}
          hitSlop={6}
        >
          <Text
            style={[
              sectionStyles(theme).actionText,
              { color: theme.colors.primary },
            ]}
          >
            {action}
          </Text>
          <AppIcon name="arrow-right" size={13} color={theme.colors.primary} />
        </Pressable>
      )}
    </View>
  );
}

function ExecutiveBalanceCard({
  totalOwed,
  totalLent,
  netBalance,
  currency,
  onPressExplain,
}: {
  totalOwed: number;
  totalLent: number;
  netBalance: number;
  currency: string;
  onPressExplain?: () => void;
}) {
  const theme = useTheme();
  const isZero = Math.abs(netBalance) < 0.01;
  const isPositive = netBalance >= 0;

  return (
    <Card variant="outlined" padding={20} style={{ gap: 18 }}>
      {/* Top Net Balance Block */}
      <View style={balanceStyles.topRow}>
        <View style={{ flex: 1, minWidth: 0, marginRight: 12 }}>
          <Text
            style={[
              typeScale.micro,
              {
                color: theme.colors.textTertiary,
                letterSpacing: 0.8,
                textTransform: 'uppercase',
              },
            ]}
          >
            OVERALL NET BALANCE
          </Text>
          <AmountText
            amount={netBalance}
            currency={currency}
            showSign={!isZero}
            polarity={isZero ? 'neutral' : isPositive ? 'positive' : 'negative'}
            variant="display"
            style={{ marginTop: 4 }}
          />
          <Text
            style={[
              typeScale.caption,
              { color: theme.colors.textSecondary, marginTop: 4 },
            ]}
          >
            {isZero
              ? 'All balances settled up'
              : isPositive
                ? 'You are owed in total'
                : 'You owe in total'}
          </Text>
        </View>

        <Chip
          label={isZero ? 'Settled' : isPositive ? 'Owed' : 'You owe'}
          tone={isZero ? 'neutral' : isPositive ? 'positive' : 'negative'}
        />
      </View>

      {/* Dual Bottom Split Metrics */}
      <View
        style={[
          balanceStyles.statsSplitRow,
          {
            backgroundColor: theme.isDark
              ? theme.colors.surfaceElevated
              : theme.colors.surfaceMuted,
            borderColor: theme.colors.border,
          },
        ]}
      >
        <View style={balanceStyles.statTile}>
          <View
            style={[
              balanceStyles.statDot,
              { backgroundColor: theme.colors.negative },
            ]}
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              style={[
                typeScale.micro,
                { color: theme.colors.textTertiary, letterSpacing: 0.6 },
              ]}
            >
              YOU OWE
            </Text>
            <AmountText
              amount={totalOwed}
              currency={currency}
              polarity="negative"
              variant="body"
              style={{ marginTop: 2 }}
            />
          </View>
        </View>

        <View
          style={[
            balanceStyles.statDivider,
            { backgroundColor: theme.colors.border },
          ]}
        />

        <View style={balanceStyles.statTile}>
          <View
            style={[
              balanceStyles.statDot,
              { backgroundColor: theme.colors.positive },
            ]}
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              style={[
                typeScale.micro,
                { color: theme.colors.textTertiary, letterSpacing: 0.6 },
              ]}
            >
              OWED TO YOU
            </Text>
            <AmountText
              amount={totalLent}
              currency={currency}
              polarity="positive"
              variant="body"
              style={{ marginTop: 2 }}
            />
          </View>
        </View>
      </View>

      {/* Explain calculation link */}
      {onPressExplain && (
        <Pressable
          onPress={onPressExplain}
          style={({ pressed }) => [
            balanceStyles.explainRow,
            {
              borderTopWidth: 1,
              borderTopColor: theme.colors.border,
              paddingTop: 14,
              opacity: pressed ? 0.72 : 1,
            },
          ]}
          hitSlop={6}
        >
          <View style={balanceStyles.explainLeft}>
            <AppIcon name="help-circle" size={16} color={theme.colors.accent} />
            <Text
              style={[
                typeScale.caption,
                { color: theme.colors.textSecondary, fontWeight: '600' },
              ]}
            >
              How was this calculated?
            </Text>
          </View>
          <AppIcon
            name="chevron-right"
            size={16}
            color={theme.colors.textTertiary}
          />
        </Pressable>
      )}
    </Card>
  );
}

const CONSOLIDATED_DASHBOARD_PARAMS = {
  sections: 'balances,trips,analytics,actions',
} as const;

interface TrendEntryInput {
  month?: string;
  monthName?: string;
  total?: number;
}

function buildSixMonthTrend(
  entries: TrendEntryInput[],
): Array<{ label: string; value: number }> {
  const byMonthKey = new Map<string, number>();
  for (const item of entries) {
    if (item.month) {
      byMonthKey.set(String(item.month).slice(0, 7), Number(item.total || 0));
    }
  }

  const now = new Date();
  const points: Array<{ label: string; value: number }> = [];
  for (let offset = 5; offset >= 0; offset -= 1) {
    const dt = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const key = `${yyyy}-${mm}`;
    const label = dt.toLocaleString('en-US', { month: 'short' });
    points.push({
      label,
      value: byMonthKey.get(key) ?? 0,
    });
  }
  return points;
}

function TripCardHorizontal({
  trip,
  onPress,
  isRecent,
}: {
  trip: any;
  onPress: () => void;
  isRecent?: boolean;
}) {
  const theme = useTheme();
  const dateRange = formatDateRange(trip.startDate, trip.endDate);
  const rawDaysLeft =
    trip.daysLeft ??
    (trip.endDate
      ? Math.ceil(
          (new Date(trip.endDate).getTime() - Date.now()) /
            (1000 * 60 * 60 * 24),
        )
      : undefined);
  const daysLeft =
    typeof rawDaysLeft === 'number' && Number.isFinite(rawDaysLeft)
      ? rawDaysLeft
      : undefined;
  const rawStatus = String(trip.status || '').toLowerCase();
  const isPlanning = rawStatus === 'planning' || rawStatus === 'planned';
  const isEnded =
    Boolean(isRecent) ||
    rawStatus === 'completed' ||
    rawStatus === 'archived' ||
    (typeof daysLeft === 'number' && daysLeft < 0);
  const badgeLabel = isEnded
    ? 'Completed'
    : isPlanning
      ? 'Planning'
      : daysLeft === 0
        ? 'Last day'
        : typeof daysLeft === 'number'
          ? `${daysLeft}d left`
          : 'Active';
  const badgeVariant = isEnded
    ? 'neutral'
    : isPlanning
      ? 'info'
      : typeof daysLeft === 'number' && daysLeft <= 3
        ? 'warning'
        : 'success';
  const tripCurrency = trip.baseCurrency || 'INR';
  const memberAvatars = (trip.memberPreviews || [])
    .map((m: any) => m.photoURL || '')
    .filter(Boolean);

  const coverUri =
    getTripCoverImage({ ...trip, _id: trip.tripId }) ||
    GUARANTEED_FALLBACK_COVER;
  const [imgSrc, setImgSrc] = useState(coverUri);

  useEffect(() => {
    setImgSrc(coverUri);
  }, [coverUri]);

  return (
    <GlassCard
      pressable
      onPress={onPress}
      padding="none"
      style={tripStyles(theme).card}
      intensity={theme.isDark ? 20 : 40}
    >
      <View style={tripStyles(theme).imageWrap}>
        <Image
          source={{ uri: imgSrc }}
          style={tripStyles(theme).image}
          resizeMode="cover"
          onError={() => {
            if (imgSrc !== GUARANTEED_FALLBACK_COVER) {
              setImgSrc(GUARANTEED_FALLBACK_COVER);
            }
          }}
        />
        <LinearGradient
          colors={['transparent', 'rgba(0,0,0,0.45)']}
          locations={[0.45, 1]}
          style={StyleSheet.absoluteFill}
        />

        <View style={tripStyles(theme).badge}>
          <Badge label={badgeLabel} variant={badgeVariant} />
        </View>

        <View style={tripStyles(theme).imageOverlay}>
          <Text style={tripStyles(theme).tripTitle} numberOfLines={1}>
            {trip.title}
          </Text>
          {dateRange ? (
            <Text style={tripStyles(theme).tripDates} numberOfLines={1}>
              {dateRange}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={tripStyles(theme).footer}>
        <View style={tripStyles(theme).stat}>
          <Text
            style={[
              tripStyles(theme).statLabel,
              { color: theme.colors.textTertiary },
            ]}
          >
            SPENT
          </Text>
          <Text
            style={[
              tripStyles(theme).statValue,
              { color: theme.colors.textPrimary },
            ]}
            numberOfLines={1}
          >
            {safeFormatCurrency(trip.totalSpent || 0, tripCurrency)}
          </Text>
          {Number(trip.totalBudget || 0) > 0 ? (
            <Text
              style={{
                fontSize: 10,
                fontWeight: '600',
                color: theme.colors.textTertiary,
                marginTop: 1,
              }}
              numberOfLines={1}
            >
              of {safeFormatCurrency(trip.totalBudget, tripCurrency)}
            </Text>
          ) : null}
        </View>

        <View
          style={[
            tripStyles(theme).divider,
            {
              backgroundColor: theme.isDark
                ? 'rgba(255,255,255,0.08)'
                : 'rgba(0,0,0,0.05)',
            },
          ]}
        />

        <View style={tripStyles(theme).stat}>
          <Text
            style={[
              tripStyles(theme).statLabel,
              { color: theme.colors.textTertiary },
            ]}
          >
            CREW
          </Text>
          {memberAvatars.length > 0 ? (
            <AvatarGroup urls={memberAvatars} max={3} size={20} />
          ) : (
            <Text
              style={[
                tripStyles(theme).statValue,
                { color: theme.colors.textPrimary },
              ]}
            >
              {trip.memberCount || 1}
            </Text>
          )}
        </View>
      </View>
    </GlassCard>
  );
}

function ExpenseRow({
  expense,
  currency = 'INR',
  onPress,
}: {
  expense: any;
  currency?: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  const cat = CATEGORY_CONFIG[expense.category] || CATEGORY_CONFIG.other;
  const isYouPaid = expense.direction === 'you_paid';

  let dateLabel = '';
  try {
    dateLabel = format(new Date(expense.date), 'MMM d');
  } catch {
    /* noop */
  }

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        expenseStyles(theme).row,
        pressed && {
          backgroundColor: theme.isDark
            ? theme.colors.surfaceElevated
            : theme.colors.surfaceMuted,
        },
      ]}
    >
      <View
        style={[
          expenseStyles(theme).iconWrap,
          {
            backgroundColor: theme.isDark
              ? theme.colors.surfaceElevated
              : theme.colors.surfaceMuted,
            borderWidth: 1,
            borderColor: theme.colors.border,
          },
        ]}
      >
        <AppIcon name={cat.icon as any} size={18} color={theme.colors.accent} />
      </View>

      <View
        style={[expenseStyles(theme).info, { minWidth: 0, marginRight: 12 }]}
      >
        <Text
          style={[
            expenseStyles(theme).title,
            { color: theme.colors.textPrimary },
          ]}
          numberOfLines={1}
        >
          {expense.title}
        </Text>
        <Text
          style={[
            expenseStyles(theme).metaText,
            { color: theme.colors.textSecondary },
          ]}
          numberOfLines={1}
        >
          {expense.tripTitle || 'Trip'} · {dateLabel} ·{' '}
          <Text
            style={{
              color: isYouPaid ? theme.colors.positive : theme.colors.negative,
              fontWeight: '600',
            }}
          >
            {isYouPaid ? 'You paid' : `${expense.paidByName || 'Other'} paid`}
          </Text>
        </Text>
      </View>

      <AmountText
        amount={
          expense.reportAmount ?? expense.amountBase ?? expense.amountLocal ?? 0
        }
        currency={
          expense.reportCurrency ||
          expense.baseCurrency ||
          expense.localCurrency ||
          expense.currency ||
          currency
        }
        showSign={isYouPaid}
        polarity={isYouPaid ? 'positive' : 'neutral'}
        variant="body"
      />
    </Pressable>
  );
}

function CategoryBreakdown({
  categories,
  currency = 'INR',
}: {
  categories: any[];
  currency?: string;
}) {
  const theme = useTheme();

  return (
    <Card variant="outlined" padding={18}>
      <SectionHeader icon="pie-chart" title="Spending Breakdown" />

      <View style={categoryStyles(theme).list}>
        {categories.slice(0, 6).map((cat, i) => {
          const config = CATEGORY_CONFIG[cat.category] || CATEGORY_CONFIG.other;
          return (
            <View
              key={`${cat.currency || currency}:${cat.category}`}
              style={[
                categoryStyles(theme).row,
                i < categories.length - 1 && categoryStyles(theme).rowBorder,
              ]}
            >
              <View
                style={[
                  categoryStyles(theme).iconAura,
                  {
                    backgroundColor: theme.isDark
                      ? theme.colors.surfaceElevated
                      : theme.colors.surfaceMuted,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                <AppIcon
                  name={config.icon as any}
                  size={16}
                  color={theme.colors.accent}
                />
              </View>

              <View style={categoryStyles(theme).info}>
                <View style={categoryStyles(theme).topInfo}>
                  <Text
                    style={[
                      categoryStyles(theme).catLabel,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    {config.label}
                  </Text>
                  <AmountText
                    amount={cat.totalAmount || 0}
                    currency={cat.currency || currency}
                    polarity="neutral"
                    variant="caption"
                  />
                </View>
                <ProgressBar
                  progress={cat.percentage / 100}
                  height={5}
                  variant={i === 0 ? 'accent' : 'default'}
                  animated
                />
              </View>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

function PendingActions({ actions }: { actions: any[] }) {
  const theme = useTheme();
  const { isMobile } = useResponsive();

  if (!actions || actions.length === 0) return null;

  const getRoute = (action: {
    actionType?: string;
    actionData?: { tab?: string; filter?: string };
  }) => {
    switch (action.actionType) {
      case 'view_settlements': {
        const requestedTab = action.actionData?.tab;
        if (
          requestedTab === 'payable' ||
          requestedTab === 'receivable' ||
          requestedTab === 'pending'
        ) {
          return `/(app)/settlements?tab=${requestedTab}`;
        }
        return '/(app)/settlements?tab=pending';
      }
      case 'view_you_owe':
        return '/(app)/settlements?tab=payable';
      case 'view_analytics':
        return '/(app)/analytics';
      case 'view_friend_requests':
        return '/(app)/friends';
      case 'view_invitations':
        return '/(app)/requests';
      case 'view_trips': {
        const filterParam = action.actionData?.filter;
        return filterParam
          ? `/(app)/(tabs)/home?filter=${encodeURIComponent(filterParam)}&status=active`
          : '/(app)/(tabs)/home';
      }
      case 'view_bills':
      case 'view_goals':
        return '/(app)/finance';
      default:
        return '/(app)/settlements';
    }
  };

  return (
    <View style={actionStyles(theme).container}>
      <GlassCard
        style={[
          actionStyles(theme).innerCard,
          !isMobile && actionStyles(theme).desktopRow,
        ]}
        intensity={theme.isDark ? 20 : 35}
      >
        {actions.map((action, i) => (
          <Pressable
            key={i}
            onPress={() => router.push(getRoute(action) as any)}
            style={({ pressed }) => [
              actionStyles(theme).item,
              pressed && { opacity: 0.8 },
            ]}
          >
            <View
              style={[
                actionStyles(theme).iconBox,
                {
                  backgroundColor:
                    action.priority === 'urgent'
                      ? 'rgba(239,68,68,0.12)'
                      : 'rgba(245,158,11,0.12)',
                },
              ]}
            >
              <AppIcon
                name={action.priority === 'urgent' ? 'alert-triangle' : 'bell'}
                size={16}
                color={action.priority === 'urgent' ? '#EF4444' : '#D97706'}
              />
            </View>

            <View style={{ flex: 1 }}>
              <Text
                style={[
                  actionStyles(theme).itemTitle,
                  { color: theme.colors.textPrimary },
                ]}
                numberOfLines={1}
              >
                {action.title}
              </Text>
              <Text
                style={[
                  actionStyles(theme).itemMessage,
                  { color: theme.colors.textSecondary },
                ]}
                numberOfLines={1}
              >
                {action.message}
              </Text>
            </View>

            {action.count > 0 && (
              <Badge
                label={action.count.toString()}
                variant={action.priority === 'urgent' ? 'danger' : 'warning'}
              />
            )}
          </Pressable>
        ))}
      </GlassCard>
    </View>
  );
}

// ============================================================
// MAIN DASHBOARD SCREEN
// ============================================================

export default function DashboardScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 860;

  const [refreshing, setRefreshing] = useState(false);
  const [showBreakdownModal, setShowBreakdownModal] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchFilters, setSearchFilters] = useState<SearchFilters>({
    searchName: '',
    searchUser: '',
    dateRange: 'all',
  });
  const user = useAuthStore((s: any) => s.user);
  const firstName = user?.displayName?.split(' ')[0] || 'Traveler';
  const { isAdFree } = useAds();

  const journey = useUserJourneyState();
  const greeting = getGreeting();
  const dashboardQuery = useDashboard(CONSOLIDATED_DASHBOARD_PARAMS);

  const rawDashboard = dashboardQuery.data as any;
  const dData = rawDashboard?.data || rawDashboard || {};

  const balances = dData?.balances || {};
  const monthlyTrend = Array.isArray(dData?.monthlyTrend)
    ? dData.monthlyTrend
    : [];
  const categories = Array.isArray(dData?.categories) ? dData.categories : [];
  const activeTrips = Array.isArray(dData?.activeTrips)
    ? dData.activeTrips
    : [];
  const upcomingTrips = Array.isArray(dData?.upcomingTrips)
    ? dData.upcomingTrips
    : [];
  const recentlyCompleted = Array.isArray(dData?.recentlyCompleted)
    ? dData.recentlyCompleted
    : [];
  const recentExpenses = Array.isArray(dData?.recentExpenses)
    ? dData.recentExpenses
    : [];
  const pendingActions = Array.isArray(dData?.pendingActions)
    ? dData.pendingActions
    : [];
  const quickStats = dData?.quickStats || {};

  const balanceRows = dashboardBalances(balances);
  const baseCurrency =
    balanceRows.length === 1 ? balanceRows[0].baseCurrency : 'INR';

  const visibleTrips =
    activeTrips.length > 0
      ? activeTrips
      : upcomingTrips.length > 0
        ? upcomingTrips
        : recentlyCompleted;
  const tripsSectionTitle =
    activeTrips.length > 0
      ? 'Active Expeditions'
      : upcomingTrips.length > 0
        ? 'Planned Trips'
        : 'Recent Trips';
  const showingRecentTrips =
    activeTrips.length === 0 && upcomingTrips.length === 0;

  const queryClient = useQueryClient();

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    haptics.light();
    const reviewedScope = currentCollaborationScope();
    try {
      const response = await dashboardApi.getDashboard({
        ...CONSOLIDATED_DASHBOARD_PARAMS,
        refresh: '1',
      });
      if (!sameNotificationScope(reviewedScope, currentCollaborationScope()))
        return;
      if (
        response?.success === true &&
        response.data &&
        typeof response.data === 'object' &&
        Number.isSafeInteger(response.data.quickStats?.totalTrips) &&
        response.data.quickStats.totalTrips >= 0
      ) {
        queryClient.setQueryData(dashboardQuery.queryKey, response.data);
      } else throw new Error('Dashboard response unavailable');
      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: ['notifications'] }),
        queryClient.invalidateQueries({ queryKey: ['reminders'] }),
        queryClient.refetchQueries({
          queryKey: queryKeys.trips.all,
          type: 'active',
        }),
        queryClient.refetchQueries({
          queryKey: ['balances'],
          type: 'active',
        }),
        queryClient.refetchQueries({
          queryKey: ['finance', 'overview'],
          type: 'active',
        }),
      ]);
    } catch {
      if (sameNotificationScope(reviewedScope, currentCollaborationScope()))
        await dashboardQuery.refetch();
    } finally {
      setRefreshing(false);
    }
  }, [dashboardQuery, queryClient]);

  // Keep the authenticated shell usable during slow or failed data loads.
  // Never show onboarding or a settled balance using missing query data.
  const hasCriticalData = Boolean(dashboardQuery.data);
  const dashboardFailed =
    !hasCriticalData &&
    (dashboardQuery.isError || journey.isError) &&
    !dashboardQuery.isFetching &&
    !refreshing;

  const hasNoData =
    hasCriticalData &&
    !dData.localCoverage &&
    balanceRows.length > 0 &&
    recentExpenses.length === 0 &&
    activeTrips.length === 0 &&
    upcomingTrips.length === 0 &&
    recentlyCompleted.length === 0 &&
    balanceRows.every(row => row.totalOwed === 0 && row.totalLent === 0) &&
    Number(quickStats?.totalTrips || 0) === 0;

  return (
    <View style={mainStyles(theme).root}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <GlobalBackground />
      </View>

      <ScrollView
        style={mainStyles(theme).scroll}
        contentContainerStyle={[
          mainStyles(theme).scrollContent,
          {
            paddingTop:
              Platform.OS === 'web'
                ? 20
                : Math.max(
                    insets.top,
                    Platform.OS === 'android'
                      ? (StatusBar.currentHeight ?? 38)
                      : 24,
                  ) + 14,
            paddingBottom: Math.max(insets.bottom, 20) + 100,
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        }
      >
        <View
          style={[
            mainStyles(theme).container,
            isDesktop && mainStyles(theme).desktopContainer,
          ]}
        >
          {/* ── PROMINENT TRAVELER / BUSINESS MODE SWITCH ── */}
          <View style={mainStyles(theme).modeRow}>
            <ModeSwitch compact />
          </View>

          {/* ── TOP GREETING & PROFILE HUB ─────── */}
          <View style={mainStyles(theme).header}>
            <SeasonalDashboardScene />
            <View>
              <Text
                style={[
                  mainStyles(theme).greetingSub,
                  { color: theme.colors.textTertiary },
                ]}
              >
                {greeting.text} {greeting.emoji}
              </Text>
              <Text
                style={[
                  mainStyles(theme).greetingName,
                  { color: theme.colors.textPrimary },
                ]}
              >
                {firstName}
              </Text>
            </View>

            <View style={mainStyles(theme).headerActions}>
              <Pressable
                onPress={() => {
                  haptics.light();
                  setIsSearchOpen(true);
                }}
                style={({ pressed }) => [
                  mainStyles(theme).iconBtn,
                  {
                    backgroundColor: theme.isDark
                      ? theme.colors.surfaceElevated
                      : theme.colors.surfaceMuted,
                    borderColor: theme.colors.border,
                  },
                  pressed && { opacity: 0.7 },
                ]}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Search trips"
              >
                <AppIcon
                  name="search"
                  size={18}
                  color={theme.colors.textPrimary}
                />
              </Pressable>

              <Pressable
                onPress={onRefresh}
                style={({ pressed }) => [
                  mainStyles(theme).iconBtn,
                  {
                    backgroundColor: theme.isDark
                      ? theme.colors.surfaceElevated
                      : theme.colors.surfaceMuted,
                    borderColor: theme.colors.border,
                  },
                  pressed && { opacity: 0.7 },
                ]}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Refresh dashboard"
              >
                <AppIcon
                  name="refresh-cw"
                  size={18}
                  color={theme.colors.textPrimary}
                />
              </Pressable>

              <Pressable
                onPress={() => router.push('/(app)/profile' as any)}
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

          {/* ── NON-BLOCKING STALE REFRESH BANNER ──────────── */}
          {hasCriticalData && dashboardQuery.isError && (
            <GlassCard
              pressable
              onPress={() => {
                onRefresh().catch(() => {});
              }}
              style={{
                padding: 12,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: theme.colors.warning,
              }}
              intensity={theme.isDark ? 20 : 35}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <Text
                  style={{
                    flex: 1,
                    fontSize: 12,
                    fontWeight: '600',
                    color: theme.colors.textSecondary,
                  }}
                >
                  Showing cached dashboard data. Pull down or tap to retry.
                </Text>
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: theme.colors.primary,
                  }}
                >
                  Retry
                </Text>
              </View>
            </GlassCard>
          )}

          {/* ── NEW USER SIMPLIFIED VIEW OR FULL POWER DASHBOARD ── */}
          {!hasCriticalData ? (
            <View style={{ gap: 16 }}>
              {dashboardFailed ? (
                <EmptyState
                  icon="wifi-off"
                  title="Unable to Load Dashboard"
                  description="Could not verify your latest trips and balances. Tap Retry to reconnect."
                  actionLabel="Retry"
                  onAction={() => {
                    onRefresh().catch(() => {});
                  }}
                />
              ) : (
                <GlassCard style={{ padding: 16 }}>
                  <View accessibilityLiveRegion="polite" style={{ gap: 8 }}>
                    <Text
                      style={{
                        color: theme.colors.textPrimary,
                        fontSize: 17,
                        fontWeight: '700',
                      }}
                    >
                      Loading your dashboard
                    </Text>
                    <Text
                      style={{
                        color: theme.colors.textSecondary,
                        fontSize: 13,
                      }}
                    >
                      Checking your trips and balances. You can still navigate
                      while this loads.
                    </Text>
                    <Skeleton height={128} borderRadius={radius.card} />
                  </View>
                </GlassCard>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="My trips"
                onPress={() => router.push('/(app)/(tabs)/home' as any)}
                style={({ pressed }) => ({
                  padding: 14,
                  borderRadius: radius.card,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surfaceElevated,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <Text
                  style={{ color: theme.colors.primary, fontWeight: '700' }}
                >
                  My trips
                </Text>
              </Pressable>
            </View>
          ) : journey.isNewUser && !dData.localCoverage ? (
            <View style={{ gap: 20 }}>
              {journey.joinedTrip && (
                <JoinedTripBanner
                  trip={journey.joinedTrip}
                  onDismiss={journey.dismissOnboarding}
                />
              )}
              {journey.createdTrip && (
                <JoinedTripBanner
                  trip={journey.createdTrip}
                  onDismiss={journey.dismissOnboarding}
                />
              )}
              <NewUserDashboard
                firstName={firstName}
                checklist={journey.checklist}
                completedCount={journey.completedCount}
                totalChecklistCount={journey.totalChecklistCount}
                progressPercent={journey.progressPercent}
                hasTrips={journey.hasTrips}
                onDismiss={journey.dismissOnboarding}
              />
            </View>
          ) : (
            <>
              <ActionCenterPreview />
              {/* ── PENDING ACTIONS ALERT ──────────── */}
              <PendingActions actions={pendingActions} />

              {/* ── BENTO TOP: BALANCE COMMAND + QUICK ACTIONS ── */}
              <View
                style={[
                  mainStyles(theme).bentoTopCluster,
                  !isDesktop && mainStyles(theme).stackLayout,
                ]}
              >
                {/* Balance Executive Tile */}
                <View
                  style={[
                    mainStyles(theme).balanceBlock,
                    isDesktop && { flex: 1.4 },
                  ]}
                >
                  {balanceRows.map(row => (
                    <ExecutiveBalanceCard
                      key={row.baseCurrency}
                      totalOwed={row.totalOwed}
                      totalLent={row.totalLent}
                      netBalance={row.netBalance}
                      currency={row.baseCurrency}
                      onPressExplain={
                        balanceRows.length === 1
                          ? () => setShowBreakdownModal(true)
                          : undefined
                      }
                    />
                  ))}
                  {dData?.localCoverage && (
                    <Text style={{ color: theme.colors.textSecondary }}>
                      {dData.localCoverage.trips} local{' '}
                      {dData.localCoverage.trips === 1 ? 'trip' : 'trips'} ·{' '}
                      {dData.localCoverage.lastSync
                        ? 'Last synced ' +
                          new Date(
                            dData.localCoverage.lastSync,
                          ).toLocaleString()
                        : 'Last sync unknown'}
                    </Text>
                  )}
                  {!balanceRows.length && (
                    <Text style={{ color: theme.colors.textSecondary }}>
                      Balances unavailable
                    </Text>
                  )}
                </View>

                {/* 4 Quick Actions Bento Grid */}
                <View
                  style={[
                    mainStyles(theme).quickActionsBlock,
                    isDesktop && { flex: 1 },
                  ]}
                >
                  <View style={mainStyles(theme).quickGrid}>
                    {ACTION_CONFIG.map(action => (
                      <Card
                        key={action.id}
                        onPress={() => {
                          haptics.light();
                          router.push(action.route as any);
                        }}
                        padding={14}
                        style={mainStyles(theme).quickTile}
                      >
                        <View
                          style={[
                            mainStyles(theme).quickIconWrap,
                            {
                              backgroundColor: theme.isDark
                                ? theme.colors.surfaceElevated
                                : theme.colors.surfaceMuted,
                              borderWidth: 1,
                              borderColor: theme.colors.border,
                            },
                          ]}
                        >
                          <AppIcon
                            name={action.icon as any}
                            size={20}
                            color={theme.colors.accent}
                          />
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text
                            numberOfLines={1}
                            style={[
                              mainStyles(theme).quickLabel,
                              { color: theme.colors.textPrimary },
                            ]}
                          >
                            {action.label}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={[
                              mainStyles(theme).quickSub,
                              { color: theme.colors.textSecondary },
                            ]}
                          >
                            {action.sub}
                          </Text>
                        </View>
                      </Card>
                    ))}
                  </View>
                </View>
              </View>

              {/* ── MONEY OVERVIEW WIDGET ──────────── */}
              <MoneyOverviewWidget />

              {/* ── CONTEXTUAL TRAVEL PARTNER SPOTLIGHT FOR FREE USERS ── */}
              {!isAdFree && (
                <View style={{ marginVertical: 6, width: '100%' }}>
                  <TravelAffiliateCard
                    compact
                    customTitle="Exclusive Travel Deals & Flight Offers"
                    customSubtitle="Compare 1,000+ booking providers with free cancellation on top stays"
                  />
                </View>
              )}

              {/* ── EXPEDITIONS CAROUSEL ───────────── */}
              {visibleTrips.length > 0 && (
                <View style={mainStyles(theme).section}>
                  <SectionHeader
                    icon="map-pin"
                    title={tripsSectionTitle}
                    badge={visibleTrips.length.toString()}
                    action="View All"
                    onAction={() => router.push('/(app)/trips' as any)}
                  />
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={mainStyles(theme).tripScrollList}
                  >
                    {visibleTrips.map((trip: any) => (
                      <View
                        key={trip.tripId || trip._id || trip.id}
                        style={mainStyles(theme).tripSlide}
                      >
                        <TripCardHorizontal
                          trip={trip}
                          onPress={() =>
                            router.push(
                              `/(app)/trips/${trip.tripId || trip._id || trip.id}` as any,
                            )
                          }
                          isRecent={showingRecentTrips}
                        />
                      </View>
                    ))}
                  </ScrollView>
                </View>
              )}

              {/* ── LOCAL DISCOVERY SPOTLIGHT ────────── */}
              <GlassCard
                pressable
                onPress={() => {
                  haptics.light();
                  router.push('/(app)/explore' as any);
                }}
                style={{
                  marginVertical: 10,
                  padding: 14,
                  borderRadius: 18,
                  borderWidth: 1,
                  borderColor: theme.colors.borderLight,
                }}
                intensity={theme.isDark ? 20 : 35}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      flex: 1,
                    }}
                  >
                    <View
                      style={{
                        width: 42,
                        height: 42,
                        borderRadius: 14,
                        backgroundColor: `${theme.colors.primary}18`,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <AppIcon
                        name="compass"
                        size={22}
                        color={theme.colors.primary}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 15,
                            fontWeight: '700',
                            color: theme.colors.textPrimary,
                          }}
                        >
                          Explore Local
                        </Text>
                        <Badge label="Verified" variant="verified" />
                      </View>
                      <Text
                        style={{
                          fontSize: 12,
                          color: theme.colors.textSecondary,
                          marginTop: 2,
                        }}
                      >
                        {activeTrips.length > 0 && activeTrips[0]?.destination
                          ? `Stays, dining & activities in ${activeTrips[0].destination}`
                          : 'Verified stays, cafes & activities around you'}
                      </Text>
                    </View>
                  </View>
                  <AppIcon
                    name="chevron-right"
                    size={18}
                    color={theme.colors.textTertiary}
                  />
                </View>
              </GlassCard>

              {/* ── 2-COLUMN DESKTOP SPLIT / STACK ON MOBILE ── */}
              <View
                style={[
                  mainStyles(theme).bentoSplit,
                  isDesktop && mainStyles(theme).desktopSplit,
                ]}
              >
                {/* Left Column: Spending Trend & Recent Transactions */}
                <View
                  style={[mainStyles(theme).column, isDesktop && { flex: 1.3 }]}
                >
                  {monthlyTrend.length > 0 && (
                    <GlassCard
                      style={mainStyles(theme).cardPanel}
                      intensity={theme.isDark ? 25 : 45}
                    >
                      <SectionHeader
                        icon="trending-up"
                        title="Monthly Spending Trend"
                      />
                      <SimpleBarChart
                        data={buildSixMonthTrend(monthlyTrend).map(m => ({
                          label: m.label,
                          value: m.value,
                          color: theme.colors.primary,
                        }))}
                        height={160}
                      />
                    </GlassCard>
                  )}

                  {recentExpenses.length > 0 && (
                    <GlassCard
                      style={mainStyles(theme).cardPanel}
                      intensity={theme.isDark ? 25 : 45}
                    >
                      <SectionHeader
                        icon="file-text"
                        title="Recent Activity"
                        action="View All"
                        onAction={() =>
                          router.push('/(app)/(tabs)/expenses' as any)
                        }
                      />
                      <View style={mainStyles(theme).expenseList}>
                        {recentExpenses
                          .slice(0, 6)
                          .map((expense: any, i: number) => (
                            <ExpenseRow
                              key={expense._id || i}
                              expense={expense}
                              currency={baseCurrency}
                              onPress={() =>
                                expense._id &&
                                router.push(
                                  `/(app)/expenses/${expense._id}` as any,
                                )
                              }
                            />
                          ))}
                      </View>
                    </GlassCard>
                  )}
                </View>

                {/* Right Column: Category Breakdown & Quick Stats */}
                <View
                  style={[mainStyles(theme).column, isDesktop && { flex: 1 }]}
                >
                  {categories.length > 0 && (
                    <CategoryBreakdown
                      categories={categories}
                      currency={baseCurrency}
                    />
                  )}

                  {quickStats.favoriteBuddy && (
                    <GlassCard
                      style={mainStyles(theme).cardPanel}
                      intensity={theme.isDark ? 25 : 45}
                    >
                      <SectionHeader
                        icon="users"
                        title="Travel Companion Highlight"
                      />
                      <View style={mainStyles(theme).buddyCard}>
                        <Avatar
                          url={quickStats.favoriteBuddy.photoURL || undefined}
                          fallback={
                            quickStats.favoriteBuddy.displayName?.charAt(0) ||
                            '?'
                          }
                          size="md"
                        />
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[
                              mainStyles(theme).buddyName,
                              { color: theme.colors.textPrimary },
                            ]}
                          >
                            {quickStats.favoriteBuddy.displayName}
                          </Text>
                          <Text
                            style={[
                              mainStyles(theme).buddySub,
                              { color: theme.colors.textTertiary },
                            ]}
                          >
                            Most frequent expense collaborator
                          </Text>
                        </View>
                      </View>

                      {quickStats.mostExpensiveTrip && (
                        <View style={mainStyles(theme).topTripCard}>
                          <Text
                            style={[
                              mainStyles(theme).topTripLabel,
                              { color: theme.colors.textTertiary },
                            ]}
                          >
                            HIGHEST EXPENDITURE TRIP
                          </Text>
                          <Text
                            style={[
                              mainStyles(theme).topTripTitle,
                              { color: theme.colors.textPrimary },
                            ]}
                          >
                            {quickStats.mostExpensiveTrip.title}
                          </Text>
                        </View>
                      )}
                    </GlassCard>
                  )}
                </View>
              </View>

              {/* ── EMPTY STATE ──────────────────────── */}
              {hasNoData && (
                <EmptyState
                  icon="🚀"
                  title="Start Your Journey"
                  description="Create a trip and invite friends to start tracking expenses together effortlessly."
                  actionLabel="Create Your First Trip"
                  onAction={() => router.push('/(app)/create-trip' as any)}
                />
              )}
            </>
          )}
        </View>
      </ScrollView>

      <BalanceBreakdownModal
        visible={
          hasCriticalData && balanceRows.length === 1 && showBreakdownModal
        }
        onClose={() => setShowBreakdownModal(false)}
        currency={baseCurrency}
      />

      <SearchFilterModal
        visible={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        filters={searchFilters}
        onApply={applied => {
          setSearchFilters(applied);
          router.push({
            pathname: '/(app)/(tabs)/home',
            params: {
              searchName: applied.searchName,
              searchUser: applied.searchUser,
              dateRange: applied.dateRange,
              status: applied.status,
            },
          });
        }}
      />
    </View>
  );
}

// ============================================================
// STYLES
// ============================================================

function mainStyles(theme: Theme) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: 'transparent' },
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      gap: 10,
    },
    loadingText: { fontSize: 13, fontWeight: '600' },
    scroll: { flex: 1 },
    scrollContent: { paddingHorizontal: layout.screenPadding },
    container: { width: '100%', gap: 16 },
    desktopContainer: {
      maxWidth: 1400,
      alignSelf: 'center',
      paddingHorizontal: 20,
    },

    // Header
    modeRow: {
      alignItems: 'flex-end',
      marginBottom: 4,
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    greetingSub: {
      ...typeScale.micro,
      letterSpacing: 0.6,
      textTransform: 'uppercase',
    },
    greetingName: {
      ...typeScale.title,
      fontWeight: '700',
      marginTop: 2,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    iconBtn: {
      width: 44,
      height: 44,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.border,
    },

    // Bento Top Cluster
    bentoTopCluster: {
      flexDirection: 'row',
      gap: 14,
    },
    stackLayout: {
      flexDirection: 'column',
    },
    balanceBlock: {
      width: '100%',
    },
    quickActionsBlock: {
      width: '100%',
    },
    quickGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
    },
    quickTile: {
      flexGrow: 1,
      flexShrink: 1,
      minWidth: 140,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 12,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: theme.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)',

      ...Platform.select({
        web: {
          boxShadow: '0 4px 16px rgba(0,0,0,0.02)',
        } as any,

        default: {
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.05,
          shadowRadius: 6,
        },
      }),
    },
    quickIconWrap: {
      width: 36,
      height: 36,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    quickLabel: {
      fontSize: 12,
      fontWeight: '800',
    },
    quickSub: {
      fontSize: 10,
      fontWeight: '500',
      marginTop: 1,
    },

    // Trips Carousel
    section: {
      gap: 12,
    },
    tripScrollList: {
      gap: 12,
    },
    tripSlide: {
      width: 280,
    },

    // Bento Split Layout
    bentoSplit: {
      gap: 14,
    },
    desktopSplit: {
      flexDirection: 'row',
      alignItems: 'flex-start',
    },
    column: {
      gap: 14,
      width: '100%',
    },
    cardPanel: {
      padding: 18,
      borderRadius: 22,
    },
    expenseList: {
      gap: 6,
    },

    // Buddy Highlight
    buddyCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 12,
      borderRadius: 16,
      backgroundColor: theme.isDark
        ? 'rgba(255,255,255,0.05)'
        : 'rgba(0,0,0,0.03)',
      borderWidth: 1,
      borderColor: theme.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)',
    },
    buddyName: {
      fontSize: 13,
      fontWeight: '800',
    },
    buddySub: {
      fontSize: 11,
      fontWeight: '500',
      marginTop: 1,
    },
    topTripCard: {
      marginTop: 10,
      padding: 12,
      borderRadius: 16,
      backgroundColor: theme.isDark
        ? 'rgba(255,255,255,0.05)'
        : 'rgba(0,0,0,0.03)',
      borderWidth: 1,
      borderColor: theme.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)',
      gap: 2,
    },
    topTripLabel: {
      fontSize: 9,
      fontWeight: '800',
      letterSpacing: 0.6,
    },
    topTripTitle: {
      fontSize: 13,
      fontWeight: '800',
    },
  });
}

const balanceStyles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  statsSplitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
  },
  statTile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  statDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statDivider: {
    width: 1,
    height: 30,
    marginHorizontal: 12,
  },
  explainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  explainLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});

function sectionStyles(theme: Theme) {
  return StyleSheet.create({
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 14,
    },
    left: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    iconWrap: {
      width: 28,
      height: 28,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      fontSize: 15,
      fontWeight: '800',
      letterSpacing: -0.3,
    },
    badge: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 999,
    },
    badgeText: {
      fontSize: 10,
      fontWeight: '800',
    },
    actionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    actionText: {
      fontSize: 12,
      fontWeight: '800',
    },
  });
}

function tripStyles(theme: Theme) {
  return StyleSheet.create({
    card: {
      borderRadius: 20,
      overflow: 'hidden',
    },
    imageWrap: {
      height: 130,
      position: 'relative',
      backgroundColor: theme.isDark ? '#1E293B' : '#CBD5E1',
    },
    image: {
      width: '100%',
      height: '100%',
    },
    badge: {
      position: 'absolute',
      top: 8,
      right: 8,
    },
    imageOverlay: {
      position: 'absolute',
      bottom: 10,
      left: 12,
      right: 12,
    },
    tripTitle: {
      fontSize: 15,
      fontWeight: '900',
      color: '#FFFFFF',
      letterSpacing: -0.3,
    },
    tripDates: {
      fontSize: 11,
      color: 'rgba(255,255,255,0.8)',
      fontWeight: '500',
      marginTop: 2,
    },
    footer: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    stat: {
      flex: 1,
      gap: 2,
    },
    statLabel: {
      fontSize: 9,
      fontWeight: '800',
      letterSpacing: 0.6,
    },
    statValue: {
      fontSize: 13,
      fontWeight: '900',
    },
    divider: {
      width: 1,
      height: 24,
      marginHorizontal: 8,
    },
  });
}

function expenseStyles(theme: Theme) {
  return StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 10,
      gap: 10,
      borderRadius: 14,
    },
    iconWrap: {
      width: 36,
      height: 36,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    info: {
      flex: 1,
      gap: 2,
    },
    title: {
      fontSize: 13,
      fontWeight: '800',
    },
    meta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    metaText: {
      fontSize: 11,
    },
    dot: {
      width: 3,
      height: 3,
      borderRadius: 1.5,
    },
    metaTag: {
      fontSize: 10,
      fontWeight: '700',
    },
    amount: {
      fontSize: 13,
      fontWeight: '900',
    },
  });
}

function categoryStyles(theme: Theme) {
  return StyleSheet.create({
    card: {
      borderRadius: 22,
      padding: 18,
    },
    list: {
      gap: 8,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 4,
    },
    rowBorder: {
      borderBottomWidth: 1,
      borderBottomColor: theme.isDark
        ? 'rgba(255,255,255,0.04)'
        : 'rgba(0,0,0,0.03)',
      paddingBottom: 8,
    },
    iconAura: {
      width: 32,
      height: 32,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    info: {
      flex: 1,
      gap: 4,
    },
    topInfo: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    catLabel: {
      fontSize: 12,
      fontWeight: '700',
    },
    catAmount: {
      fontSize: 12,
      fontWeight: '800',
    },
  });
}

function actionStyles(theme: Theme) {
  return StyleSheet.create({
    container: {
      width: '100%',
    },
    innerCard: {
      borderRadius: 18,
      padding: 10,
      borderWidth: 1,
      borderColor: theme.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)',
      gap: 8,
    },
    desktopRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    item: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 6,
    },
    iconBox: {
      width: 32,
      height: 32,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    itemTitle: {
      fontSize: 12,
      fontWeight: '800',
    },
    itemMessage: {
      fontSize: 11,
      fontWeight: '500',
    },
  });
}
