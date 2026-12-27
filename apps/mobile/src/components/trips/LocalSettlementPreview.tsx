import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTheme } from '../../providers/ThemeProvider';
import type { SimplifiedTransaction } from '../../repositories/settlement.repository';

/** Local estimates have no server transaction/claim identifiers and no payment actions. */
export function LocalSettlementPreview({
  transactions,
  currency,
  refreshing,
  onRefresh,
}: {
  transactions: SimplifiedTransaction[];
  currency: string;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={{ padding: 24, gap: 12 }}>
      <Text
        accessibilityRole="header"
        style={{
          color: theme.colors.textPrimary,
          fontWeight: '600',
          fontSize: 18,
        }}
      >
        Offline settlement estimate ({currency})
      </Text>
      <Text
        accessibilityRole="alert"
        style={{ color: theme.colors.textSecondary }}
      >
        Sync this trip to verify balances and enable payment actions.
      </Text>
      {transactions.map((tx, index) => (
        <View
          key={`${tx.fromUserId}:${tx.toUserId}:${index}`}
          style={{ gap: 4 }}
        >
          <Text style={{ color: theme.colors.textPrimary }}>
            {tx.fromName} → {tx.toName}
          </Text>
          <Text style={{ color: theme.colors.textSecondary }}>
            {tx.amountFormatted}
          </Text>
        </View>
      ))}
      {!transactions.length && (
        <Text style={{ color: theme.colors.textSecondary }}>
          No transfers in this local estimate. Server balances have not been
          verified.
        </Text>
      )}
      <Pressable
        accessibilityRole="button"
        disabled={refreshing}
        onPress={onRefresh}
      >
        <Text style={{ color: theme.colors.accent }}>
          {refreshing ? 'Loading…' : 'Check again'}
        </Text>
      </Pressable>
    </View>
  );
}
