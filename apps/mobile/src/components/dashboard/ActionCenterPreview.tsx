import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { router } from 'expo-router';
import { useTheme } from '../../providers/ThemeProvider';
import { useNotifications } from '../../hooks/useNotifications';
import { useReminders } from '../../hooks/useReminders';
import { reviewNotificationPageSummary } from '../../utils/notificationReview';
import { GlassCard } from '../ui/GlassCard';
export function ActionCenterPreview() {
  const theme = useTheme(),
    inbox = useNotifications({ page: 1, limit: 50 }),
    reminders = useReminders({ page: 1, limit: 1 });
  const summary = reviewNotificationPageSummary(inbox.data),
    active = reminders.pageInfo?.activeCount;
  const metrics = [
    {
      label: 'Unread notifications',
      value: summary
        ? summary.unread
        : inbox.isLoading
          ? 'Checking…'
          : 'Unavailable',
    },
    {
      label: 'Needs review' + (summary?.hasMore ? ' (first page)' : ''),
      value: summary
        ? summary.reviewableOnPage
        : inbox.isLoading
          ? 'Checking…'
          : 'Unavailable',
    },
    {
      label: 'Your active reminders',
      value:
        active !== undefined
          ? active
          : reminders.isLoading
            ? 'Checking…'
            : 'Unavailable',
    },
  ];
  return (
    <GlassCard
      style={{ marginBottom: 12, padding: 14 }}
      intensity={theme.isDark ? 20 : 35}
    >
      <Text
        style={{
          fontSize: 17,
          fontWeight: '700',
          color: theme.colors.textPrimary,
        }}
      >
        Action center
      </Text>
      <Text
        style={{
          fontSize: 12,
          color: theme.colors.textSecondary,
          marginTop: 4,
        }}
      >
        Review your current inbox and reminders. Nothing is changed here.
      </Text>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 12,
          marginVertical: 12,
        }}
      >
        {metrics.map(m => (
          <View
            key={m.label}
            style={{ flexGrow: 1, minWidth: 95, maxWidth: '100%' }}
          >
            <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>
              {m.label}
            </Text>
            <Text
              style={{
                fontSize: 17,
                fontWeight: '600',
                color: theme.colors.textPrimary,
              }}
            >
              {m.value}
            </Text>
          </View>
        ))}
      </View>
      {summary && (
        <Text style={{ fontSize: 12, color: theme.colors.textSecondary }}>
          {summary.scanned} of {summary.total} notifications checked ·{' '}
          {new Date(summary.asOf).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}
          {inbox.isFetching ? ' · Refreshing…' : ''}
        </Text>
      )}
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 14,
          marginTop: 12,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open inbox"
          onPress={() => router.push('/(app)/(tabs)/notifications')}
        >
          <Text style={{ color: theme.colors.primary, fontWeight: '600' }}>
            Open inbox
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open reminders"
          onPress={() => router.push('/(app)/reminders')}
        >
          <Text style={{ color: theme.colors.primary, fontWeight: '600' }}>
            Open reminders
          </Text>
        </Pressable>
        {(inbox.isError || reminders.isError) && (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void inbox.refetch();
              void reminders.refetch();
            }}
          >
            <Text style={{ color: theme.colors.primary }}>Retry checks</Text>
          </Pressable>
        )}
      </View>
    </GlassCard>
  );
}
