import React from 'react';
import { View, Text, TextInput, Pressable } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { appAlert } from '../../../../utils/dialog';
import { PlannerProgressCard } from '../PlannerProgressCard';
import { BudgetSummaryCard } from '../BudgetSummaryCard';
import { BudgetSpendingGuidance } from '../BudgetSpendingGuidance';
import AppIcon from '../../../common/AppIcon';
import GlobalLoader from '../../../common/GlobalLoader';
import { Badge, Card } from '../../../ui';
import { SectionHeader } from './PlannerControls';
import { layoutStyles } from './plannerStyles';
import { type PlannerWorkspace } from './usePlannerWorkspace';

export const PlannerOverview = ({
  plan,
  readinessAvailable,
  readinessProgress,
  theme,
  setShowActivationModal,
  setShowCompleteModal,
  urgentChecklist,
  upcomingFlights,
  expiringDocs,
  setActiveTab,
  bookingsCount,
  packProgress,
  checkDone,
  checkItems,
  liveBudget,
  budget,
  openWizard,
  createBudgetReminder,
  notesText,
  setNotesText,
  saveCurrentNotes,
  notesEditable,
  isLoadingReminders,
  remindersUnavailable,
  tripReminders,
}: Pick<
  PlannerWorkspace,
  | 'plan'
  | 'readinessAvailable'
  | 'readinessProgress'
  | 'theme'
  | 'setShowActivationModal'
  | 'setShowCompleteModal'
  | 'urgentChecklist'
  | 'upcomingFlights'
  | 'expiringDocs'
  | 'setActiveTab'
  | 'bookingsCount'
  | 'packProgress'
  | 'checkDone'
  | 'checkItems'
  | 'liveBudget'
  | 'budget'
  | 'openWizard'
  | 'createBudgetReminder'
  | 'notesText'
  | 'setNotesText'
  | 'saveCurrentNotes'
  | 'notesEditable'
  | 'isLoadingReminders'
  | 'remindersUnavailable'
  | 'tripReminders'
>) => (
  <Animated.View entering={FadeIn} style={{ gap: 16 }}>
    {/* Launch Banner if pending */}
    {plan?.tripStatus !== 'active' && plan?.tripStatus !== 'completed' && (
      <View
        style={[
          layoutStyles(theme).launchBanner,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
          },
        ]}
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
            style={[
              layoutStyles(theme).launchIcon,
              { backgroundColor: theme.colors.accent },
            ]}
          >
            <AppIcon name="zap" size={16} color={theme.colors.accentOn} />
          </View>
          <View style={{ flex: 1 }}>
            <Text
              style={[
                layoutStyles(theme).launchTitle,
                { color: theme.colors.textPrimary },
              ]}
            >
              Ready to take off?
            </Text>
            <Text
              style={[
                layoutStyles(theme).launchSub,
                { color: theme.colors.textSecondary },
              ]}
            >
              Activate your travel plan to unlock live tracking
            </Text>
          </View>
        </View>
        <Pressable
          onPress={() => setShowActivationModal(true)}
          style={[
            layoutStyles(theme).launchBtn,
            { backgroundColor: theme.colors.accent },
          ]}
        >
          <Text
            style={[
              layoutStyles(theme).launchBtnText,
              { color: theme.colors.accentOn },
            ]}
          >
            Activate Trip
          </Text>
        </Pressable>
      </View>
    )}

    {plan?.tripStatus === 'active' && (
      <View
        style={[
          layoutStyles(theme).launchBanner,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
          },
        ]}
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
            style={[
              layoutStyles(theme).launchIcon,
              { backgroundColor: theme.colors.success },
            ]}
          >
            <AppIcon name="check-circle" size={16} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1 }}>
            <Text
              style={[
                layoutStyles(theme).launchTitle,
                { color: theme.colors.textPrimary },
              ]}
            >
              Trip in Progress
            </Text>
            <Text
              style={[
                layoutStyles(theme).launchSub,
                { color: theme.colors.textSecondary },
              ]}
            >
              Wrap up itinerary, final settlements, and mark trip completed.
            </Text>
          </View>
        </View>
        <Pressable
          onPress={() => setShowCompleteModal(true)}
          style={[
            layoutStyles(theme).launchBtn,
            { backgroundColor: theme.colors.success },
          ]}
        >
          <Text
            style={[layoutStyles(theme).launchBtnText, { color: '#FFFFFF' }]}
          >
            Complete Trip
          </Text>
        </Pressable>
      </View>
    )}

    {(urgentChecklist.length > 0 ||
      upcomingFlights.length > 0 ||
      expiringDocs.length > 0) && (
      <Card variant="outlined" padding={14} style={{ gap: 8 }}>
        <SectionHeader
          title="Pre-Departure Signals"
          icon="alert-triangle"
          iconColor={theme.colors.warning}
        />
        {urgentChecklist.length > 0 && (
          <Pressable
            onPress={() => setActiveTab('Packing')}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
          >
            <Badge
              label={`${urgentChecklist.length} urgent`}
              variant="danger"
            />
            <Text style={{ fontSize: 13, color: theme.colors.textSecondary }}>
              High-priority tasks due within 3 days
            </Text>
          </Pressable>
        )}
        {upcomingFlights.length > 0 && (
          <Pressable
            onPress={() => setActiveTab('Bookings')}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
          >
            <Badge
              label={`${upcomingFlights.length} upcoming`}
              variant="info"
            />
            <Text
              style={{ fontSize: 13, color: theme.colors.textSecondary }}
              numberOfLines={1}
            >
              Next: {upcomingFlights[0]?.airline || 'Flight'}{' '}
              {upcomingFlights[0]?.flightNo || ''}
            </Text>
          </Pressable>
        )}
        {expiringDocs.length > 0 && (
          <Pressable
            onPress={() => setActiveTab('Documents')}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
          >
            <Badge
              label={`${expiringDocs.length} expiring`}
              variant="warning"
            />
            <Text style={{ fontSize: 13, color: theme.colors.textSecondary }}>
              Documents expiring within 30 days
            </Text>
          </Pressable>
        )}
      </Card>
    )}

    {/* KPI Progress Strip */}
    {readinessAvailable ? (
      <PlannerProgressCard
        planningProgress={readinessProgress}
        bookingsCount={bookingsCount}
        bookingsTotal={4}
        packingProgress={packProgress}
        tasksCompleted={checkDone}
        tasksTotal={checkItems.length}
      />
    ) : (
      <Text style={{ color: theme.colors.textSecondary }}>
        Readiness unavailable
      </Text>
    )}

    <BudgetSpendingGuidance pace={liveBudget?.spendingPace} />

    {/* Budget Card */}
    {budget ? (
      <BudgetSummaryCard
        total={liveBudget?.totalBudget ?? budget.total}
        spent={liveBudget?.totalSpent ?? null}
        currency={budget.currency}
        onEdit={() => openWizard('budget')}
        onSetReminder={() => {
          createBudgetReminder(
            { category: 'Overall', spentPercent: 80, month: new Date() },
            {
              onSuccess: () => appAlert('Success', 'Budget reminder active'),
              onError: (err: any) =>
                appAlert('Error', err.message || 'Failed to set reminder'),
            },
          );
        }}
        breakdown={[
          {
            label: 'Flights',
            value: budget.flights,
            icon: 'send',
            color: theme.colors.info,
          },
          {
            label: 'Hotels',
            value: budget.accommodation,
            icon: 'hotel',
            color: theme.colors.warning,
          },
          {
            label: 'Transport',
            value: budget.transport,
            icon: 'truck',
            color: theme.colors.success,
          },
          {
            label: 'Food',
            value: budget.food,
            icon: 'utensils',
            color: theme.colors.warning,
          },
          {
            label: 'Activities',
            value: budget.activities,
            icon: 'zap',
            color: theme.colors.accent,
          },
          {
            label: 'Shopping',
            value: budget.shopping,
            icon: 'shopping-bag',
            color: theme.colors.danger,
          },
        ]}
      />
    ) : (
      <Card>
        <Text style={{ color: theme.colors.textSecondary }}>
          Budget unavailable. Refresh the trip to review it.
        </Text>
      </Card>
    )}

    {/* Quick Scratchpad Notes */}
    <View style={{ gap: 10 }}>
      <SectionHeader
        title="Trip Notepad"
        icon="file-text"
        iconColor={theme.colors.accent}
      />
      <View
        style={[
          layoutStyles(theme).notepadCard,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.isDark
              ? 'rgba(255, 255, 255, 0.08)'
              : 'rgba(0, 0, 0, 0.06)',
          },
        ]}
      >
        <TextInput
          style={[
            layoutStyles(theme).notesInput,
            {
              color: theme.colors.textPrimary,
              fontFamily: theme.typography.fontFamily.sans,
            },
          ]}
          multiline
          placeholder="Jot down quick thoughts, flight gate info, places to visit, or group notes..."
          placeholderTextColor={theme.colors.textTertiary}
          value={notesText}
          onChangeText={setNotesText}
          editable={notesEditable}
          onBlur={saveCurrentNotes}
        />
        <View style={layoutStyles(theme).notesFooter}>
          <Text
            style={[
              layoutStyles(theme).notesAutoSave,
              { color: theme.colors.textTertiary },
            ]}
          >
            Changes auto-save on blur
          </Text>
        </View>
      </View>
    </View>

    {/* Reminders Stream */}
    <View style={{ gap: 10 }}>
      <SectionHeader
        title="Trip Reminders"
        icon="bell"
        iconColor={theme.colors.warning}
      />
      {isLoadingReminders ? (
        <GlobalLoader
          variant="inline"
          size="small"
          color={theme.colors.warning}
        />
      ) : remindersUnavailable ? (
        <Text style={{ color: theme.colors.textSecondary }}>
          Trip reminders unavailable.
        </Text>
      ) : tripReminders.length === 0 ? (
        <View
          style={[
            layoutStyles(theme).emptyReminders,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.isDark
                ? 'rgba(255, 255, 255, 0.06)'
                : 'rgba(0, 0, 0, 0.05)',
            },
          ]}
        >
          <AppIcon name="bell" size={16} color={theme.colors.textTertiary} />
          <Text
            style={[
              layoutStyles(theme).emptyRemindersText,
              { color: theme.colors.textTertiary },
            ]}
          >
            No active alerts. Add tasks with due dates or set budget warnings.
          </Text>
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          {tripReminders.map((reminder: any) => (
            <View
              key={reminder._id}
              style={[
                layoutStyles(theme).reminderRow,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.isDark
                    ? 'rgba(255, 255, 255, 0.06)'
                    : 'rgba(0, 0, 0, 0.05)',
                },
              ]}
            >
              <AppIcon name="bell" size={14} color={theme.colors.warning} />
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    layoutStyles(theme).reminderTitle,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  {reminder.title}
                </Text>
                {reminder.message ? (
                  <Text
                    style={[
                      layoutStyles(theme).reminderMsg,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    {reminder.message}
                  </Text>
                ) : null}
              </View>
              {reminder.status === 'active' && (
                <View style={layoutStyles(theme).activeBadge}>
                  <Text style={layoutStyles(theme).activeBadgeText}>
                    ACTIVE
                  </Text>
                </View>
              )}
            </View>
          ))}
        </View>
      )}
    </View>
  </Animated.View>
);
