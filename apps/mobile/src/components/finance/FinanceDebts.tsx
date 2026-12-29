import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Platform,
  Switch,
  Share,
  Pressable,
} from 'react-native';
import { useRouter } from 'expo-router';
import Animated, {
  FadeInDown,
  FadeInUp,
  Layout,
} from 'react-native-reanimated';
import * as Clipboard from 'expo-clipboard';
import { format } from 'date-fns';

import { useTheme } from '../../providers/ThemeProvider';
import { useResponsive } from '../../hooks/useResponsive';
import { haptics } from '../../utils/haptics';
import {
  appAlert,
  showActionSheetDialog,
  showConfirmDialog,
} from '../../utils/dialog';
import {
  useDebtSummary,
  useDebtDetails,
  useSettleDebt,
} from '../../hooks/useFinance';
import { safeFormatCurrency } from '../../utils/formatters';
import { APP_NAME } from '../../config/branding';

import { Card } from '../ui/Card';
import {
  CompactFilterToolbar,
  CompactFilterGroup,
} from '../ui/CompactFilterToolbar';
import { Typography } from '../ui/Typography';
import { AmountDisplay } from '../ui/AmountDisplay';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { InteractiveWrapper } from '../ui/InteractiveWrapper';
import { Container } from '../ui/Container';
import { Grid } from '../ui/Grid';
import { Avatar } from '../ui/Avatar';
import { ProgressBar } from '../ui/ProgressBar';
import AppIcon from '../common/AppIcon';
import GlobalLoader from '../common/GlobalLoader';
import { AddDebtModal } from './AddDebtModal';

import type { Theme } from '../../theme';

// ─── Constants ───────────────────────────────────────────────
const WEB = Platform.OS === 'web';

type DebtStatus =
  'pending' | 'initiated' | 'confirmed' | 'disputed' | 'settled';

const DEBT_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'lent', label: 'Money Lent' },
  { key: 'borrowed', label: 'Money Borrowed' },
  { key: 'pending', label: 'Pending' },
  { key: 'settled', label: 'Settled' },
];

// ─── Filter Tab Bar ──────────────────────────────────────────
function FilterTabBar({
  options,
  activeKey,
  onChange,
}: {
  options: { key: string; label: string }[];
  activeKey: string;
  onChange: (key: string) => void;
}) {
  return (
    <CompactFilterToolbar
      activeCount={activeKey === 'all' ? 0 : 1}
      onReset={() => onChange('all')}
      title="Debt record filters"
    >
      <CompactFilterGroup
        label="Record type or status"
        options={options.map(option => ({
          id: option.key,
          label: option.label,
        }))}
        value={activeKey}
        onChange={onChange}
      />
    </CompactFilterToolbar>
  );
}

