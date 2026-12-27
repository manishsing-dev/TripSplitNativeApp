import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../providers/ThemeProvider';
import type {
  VendorCatalogType,
  VendorCatalogUnit,
} from '../../utils/vendorServiceCatalog';

export function VendorCatalogPicker({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (VendorCatalogType | VendorCatalogUnit)[];
  value: string;
  onChange: (value: string) => void;
}) {
  const theme = useTheme();
  const active = options.filter(option => option.isActive);
  return (
    <View accessibilityLabel={label} style={styles.grid}>
      {active.length ? (
        active.map(option => {
          const key = 'slug' in option ? option.slug : option.value;
          const selected = key === value;
          return (
            <Pressable
              key={key}
              onPress={() => onChange(key)}
              accessibilityRole="radio"
              accessibilityState={{ selected, checked: selected }}
              accessibilityLabel={option.label}
              style={[
                styles.item,
                {
                  backgroundColor: selected
                    ? theme.colors.businessAccent
                    : theme.colors.surface,
                  borderColor: selected
                    ? theme.colors.businessAccent
                    : theme.colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.text,
                  {
                    color: selected
                      ? theme.colors.businessAccentOn
                      : theme.colors.textPrimary,
                  },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })
      ) : (
        <Text style={{ color: theme.colors.textSecondary }}>
          No current choices are verified. Retry the catalog before saving.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  item: {
    borderWidth: 1,
    borderRadius: 10,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  text: { fontSize: 13, fontWeight: '600' },
});
