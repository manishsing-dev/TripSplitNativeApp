import React from 'react';
import {
  View,
  Text,
  Platform,
  useWindowDimensions,
  Pressable,
  PressableStateCallbackType,
  Image,
  ImageBackground,
} from 'react-native';
import { format } from 'date-fns';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../../../providers/ThemeProvider';
import { GlassCard } from '../../ui/GlassCard';
import { Badge } from '../../ui/Badge';
import { getStopCoverImage } from '../../../utils/tripImage';
import { useStyles } from './tripStyles';

export type WebPressableState = PressableStateCallbackType & {
  hovered?: boolean;
};

export const chatEnabled = process.env.EXPO_PUBLIC_CONNECT_QA === 'true';

export const TABS = [
  'Overview',
  'Planner',
  'Expenses',
  'Stops',
  'Members',
  'Settle',
  'Explore',
  ...(chatEnabled ? ['Chat'] : []),
];

export const TRIP_NAV_TABS = [
  {
    key: 0,
    label: 'Overview',
    icon: 'layout-grid',
    desc: 'Summary & quick stats',
  },
  { key: 1, label: 'Planner', icon: 'calendar', desc: 'Schedule & itinerary' },
  { key: 2, label: 'Expenses', icon: 'receipt', desc: 'Split bills & records' },
  { key: 3, label: 'Stops', icon: 'map-pin', desc: 'Destinations & places' },
  { key: 4, label: 'Members', icon: 'users', desc: 'Travelers & permissions' },
  {
    key: 5,
    label: 'Settle Up',
    icon: 'circle-check',
    desc: 'Balances & settlements',
  },
  {
    key: 6,
    label: 'Explore',
    icon: 'compass',
    desc: 'Local stays, food & activities',
  },
  ...(chatEnabled
    ? [{ key: 7, label: 'Chat', icon: 'message-circle', desc: 'Trip messages' }]
    : []),
];

export const DEFAULT_COVER =
  'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2';

export const getCategoryIconAndColor = (category?: string) => {
  const cat = (category || '').toLowerCase();
  if (
    cat.includes('food') ||
    cat.includes('drink') ||
    cat.includes('restaurant') ||
    cat.includes('dining')
  ) {
    return { icon: 'coffee', color: '#10B981', bg: 'rgba(16, 185, 129, 0.15)' };
  }
  if (
    cat.includes('transport') ||
    cat.includes('cab') ||
    cat.includes('taxi') ||
    cat.includes('fuel') ||
    cat.includes('train')
  ) {
    return {
      icon: 'compass',
      color: '#3B82F6',
      bg: 'rgba(59, 130, 246, 0.15)',
    };
  }
  if (
    cat.includes('hotel') ||
    cat.includes('stay') ||
    cat.includes('room') ||
    cat.includes('airbnb')
  ) {
    return { icon: 'home', color: '#8B5CF6', bg: 'rgba(139, 92, 246, 0.15)' };
  }
  if (
    cat.includes('activity') ||
    cat.includes('tour') ||
    cat.includes('ticket') ||
    cat.includes('fun')
  ) {
    return { icon: 'smile', color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.15)' };
  }
  if (
    cat.includes('shop') ||
    cat.includes('grocer') ||
    cat.includes('market')
  ) {
    return {
      icon: 'shopping-bag',
      color: '#EC4899',
      bg: 'rgba(236, 72, 153, 0.15)',
    };
  }
  return {
    icon: 'credit-card',
    color: '#6366F1',
    bg: 'rgba(99, 102, 241, 0.15)',
  };
};

