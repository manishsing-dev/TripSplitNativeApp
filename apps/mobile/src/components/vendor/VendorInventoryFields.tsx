import React from 'react';
import { Text, TextInput, View } from 'react-native';
import { useTheme } from '../../providers/ThemeProvider';
import type { VendorServiceCatalog } from '../../utils/vendorServiceCatalog';
type Capabilities = NonNullable<
  NonNullable<VendorServiceCatalog['selectedService']>['capabilities']
>;
export function VendorInventoryFields({
  capabilities,
  values,
  onChange,
}: {
  capabilities?: Capabilities | null;
  values: Record<string, any>;
  onChange: (v: Record<string, any>) => void;
}) {
  const theme = useTheme();
  if (!capabilities || capabilities.isQuoteOnly) return null;
  return (
    <View style={{ gap: 10, marginBottom: 12 }}>
      {(
        [
          [
            'totalInventory',
            'Bookable units',
            capabilities.supportsUnitInventory,
          ],
          [
            'maxCapacity',
            'Maximum guests per unit',
            capabilities.supportsCapacity,
          ],
        ] as const
      )
        .filter(([, , show]) => show)
        .map(([key, label]) => (
          <View key={key} style={{ gap: 6 }}>
            <Text
              style={{ color: theme.colors.textSecondary, fontWeight: '600' }}
            >
              {label}
            </Text>
            <TextInput
              accessibilityLabel={label}
              keyboardType="number-pad"
              value={String(values[key] ?? '')}
              onChangeText={v => onChange({ ...values, [key]: v })}
              placeholder="Enter a whole number"
              placeholderTextColor={theme.colors.textTertiary}
              style={{
                color: theme.colors.textPrimary,
                backgroundColor: theme.colors.surfaceMuted,
                borderColor: theme.colors.border,
                borderWidth: 1,
                borderRadius: 10,
                padding: 12,
                minHeight: 44,
              }}
            />
          </View>
        ))}
    </View>
  );
}
