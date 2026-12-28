import React from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '../../providers/ThemeProvider';
import {
  SETTLEMENT_LINK_NOTE,
  type SettlementExplanation,
} from '../../utils/settlementExplanation';

export function SettlementExplanationPanel({
  explanation,
}: {
  explanation: SettlementExplanation;
}) {
  const theme = useTheme();
  return (
    <View
      style={{ gap: 6, marginVertical: 6 }}
      accessibilityLabel="Verified transfer explanation"
    >
      <Text style={{ color: theme.colors.textPrimary, fontWeight: '700' }}>
        {explanation.headline}
      </Text>
      {explanation.amounts.map(row => (
        <View
          key={row.label}
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: 4,
          }}
        >
          <Text style={{ color: theme.colors.textSecondary }}>{row.label}</Text>
          <Text style={{ color: theme.colors.textPrimary, fontWeight: '600' }}>
            {row.value}
          </Text>
        </View>
      ))}
      <Text style={{ color: theme.colors.textSecondary }}>
        {explanation.detail}
      </Text>
      <Text style={{ color: theme.colors.textSecondary }}>
        {SETTLEMENT_LINK_NOTE}
      </Text>
    </View>
  );
}