// ============================================================
// Functional Components: Member Row & Stop Card
// ============================================================
export function MemberRow({
  member,
  currencySymbol,
  settlementTransactions,
  settlementBalancesAvailable = false,
}: {
  member: any;
  currencySymbol: string;
  settlementTransactions?: any[];
  settlementBalancesAvailable?: boolean;
}) {
  const styles = useStyles();
  const theme = useTheme();

  const hasSettlement =
    settlementBalancesAvailable && Array.isArray(settlementTransactions);

  let netBalance = (member.totalPaidBase || 0) - (member.totalOwesBase || 0);
  let isSettled = false;

  if (hasSettlement) {
    const pendingToPay = (settlementTransactions ?? [])
      .filter((t: any) => t.from === member.userId && t.status !== 'confirmed')
      .reduce((sum: number, t: any) => sum + (t.amountBase || 0), 0);

    const pendingToReceive = (settlementTransactions ?? [])
      .filter((t: any) => t.to === member.userId && t.status !== 'confirmed')
      .reduce((sum: number, t: any) => sum + (t.amountBase || 0), 0);

    const netPending = pendingToReceive - pendingToPay;
    netBalance = netPending;
    isSettled = pendingToPay === 0 && pendingToReceive === 0;
  }

  const isPositive = netBalance > 0.01;
  const isNegative = netBalance < -0.01;

  return (
    <GlassCard style={styles.memberCard} intensity={theme.isDark ? 15 : 8}>
      <View style={styles.memberCardTop}>
        <View style={styles.memberCardAvatarWrap}>
          {member.photoURL ? (
            <Image
              source={{ uri: member.photoURL }}
              style={styles.memberAvatarImg}
            />
          ) : (
            <View
              style={[styles.memberAvatar, { backgroundColor: 'transparent' }]}
            >
              <Text
                style={[styles.memberInitial, { color: theme.colors.primary }]}
              >
                {member.displayName?.charAt(0)?.toUpperCase() || '?'}
              </Text>
            </View>
          )}
        </View>
        <View style={styles.memberCardInfo}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text
              style={[styles.memberName, { color: theme.colors.textPrimary }]}
            >
              {member.displayName}
            </Text>
            {member.role === 'admin' && (
              <Badge label="Admin" variant="primary" />
            )}
          </View>
          <Text
            style={[styles.memberRole, { color: theme.colors.textSecondary }]}
          >
            {member.role}
          </Text>
        </View>

        <View style={{ alignItems: 'flex-end' }}>
          <Text
            style={[
              styles.memberBalanceText,
              {
                color: isSettled
                  ? theme.colors.success
                  : isPositive
                    ? theme.colors.success
                    : isNegative
                      ? theme.colors.danger
                      : theme.colors.textSecondary,
              },
            ]}
          >
            {!settlementBalancesAvailable
              ? '—'
              : isSettled
                ? `${currencySymbol}0`
                : `${isPositive ? '+' : '-'}${currencySymbol}${Math.abs(netBalance).toLocaleString()}`}
          </Text>
          <Text
            style={[
              styles.memberBalanceLabel,
              {
                color: isSettled
                  ? theme.colors.success
                  : theme.colors.textTertiary,
              },
            ]}
          >
            {!settlementBalancesAvailable
              ? 'balance unavailable'
              : isSettled
                ? 'settled'
                : isPositive
                  ? 'gets back'
                  : 'owes'}
          </Text>
        </View>
      </View>

      <View style={styles.memberCardBottom}>
        <View style={{ flex: 1 }}>
          <Text
            style={[
              styles.memberStatLabel,
              { color: theme.colors.textTertiary },
            ]}
          >
            Paid
          </Text>
          <Text
            style={[
              styles.memberStatValue,
              { color: theme.colors.textPrimary },
            ]}
          >
            {currencySymbol}
            {(member.totalPaidBase || 0).toLocaleString()}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text
            style={[
              styles.memberStatLabel,
              { color: theme.colors.textTertiary },
            ]}
          >
            {!settlementBalancesAvailable
              ? 'Balance'
              : isSettled
                ? 'Status'
                : isNegative
                  ? 'To Pay'
                  : 'Gets Back'}
          </Text>
          <Text
            style={[
              styles.memberStatValue,
              {
                color: isSettled
                  ? theme.colors.success
                  : theme.colors.textPrimary,
              },
            ]}
          >
            {!settlementBalancesAvailable
              ? 'Unavailable'
              : isSettled
                ? 'Settled'
                : `${currencySymbol}${Math.abs(netBalance).toLocaleString()}`}
          </Text>
        </View>
      </View>
    </GlassCard>
  );
}

export function StopCard({
  stop,
  onPress,
  index,
  tripTitle,
}: {
  stop: any;
  onPress: () => void;
  index: number;
  tripTitle?: string;
}) {
  const styles = useStyles();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const isWebDesktop = Platform.OS === 'web' && width > 768;

  const budget = stop.budgetBase || 0;
  const spent = stop.totalSpentBase || 0;
  let progressPercent = 0;
  if (budget > 0) {
    progressPercent = Math.min((spent / budget) * 100, 100);
  } else if (spent > 0) {
    progressPercent = 100;
  }

  return (
    <Pressable
      style={({ hovered, pressed }: WebPressableState) => [
        styles.stopCard,
        { width: '100%', height: 220 },
        Platform.OS === 'web' && hovered && styles.hoverLift,
        pressed && { transform: [{ scale: 0.98 }] },
      ]}
      onPress={onPress}
    >
      <ImageBackground
        source={{ uri: getStopCoverImage(stop, tripTitle) }}
        style={styles.stopCardBg}
        imageStyle={{ borderRadius: 16 }}
      >
        <LinearGradient
          colors={['rgba(0,0,0,0.1)', 'rgba(0,0,0,0.4)', 'rgba(15,23,42,0.95)']}
          locations={[0, 0.4, 1]}
          style={styles.stopCardGradient}
        />
        <View style={styles.stopCardContent}>
          <View style={styles.stopCardTopRow}>
            <View style={styles.stopCardNumberBadge}>
              <Text style={styles.stopCardNumberText}>{index + 1}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.stopCardTitle} numberOfLines={1}>
                {stop.name}
              </Text>
              <Text
                style={styles.stopCardDates}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {format(new Date(stop.startDate), 'MMM d')} –{' '}
                {format(new Date(stop.endDate), 'MMM d')}
              </Text>
            </View>
          </View>

          <View style={styles.stopCardBottomRow}>
            <View style={styles.stopStatsRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.stopStatLabel}>Expenses</Text>
                <Text
                  style={styles.stopStatValue}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {stop.expenseCount}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.stopStatLabel}>Spent</Text>
                <Text
                  style={styles.stopStatValue}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {stop.baseCurrency === 'INR' ? '₹' : ''}
                  {stop.totalSpentBase.toLocaleString()}
                </Text>
              </View>
            </View>

            <View style={styles.stopProgressRow}>
              <View
                style={[
                  styles.stopProgressBarBg,
                  { backgroundColor: 'rgba(255,255,255,0.15)' },
                ]}
              >
                <View
                  style={[
                    styles.stopProgressBarFill,
                    {
                      width: `${progressPercent}%`,
                      backgroundColor:
                        progressPercent > 90
                          ? theme.colors.danger
                          : theme.colors.secondary,
                    },
                  ]}
                />
              </View>
              <Text
                style={[
                  styles.stopProgressText,
                  { color: 'rgba(255,255,255,0.7)' },
                ]}
              >
                {progressPercent.toFixed(0)}%
              </Text>
            </View>
          </View>
        </View>
      </ImageBackground>
    </Pressable>
  );
}
