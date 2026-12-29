import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Platform,
  RefreshControl,
  ScrollView,
  Pressable,
  useWindowDimensions,
  TextInput,
  Modal,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { typeScale, radius } from '@tripsplit/design-system';

import {
  useReminders,
  useIncomingReminders,
  usePauseReminder,
  useResumeReminder,
  useCancelReminder,
  useCompleteReminder,
  usePingUser,
  useRescheduleReminder,
} from '../../hooks/useReminders';
import {
  currentCollaborationScope,
  useCollaborationScope,
} from '../../hooks/useCollaborationScope';
import {
  deviceReminderZone,
  parseReminderWallTime,
  localReminderInput,
  reviewedPaymentReminder,
  reminderScopeMatches,
  type ReminderReadScope,
} from '../../utils/reminderReview';
import { EmptyState } from '../../components/ui/EmptyState';
import { useTheme } from '../../providers/ThemeProvider';
import { appAlert, showConfirmDialog } from '../../utils/dialog';
import { haptics } from '../../utils/haptics';

import AppIcon from '../../components/common/AppIcon';
import GlobalLoader from '../../components/common/GlobalLoader';
import { GlobalBackground } from '../../components/ui/GlobalBackground';
import { Card } from '../../components/ui/Card';
import {
  CompactFilterToolbar,
  CompactFilterGroup,
} from '../../components/ui/CompactFilterToolbar';

import {
  ReminderAPIModel,
  calculateCompletionRate,
  groupRemindersByTimeline,
  TimelineGroup,
} from '../../utils/reminder.utils';

import { ReminderCard } from '../../components/reminders/ReminderCard';
import { PaymentReminderCard } from '../../components/reminders/PaymentReminderCard';
import { ReminderEmptyState } from '../../components/reminders/ReminderEmptyState';
import { ReminderFAB } from '../../components/reminders/ReminderFAB';
import { CreateReminderModal } from './CreateReminderModal';

import type { Theme } from '../../theme';

const FILTER_PILLS = [
  { key: 'All', label: 'All', icon: 'layers' },
  { key: 'Active', label: 'Active', icon: 'bell' },
  { key: 'Payment', label: 'Payment Pings', icon: 'dollar-sign' },
  { key: 'High Priority', label: 'High Priority', icon: 'alert-triangle' },
  { key: 'Completed', label: 'Completed', icon: 'check-circle' },
  { key: 'Paused', label: 'Paused', icon: 'pause-circle' },
];

