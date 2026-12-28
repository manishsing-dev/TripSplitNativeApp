import React, { useCallback, useMemo } from 'react';
import {
  ActivityIndicator,
  View,
  StyleSheet,
  Pressable,
  ScrollView,
  Platform,
  useWindowDimensions,
  TouchableOpacity,
  Image,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { expenseAuditTripId } from '../../../utils/expenseAuditHistory';
import { ExpenseAuditHistoryPanel } from '../../expenses/ExpenseAuditHistoryPanel';
import { Typography } from '../../ui/Typography';
import { Avatar } from '../../ui/Avatar';
import { BottomSheet } from '../../ui/BottomSheet';
import { showConfirmDialog } from '../../../utils/dialog';
import { useTheme } from '../../../providers/ThemeProvider';
import { useAuthStore } from '../../../stores/auth.store';
import { useDeleteExpensePermanent, useExpense } from '../../../hooks';
import { showToast } from '../../../utils/toast';
import AppIcon from '../../common/AppIcon';
import { haptics } from '../../../utils/haptics';

function getIsMobile(w: number): boolean {
  if (Platform.OS !== 'web') return true;
  return w < 768;
}

const CATEGORY_MAP: Record<
  string,
  { icon: string; color: string; emoji: string; label: string; bg: string }
> = {
  food: {
    icon: 'utensils',
    color: '#F59E0B',
    emoji: '🍽️',
    label: 'Food & Dining',
    bg: 'rgba(245, 158, 11, 0.12)',
  },
  dining: {
    icon: 'utensils',
    color: '#F59E0B',
    emoji: '🍽️',
    label: 'Food & Dining',
    bg: 'rgba(245, 158, 11, 0.12)',
  },
  transport: {
    icon: 'car',
    color: '#06B6D4',
    emoji: '🚗',
    label: 'Transport',
    bg: 'rgba(6, 182, 212, 0.12)',
  },
  travel: {
    icon: 'navigation',
    color: '#06B6D4',
    emoji: '✈️',
    label: 'Travel',
    bg: 'rgba(6, 182, 212, 0.12)',
  },
  stay: {
    icon: 'home',
    color: '#8B5CF6',
    emoji: '🏨',
    label: 'Stay',
    bg: 'rgba(139, 92, 246, 0.12)',
  },
  accommodation: {
    icon: 'home',
    color: '#8B5CF6',
    emoji: '🏨',
    label: 'Stay',
    bg: 'rgba(139, 92, 246, 0.12)',
  },
  health: {
    icon: 'activity',
    color: '#EF4444',
    emoji: '💊',
    label: 'Health',
    bg: 'rgba(239, 68, 68, 0.12)',
  },
  shopping: {
    icon: 'shopping-bag',
    color: '#EC4899',
    emoji: '🛍️',
    label: 'Shopping',
    bg: 'rgba(236, 72, 153, 0.12)',
  },
  entertainment: {
    icon: 'film',
    color: '#F43F5E',
    emoji: '🎬',
    label: 'Entertainment',
    bg: 'rgba(244, 63, 94, 0.12)',
  },
  activity: {
    icon: 'compass',
    color: '#10B981',
    emoji: '🎯',
    label: 'Activities',
    bg: 'rgba(16, 185, 129, 0.12)',
  },
  activities: {
    icon: 'compass',
    color: '#10B981',
    emoji: '🎯',
    label: 'Activities',
    bg: 'rgba(16, 185, 129, 0.12)',
  },
  other: {
    icon: 'file-text',
    color: '#64748B',
    emoji: '📌',
    label: 'Other',
    bg: 'rgba(100, 116, 139, 0.12)',
  },
};

const getSplitTypeLabel = (type?: string) => {
  switch ((type || '').toLowerCase()) {
    case 'percentage':
      return 'By Percent';
    case 'shares':
      return 'By Shares';
    case 'exact':
      return 'Exact Split';
    case 'adjustment':
      return 'Adjustment';
    case 'equal':
    default:
      return 'Equal Split';
  }
};

export interface ExpenseDetailsModalProps {
  expense: any | null;
  onClose: () => void;
}

export function ExpenseDetailsModal({
  expense: propExpense,
  onClose,
}: ExpenseDetailsModalProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const currentUser = useAuthStore(s => s.user);
  const propExpenseId = propExpense?._id || propExpense?.id || '';
  const { data: fetchedExpense, isLoading: isDetailLoading } =
    useExpense(propExpenseId);
  const expense = useMemo(
    () =>
      fetchedExpense
        ? { ...(propExpense || {}), ...fetchedExpense }
        : propExpense,
    [fetchedExpense, propExpense],
  );
  const currentUserId = currentUser?._id || expense?.currentUserId;
  const { mutate: deleteExpense, isPending: isDeleting } =
    useDeleteExpensePermanent();

  // Reactive dimensions
  const { width: windowWidth } = useWindowDimensions();

  const isMobile = getIsMobile(windowWidth);
  const isNativeMobile = Platform.OS !== 'web';

  const closeSheet = useCallback(() => {
    onClose();
  }, [onClose]);

  const handleDelete = useCallback(() => {
    haptics.medium();
    const expenseId = expense?._id || expense?.id;
    if (!expenseId) return;

    const executeDelete = () => {
      deleteExpense(expenseId, {
        onSuccess: () => {
          closeSheet();
        },
        onError: (err: any) => {
          showToast.fromError(err, 'Failed to Delete Expense');
        },
      });
    };

    if (Platform.OS === 'web') {
      if (
        typeof window !== 'undefined' &&
        window.confirm(
          'Are you sure you want to permanently delete this expense? This action will recalculate all member balances.',
        )
      ) {
        executeDelete();
      }
    } else {
      showConfirmDialog({
        title: 'Delete Expense',
        message:
          'Are you sure you want to permanently delete this expense? This action cannot be undone and will recalculate balances.',
        confirmLabel: 'Delete',
        destructive: true,
        onConfirm: executeDelete,
      });
    }
  }, [expense, deleteExpense, closeSheet]);

  if (!expense) return null;

  // Resolve Payer & User details
  const payerName =
    expense.payer?.displayName ||
    expense.paidByName ||
    (typeof expense.paidBy === 'object' ? expense.paidBy?.displayName : null) ||
    'Unknown';
  const payerAvatar =
    expense.payer?.photoURL ||
    (typeof expense.paidBy === 'object' ? expense.paidBy?.photoURL : undefined);
  const payerId =
    expense.payer?._id ||
    expense.payer?.id ||
    (typeof expense.paidBy === 'object' ? expense.paidBy?._id : expense.paidBy);
  const isYouPayer = expense.youArePayer ?? payerId === currentUserId;

  // Resolve Category
  const categoryKey = (expense.category || 'other').toLowerCase();
  const catConfig = CATEGORY_MAP[categoryKey] || CATEGORY_MAP.other;

  // Resolve Splits
  const splitsList = expense.splits || [];
  const totalSplitCount = expense.splitCount ?? splitsList.length;
  const mySplit = splitsList.find((s: any) => {
    const sId =
      s.userId?._id || s.userId?.id || s.userId || s.user?._id || s.user?.id;
    return sId === currentUserId;
  });

  const yourShareAmount =
    mySplit?.amountLocal ??
    mySplit?.amount ??
    expense.yourShare?.amountLocal ??
    expense.yourShare?.amount ??
    0;
  const isMySharePaid =
    mySplit?.isPaid ?? expense.yourShare?.isPaid ?? (isYouPayer ? true : false);

  // Formatted currency helper
  const formatCurrency = (amount: number | string) => {
    const num = parseFloat(String(amount).replace(/[^0-9.-]+/g, '')) || 0;
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: expense.localCurrency || 'INR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(num);
  };

  const formattedTotal = formatCurrency(
    expense.amountLocal ?? expense.amount ?? 0,
  );
  const formattedYourShare = formatCurrency(yourShareAmount);

  const tripTitle =
    typeof expense.tripId === 'object' ? expense.tripId?.title : 'Trip Expense';
  const formattedDate = expense.date
    ? new Date(expense.date).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : 'Recent';

  const cardBg = theme.colors.surfaceElevated;
  const modalBg = theme.colors.surface;
  const borderColor = theme.colors.border;

  return (
    <BottomSheet
      visible={!!expense}
      onClose={closeSheet}
      title={expense.title || expense.description || catConfig.label}
      subtitle={`${tripTitle} · ${formattedDate}`}
      snapPoints={['88%', '95%']}
      scrollable={false}
      testID="expense-details-sheet"
    >
      <View
        style={[
          sheetStyles.topControlBar,
          { paddingHorizontal: 0, paddingBottom: 12 },
        ]}
      >
        <View
          style={[
            sheetStyles.categoryBadge,
            {
              backgroundColor: catConfig.bg,
              borderColor: `${catConfig.color}30`,
            },
          ]}
        >
          <Typography variant="bodySm" style={{ marginRight: 6 }}>
            {catConfig.emoji}
          </Typography>
          <Typography
            variant="caption"
            weight="bold"
            style={{
              color: catConfig.color,
              textTransform: 'capitalize',
            }}
          >
            {catConfig.label}
          </Typography>
        </View>

        <View style={sheetStyles.topControlRight}>
          <View
            style={[
              sheetStyles.statusPill,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderWidth: 1,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <View
              style={[
                sheetStyles.statusDot,
                {
                  backgroundColor:
                    expense.isSettled || isMySharePaid
                      ? theme.colors.positive
                      : theme.colors.warning,
                },
              ]}
            />
            <Typography
              variant="caption"
              weight="bold"
              style={{
                color:
                  expense.isSettled || isMySharePaid
                    ? theme.colors.positive
                    : theme.colors.warning,
                fontSize: 11,
              }}
            >
              {expense.isSettled
                ? 'SETTLED'
                : isMySharePaid
                  ? 'PAID'
                  : 'PENDING'}
            </Typography>
          </View>

          <TouchableOpacity
            onPress={handleDelete}
            disabled={isDeleting}
            style={[
              sheetStyles.closeCircleBtn,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderWidth: 1,
                borderColor: theme.colors.border,
              },
              isDeleting && { opacity: 0.5 },
            ]}
            accessibilityLabel="Delete expense"
          >
            <AppIcon name="trash-2" size={15} color={theme.colors.negative} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        style={{ flexShrink: 1 }}
        showsVerticalScrollIndicator={false}
        bounces={isNativeMobile}
        scrollEventThrottle={16}
        contentContainerStyle={[
          sheetStyles.sheetContent,
          {
            paddingHorizontal: 0,
            paddingBottom: Math.max(insets.bottom, 16) + 24,
          },
        ]}
      >
        {/* ── 1. HERO AMOUNT CARD ── */}
        <View
          style={[
            sheetStyles.heroCard,
            { backgroundColor: cardBg, borderColor },
          ]}
        >
          <Typography
            variant="h2"
            weight="black"
            color="textPrimary"
            style={sheetStyles.heroTitle}
          >
            {expense.title || 'Expense Details'}
          </Typography>

          <View style={sheetStyles.heroSubtitleRow}>
            <AppIcon
              name="map-pin"
              size={13}
              color={theme.colors.textTertiary}
            />
            <Typography
              variant="caption"
              weight="medium"
              color="textTertiary"
              style={{ marginLeft: 4 }}
            >
              {tripTitle} · {formattedDate}
            </Typography>
          </View>

          <View style={sheetStyles.amountContainer}>
            <Typography
              variant="h1"
              weight="black"
              color="textPrimary"
              style={sheetStyles.mainAmountText}
            >
              {formattedTotal}
            </Typography>
            {Boolean(
              expense.localCurrency &&
              expense.baseCurrency &&
              expense.localCurrency !== expense.baseCurrency &&
              expense.amountBase,
            ) && (
              <Typography
                variant="caption"
                color="textTertiary"
                align="center"
                style={{ marginTop: 2 }}
              >
                {`≈ ${expense.baseCurrency} ${Number(expense.amountBase).toFixed(2)}`}
              </Typography>
            )}
          </View>

          {/* Split Summary Micro-Pill */}
          <View
            style={[
              sheetStyles.splitSummaryPill,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderWidth: 1,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <AppIcon name="users" size={13} color={theme.colors.accent} />
            <Typography
              variant="caption"
              weight="semibold"
              color="textSecondary"
              style={{ marginLeft: 6 }}
            >
              {totalSplitCount > 0
                ? `Split between ${totalSplitCount} member${totalSplitCount > 1 ? 's' : ''} (approx. ${formatCurrency((expense.amountLocal || 0) / totalSplitCount)} each)`
                : 'Single payer expense'}
            </Typography>
          </View>
        </View>

        {/* ── 2. PAYMENT SUMMARY SECTION ── */}
        <View style={sheetStyles.sectionBlock}>
          <View style={sheetStyles.sectionHeaderRow}>
            <AppIcon name="credit-card" size={14} color={theme.colors.accent} />
            <Typography
              variant="overline"
              color="textTertiary"
              weight="bold"
              style={sheetStyles.sectionHeaderTitle}
            >
              PAYMENT SUMMARY
            </Typography>
          </View>

          <View
            style={[
              sheetStyles.cardContainer,
              { backgroundColor: cardBg, borderColor },
            ]}
          >
            {/* Payer Row */}
            <View style={sheetStyles.payerRow}>
              <View style={sheetStyles.payerLeft}>
                <Avatar
                  url={payerAvatar}
                  fallback={payerName.charAt(0).toUpperCase()}
                  size="sm"
                />
                <View style={{ marginLeft: 10 }}>
                  <Typography
                    variant="caption"
                    color="textTertiary"
                    weight="medium"
                  >
                    Paid in full by
                  </Typography>
                  <Typography variant="body" weight="bold" color="textPrimary">
                    {isYouPayer ? 'You' : payerName}
                  </Typography>
                </View>
              </View>

              <View style={sheetStyles.payerAmountBadge}>
                <Typography variant="body" weight="black" color="textPrimary">
                  {formattedTotal}
                </Typography>
              </View>
            </View>

            {/* Your Share Highlight Box */}
            <View
              style={[
                sheetStyles.yourShareBox,
                {
                  backgroundColor: isMySharePaid
                    ? theme.isDark
                      ? 'rgba(16, 185, 129, 0.1)'
                      : '#F0FDF4'
                    : theme.isDark
                      ? 'rgba(239, 68, 68, 0.1)'
                      : '#FEF2F2',
                  borderColor: isMySharePaid
                    ? theme.isDark
                      ? 'rgba(16, 185, 129, 0.25)'
                      : '#BBF7D0'
                    : theme.isDark
                      ? 'rgba(239, 68, 68, 0.25)'
                      : '#FECACA',
                },
              ]}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <AppIcon
                  name={isMySharePaid ? 'check-circle' : 'alert-circle'}
                  size={16}
                  color={isMySharePaid ? '#10B981' : '#EF4444'}
                />
                <View>
                  <Typography
                    variant="caption"
                    weight="bold"
                    style={{ color: isMySharePaid ? '#10B981' : '#EF4444' }}
                  >
                    {isYouPayer
                      ? 'YOUR PORTION'
                      : isMySharePaid
                        ? 'YOUR SHARE (PAID)'
                        : 'YOUR SHARE (DUE)'}
                  </Typography>
                  <Typography variant="caption" color="textTertiary">
                    {isYouPayer
                      ? 'You covered this entire expense'
                      : isMySharePaid
                        ? 'Settled with payer'
                        : `Owed to ${payerName}`}
                  </Typography>
                </View>
              </View>

              <Typography
                variant="body"
                weight="black"
                style={{
                  color: isMySharePaid ? '#10B981' : '#EF4444',
                  fontSize: 16,
                }}
              >
                {formattedYourShare}
              </Typography>
            </View>
          </View>
        </View>

        {/* ── 3. SPLIT BREAKDOWN SECTION ── */}
        <View style={sheetStyles.sectionBlock}>
          <View style={sheetStyles.sectionHeaderRow}>
            <AppIcon name="users" size={14} color={theme.colors.accent} />
            <Typography
              variant="overline"
              color="textTertiary"
              weight="bold"
              style={sheetStyles.sectionHeaderTitle}
            >
              SPLIT BREAKDOWN
            </Typography>
            <View
              style={[
                sheetStyles.countChip,
                {
                  backgroundColor: theme.isDark
                    ? 'rgba(255,255,255,0.08)'
                    : '#E2E8F0',
                },
              ]}
            >
              <Typography
                variant="caption"
                weight="bold"
                color="textSecondary"
                style={{ fontSize: 11 }}
              >
                {totalSplitCount}
              </Typography>
            </View>
          </View>

          <View
            style={[
              sheetStyles.cardContainer,
              { backgroundColor: cardBg, borderColor },
            ]}
          >
            {isDetailLoading && !fetchedExpense && splitsList.length === 0 ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  paddingVertical: 16,
                }}
              >
                <ActivityIndicator size="small" color={theme.colors.accent} />
                <Typography variant="caption" color="textTertiary">
                  Loading split breakdown...
                </Typography>
              </View>
            ) : null}
            {splitsList.map((split: any, idx: number) => {
              const sUserId =
                split.userId?._id ||
                split.userId?.id ||
                split.userId ||
                split.user?._id ||
                split.user?.id;
              const isMe = sUserId === currentUserId;
              const memberName = isMe
                ? 'You'
                : split.displayName ||
                  split.user?.displayName ||
                  split.userName ||
                  `Member ${idx + 1}`;
              const memberAvatar = split.user?.photoURL || split.photoURL;
              const splitAmount = split.amountLocal ?? split.amount ?? 0;
              const isMemberPaid = split.isPaid ?? sUserId === payerId;
              const isLastItem = idx === splitsList.length - 1;

              return (
                <View
                  key={sUserId ?? idx}
                  style={[
                    sheetStyles.memberRow,
                    !isLastItem && {
                      borderBottomWidth: 1,
                      borderBottomColor: borderColor,
                    },
                    isMe && {
                      backgroundColor: theme.isDark
                        ? 'rgba(59, 130, 246, 0.04)'
                        : 'rgba(59, 130, 246, 0.02)',
                    },
                  ]}
                >
                  <View style={sheetStyles.memberLeft}>
                    <Avatar
                      url={memberAvatar}
                      fallback={memberName.charAt(0).toUpperCase()}
                      size="sm"
                    />
                    <View style={{ marginLeft: 12 }}>
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <Typography
                          variant="bodySm"
                          weight="bold"
                          color="textPrimary"
                        >
                          {memberName}
                        </Typography>
                        {isMe && (
                          <View
                            style={[
                              sheetStyles.youTag,
                              {
                                backgroundColor: theme.colors.surfaceElevated,
                                borderWidth: 1,
                                borderColor: theme.colors.border,
                              },
                            ]}
                          >
                            <Typography
                              variant="caption"
                              weight="bold"
                              style={{
                                color: theme.colors.accent,
                                fontSize: 10,
                              }}
                            >
                              YOU
                            </Typography>
                          </View>
                        )}
                        {sUserId === payerId && (
                          <View
                            style={[
                              sheetStyles.payerTag,
                              {
                                backgroundColor: theme.colors.surfaceElevated,
                                borderWidth: 1,
                                borderColor: theme.colors.border,
                              },
                            ]}
                          >
                            <Typography
                              variant="caption"
                              weight="bold"
                              style={{
                                color: theme.colors.warning,
                                fontSize: 10,
                              }}
                            >
                              PAYER
                            </Typography>
                          </View>
                        )}
                      </View>
                      <Typography variant="caption" color="textTertiary">
                        {split.pct ? `${split.pct}% share` : 'Equal share'}
                      </Typography>
                    </View>
                  </View>

                  <View style={sheetStyles.memberRight}>
                    <Typography
                      variant="bodySm"
                      weight="black"
                      color="textPrimary"
                      style={{ fontVariant: ['tabular-nums'] }}
                    >
                      {formatCurrency(splitAmount)}
                    </Typography>

                    <View
                      style={[
                        sheetStyles.memberStatusPill,
                        {
                          backgroundColor: theme.colors.surfaceElevated,
                          borderWidth: 1,
                          borderColor: theme.colors.border,
                        },
                      ]}
                    >
                      <Typography
                        variant="caption"
                        weight="bold"
                        style={{
                          color: isMemberPaid
                            ? theme.colors.positive
                            : theme.colors.warning,
                          fontSize: 10,
                        }}
                      >
                        {isMemberPaid ? 'PAID' : 'PENDING'}
                      </Typography>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        </View>

        {/* ── 4. DETAILS & METADATA SECTION (2x2 KPI Grid) ── */}
        <View style={sheetStyles.sectionBlock}>
          <View style={sheetStyles.sectionHeaderRow}>
            <AppIcon name="info" size={14} color={theme.colors.accent} />
            <Typography
              variant="overline"
              color="textTertiary"
              weight="bold"
              style={sheetStyles.sectionHeaderTitle}
            >
              ADDITIONAL INFO
            </Typography>
          </View>

          <View style={sheetStyles.kpiGrid}>
            {/* KPI 1: Date */}
            <View
              style={[
                sheetStyles.kpiCard,
                { backgroundColor: cardBg, borderColor },
              ]}
            >
              <View
                style={[
                  sheetStyles.kpiIconWrap,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                <AppIcon
                  name="calendar"
                  size={16}
                  color={theme.colors.accent}
                />
              </View>
              <View style={sheetStyles.kpiTextWrap}>
                <Typography
                  variant="caption"
                  color="textTertiary"
                  weight="bold"
                  style={sheetStyles.kpiLabel}
                >
                  DATE
                </Typography>
                <Typography
                  variant="bodySm"
                  weight="bold"
                  color="textPrimary"
                  numberOfLines={1}
                >
                  {formattedDate}
                </Typography>
              </View>
            </View>

            {/* KPI 2: Split Method */}
            <View
              style={[
                sheetStyles.kpiCard,
                { backgroundColor: cardBg, borderColor },
              ]}
            >
              <View
                style={[
                  sheetStyles.kpiIconWrap,
                  {
                    backgroundColor: theme.isDark
                      ? 'rgba(139, 92, 246, 0.15)'
                      : '#F5F3FF',
                  },
                ]}
              >
                <AppIcon name="pie-chart" size={16} color="#8B5CF6" />
              </View>
              <View style={sheetStyles.kpiTextWrap}>
                <Typography
                  variant="caption"
                  color="textTertiary"
                  weight="bold"
                  style={sheetStyles.kpiLabel}
                >
                  SPLIT TYPE
                </Typography>
                <Typography
                  variant="bodySm"
                  weight="bold"
                  color="textPrimary"
                  numberOfLines={1}
                >
                  {getSplitTypeLabel(expense.splitMethod || expense.splitType)}
                </Typography>
              </View>
            </View>

            {/* KPI 3: Category */}
            <View
              style={[
                sheetStyles.kpiCard,
                { backgroundColor: cardBg, borderColor },
              ]}
            >
              <View
                style={[
                  sheetStyles.kpiIconWrap,
                  { backgroundColor: catConfig.bg },
                ]}
              >
                <AppIcon
                  name={catConfig.icon || 'layers'}
                  size={16}
                  color={catConfig.color}
                />
              </View>
              <View style={sheetStyles.kpiTextWrap}>
                <Typography
                  variant="caption"
                  color="textTertiary"
                  weight="bold"
                  style={sheetStyles.kpiLabel}
                >
                  CATEGORY
                </Typography>
                <Typography
                  variant="bodySm"
                  weight="bold"
                  color="textPrimary"
                  numberOfLines={1}
                >
                  {catConfig.label}
                </Typography>
              </View>
            </View>

            {/* KPI 4: Scope / Currency */}
            <View
              style={[
                sheetStyles.kpiCard,
                { backgroundColor: cardBg, borderColor },
              ]}
            >
              <View
                style={[
                  sheetStyles.kpiIconWrap,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                <AppIcon
                  name="credit-card"
                  size={16}
                  color={theme.colors.positive}
                />
              </View>
              <View style={sheetStyles.kpiTextWrap}>
                <Typography
                  variant="caption"
                  color="textTertiary"
                  weight="bold"
                  style={sheetStyles.kpiLabel}
                >
                  CURRENCY
                </Typography>
                <Typography
                  variant="bodySm"
                  weight="bold"
                  color="textPrimary"
                  numberOfLines={1}
                >
                  {expense.localCurrency || 'INR'}
                </Typography>
              </View>
            </View>
          </View>

          {expense.location &&
            typeof expense.location.latitude === 'number' &&
            typeof expense.location.longitude === 'number' && (
              <View
                style={[
                  sheetStyles.cardContainer,
                  {
                    backgroundColor: cardBg,
                    borderColor,
                    marginTop: 10,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                  },
                ]}
              >
                <AppIcon name="map-pin" size={16} color={theme.colors.accent} />
                <View style={{ flex: 1 }}>
                  <Typography
                    variant="caption"
                    color="textTertiary"
                    weight="bold"
                    style={sheetStyles.kpiLabel}
                  >
                    LOCATION
                    {expense.location.source === 'gps'
                      ? ' • GPS'
                      : expense.location.source === 'manual'
                        ? ' • PINNED'
                        : ''}
                  </Typography>
                  <Typography
                    variant="bodySm"
                    weight="semibold"
                    color="textPrimary"
                    numberOfLines={2}
                  >
                    {expense.location.name ||
                      expense.location.address ||
                      [
                        expense.location.placeName || expense.location.city,
                        expense.location.country,
                      ]
                        .filter(Boolean)
                        .join(', ') ||
                      `${expense.location.latitude.toFixed(4)}, ${expense.location.longitude.toFixed(4)}`}
                  </Typography>
                </View>
              </View>
            )}
        </View>

        {/* ── 5. NOTES SECTION ── */}
        {Boolean(expense.notes) && (
          <View style={sheetStyles.sectionBlock}>
            <View style={sheetStyles.sectionHeaderRow}>
              <AppIcon
                name="align-left"
                size={14}
                color={theme.colors.accent}
              />
              <Typography
                variant="overline"
                color="textTertiary"
                weight="bold"
                style={sheetStyles.sectionHeaderTitle}
              >
                NOTES
              </Typography>
            </View>
            <View
              style={[
                sheetStyles.notesContainer,
                { backgroundColor: cardBg, borderColor },
              ]}
            >
              <Typography
                variant="bodySm"
                color="textSecondary"
                style={{ lineHeight: 22, fontStyle: 'italic' }}
              >
                {`"${expense.notes}"`}
              </Typography>
            </View>
          </View>
        )}

        {/* ── 6. RECEIPTS & ATTACHMENTS ── */}
        {Boolean(
          (expense.receiptImages && expense.receiptImages.length > 0) ||
          expense.receiptUrl,
        ) && (
          <View style={sheetStyles.sectionBlock}>
            <View style={sheetStyles.sectionHeaderRow}>
              <AppIcon name="receipt" size={14} color={theme.colors.accent} />
              <Typography
                variant="overline"
                color="textTertiary"
                weight="bold"
                style={sheetStyles.sectionHeaderTitle}
              >
                RECEIPTS & ATTACHMENTS
              </Typography>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginHorizontal: -4 }}
            >
              {(expense.receiptImages || [expense.receiptUrl]).map(
                (imgUri: string, i: number) => (
                  <View
                    key={i}
                    style={[
                      sheetStyles.receiptCard,
                      { backgroundColor: cardBg, borderColor },
                    ]}
                  >
                    <Image
                      source={{ uri: imgUri }}
                      style={sheetStyles.receiptThumb}
                      resizeMode="cover"
                    />
                  </View>
                ),
              )}
            </ScrollView>
          </View>
        )}

        {Boolean(propExpenseId) && (
          <ExpenseAuditHistoryPanel
            expenseId={propExpenseId}
            tripId={expenseAuditTripId(expense.tripId)}
          />
        )}

        {/* ── 7. QUICK ACTIONS SECTION ── */}
        <View style={sheetStyles.sectionBlock}>
          <View style={sheetStyles.sectionHeaderRow}>
            <AppIcon name="zap" size={14} color={theme.colors.accent} />
            <Typography
              variant="overline"
              color="textTertiary"
              weight="bold"
              style={sheetStyles.sectionHeaderTitle}
            >
              ACTIONS
            </Typography>
          </View>

          <View style={sheetStyles.actionsContainer}>
            <View style={sheetStyles.actionsMainRow}>
              {/* Edit Expense Button */}
              <TouchableOpacity
                activeOpacity={0.8}
                style={[
                  sheetStyles.actionBtnPrimary,
                  { backgroundColor: theme.colors.accent },
                ]}
                onPress={() => {
                  haptics.light();
                  const tId =
                    typeof expense.tripId === 'object'
                      ? expense.tripId?._id
                      : expense.tripId;
                  if (tId)
                    router.push(
                      `/(app)/trips/${tId}/edit-expense?expenseId=${expense._id || expense.id}`,
                    );
                  closeSheet();
                }}
              >
                <AppIcon
                  name="edit-3"
                  size={18}
                  color={theme.colors.accentOn}
                />
                <Typography
                  variant="bodySm"
                  weight="bold"
                  style={{ color: theme.colors.accentOn, marginLeft: 8 }}
                >
                  Edit Expense
                </Typography>
              </TouchableOpacity>

              {/* Delete Expense Button */}
              <TouchableOpacity
                activeOpacity={0.8}
                disabled={isDeleting}
                style={[
                  sheetStyles.actionBtnDanger,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderColor: theme.colors.negative,
                  },
                  isDeleting && { opacity: 0.6 },
                ]}
                onPress={handleDelete}
              >
                <AppIcon
                  name="trash-2"
                  size={18}
                  color={theme.colors.negative}
                />
                <Typography
                  variant="bodySm"
                  weight="bold"
                  style={{ color: '#EF4444', marginLeft: 8 }}
                >
                  {isDeleting ? 'Deleting…' : 'Delete'}
                </Typography>
              </TouchableOpacity>
            </View>

            {/* Optional View on Map */}
            {Boolean(expense.tripId) && (
              <TouchableOpacity
                activeOpacity={0.8}
                style={[
                  sheetStyles.actionBtnSecondary,
                  { backgroundColor: cardBg, borderColor },
                ]}
                onPress={() => {
                  haptics.light();
                  const tId =
                    typeof expense.tripId === 'object'
                      ? expense.tripId?._id
                      : expense.tripId;
                  if (tId) router.push(`/(app)/trips/${tId}/map`);
                  closeSheet();
                }}
              >
                <AppIcon name="map-pin" size={16} color={theme.colors.accent} />
                <Typography
                  variant="bodySm"
                  weight="semibold"
                  color="textPrimary"
                  style={{ marginLeft: 6 }}
                >
                  View Expense on Map
                </Typography>
              </TouchableOpacity>
            )}
          </View>
        </View>

        <View style={{ height: 32 }} />
      </ScrollView>
    </BottomSheet>
  );
}

// ============================================================
// STYLES
// ============================================================

const sheetStyles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  sheetMobile: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    right: 12,
  },
  sheetWeb: {
    position: 'absolute',
    top: 16,
    bottom: 16,
    right: 16,
    width: 440,
  },
  sheetSolidMobile: {
    flex: 1,
    borderRadius: 28,
    borderWidth: 1,
    overflow: 'hidden',
  },
  sheetSolidWeb: {
    flex: 1,
    borderRadius: 28,
    borderWidth: 1,
    overflow: 'hidden',
  },
  dragHandleContainer: {
    width: '100%',
    alignItems: 'center',
    paddingTop: 12,
    paddingBottom: 8,
  },
  dragHandle: {
    width: 44,
    height: 5,
    borderRadius: 3,
  },
  topControlBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  categoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  topControlRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  closeCircleBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 40,
  },

  // 1. Hero Card
  heroCard: {
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    alignItems: 'center',
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  heroTitle: {
    textAlign: 'center',
    letterSpacing: -0.5,
    textTransform: 'capitalize',
    marginBottom: 4,
  },
  heroSubtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  amountContainer: {
    marginVertical: 4,
  },
  mainAmountText: {
    fontSize: 38,
    lineHeight: 44,
    letterSpacing: -1,
    textAlign: 'center',
  },
  splitSummaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 14,
    marginTop: 14,
  },

  // Section Titles
  sectionBlock: {
    marginBottom: 20,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  sectionHeaderTitle: {
    marginLeft: 6,
    letterSpacing: 0.8,
  },
  countChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
    marginLeft: 6,
  },

  // Card Containers
  cardContainer: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 1,
  },

  // Payment Summary Section
  payerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
  },
  payerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  payerAmountBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  yourShareBox: {
    marginHorizontal: 14,
    marginBottom: 14,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  // Split Breakdown Rows
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  memberLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  memberRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  youTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  payerTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  memberStatusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },

  // Additional Info KPI Grid
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  kpiCard: {
    width: '48%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    gap: 10,
  },
  kpiIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiTextWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  kpiLabel: {
    fontSize: 10,
    letterSpacing: 0.6,
    marginBottom: 2,
  },

  // Notes Container
  notesContainer: {
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
  },

  // Receipts
  receiptCard: {
    width: 120,
    height: 120,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    marginHorizontal: 6,
  },
  receiptThumb: {
    width: '100%',
    height: '100%',
  },

  // Actions
  actionsContainer: {
    gap: 10,
  },
  actionsMainRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionBtnPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  actionBtnDanger: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  actionBtnSecondary: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
});
