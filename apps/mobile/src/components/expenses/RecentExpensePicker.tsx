import React, { useCallback, useSyncExternalStore } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useTheme } from '../../providers/ThemeProvider';
import { useRegionStore } from '../../stores/region.store';
import { useAuthStore } from '../../stores/auth.store';
import {
  getSyncAccountId,
  getSessionEpoch,
  onSyncAccountChange,
} from '../../db/sessionEpoch';
import { tripsApi } from '../../services/api/trips.api';
import { expensesApi } from '../../services/api/expenses.api';
import { useRecentExpenseSuggestions } from '../../hooks/useRecentExpenseSuggestions';
import {
  reviewedRecentSplit,
  type RecentExpenseSuggestion,
} from '../../utils/recentExpenseSuggestions';
const api = {
  trip: (id: string) => tripsApi.getTrip(id),
  expenses: (id: string, userId: string) =>
    expensesApi.getTripExpenses(id, {
      paidBy: userId,
      page: 1,
      limit: 20,
      sortBy: 'date',
      view: 'full',
    }),
};
type Props = {
  tripId: string;
  userId: string;
  paidBy: string;
  members: readonly { userId: string; displayName?: string }[];
  onUse: (suggestion: RecentExpenseSuggestion, useSplit: boolean) => void;
};
export function RecentExpensePicker(props: Props) {
  const epoch = useSyncExternalStore(
      onSyncAccountChange,
      getSessionEpoch,
      getSessionEpoch,
    ),
    region = useRegionStore(s => s.regionCode),
    user = useAuthStore(s => s.user);
  if (
    getSyncAccountId() !== props.userId ||
    user?._id !== props.userId ||
    !props.members.some(m => m.userId === props.userId)
  )
    return null;
  return (
    <Picker
      key={JSON.stringify([epoch, region, props.userId, props.tripId])}
      {...props}
      epoch={epoch}
      region={region}
    />
  );
}
function Picker({
  tripId,
  userId,
  paidBy,
  members,
  onUse,
  epoch,
  region,
}: Props & { epoch: number; region: string }) {
  const { colors } = useTheme();
  const current = useCallback(
    () =>
      getSyncAccountId() === userId &&
      getSessionEpoch() === epoch &&
      useAuthStore.getState().user?._id === userId &&
      useRegionStore.getState().regionCode === region,
    [userId, epoch, region],
  );
  const recent = useRecentExpenseSuggestions(api, tripId, userId, current);
  const action = (label: string, press: () => void, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={press}
      style={{
        borderColor: colors.border,
        borderRadius: 10,
        borderWidth: 1,
        minHeight: 44,
        justifyContent: 'center',
        paddingHorizontal: 10,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
  return (
    <View style={{ gap: 8 }}>
      {action(
        recent.loading
          ? 'Checking recent entries…'
          : recent.result === undefined
            ? 'Show my recent entries'
            : 'Refresh recent entries',
        () => {
          recent.load();
        },
        recent.loading,
      )}
      {recent.result === null && (
        <Text style={{ color: colors.textSecondary }}>
          Current history could not be verified.
        </Text>
      )}
      {recent.result?.length === 0 && (
        <Text style={{ color: colors.textSecondary }}>
          No verified recent entries in this trip.
        </Text>
      )}
      {recent.result?.map(s => {
        const split = reviewedRecentSplit(
          s,
          members.map(m => m.userId),
          paidBy,
          userId,
        );
        const names =
          split?.method === 'equal'
            ? split.memberIds
                .map(
                  id =>
                    members.find(m => m.userId === id)?.displayName || 'Member',
                )
                .join(', ')
            : 'Personal for me';
        return (
          <View
            key={s.id}
            style={{
              gap: 6,
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: 12,
              padding: 10,
            }}
          >
            <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>
              {s.title} · {s.category}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {action('Use name and category', () => {
                if (current()) onUse(s, false);
              })}
              {split &&
                action(
                  split.method === 'equal'
                    ? 'Also use equal split'
                    : 'Also use personal split',
                  () => {
                    if (current()) onUse(s, true);
                  },
                )}
            </View>
            {split && (
              <Text style={{ color: colors.textSecondary }}>
                {names}. Review before saving; amount and payer are not copied.
              </Text>
            )}
          </View>
        );
      })}
    </View>
  );
}
