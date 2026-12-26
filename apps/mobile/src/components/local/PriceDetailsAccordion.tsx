import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { tabularNumbersStyle } from '@tripsplit/design-system';
import { useTheme } from '../../providers/ThemeProvider';
import { Badge } from '../ui/Badge';
import AppIcon from '../common/AppIcon';
import {
  formatBookingSnapshotMoney,
  bookingSnapshotMoney,
} from '../../utils/bookingSnapshotMoney';
import { haptics } from '../../utils/haptics';
import type { BookingPriceBreakdown } from '../../types/local.types';

interface PriceDetailsAccordionProps {
  breakdown: BookingPriceBreakdown;
  defaultExpanded?: boolean;
  isLockedHold?: boolean;
  isEstimate?: boolean;
  holdCountdownText?: string | null;
}

const TABULAR_NUMS = tabularNumbersStyle ?? {
  fontVariant: ['tabular-nums'] as const,
  fontWeight: '700' as const,
};

export function PriceDetailsAccordion({
  breakdown,
  defaultExpanded = false,
  isLockedHold = false,
  isEstimate = false,
  holdCountdownText,
}: PriceDetailsAccordionProps) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState(defaultExpanded);

  const currency = breakdown.currency;
  const unitPriceMinor = breakdown.unitPriceMinor;
  const unitsCount = breakdown.unitsCount;
  const durationCount = breakdown.durationCount;
  const subtotalMinor = breakdown.subtotalMinor;
  const taxMinor = breakdown.taxMinor;
  const discountMinor = breakdown.discountMinor;
  const platformFeeMinor = breakdown.platformFeeMinor;
  const convenienceFeeMinor = breakdown.convenienceFeeMinor;
  const totalMinor = breakdown.travelerPaysMinor ?? breakdown.totalMinor;
  const feeMinor =
    typeof platformFeeMinor === 'number' &&
    typeof convenienceFeeMinor === 'number'
      ? platformFeeMinor + convenienceFeeMinor
      : undefined;
  const isZeroFee =
    !isEstimate && feeMinor === 0 && Boolean(bookingSnapshotMoney(0, currency));

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
        },
      ]}
    >
      <Pressable
        onPress={() => {
          haptics.selection();
          setExpanded(prev => !prev);
        }}
        accessibilityRole="button"
        accessibilityLabel="Toggle price details"
        style={styles.headerRow}
      >
        <View style={styles.headerLeft}>
          <Text style={[styles.title, { color: theme.colors.textPrimary }]}>
            Price Details
          </Text>
          {isZeroFee ? (
            <Badge
              label={`Platform Fee: ${formatBookingSnapshotMoney(0, currency)}`}
              variant="success"
            />
          ) : null}
          {isLockedHold && holdCountdownText ? (
            <View
              style={[
                styles.holdPill,
                {
                  backgroundColor: theme.colors.successBg,
                  borderColor: theme.colors.successBorder,
                },
              ]}
            >
              <AppIcon name="clock" size={11} color={theme.colors.success} />
              <Text
                style={[
                  styles.holdText,
                  TABULAR_NUMS,
                  { color: theme.colors.success },
                ]}
              >
                {holdCountdownText}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.headerRight}>
          <Text
            style={[
              styles.headerTotal,
              TABULAR_NUMS,
              { color: theme.colors.textPrimary },
            ]}
          >
            {formatBookingSnapshotMoney(totalMinor, currency)}
          </Text>
          <AppIcon
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={16}
            color={theme.colors.textSecondary}
          />
        </View>
      </Pressable>

      {expanded ? (
        <View style={styles.body}>
          <View
            style={[styles.divider, { backgroundColor: theme.colors.border }]}
          />

          <View style={styles.row}>
            <Text
              style={[styles.rowLabel, { color: theme.colors.textSecondary }]}
            >
              {formatBookingSnapshotMoney(unitPriceMinor, currency)} ×{' '}
              {unitsCount} {breakdown.unitLabel || 'unit'} × {durationCount}{' '}
              {breakdown.durationLabel || 'night'}
            </Text>
            <Text
              style={[
                styles.rowVal,
                TABULAR_NUMS,
                { color: theme.colors.textPrimary },
              ]}
            >
              {formatBookingSnapshotMoney(subtotalMinor, currency)}
            </Text>
          </View>

          {!isEstimate && (
            <View style={styles.row}>
              <Text
                style={[styles.rowLabel, { color: theme.colors.textSecondary }]}
              >
                Taxes & GST
                {breakdown.sacHsnCode ? ` (SAC ${breakdown.sacHsnCode})` : ''}
              </Text>
              <Text
                style={[
                  styles.rowVal,
                  TABULAR_NUMS,
                  { color: theme.colors.textPrimary },
                ]}
              >
                {formatBookingSnapshotMoney(taxMinor, currency)}
              </Text>
            </View>
          )}

          {!isEstimate && discountMinor > 0 ? (
            <View style={styles.row}>
              <Text style={[styles.rowLabel, { color: theme.colors.success }]}>
                Promo / Direct Discount
              </Text>
              <Text
                style={[
                  styles.rowVal,
                  TABULAR_NUMS,
                  { color: theme.colors.success },
                ]}
              >
                -{formatBookingSnapshotMoney(discountMinor, currency)}
              </Text>
            </View>
          ) : null}

          {!isEstimate && (
            <View style={styles.row}>
              <Text
                style={[styles.rowLabel, { color: theme.colors.textSecondary }]}
              >
                Platform Fee
              </Text>
              <Text
                style={[
                  styles.rowVal,
                  TABULAR_NUMS,
                  {
                    color: isZeroFee
                      ? theme.colors.success
                      : theme.colors.textPrimary,
                  },
                ]}
              >
                {formatBookingSnapshotMoney(feeMinor, currency)}
              </Text>
            </View>
          )}

          <View
            style={[styles.divider, { backgroundColor: theme.colors.border }]}
          />

          <View style={styles.row}>
            <Text
              style={[styles.totalLabel, { color: theme.colors.textPrimary }]}
            >
              {isEstimate
                ? 'Estimated price before fees'
                : isLockedHold
                  ? 'Locked Total'
                  : 'Saved Total'}
            </Text>
            <Text
              style={[
                styles.totalVal,
                TABULAR_NUMS,
                { color: theme.colors.primary },
              ]}
            >
              {formatBookingSnapshotMoney(totalMinor, currency)}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
  },
  holdPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  holdText: {
    fontSize: 11,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerTotal: {
    fontSize: 15,
  },
  body: {
    marginTop: 10,
    gap: 8,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  rowLabel: {
    fontSize: 13,
    flex: 1,
  },
  rowVal: {
    fontSize: 13,
  },
  totalLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  totalVal: {
    fontSize: 16,
  },
});
