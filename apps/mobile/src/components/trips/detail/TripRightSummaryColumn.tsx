import AppIcon from '../../common/AppIcon';
import React from 'react';
import { View, Text, Platform } from 'react-native';
import { GlassCard } from '../../ui/GlassCard';
import { formatAmount } from '../../../utils/formatters';
import { type TripDetails } from './useTripDetails';

export const TripRightSummaryColumn = ({
  styles,
  theme,
  budget,
  isOverBudget,
  progressPercent,
  cs,
  spent,
  trip,
  dur,
}: Pick<
  TripDetails,
  | 'styles'
  | 'theme'
  | 'budget'
  | 'isOverBudget'
  | 'progressPercent'
  | 'cs'
  | 'spent'
  | 'trip'
  | 'dur'
>) => (
  <View style={styles.desktopSummary}>
    <View
      style={[
        styles.progressCard,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.isDark ? 'rgba(255,255,255,0.08)' : '#F1F5F9',
          borderWidth: 1,
          borderRadius: 20,
          padding: 18,

          ...Platform.select({
            web: {
              boxShadow: '0 4px 20px rgba(0,0,0,0.04)',
            } as any,

            default: {
              shadowColor: '#000',

              shadowOffset: {
                width: 0,
                height: 4,
              },

              shadowOpacity: 0.1,
              shadowRadius: 10,
              elevation: 4,
            },
          }),
        },
      ]}
    >
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 14,
        }}
      >
        <Text
          style={[
            styles.sectionHeader,
            { color: theme.colors.textPrimary, marginBottom: 0 },
          ]}
        >
          Trip Progress
        </Text>
        {budget > 0 ? (
          <View
            style={{
              backgroundColor: isOverBudget ? '#FEE2E2' : '#EFF6FF',
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 999,
            }}
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: '800',
                color: isOverBudget ? '#EF4444' : '#2563EB',
              }}
            >
              {isOverBudget ? 'Over Budget' : 'On Track'}
            </Text>
          </View>
        ) : (
          <View
            style={{
              backgroundColor: '#ECFDF5',
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 999,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: '800', color: '#10B981' }}>
              Live Tracking
            </Text>
          </View>
        )}
      </View>
      <View style={styles.progressRow}>
        <View
          style={[
            styles.progressCircle,
            {
              borderColor:
                budget > 0
                  ? isOverBudget
                    ? theme.colors.danger
                    : theme.colors.primary
                  : theme.colors.primary,
              backgroundColor: `${theme.colors.primary}10`,
            },
          ]}
        >
          <Text
            style={[
              styles.progressCircleText,
              { color: theme.colors.textPrimary, fontWeight: '900' },
            ]}
          >
            {budget > 0 ? `${progressPercent.toFixed(0)}%` : 'LIVE'}
          </Text>
        </View>
        <View style={styles.progressDetails}>
          <Text
            style={[
              styles.progressAmount,
              {
                color: theme.colors.textPrimary,
                fontSize: 18,
                fontWeight: '900',
              },
            ]}
          >
            {cs}
            {spent.toLocaleString()}
          </Text>
          <Text
            style={[
              styles.progressSubtext,
              { color: theme.colors.textSecondary, fontSize: 12 },
            ]}
          >
            {budget > 0
              ? `of ${cs}${budget.toLocaleString()} budget`
              : 'Total expenses logged'}
          </Text>
          {budget > 0 && (
            <View
              style={[
                styles.progressBarBg,
                {
                  backgroundColor: theme.colors.borderLight,
                  height: 6,
                  borderRadius: 3,
                  marginTop: 6,
                },
              ]}
            >
              <View
                style={[
                  styles.progressBarFill,
                  {
                    width: `${Math.min(progressPercent, 100)}%`,
                    backgroundColor: isOverBudget
                      ? theme.colors.danger
                      : theme.colors.primary,
                    height: '100%',
                    borderRadius: 3,
                  },
                ]}
              />
            </View>
          )}
        </View>
      </View>
    </View>

    <View style={styles.rightKpiGrid}>
      {[
        {
          icon: 'wallet',
          label: 'BUDGET',
          value: `${formatAmount(budget, trip.baseCurrency)}`,
          sub: dur > 0 ? `${dur} Days` : 'Allocated',
          bg: '#EFF6FF',
          color: '#2563EB',
        },
        {
          icon: 'credit-card',
          label: 'TOTAL SPENT',
          value: `${formatAmount(spent, trip.baseCurrency)}`,
          sub: budget > 0 ? `${progressPercent.toFixed(0)}% used` : 'Logged',
          bg: '#FEF2F2',
          color: '#EF4444',
        },
        {
          icon: 'pie-chart',
          label: 'REMAINING',
          value: `${formatAmount(Math.max(budget - spent, 0), trip.baseCurrency)}`,
          sub: isOverBudget ? 'Over' : 'Left',
          bg: '#ECFDF5',
          color: '#10B981',
        },
        {
          icon: 'calendar',
          label: 'DAILY AVG',
          value: `${formatAmount(dur > 0 ? spent / dur : spent, trip.baseCurrency)}`,
          sub: 'Per day',
          bg: '#FEF3C7',
          color: '#D97706',
        },
      ].map((stat, i) => (
        <GlassCard
          key={i}
          style={styles.rightKpiCard}
          intensity={theme.isDark ? 15 : 10}
        >
          <View style={styles.kpiHeaderRow}>
            <View
              style={[
                styles.kpiIconWrap,
                {
                  backgroundColor: theme.isDark ? `${stat.color}20` : stat.bg,
                },
              ]}
            >
              <AppIcon name={stat.icon as any} size={12} color={stat.color} />
            </View>
            <View
              style={[
                styles.kpiBadgePill,
                {
                  backgroundColor: `${stat.color}15`,
                  borderColor: `${stat.color}25`,
                },
              ]}
            >
              <Text style={[styles.kpiBadgeText, { color: stat.color }]}>
                {stat.label}
              </Text>
            </View>
          </View>
          <Text
            style={[
              styles.kpiValue,
              { color: theme.colors.textPrimary, fontSize: 17 },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {stat.value}
          </Text>
          <Text
            style={[
              styles.kpiSub,
              { color: theme.colors.textTertiary, fontSize: 10 },
            ]}
            numberOfLines={1}
          >
            {stat.sub}
          </Text>
        </GlassCard>
      ))}
    </View>
  </View>
);