export default function RemindersScreen() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const viewerScope = useCollaborationScope(),
    timeZone = deviceReminderZone();
  const [page, setPage] = useState(1);
  const [reschedule, setReschedule] = useState<{
    item: ReminderAPIModel;
    value: string;
    scope: ReminderReadScope;
  } | null>(null);
  const { width } = useWindowDimensions();

  const isDesktop = width >= 860;

  // State
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('All');
  const [showCreate, setShowCreate] = useState(false);

  // Queries
  const {
    data: remindersData,
    isLoading,
    isError: mineError,
    refetch,
    pageInfo,
  } = useReminders({ page, limit: 50 });
  const {
    data: incomingRemindersData,
    isLoading: isLoadingIncoming,
    isError: incomingError,
    refetch: refetchIncoming,
  } = useIncomingReminders();

  const handleRefetch = useCallback(() => {
    refetch();
    refetchIncoming();
  }, [refetch, refetchIncoming]);

  const allReminders: ReminderAPIModel[] = useMemo(() => {
    const myReminders = remindersData || [];
    const incomingReminders = incomingRemindersData || [];
    const combined = [...myReminders, ...incomingReminders];
    return Array.from(new Map(combined.map(item => [item._id, item])).values());
  }, [remindersData, incomingRemindersData]);

  const pauseMutation = usePauseReminder();
  const resumeMutation = useResumeReminder();
  const cancelMutation = useCancelReminder();
  const completeMutation = useCompleteReminder();
  const pingMutation = usePingUser();
  const rescheduleMutation = useRescheduleReminder();

  // Aggregated Counts
  const activeCount = useMemo(
    () => allReminders.filter(r => r.status === 'active').length,
    [allReminders],
  );
  const completedCount = useMemo(
    () => allReminders.filter(r => r.status === 'completed').length,
    [allReminders],
  );
  //   const overdueCount = useMemo(() => allReminders.filter((r) => r.status === 'overdue' || (r.dueDate && new Date(r.dueDate) < new Date() && r.status === 'active')).length, [allReminders]);
  const paymentCount = useMemo(
    () =>
      allReminders.filter(r => r.type === 'payment' || r.type === 'settlement')
        .length,
    [allReminders],
  );
  const completionRate = useMemo(
    () => calculateCompletionRate(allReminders),
    [allReminders],
  );
  const overdueCount = useMemo(
    () =>
      allReminders.filter(
        r =>
          r.status === 'active' &&
          Boolean(r.nextTriggerAt) &&
          new Date(r.nextTriggerAt!).getTime() < Date.now(),
      ).length,
    [allReminders],
  );
  // Filtering & Searching
  const filteredReminders = useMemo(() => {
    let filtered = [...allReminders];
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        r =>
          r.title?.toLowerCase().includes(query) ||
          r.message?.toLowerCase().includes(query) ||
          (r.targetUserName &&
            r.targetUserName.toLowerCase().includes(query)) ||
          (r.tripName && r.tripName.toLowerCase().includes(query)),
      );
    }
    switch (activeFilter) {
      case 'Active':
        filtered = filtered.filter(r => r.status === 'active');
        break;
      case 'Completed':
        filtered = filtered.filter(r => r.status === 'completed');
        break;
      case 'Paused':
        filtered = filtered.filter(r => r.status === 'paused');
        break;
      case 'Payment':
        filtered = filtered.filter(
          r => r.type === 'payment' || r.type === 'settlement',
        );
        break;
      case 'High Priority':
        filtered = filtered.filter(r => r.escalationLevel >= 2);
        break;
      default:
        break;
    }
    return filtered;
  }, [allReminders, searchQuery, activeFilter]);

  const sections = useMemo(() => {
    const grouped = groupRemindersByTimeline(filteredReminders);
    const order: TimelineGroup[] = [
      'Overdue',
      'Today',
      'Tomorrow',
      'This Week',
      'Later',
      'Completed',
      'Paused',
      'Cancelled',
    ];
    return order
      .filter(key => grouped[key] && grouped[key].length > 0)
      .map(key => ({ title: key, data: grouped[key] }));
  }, [filteredReminders]);

  const renderItem = (item: ReminderAPIModel, index: number) => {
    const owner = item.userId === viewerScope.userId;
    const review = reviewedPaymentReminder(item, viewerScope);
    const handleCancel = () =>
      showConfirmDialog({
        title: 'Cancel Reminder',
        message: 'Cancel the scheduled reminder?',
        confirmLabel: 'Yes, Cancel',
        cancelLabel: 'No',
        destructive: true,
        onConfirm: () => {
          if (reminderScopeMatches(viewerScope, currentCollaborationScope()))
            cancelMutation.mutate({ reminderId: item._id });
        },
      });
    const handleComplete = () =>
      completeMutation.mutate(item._id, {
        onSuccess: () =>
          appAlert(
            'Completed',
            'Reminder marked complete. This does not record any payment.',
          ),
      });
    const handlePing = () => {
      if (!review) return;
      showConfirmDialog({
        title: 'Request payment reminder?',
        message:
          'Request a reminder for ' +
          review.currency +
          ' ' +
          review.amount +
          ' from the reviewed payer? Delivery depends on recipient preferences.',
        confirmLabel: 'Request reminder',
        onConfirm: () => {
          if (reminderScopeMatches(review.scope, currentCollaborationScope()))
            pingMutation.mutate(review, {
              onSuccess: () =>
                appAlert(
                  'Reminder processed',
                  'Delivery depends on recipient settings.',
                ),
            });
        },
      });
    };
    if (item.type === 'payment' || item.type === 'settlement')
      return (
        <View key={item._id} style={styles.cardCol}>
          <PaymentReminderCard
            reminder={item}
            index={index}
            onDone={
              ['active', 'paused'].includes(item.status)
                ? handleComplete
                : undefined
            }
            onPing={review ? handlePing : undefined}
          />
        </View>
      );
    return (
      <View key={item._id} style={styles.cardCol}>
        <ReminderCard
          reminder={item}
          index={index}
          onDone={
            ['active', 'paused'].includes(item.status)
              ? handleComplete
              : undefined
          }
          onPause={
            owner && item.status === 'active'
              ? () => pauseMutation.mutate(item._id)
              : undefined
          }
          onResume={
            owner && item.status === 'paused'
              ? () => resumeMutation.mutate(item._id)
              : undefined
          }
          onCancel={
            owner && ['active', 'paused'].includes(item.status)
              ? handleCancel
              : undefined
          }
          onReschedule={
            owner && ['active', 'paused'].includes(item.status)
              ? () =>
                  setReschedule({
                    item,
                    value: localReminderInput(
                      item.nextTriggerAt || '',
                      timeZone,
                    ),
                    scope: viewerScope,
                  })
              : undefined
          }
        />
      </View>
    );
  };

  if (mineError || incomingError)
    return (
      <GlobalBackground>
        <EmptyState
          icon="alert-circle"
          title="Current reminders unavailable"
          description="Refresh your authorized reminders before acting."
          actionLabel="Retry"
          onAction={handleRefetch}
        />
      </GlobalBackground>
    );
  if (isLoading || isLoadingIncoming) {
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
            Loading reminders…
          </Text>
        </View>
      </GlobalBackground>
    );
  }

  return (
    <GlobalBackground>
      <View style={styles.container}>
        {/* Sticky Header Bar */}
        <View
          style={[
            styles.headerBar,
            { paddingTop: Platform.OS === 'web' ? 20 : insets.top + 10 },
          ]}
        >
          <View
            style={[styles.headerInner, isDesktop && styles.desktopHeaderInner]}
          >
            <View style={styles.headerLeft}>
              <Pressable
                onPress={() => {
                  haptics.light();
                  router.back();
                }}
                style={({ pressed }) => [
                  styles.backBtn,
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
                  Reminders Command Center
                </Text>
                <Text
                  style={[
                    styles.headerSub,
                    { color: theme.colors.textTertiary },
                  ]}
                >
                  {activeCount} active tasks · {paymentCount} settlement
                  follow-ups
                </Text>
              </View>
            </View>

            <View style={styles.headerActions}>
              <Pressable
                onPress={handleRefetch}
                style={({ pressed }) => [
                  styles.actionBtn,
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

              {isDesktop && (
                <Pressable
                  onPress={() => {
                    haptics.light();
                    setShowCreate(true);
                  }}
                  style={styles.desktopCreateBtn}
                >
                  <AppIcon
                    name="plus"
                    size={15}
                    color={theme.colors.accentOn}
                  />
                  <Text style={styles.desktopCreateText}>New Reminder</Text>
                </Pressable>
              )}
            </View>
          </View>
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[
            styles.listContent,
            isDesktop && styles.desktopListContent,
            { paddingBottom: insets.bottom + 90 },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isLoading || isLoadingIncoming}
              onRefresh={handleRefetch}
              tintColor={theme.colors.accent}
              colors={[theme.colors.accent]}
            />
          }
        >
          <View style={styles.mainWrapper}>
            <Text style={{ color: theme.colors.textTertiary }}>
              Page {page}: {remindersData?.length ?? 0} of{' '}
              {pageInfo?.total ?? 0} personal reminders, plus current incoming.
              Counts and search apply to this page.
            </Text>
            {pageInfo && (
              <View style={{ flexDirection: 'row', gap: 16 }}>
                <Pressable
                  disabled={page === 1}
                  onPress={() => setPage(p => Math.max(1, p - 1))}
                >
                  <Text style={{ color: theme.colors.accent }}>Previous</Text>
                </Pressable>
                <Pressable
                  disabled={page * pageInfo.limit >= pageInfo.total}
                  onPress={() => setPage(p => p + 1)}
                >
                  <Text style={{ color: theme.colors.accent }}>Next</Text>
                </Pressable>
              </View>
            )}

            {/* ── UNIFIED EXECUTIVE BENTO HERO ROW ── */}
            <View
              style={[styles.heroBentoRow, !isDesktop && styles.stackLayout]}
            >
              {/* Tile 1: Execution Overview */}
              <Card
                variant="outlined"
                padding={18}
                style={[styles.heroCard, isDesktop && { flex: 1.5 }]}
              >
                <View style={styles.heroTopRow}>
                  <View style={styles.heroTitleGroup}>
                    <Text style={styles.heroLabel}>EXECUTION OVERVIEW</Text>
                    <Text style={styles.heroTitle}>
                      {allReminders.length} Total Task
                      {allReminders.length !== 1 ? 's' : ''}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.resolutionPill,
                      {
                        backgroundColor: `${theme.colors.positive}1A`,
                        borderColor: `${theme.colors.positive}33`,
                      },
                    ]}
                  >
                    <AppIcon
                      name="check-circle"
                      size={14}
                      color={theme.colors.positive}
                    />
                    <Text
                      style={[
                        styles.resolutionRateText,
                        { color: theme.colors.positive },
                      ]}
                    >
                      {completionRate.toFixed(0)}% Resolved
                    </Text>
                  </View>
                </View>

                <View style={styles.heroStatsStrip}>
                  <View style={styles.heroStatItem}>
                    <Text
                      style={[
                        styles.heroStatValue,
                        { color: theme.colors.accent },
                      ]}
                    >
                      {activeCount}
                    </Text>
                    <Text style={styles.heroStatLabel}>ACTIVE</Text>
                  </View>
                  <View style={styles.heroDivider} />
                  <View style={styles.heroStatItem}>
                    <Text
                      style={[
                        styles.heroStatValue,
                        { color: theme.colors.negative },
                      ]}
                    >
                      {overdueCount}
                    </Text>
                    <Text style={styles.heroStatLabel}>OVERDUE</Text>
                  </View>
                  <View style={styles.heroDivider} />
                  <View style={styles.heroStatItem}>
                    <Text
                      style={[
                        styles.heroStatValue,
                        { color: theme.colors.positive },
                      ]}
                    >
                      {completedCount}
                    </Text>
                    <Text style={styles.heroStatLabel}>DONE</Text>
                  </View>
                </View>
              </Card>

              {/* Tile 2: Action Focus Tile (Payment Pings & Settlements) */}
              <Card
                variant="outlined"
                padding={18}
                style={[styles.actionFocusTile, isDesktop && { flex: 1 }]}
              >
                <View style={styles.focusHeader}>
                  <View
                    style={[
                      styles.focusIconWrap,
                      {
                        backgroundColor: theme.colors.surfaceElevated,
                        borderWidth: 1,
                        borderColor: theme.colors.border,
                      },
                    ]}
                  >
                    <AppIcon
                      name="dollar-sign"
                      size={15}
                      color={theme.colors.accent}
                    />
                  </View>
                  <Text
                    style={[
                      styles.focusTag,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    PAYMENT SETTLEMENTS
                  </Text>
                </View>

                <Text
                  style={[
                    styles.focusValue,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  {paymentCount} Pending Ping{paymentCount !== 1 ? 's' : ''}
                </Text>
                <Text
                  style={[
                    styles.focusSub,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {paymentCount > 0
                    ? 'Remind members to clear outstanding balances'
                    : 'All trip expense splits are currently settled'}
                </Text>

                <Pressable
                  onPress={() => setActiveFilter('Payment')}
                  style={styles.focusActionLink}
                >
                  <Text
                    style={[
                      styles.focusActionText,
                      { color: theme.colors.accent },
                    ]}
                  >
                    View Payment Pings
                  </Text>
                  <AppIcon
                    name="arrow-right"
                    size={13}
                    color={theme.colors.accent}
                  />
                </Pressable>
              </Card>
            </View>

            {/* ── SEARCH & FILTER TOOLBAR ── */}
            <View style={styles.toolbarContainer}>
              <CompactFilterToolbar
                search={
                  <View
                    style={[
                      styles.searchBox,
                      { backgroundColor: theme.colors.surface },
                    ]}
                  >
                    <AppIcon
                      name="search"
                      size={16}
                      color={theme.colors.textTertiary}
                    />
                    <TextInput
                      style={[
                        styles.searchInput,
                        { color: theme.colors.textPrimary },
                      ]}
                      placeholder="Search by trip, member name, description..."
                      placeholderTextColor={theme.colors.textTertiary}
                      value={searchQuery}
                      onChangeText={setSearchQuery}
                    />
                    {searchQuery.length > 0 && (
                      <Pressable onPress={() => setSearchQuery('')} hitSlop={6}>
                        <AppIcon
                          name="x"
                          size={14}
                          color={theme.colors.textTertiary}
                        />
                      </Pressable>
                    )}
                  </View>
                }
                activeCount={Number(activeFilter !== 'All')}
                onReset={() => setActiveFilter('All')}
                title="Reminder filters"
              >
                <CompactFilterGroup
                  label="Status and type"
                  options={FILTER_PILLS.map(p => ({
                    id: p.key,
                    label: p.label,
                    icon: p.icon,
                  }))}
                  value={activeFilter}
                  onChange={setActiveFilter}
                />
              </CompactFilterToolbar>
            </View>

            {/* ── TIMELINE SECTIONS & BALANCED GRID ── */}
            {sections.length === 0 ? (
              <ReminderEmptyState filter={activeFilter} />
            ) : (
              sections.map(section => (
                <View key={section.title} style={styles.timelineSection}>
                  <View style={styles.sectionHeaderRow}>
                    <View style={styles.sectionTitleGroup}>
                      <View
                        style={[
                          styles.timelineStatusDot,
                          {
                            backgroundColor:
                              section.title === 'Overdue'
                                ? theme.colors.negative
                                : section.title === 'Today'
                                  ? theme.colors.accent
                                  : section.title === 'Completed'
                                    ? theme.colors.positive
                                    : theme.colors.textTertiary,
                          },
                        ]}
                      />
                      <Text
                        style={[
                          styles.sectionTitle,
                          { color: theme.colors.textPrimary },
                        ]}
                      >
                        {section.title}
                      </Text>
                    </View>

                    <View style={styles.sectionBadge}>
                      <Text
                        style={[
                          styles.sectionBadgeText,
                          { color: theme.colors.textSecondary },
                        ]}
                      >
                        {section.data.length}
                      </Text>
                    </View>
                  </View>

                  {/* Adaptive Grid: 2 columns on Desktop for balanced width */}
                  <View style={styles.cardsGrid}>
                    {section.data.map((item, index) => renderItem(item, index))}
                  </View>
                </View>
              ))
            )}
          </View>
        </ScrollView>

        {/* Floating Action Button (Mobile Only) */}
        {!isDesktop && (
          <ReminderFAB
            style={{ bottom: Math.max(insets.bottom, 16) + 16 }}
            onPress={() => {
              haptics.light();
              setShowCreate(true);
            }}
            onLongPress={() => {
              haptics.light();
              setShowCreate(true);
            }}
          />
        )}

        <Modal
          visible={!!reschedule}
          transparent
          animationType="fade"
          onRequestClose={() => setReschedule(null)}
        >
          <View
            style={{
              flex: 1,
              backgroundColor: 'rgba(0,0,0,0.5)',
              justifyContent: 'center',
              padding: 20,
            }}
          >
            <View
              style={{
                backgroundColor: theme.colors.surface,
                borderRadius: 16,
                padding: 20,
                gap: 12,
              }}
            >
              <Text
                style={{
                  color: theme.colors.textPrimary,
                  fontWeight: '700',
                  fontSize: 18,
                }}
              >
                Reschedule personal reminder
              </Text>
              <Text style={{ color: theme.colors.textSecondary }}>
                Enter a future YYYY-MM-DD HH:mm in {timeZone}. Paused reminders
                stay paused.
              </Text>
              <TextInput
                value={reschedule?.value || ''}
                onChangeText={value =>
                  setReschedule(old => (old ? { ...old, value } : null))
                }
                placeholder="YYYY-MM-DD HH:mm"
                placeholderTextColor={theme.colors.textTertiary}
                style={{
                  color: theme.colors.textPrimary,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  padding: 12,
                  borderRadius: 8,
                }}
              />
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'flex-end',
                  gap: 20,
                }}
              >
                <Pressable onPress={() => setReschedule(null)}>
                  <Text style={{ color: theme.colors.textSecondary }}>
                    Cancel
                  </Text>
                </Pressable>
                <Pressable
                  disabled={rescheduleMutation.isPending}
                  onPress={() => {
                    if (!reschedule) return;
                    const next = parseReminderWallTime(
                      reschedule.value,
                      timeZone,
                    );
                    if (
                      !next ||
                      !reminderScopeMatches(
                        reschedule.scope,
                        currentCollaborationScope(),
                      )
                    ) {
                      appAlert(
                        'Review time',
                        'Enter a valid future time in the current account.',
                      );
                      return;
                    }
                    rescheduleMutation.mutate(
                      {
                        id: reschedule.item._id,
                        nextTriggerAt: next,
                        timeZone,
                        expectedUpdatedAt: reschedule.item.updatedAt,
                        status: reschedule.item.status,
                        scope: reschedule.scope,
                      },
                      {
                        onSuccess: () => {
                          setReschedule(null);
                          appAlert('Rescheduled', 'Reminder time saved.');
                        },
                      },
                    );
                  }}
                >
                  <Text
                    style={{ color: theme.colors.accent, fontWeight: '700' }}
                  >
                    Save schedule
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
        <CreateReminderModal
          key={JSON.stringify(viewerScope)}
          visible={showCreate}
          onClose={() => setShowCreate(false)}
        />
      </View>
    </GlobalBackground>
  );
}

// ============================================================
// STYLES
// ============================================================

function createStyles(theme: Theme) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: 'transparent' },
    scrollView: { flex: 1 },
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      gap: 10,
    },
    loadingText: { fontSize: 13, fontWeight: '600' },

    // Header Bar
    headerBar: {
      paddingHorizontal: 16,
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
      zIndex: 50,
    },
    headerInner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      width: '100%',
    },
    desktopHeaderInner: {
      maxWidth: 1300,
      alignSelf: 'center',
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    backBtn: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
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
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    actionBtn: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    desktopCreateBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: theme.colors.accent,
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: 999,
    },
    desktopCreateText: {
      color: theme.colors.accentOn,
      fontSize: 12,
      fontWeight: '700',
    },

    // Content Wrapper
    listContent: {
      paddingTop: 14,
      paddingHorizontal: 16,
    },
    desktopListContent: {
      maxWidth: 1300,
      alignSelf: 'center',
      width: '100%',
      paddingHorizontal: 24,
    },
    mainWrapper: {
      gap: 14,
    },

    // Bento Hero Top Cluster
    heroBentoRow: {
      flexDirection: 'row',
      gap: 12,
      alignItems: 'stretch',
    },
    stackLayout: {
      flexDirection: 'column',
    },
    heroCard: {
      justifyContent: 'space-between',
      gap: 14,
    },
    heroTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
    },
    heroTitleGroup: {
      gap: 3,
    },
    heroLabel: {
      ...typeScale.micro,
      fontWeight: '700',
      color: theme.colors.textTertiary,
      letterSpacing: 0.8,
    },
    heroTitle: {
      ...typeScale.title,
      color: theme.colors.textPrimary,
      fontWeight: '700',
    },
    resolutionPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      borderWidth: 1,
    },
    resolutionRateText: {
      fontSize: 11,
      fontWeight: '700',
    },
    heroStatsStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.colors.surfaceElevated,
      borderRadius: 14,
      padding: 12,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    heroStatItem: {
      flex: 1,
      alignItems: 'center',
    },
    heroStatValue: {
      fontSize: 18,
      fontWeight: '800',
    },
    heroStatLabel: {
      fontSize: 9.5,
      fontWeight: '700',
      color: theme.colors.textTertiary,
      letterSpacing: 0.6,
      marginTop: 2,
    },
    heroDivider: {
      width: 1,
      height: 24,
      backgroundColor: theme.colors.border,
    },

    // Action Focus Tile
    actionFocusTile: {
      justifyContent: 'space-between',
      gap: 8,
    },
    focusHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    focusIconWrap: {
      width: 30,
      height: 30,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
    },
    focusTag: {
      ...typeScale.micro,
      fontWeight: '700',
      letterSpacing: 0.6,
    },
    focusValue: {
      ...typeScale.heading,
      fontWeight: '700',
    },
    focusSub: {
      ...typeScale.caption,
      lineHeight: 17,
    },
    focusActionLink: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginTop: 4,
    },
    focusActionText: {
      ...typeScale.caption,
      fontWeight: '700',
    },

    // Toolbar
    toolbarContainer: {
      gap: 10,
    },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      height: 44,
      borderRadius: radius.input,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    searchInput: {
      flex: 1,
      fontSize: 14,
      fontWeight: '500',
      padding: 0,
    },

    // Timeline Sections
    timelineSection: {
      gap: 10,
      marginTop: 6,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 2,
    },
    sectionTitleGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    timelineStatusDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    sectionTitle: {
      ...typeScale.body,
      fontWeight: '700',
    },
    sectionBadge: {
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.colors.border,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
    },
    sectionBadgeText: {
      fontSize: 11,
      fontWeight: '700',
    },

    // Adaptive Cards Grid
    cardsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 12,
    },
    cardCol: {
      flex: 1,
      minWidth: Platform.OS === 'web' ? 380 : '100%',
    },

    // FAB
    fabContainer: {
      position: 'absolute',
      right: 20,
      zIndex: 100,
    },
  });
}