// ─── Bento Summary Cards (3-in-1) ───────────────────────────
function BentoSummaryCards({
  netBalance,
  totalOwed,
  totalOwing,
  pendingOwed,
  pendingOwing,
}: {
  netBalance: number;
  totalOwed: number;
  totalOwing: number;
  pendingOwed: number;
  pendingOwing: number;
}) {
  const theme = useTheme();
  const { isMobile } = useResponsive();

  const isNetPositive = netBalance >= 0;

  const stats = [
    {
      icon: 'activity',
      iconBg: isNetPositive
        ? 'rgba(16, 185, 129, 0.12)'
        : 'rgba(239, 68, 68, 0.12)',
      iconColor: isNetPositive ? '#10B981' : '#EF4444',
      badgeLabel: isNetPositive ? 'SURPLUS' : 'DEFICIT',
      badgeColor: isNetPositive ? '#10B981' : '#EF4444',
      label: 'NET POSITION',
      amount: Math.abs(netBalance),
      variant: isNetPositive ? ('positive' as const) : ('negative' as const),
      subtitle: isNetPositive
        ? 'Overall receivable balance'
        : 'Overall payable balance',
    },
    {
      icon: 'arrow-down-left',
      iconBg: 'rgba(16, 185, 129, 0.12)',
      iconColor: '#10B981',
      badgeLabel: 'RECEIVABLE',
      badgeColor: '#10B981',
      label: 'MONEY LENT',
      amount: pendingOwed > 0 ? pendingOwed : totalOwed,
      variant: 'positive' as const,
      subtitle:
        pendingOwed > 0
          ? `${safeFormatCurrency(pendingOwed)} awaiting collection`
          : 'All cleared',
    },
    {
      icon: 'arrow-up-right',
      iconBg: 'rgba(239, 68, 68, 0.12)',
      iconColor: '#EF4444',
      badgeLabel: 'PAYABLE',
      badgeColor: '#EF4444',
      label: 'MONEY BORROWED',
      amount: pendingOwing > 0 ? pendingOwing : totalOwing,
      variant: 'negative' as const,
      subtitle:
        pendingOwing > 0
          ? `${safeFormatCurrency(pendingOwing)} remaining to repay`
          : 'All cleared',
    },
  ];

  const renderStat = (stat: any, index: number) => (
    <React.Fragment key={stat.label}>
      {index > 0 &&
        (isMobile ? (
          <View
            style={{
              height: 1,
              backgroundColor: theme.colors.border,
              marginVertical: theme.spacing[2],
            }}
          />
        ) : (
          <View
            style={{
              width: 1,
              alignSelf: 'stretch',
              backgroundColor: theme.colors.border,
              marginHorizontal: theme.spacing[4],
            }}
          />
        ))}
      <View style={{ flex: 1, gap: theme.spacing[2] }}>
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
              gap: theme.spacing[2],
            }}
          >
            <View
              style={{
                width: 34,
                height: 34,
                borderRadius: theme.borderRadius.full,
                backgroundColor: stat.iconBg,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <AppIcon
                name={stat.icon as any}
                size={15}
                color={stat.iconColor}
              />
            </View>
            <Typography
              variant="caption"
              weight="semibold"
              color="textSecondary"
              style={{ textTransform: 'uppercase', letterSpacing: 0.5 }}
            >
              {stat.label}
            </Typography>
          </View>
          <View
            style={{
              paddingHorizontal: 7,
              paddingVertical: 2,
              borderRadius: 6,
              backgroundColor: stat.iconBg,
            }}
          >
            <Typography
              variant="caption"
              weight="bold"
              style={{ color: stat.badgeColor, fontSize: 10 }}
            >
              {stat.badgeLabel}
            </Typography>
          </View>
        </View>
        <View style={{ paddingLeft: 42 }}>
          <AmountDisplay
            amount={stat.amount}
            currency="INR"
            size="lg"
            variant={stat.variant}
            showSign
          />
          <Typography
            variant="caption"
            color="textTertiary"
            style={{ marginTop: theme.spacing[1] }}
          >
            {stat.subtitle}
          </Typography>
        </View>
      </View>
    </React.Fragment>
  );

  return (
    <Animated.View entering={FadeInDown.delay(100).springify().damping(18)}>
      <Card variant="outlined" padding={20}>
        {isMobile ? (
          <View style={{ gap: theme.spacing[2] }}>
            {stats.map((stat, index) => renderStat(stat, index))}
          </View>
        ) : (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'stretch',
              width: '100%',
            }}
          >
            {stats.map((stat, index) => renderStat(stat, index))}
          </View>
        )}
      </Card>
    </Animated.View>
  );
}

