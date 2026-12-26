import AppIcon from '../../common/AppIcon';
import React from 'react';
import { View, Text, Share, Pressable, Image } from 'react-native';
import { router } from 'expo-router';
import { ArrivalConciergeCard } from '../../local';
import { GlassCard } from '../../ui/GlassCard';
import { haptics } from '../../../utils/haptics';
import { formatAmount } from '../../../utils/formatters';
import {
  expenseReportMoney,
  formatVerifiedReportMoney,
} from '../../../utils/reportMoney';
import { getStopCoverImage } from '../../../utils/tripImage';
import { TravelAffiliateCard } from '../../ads/TravelAffiliateCard';
import { getCategoryIconAndColor } from './TripControls';
import { SummarySubView } from './SummarySubView';
import { AnalyticsSubView } from './AnalyticsSubView';
import { LeaderboardSubView } from './LeaderboardSubView';
import { StorySubView } from './StorySubView';
import { type TripDetails } from './useTripDetails';

export const TripOverviewTab = ({
  styles,
  concierge,
  id,
  setActiveTab,
  setShowInviteFriendModal,
  theme,
  setActiveSubView,
  setShowPublishBlueprintSheet,
  setShowMoreActionsModal,
  activeSubView,
  trip,
  passportTrip,
  budget,
  isOverBudget,
  cs,
  spent,
  progressPercent,
  recentExpenses,
  recentExpensesState,
  retryRecentExpenses,
  dur,
}: Pick<
  TripDetails,
  | 'styles'
  | 'concierge'
  | 'id'
  | 'setActiveTab'
  | 'setShowInviteFriendModal'
  | 'theme'
  | 'setActiveSubView'
  | 'setShowPublishBlueprintSheet'
  | 'setShowMoreActionsModal'
  | 'activeSubView'
  | 'trip'
  | 'passportTrip'
  | 'budget'
  | 'isOverBudget'
  | 'cs'
  | 'spent'
  | 'progressPercent'
  | 'recentExpenses'
  | 'recentExpensesState'
  | 'retryRecentExpenses'
  | 'dur'
>) => (
  <View style={styles.tabContent}>
    {concierge.isArrivalActive && concierge.arrivedStop && (
      <ArrivalConciergeCard
        tripId={(id as string) || ''}
        stop={concierge.arrivedStop}
        distanceKm={concierge.distanceKm ?? 0}
        matchedBooking={concierge.matchedBooking}
        onDismiss={concierge.dismissConcierge}
        onOpenExplore={() => setActiveTab(6)}
      />
    )}

    {/* 5 Sleek Floating Action Buttons (matching media_1790183686571.jpg) */}
    <View style={styles.quickActionsBar}>
      <Pressable
        style={styles.quickActionCircleBtn}
        onPress={() => {
          haptics.selection();
          setShowInviteFriendModal(true);
        }}
      >
        <View
          style={[
            styles.quickActionCircleIcon,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.isDark
                ? 'rgba(255,255,255,0.12)'
                : 'rgba(0,0,0,0.08)',
            },
          ]}
        >
          <AppIcon name="user-plus" size={19} color={theme.colors.primary} />
        </View>
        <Text
          style={[
            styles.quickActionCircleLabel,
            { color: theme.colors.textSecondary },
          ]}
        >
          Invite
        </Text>
      </Pressable>

      <Pressable
        style={styles.quickActionCircleBtn}
        onPress={() => {
          haptics.selection();
          setActiveTab(1); // Itinerary / Planner
        }}
      >
        <View
          style={[
            styles.quickActionCircleIcon,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.isDark
                ? 'rgba(255,255,255,0.12)'
                : 'rgba(0,0,0,0.08)',
            },
          ]}
        >
          <AppIcon name="calendar" size={19} color="#3B82F6" />
        </View>
        <Text
          style={[
            styles.quickActionCircleLabel,
            { color: theme.colors.textSecondary },
          ]}
        >
          Itinerary
        </Text>
      </Pressable>

      <Pressable
        style={styles.quickActionCircleBtn}
        onPress={() => {
          haptics.selection();
          setActiveSubView('summary');
        }}
      >
        <View
          style={[
            styles.quickActionCircleIcon,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.isDark
                ? 'rgba(255,255,255,0.12)'
                : 'rgba(0,0,0,0.08)',
            },
          ]}
        >
          <AppIcon name="pie-chart" size={19} color="#10B981" />
        </View>
        <Text
          style={[
            styles.quickActionCircleLabel,
            { color: theme.colors.textSecondary },
          ]}
        >
          Budget
        </Text>
      </Pressable>

      <Pressable
        style={styles.quickActionCircleBtn}
        onPress={() => {
          haptics.selection();
          setActiveTab(2); // Split / Expenses
        }}
      >
        <View
          style={[
            styles.quickActionCircleIcon,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.isDark
                ? 'rgba(255,255,255,0.12)'
                : 'rgba(0,0,0,0.08)',
            },
          ]}
        >
          <AppIcon name="receipt" size={19} color="#8B5CF6" />
        </View>
        <Text
          style={[
            styles.quickActionCircleLabel,
            { color: theme.colors.textSecondary },
          ]}
        >
          Split
        </Text>
      </Pressable>

      <Pressable
        testID="share-plan-quick-action"
        style={styles.quickActionCircleBtn}
        onPress={() => {
          haptics.selection();
          setShowPublishBlueprintSheet(true);
        }}
      >
        <View
          style={[
            styles.quickActionCircleIcon,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <AppIcon name="share-2" size={19} color={theme.colors.primary} />
        </View>
        <Text
          style={[
            styles.quickActionCircleLabel,
            { color: theme.colors.textSecondary },
          ]}
        >
          Share Plan
        </Text>
      </Pressable>

      <Pressable
        style={styles.quickActionCircleBtn}
        onPress={() => {
          haptics.selection();
          setShowMoreActionsModal(true);
        }}
      >
        <View
          style={[
            styles.quickActionCircleIcon,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.isDark
                ? 'rgba(255,255,255,0.12)'
                : 'rgba(0,0,0,0.08)',
            },
          ]}
        >
          <AppIcon
            name="more-horizontal"
            size={19}
            color={theme.colors.textPrimary}
          />
        </View>
        <Text
          style={[
            styles.quickActionCircleLabel,
            { color: theme.colors.textSecondary },
          ]}
        >
          More
        </Text>
      </Pressable>
    </View>

    {/* DYNAMIC CONTENT SWITCHER */}
    {activeSubView === 'summary' && (
      <SummarySubView
        theme={theme}
        dur={dur}
        cs={cs}
        tripId={id as string}
        onBack={() => setActiveSubView('overview')}
      />
    )}

    {activeSubView === 'analytics' && (
      <AnalyticsSubView
        theme={theme}
        tripId={id as string}
        onBack={() => setActiveSubView('overview')}
      />
    )}

    {activeSubView === 'rankings' && (
      <LeaderboardSubView
        theme={theme}
        tripId={id as string}
        onBack={() => setActiveSubView('overview')}
      />
    )}

    {activeSubView === 'story' && (
      <StorySubView
        theme={theme}
        cs={cs}
        trip={trip}
        passportTrip={passportTrip}
        onBack={() => setActiveSubView('overview')}
      />
    )}

    {/* DEFAULT EXECUTIVE OVERVIEW */}
    {activeSubView === 'overview' && (
      <>
        {/* Modern Trip Summary Card (matching media_1790183686571.jpg) */}
        <GlassCard
          style={styles.cleanSummaryCard}
          intensity={theme.isDark ? 20 : 10}
        >
          <View style={styles.cleanSummaryHeader}>
            <Text
              style={[
                styles.cleanSummaryTitle,
                { color: theme.colors.textPrimary },
              ]}
            >
              Trip Summary
            </Text>
            <View
              style={[
                styles.cleanSummaryBadge,
                {
                  backgroundColor:
                    budget > 0
                      ? isOverBudget
                        ? 'rgba(239, 68, 68, 0.15)'
                        : 'rgba(16, 185, 129, 0.15)'
                      : 'rgba(59, 130, 246, 0.15)',
                },
              ]}
            >
              <Text
                style={[
                  styles.cleanSummaryBadgeText,
                  {
                    color:
                      budget > 0
                        ? isOverBudget
                          ? theme.colors.danger
                          : theme.colors.success
                        : theme.colors.primary,
                  },
                ]}
              >
                {!Number.isFinite(trip.totalSpentBase) ||
                !Number.isFinite(trip.totalBudget)
                  ? 'Totals unavailable'
                  : budget > 0
                    ? isOverBudget
                      ? 'Over Budget'
                      : 'On Track'
                    : 'Live Tracking'}
              </Text>
            </View>
          </View>

          <View style={styles.cleanSummaryAmountsRow}>
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.cleanSummaryAmountLabel,
                  { color: theme.colors.textTertiary },
                ]}
              >
                Total Spent
              </Text>
              <Text
                style={[
                  styles.cleanSummaryAmountValue,
                  { color: theme.colors.textPrimary },
                ]}
              >
                {formatVerifiedReportMoney(
                  trip.totalSpentBase,
                  trip.baseCurrency,
                ) ?? 'Unavailable'}
              </Text>
            </View>
            <View style={{ flex: 1, alignItems: 'flex-end' }}>
              <Text
                style={[
                  styles.cleanSummaryAmountLabel,
                  { color: theme.colors.textTertiary },
                ]}
              >
                Trip Budget
              </Text>
              <Text
                style={[
                  styles.cleanSummaryBudgetVal,
                  { color: theme.colors.textSecondary },
                ]}
              >
                {!Number.isFinite(trip.totalBudget)
                  ? 'Unavailable'
                  : budget > 0
                    ? (formatVerifiedReportMoney(
                        trip.totalBudget,
                        trip.baseCurrency,
                      ) ?? 'Unavailable')
                    : 'No Limit'}
              </Text>
            </View>
          </View>

          {/* Progress Bar */}
          {Number.isFinite(trip.totalSpentBase) &&
            Number.isFinite(trip.totalBudget) && (
              <>
                <View style={styles.cleanProgressBarBg}>
                  <View
                    style={[
                      styles.cleanProgressBarFill,
                      {
                        width: `${Math.min(progressPercent, 100)}%`,
                        backgroundColor: isOverBudget
                          ? theme.colors.danger
                          : theme.colors.primary,
                      },
                    ]}
                  />
                </View>
                <View style={styles.cleanProgressFooter}>
                  <Text
                    style={[
                      styles.cleanProgressSubtext,
                      { color: theme.colors.textTertiary },
                    ]}
                  >
                    {budget > 0
                      ? `${progressPercent.toFixed(0)}% of budget used`
                      : `${trip.stops?.length || 0} destinations logged`}
                  </Text>
                  {budget > 0 && (
                    <Text
                      style={[
                        styles.cleanProgressRemaining,
                        {
                          color: isOverBudget
                            ? theme.colors.danger
                            : theme.colors.success,
                        },
                      ]}
                    >
                      {isOverBudget
                        ? `${cs}${(spent - budget).toLocaleString()} over`
                        : `${cs}${(budget - spent).toLocaleString()} left`}
                    </Text>
                  )}
                </View>
              </>
            )}
        </GlassCard>

        {/* Recent Expenses Section (matching media_1790183686571.jpg) */}
        <View style={styles.sectionHeaderRow}>
          <Text
            style={[
              styles.sectionHeaderTitle,
              { color: theme.colors.textPrimary },
            ]}
          >
            Recent Expenses
          </Text>
          <Pressable onPress={() => setActiveTab(2)}>
            <Text
              style={[
                styles.sectionHeaderAction,
                { color: theme.colors.primary },
              ]}
            >
              View all
            </Text>
          </Pressable>
        </View>

        {recentExpensesState === 'refreshing' && (
          <Text style={{ color: theme.colors.textSecondary }}>
            Refreshing · last loaded expenses
          </Text>
        )}
        {recentExpensesState === 'offline' && (
          <Text style={{ color: theme.colors.textSecondary }}>
            Cached expenses · offline
          </Text>
        )}
        {recentExpensesState === 'loading' ||
        recentExpensesState === 'unavailable' ? (
          <GlassCard
            style={styles.emptyExpenseMiniCard}
            intensity={theme.isDark ? 10 : 5}
          >
            <Text
              accessibilityRole="alert"
              style={[
                styles.emptyExpenseMiniText,
                { color: theme.colors.textSecondary },
              ]}
            >
              {recentExpensesState === 'loading'
                ? 'Loading recent expenses…'
                : 'Recent expenses unavailable.'}
            </Text>
            {recentExpensesState === 'unavailable' && (
              <Pressable
                accessibilityRole="button"
                onPress={() => retryRecentExpenses()}
              >
                <Text style={{ color: theme.colors.primary }}>Retry</Text>
              </Pressable>
            )}
          </GlassCard>
        ) : recentExpenses.length > 0 ? (
          <View style={styles.recentExpensesList}>
            {recentExpenses.map((exp: any) => {
              const catMeta = getCategoryIconAndColor(exp.category);
              const reportMoney = expenseReportMoney(exp, trip.baseCurrency);
              return (
                <Pressable
                  key={exp._id}
                  style={({ pressed }) => [
                    styles.recentExpenseRow,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.isDark
                        ? 'rgba(255,255,255,0.06)'
                        : 'rgba(0,0,0,0.05)',
                    },
                    pressed && { transform: [{ scale: 0.99 }] },
                  ]}
                  onPress={() => setActiveTab(2)}
                >
                  <View
                    style={[
                      styles.recentExpenseIconBox,
                      { backgroundColor: catMeta.bg },
                    ]}
                  >
                    <AppIcon
                      name={catMeta.icon as any}
                      size={18}
                      color={catMeta.color}
                    />
                  </View>
                  <View style={styles.recentExpenseInfo}>
                    <Text
                      style={[
                        styles.recentExpenseTitle,
                        { color: theme.colors.textPrimary },
                      ]}
                      numberOfLines={1}
                    >
                      {exp.title}
                    </Text>
                    <Text
                      style={[
                        styles.recentExpenseSub,
                        { color: theme.colors.textTertiary },
                      ]}
                      numberOfLines={1}
                    >
                      {exp.paidByName
                        ? `Paid by ${exp.paidByName}`
                        : trip.title}{' '}
                      • {exp.category || 'General'}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text
                      style={[
                        styles.recentExpenseAmount,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      {reportMoney.primary}
                    </Text>
                    {reportMoney.secondary && (
                      <Text
                        style={{
                          color: theme.colors.textSecondary,
                          fontSize: 11,
                        }}
                      >
                        {reportMoney.secondary} base
                      </Text>
                    )}
                    <AppIcon
                      name="chevron-right"
                      size={14}
                      color={theme.colors.textTertiary}
                      style={{ marginTop: 2 }}
                    />
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <GlassCard
            style={styles.emptyExpenseMiniCard}
            intensity={theme.isDark ? 10 : 5}
          >
            <Text
              style={[
                styles.emptyExpenseMiniText,
                { color: theme.colors.textSecondary },
              ]}
            >
              {recentExpensesState === 'offline'
                ? 'No cached expenses available while offline.'
                : 'No expenses logged yet. Tap + to record your first bill!'}
            </Text>
            <Pressable
              style={[
                styles.miniAddExpenseBtn,
                { backgroundColor: theme.colors.primary },
              ]}
              onPress={() => router.push(`/(app)/trips/${id}/add-expense`)}
            >
              <AppIcon name="plus" size={14} color="#FFF" />
              <Text style={styles.miniAddExpenseBtnText}>Add Expense</Text>
            </Pressable>
          </GlassCard>
        )}

        {/* Stops Highlight Shortcut */}
        <View style={[styles.sectionHeaderRow, { marginTop: 22 }]}>
          <Text
            style={[
              styles.sectionHeaderTitle,
              { color: theme.colors.textPrimary },
            ]}
          >
            Destinations ({trip.stops?.length || 0})
          </Text>
          <Pressable onPress={() => setActiveTab(3)}>
            <Text
              style={[
                styles.sectionHeaderAction,
                { color: theme.colors.primary },
              ]}
            >
              View Deck →
            </Text>
          </Pressable>
        </View>

        <GlassCard
          style={styles.stopsHighlightCard}
          intensity={theme.isDark ? 12 : 6}
        >
          {trip.stops && trip.stops.length > 0 ? (
            <Pressable
              style={styles.stopsHighlightContent}
              onPress={() => setActiveTab(3)}
            >
              <Image
                source={{ uri: getStopCoverImage(trip.stops[0], trip.title) }}
                style={styles.stopsHighlightThumb}
              />
              <View style={{ flex: 1, paddingLeft: 12 }}>
                <Text
                  style={[
                    styles.stopsHighlightName,
                    { color: theme.colors.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {trip.stops[0].name}
                </Text>
                <Text
                  style={[
                    styles.stopsHighlightSub,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {trip.stops[0].expenseCount || 0} expenses ·{' '}
                  {formatAmount(
                    trip.stops[0].totalSpentBase || 0,
                    trip.baseCurrency,
                  )}
                </Text>
              </View>
              <View
                style={[
                  styles.stopsHighlightBadge,
                  { backgroundColor: theme.colors.primaryBg },
                ]}
              >
                <Text
                  style={[
                    styles.stopsHighlightBadgeText,
                    { color: theme.colors.primary },
                  ]}
                >
                  +{trip.stops.length} Stops
                </Text>
              </View>
            </Pressable>
          ) : (
            <View style={styles.stopsHighlightEmpty}>
              <Text
                style={[
                  styles.emptyExpenseMiniText,
                  { color: theme.colors.textSecondary },
                ]}
              >
                Organize your trip by adding destinations.
              </Text>
              <Pressable
                style={[
                  styles.miniAddExpenseBtn,
                  { backgroundColor: theme.colors.primary, marginTop: 8 },
                ]}
                onPress={() => router.push(`/(app)/trips/${id}/add-stop`)}
              >
                <AppIcon name="plus" size={14} color="#FFF" />
                <Text style={styles.miniAddExpenseBtnText}>Add First Stop</Text>
              </Pressable>
            </View>
          )}
        </GlassCard>
        {/* Contextual Travel Partner Deal */}
        <View style={{ marginTop: 20 }}>
          <TravelAffiliateCard destination={trip.title} type="hotel" />
        </View>
      </>
    )}
  </View>
);