// ─── Trip Balance Card ───────────────────────────────────────
function TripBalanceCard({
  trip,
  isSelected,
  onPress,
}: {
  trip: any;
  isSelected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const netTrip = trip.owed - trip.owing;
  const totalActivity = trip.owed + trip.owing;
  const progress = totalActivity > 0 ? (trip.owed / totalActivity) * 100 : 50;

  return (
    <Animated.View
      entering={FadeInDown.springify().damping(18)}
      layout={Layout.springify()}
    >
      <InteractiveWrapper onPress={onPress}>
        <Card
          variant="outlined"
          padding={20}
          style={
            isSelected
              ? { borderWidth: 1.5, borderColor: theme.colors.accent }
              : undefined
          }
        >
          <View style={{ gap: theme.spacing[3] }}>
            {/* Header */}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.spacing[3],
              }}
            >
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: theme.borderRadius.xl,
                  backgroundColor: theme.colors.surfaceElevated,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <AppIcon name="map" size={20} color={theme.colors.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Typography
                  variant="body"
                  weight="bold"
                  color="textPrimary"
                  numberOfLines={1}
                >
                  {trip.tripName || 'Unnamed Trip'}
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  {trip.transactionCount || 0} transactions
                </Typography>
              </View>
              <AmountDisplay
                amount={Math.abs(netTrip)}
                currency="INR"
                size="md"
                variant={netTrip >= 0 ? 'positive' : 'negative'}
                showSign
              />
            </View>

            {/* Progress */}
            <View style={{ gap: theme.spacing[1] }}>
              <ProgressBar
                progress={progress / 100}
                height={6}
                variant={netTrip >= 0 ? 'success' : 'danger'}
              />
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                }}
              >
                <AmountDisplay
                  amount={trip.owed}
                  currency="INR"
                  size="sm"
                  compact
                  variant="positive"
                />
                <AmountDisplay
                  amount={trip.owing}
                  currency="INR"
                  size="sm"
                  compact
                  variant="negative"
                />
              </View>
            </View>
          </View>
        </Card>
      </InteractiveWrapper>
    </Animated.View>
  );
}

// ─── Person Card ─────────────────────────────────────────────
function PersonCard({ user }: { user: any }) {
  const theme = useTheme();
  const router = useRouter();
  const netUser = user.owes - user.owed;
  const isOwed = netUser >= 0;
  const absNet = Math.abs(netUser);

  return (
    <Animated.View
      entering={FadeInDown.springify().damping(18)}
      layout={Layout.springify()}
    >
      <Card variant="outlined" padding={20}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.spacing[3],
          }}
        >
          <Avatar
            url={user.photoURL}
            fallback={user.name?.charAt(0).toUpperCase() || '?'}
            size="lg"
          />
          <View style={{ flex: 1 }}>
            <Typography
              variant="body"
              weight="bold"
              color="textPrimary"
              numberOfLines={1}
            >
              {user.name || 'Unknown'}
            </Typography>
            <Typography
              variant="bodySm"
              weight="semibold"
              color={isOwed ? 'success' : 'danger'}
            >
              {isOwed ? 'Owes you ' : 'You owe '} {safeFormatCurrency(absNet)}
            </Typography>
          </View>
          {absNet > 0 && (
            <Button
              title={isOwed ? 'Remind' : 'Settle'}
              variant={isOwed ? 'outline' : 'primary'}
              size="sm"
              onPress={() => {
                haptics.medium();
                if (isOwed) {
                  const msg = `Hey ${user.name || 'Friend'}, gentle reminder about the ${safeFormatCurrency(absNet)} outstanding balance on ${APP_NAME}. Let me know when you can settle!`;
                  Clipboard.setStringAsync(msg);
                  appAlert(
                    'Reminder Copied',
                    'Reminder message copied to clipboard! You can paste it in WhatsApp or SMS.',
                  );
                } else {
                  router.push('/(app)/settlements' as any);
                }
              }}
            />
          )}
        </View>
      </Card>
    </Animated.View>
  );
}

// ─── Transaction Card ────────────────────────────────────────
function TransactionCard({
  debt,
  onSettle,
  onRemind,
  isSettling,
}: {
  debt: any;
  onSettle: (debtId: string, name: string, amount: number) => void;
  onRemind: (debt: any) => void;
  isSettling: boolean;
}) {
  const theme = useTheme();
  const isFromUser = debt.fromName === 'You';
  const isToUser = debt.toName === 'You';
  const lentFlag = debt.type ? debt.type === 'lent' : isToUser;

  let otherPersonName = debt.name;
  if (isFromUser) otherPersonName = debt.toName;
  else if (isToUser) otherPersonName = debt.fromName;
  else otherPersonName = lentFlag ? debt.fromName : debt.toName;

  const amount = Number(debt.amountBase || debt.amount || 0);
  const status = debt.status as DebtStatus;
  const isSettled = status === 'settled';
  const title =
    debt.reason || debt.tripId?.title || debt.tripTitle || 'Personal Debt';
  const dateFormatted = debt.createdAt
    ? format(new Date(debt.createdAt), 'dd MMM yyyy')
    : '';

  return (
    <Animated.View
      entering={FadeInDown.springify().damping(18)}
      layout={Layout.springify()}
    >
      <Card variant="outlined" padding={20}>
        <View style={{ gap: theme.spacing[3] }}>
          {/* Main Info Row */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.spacing[3],
            }}
          >
            {/* Icon */}
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: theme.borderRadius.full,
                backgroundColor: theme.colors.surfaceElevated,
                borderWidth: 1,
                borderColor: theme.colors.border,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <AppIcon
                name={lentFlag ? 'arrow-down-left' : 'arrow-up-right'}
                size={20}
                color={lentFlag ? theme.colors.positive : theme.colors.negative}
              />
            </View>

            {/* Info */}
            <View style={{ flex: 1 }}>
              <View
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
              >
                <Typography
                  variant="caption"
                  weight="bold"
                  color={lentFlag ? 'success' : 'danger'}
                  style={{ textTransform: 'uppercase', letterSpacing: 0.5 }}
                >
                  {lentFlag ? 'Lent to' : 'Borrowed from'}
                </Typography>
              </View>
              <Typography
                variant="body"
                weight="bold"
                color="textPrimary"
                numberOfLines={1}
              >
                {otherPersonName || 'Unknown'}
              </Typography>
              <Typography
                variant="caption"
                color="textSecondary"
                numberOfLines={1}
              >
                {title}
                {dateFormatted ? ` · ${dateFormatted}` : ''}
              </Typography>
            </View>

            {/* Amount + Status */}
            <View style={{ alignItems: 'flex-end', gap: theme.spacing[1] }}>
              <AmountDisplay
                amount={amount}
                currency="INR"
                size="sm"
                variant={lentFlag ? 'positive' : 'negative'}
                showSign
              />
              <Badge
                label={
                  isSettled
                    ? 'Settled ✓'
                    : lentFlag
                      ? 'Awaiting Return'
                      : 'To Repay'
                }
                variant={
                  isSettled ? 'success' : lentFlag ? 'warning' : 'danger'
                }
              />
            </View>
          </View>

          {/* Action Row - Settle & Remind Buttons */}
          {!isSettled && (
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'flex-end',
                alignItems: 'center',
                gap: theme.spacing[2],
                paddingTop: theme.spacing[2],
                borderTopWidth: 1,
                borderTopColor: theme.colors.border,
              }}
            >
              {lentFlag && (
                <Pressable
                  onPress={() => onRemind(debt)}
                  style={({ pressed }) => [
                    debtsActionStyles.btnSecondary,
                    {
                      borderColor: theme.colors.border,
                      backgroundColor: theme.colors.surfaceElevated,
                    },
                    pressed && { opacity: 0.7 },
                  ]}
                  hitSlop={4}
                >
                  <AppIcon
                    name="bell"
                    size={13}
                    color={theme.colors.textSecondary}
                  />
                  <Typography
                    variant="caption"
                    weight="bold"
                    color="textSecondary"
                  >
                    Remind
                  </Typography>
                </Pressable>
              )}

              <Pressable
                onPress={() =>
                  onSettle(debt._id, otherPersonName || 'Friend', amount)
                }
                disabled={isSettling}
                style={({ pressed }) => [
                  debtsActionStyles.btnPrimary,
                  { backgroundColor: theme.colors.accent },
                  pressed && { opacity: 0.8 },
                ]}
                hitSlop={4}
              >
                <AppIcon name="check" size={13} color={theme.colors.accentOn} />
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{ color: theme.colors.accentOn }}
                >
                  Mark Settled
                </Typography>
              </Pressable>
            </View>
          )}
        </View>
      </Card>
    </Animated.View>
  );
}

// ─── Main Component ──────────────────────────────────────────
export function FinanceDebts() {
  const theme = useTheme();
  const { isDesktop, width } = useResponsive();

  const [refreshing, setRefreshing] = useState(false);
  const [selectedTrip, setSelectedTrip] = useState<string | undefined>(
    undefined,
  );
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [showAddDebtModal, setShowAddDebtModal] = useState(false);
  const [includeTrips, setIncludeTrips] = useState(true);

  const {
    data: summaryData,
    isLoading: summaryLoading,
    refetch: refetchSummary,
  } = useDebtSummary({ includeTrips });
  const {
    data: detailsData,
    isLoading: detailsLoading,
    refetch: refetchDetails,
  } = useDebtDetails({
    tripId: selectedTrip,
    status:
      selectedStatus === 'pending' || selectedStatus === 'settled'
        ? (selectedStatus as DebtStatus)
        : undefined,
    includeTrips,
  });

  const { mutate: settleDebt, isPending: isSettling } = useSettleDebt();

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    haptics.light();
    await Promise.all([refetchSummary(), refetchDetails()]);
    setRefreshing(false);
  }, [refetchSummary, refetchDetails]);

  const handleSettle = useCallback(
    (debtId: string, name: string, amount: number) => {
      haptics.medium();
      showConfirmDialog({
        title: 'Settle Debt',
        message: `Mark debt of ₹${amount.toLocaleString('en-IN')} with ${name} as fully settled?`,
        confirmLabel: 'Mark Settled',
        onConfirm: () => {
          settleDebt(debtId, {
            onSuccess: () => {
              haptics.success();
              appAlert(
                'Settled!',
                `Debt with ${name} has been marked as settled.`,
              );
              refetchSummary();
              refetchDetails();
            },
            onError: (err: any) => {
              appAlert('Error', err?.message || 'Failed to settle debt.');
            },
          });
        },
      });
    },
    [settleDebt, refetchSummary, refetchDetails],
  );

  const handleRemind = useCallback(async (debt: any) => {
    haptics.light();
    const isFromUser = debt.fromName === 'You';
    const isToUser = debt.toName === 'You';
    const otherPersonName = isFromUser
      ? debt.toName
      : isToUser
        ? debt.fromName
        : debt.name || 'Friend';
    const amount = Number(debt.amountBase || debt.amount || 0);
    const reason = debt.reason || debt.tripName || 'our shared expense';
    const message = `Hey ${otherPersonName}! Friendly reminder regarding the ₹${amount.toLocaleString('en-IN')} for "${reason}" via ${APP_NAME}. Let me know once you're able to settle!`;

    showActionSheetDialog({
      title: 'Send Reminder',
      message: `Remind ${otherPersonName} about ₹${amount.toLocaleString('en-IN')}?`,
      options: [
        {
          label: 'Copy Message',
          icon: 'copy',
          onPress: async () => {
            try {
              await Clipboard.setStringAsync(message);
              haptics.success();
              appAlert('Copied!', 'Reminder message copied to clipboard.');
            } catch {
              // fallback
            }
          },
        },
        {
          label: 'Share / WhatsApp',
          icon: 'share-2',
          onPress: async () => {
            try {
              if (Platform.OS === 'web') {
                const url = `https://wa.me/?text=${encodeURIComponent(message)}`;
                if (typeof window !== 'undefined') {
                  window.open(url, '_blank');
                }
              } else {
                await Share.share({ message });
              }
            } catch {
              await Clipboard.setStringAsync(message);
              appAlert('Copied!', 'Reminder message copied to clipboard.');
            }
          },
        },
      ],
    });
  }, []);

  const summary = summaryData || {};
  const details = detailsData || {};
  const rawTransactions = details?.transactions || [];

  const transactions = useMemo(() => {
    if (selectedStatus === 'lent') {
      return rawTransactions.filter(
        (d: any) => d.type === 'lent' || d.toName === 'You',
      );
    }
    if (selectedStatus === 'borrowed') {
      return rawTransactions.filter(
        (d: any) => d.type === 'borrowed' || d.fromName === 'You',
      );
    }
    if (selectedStatus === 'pending') {
      return rawTransactions.filter((d: any) => d.status === 'pending');
    }
    if (selectedStatus === 'settled') {
      return rawTransactions.filter((d: any) => d.status === 'settled');
    }
    return rawTransactions;
  }, [rawTransactions, selectedStatus]);

  const totalOwed = summary?.totalOwed || 0;
  const totalOwing = summary?.totalOwing || 0;
  const byTrip = summary?.byTrip || [];
  const byUser = summary?.byUser || [];
  const netBalance = totalOwed - totalOwing;
  const hasDebts = totalOwed > 0 || totalOwing > 0;

  const isLoading = summaryLoading || detailsLoading;
  const gridCols = isDesktop ? (width >= 1200 ? 3 : 2) : 1;

  if (isLoading && !refreshing) {
    return (
      <View style={styles.centerContainer}>
        <GlobalLoader
          variant="inline"
          size="large"
          color={theme.colors.accent}
        />
        <Typography
          variant="bodySm"
          color="textSecondary"
          style={{ marginTop: theme.spacing[3] }}
        >
          Loading balances…
        </Typography>
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: theme.spacing['5xl'] }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.accent}
            colors={[theme.colors.accent]}
            progressBackgroundColor={theme.colors.surface}
          />
        }
      >
        <Container maxWidth={WEB ? 1200 : undefined}>
          <View style={{ gap: theme.spacing[6] }}>
            {/* Header */}
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
              }}
            >
              <View>
                <Typography
                  variant="h2"
                  weight="extrabold"
                  color="textPrimary"
                  style={{ letterSpacing: -0.5 }}
                >
                  Debts
                </Typography>
                <Typography
                  variant="bodySm"
                  color="textSecondary"
                  style={{ marginTop: theme.spacing[1] }}
                >
                  {hasDebts
                    ? 'Track money lent and borrowed with friends'
                    : 'All settled up!'}
                </Typography>
              </View>
              <Button
                title="Add Debt"
                variant="primary"
                size="md"
                onPress={() => {
                  haptics.light();
                  setShowAddDebtModal(true);
                }}
                leftIcon={
                  <AppIcon
                    name="plus"
                    size={16}
                    color={theme.colors.accentOn}
                  />
                }
              />
            </View>

            {/* Toggle */}
            <Card variant="outlined" padding={16}>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.spacing[3],
                  }}
                >
                  <View
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: theme.borderRadius.full,
                      backgroundColor: theme.colors.surfaceElevated,
                      borderWidth: 1,
                      borderColor: theme.colors.border,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <AppIcon name="map" size={16} color={theme.colors.accent} />
                  </View>
                  <View>
                    <Typography
                      variant="bodySm"
                      weight="semibold"
                      color="textPrimary"
                    >
                      Include Trip Expenses
                    </Typography>
                    <Typography variant="caption" color="textTertiary">
                      Show trip-related split debts
                    </Typography>
                  </View>
                </View>
                <Switch
                  value={includeTrips}
                  onValueChange={val => {
                    haptics.light();
                    setIncludeTrips(val);
                  }}
                  trackColor={{
                    false: theme.colors.border,
                    true: theme.colors.accent,
                  }}
                  thumbColor="#FFF"
                />
              </View>
            </Card>

            {/* Summary Cards */}
            <BentoSummaryCards
              netBalance={netBalance}
              totalOwed={totalOwed}
              totalOwing={totalOwing}
              pendingOwed={summary?.pendingOwed || 0}
              pendingOwing={summary?.pendingOwing || 0}
            />

            {/* Trip Balances */}
            {byTrip.length > 0 && (
              <View style={{ gap: theme.spacing[3] }}>
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <Typography
                    variant="h3"
                    weight="extrabold"
                    color="textPrimary"
                    style={{ letterSpacing: -0.5 }}
                  >
                    Trip Balances
                  </Typography>
                  {selectedTrip && (
                    <InteractiveWrapper
                      onPress={() => {
                        haptics.light();
                        setSelectedTrip(undefined);
                      }}
                    >
                      <View
                        style={{
                          paddingVertical: theme.spacing[1],
                          paddingHorizontal: theme.spacing[2],
                        }}
                      >
                        <Typography
                          variant="bodySm"
                          weight="bold"
                          color="primary"
                        >
                          Clear Filter
                        </Typography>
                      </View>
                    </InteractiveWrapper>
                  )}
                </View>
                <Grid cols={gridCols} gap={theme.spacing[3]}>
                  {byTrip.map((trip: any) => (
                    <TripBalanceCard
                      key={trip.tripId}
                      trip={trip}
                      isSelected={selectedTrip === trip.tripId}
                      onPress={() => {
                        haptics.light();
                        setSelectedTrip(
                          selectedTrip === trip.tripId
                            ? undefined
                            : trip.tripId,
                        );
                      }}
                    />
                  ))}
                </Grid>
              </View>
            )}

            {/* People */}
            {byUser.length > 0 && (
              <View style={{ gap: theme.spacing[3] }}>
                <Typography
                  variant="h3"
                  weight="extrabold"
                  color="textPrimary"
                  style={{ letterSpacing: -0.5 }}
                >
                  Active Contacts
                </Typography>
                <View style={{ gap: theme.spacing[3] }}>
                  {byUser.map((user: any) => (
                    <PersonCard key={user.userId} user={user} />
                  ))}
                </View>
              </View>
            )}

            {/* Transactions */}
            {(rawTransactions.length > 0 || selectedStatus !== 'all') && (
              <View style={{ gap: theme.spacing[3] }}>
                <Typography
                  variant="h3"
                  weight="extrabold"
                  color="textPrimary"
                  style={{ letterSpacing: -0.5 }}
                >
                  Records ({transactions.length})
                </Typography>
                <FilterTabBar
                  options={DEBT_FILTERS}
                  activeKey={selectedStatus}
                  onChange={setSelectedStatus}
                />
                {transactions.length === 0 && (
                  <EmptyState
                    icon="filter"
                    title="No matching debt records"
                    description="Change or reset the record filter to see other records."
                    actionLabel="Clear record filter"
                    onAction={() => setSelectedStatus('all')}
                  />
                )}
                <View style={{ gap: theme.spacing[3] }}>
                  {transactions.map((debt: any) => (
                    <TransactionCard
                      key={debt._id}
                      debt={debt}
                      onSettle={handleSettle}
                      onRemind={handleRemind}
                      isSettling={isSettling}
                    />
                  ))}
                </View>
              </View>
            )}

            {/* Empty State */}
            {!hasDebts && (
              <Animated.View
                entering={FadeInUp.delay(200).springify().damping(18)}
              >
                <EmptyState
                  icon="check-circle"
                  title="All Settled Up!"
                  description="You have no pending debts or money owed. Keep it up!"
                  actionLabel="Add Debt"
                  onAction={() => {
                    haptics.light();
                    setShowAddDebtModal(true);
                  }}
                />
              </Animated.View>
            )}
          </View>
        </Container>
      </ScrollView>

      <AddDebtModal
        visible={showAddDebtModal}
        onClose={() => setShowAddDebtModal(false)}
      />
    </View>
  );
}

// ─── Styles ──────────────────────────────────────────────────
const styles = StyleSheet.create({
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
  },
});

const debtsActionStyles = StyleSheet.create({
  btnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  btnSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
  },
});
