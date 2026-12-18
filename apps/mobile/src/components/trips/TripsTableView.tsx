import React, { useMemo } from 'react';
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useTheme } from '../../providers/ThemeProvider';
import type { TripCardUI } from '../../mappers/trip.presentation';
import type { Theme } from '../../theme';
import { haptics } from '../../utils/haptics';
import { GUARANTEED_FALLBACK_COVER } from '../../utils/tripImage';
import AppIcon from '../common/AppIcon';

export type TripsViewMode = 'cards' | 'table';

export function TripsViewToggle({
  value,
  onChange,
}: {
  value: TripsViewMode;
  onChange: (mode: TripsViewMode) => void;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <View style={styles.toggleWrap} accessibilityRole="tablist">
      {(
        [
          { key: 'cards', label: 'Cards', icon: 'layout-grid' },
          { key: 'table', label: 'Table', icon: 'table-2' },
        ] as const
      ).map(opt => {
        const active = value === opt.key;
        return (
          <Pressable
            key={opt.key}
            onPress={() => {
              haptics.light();
              onChange(opt.key);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={({ pressed }) => [
              styles.toggleBtn,
              active && { backgroundColor: theme.colors.accent },
              pressed && { opacity: 0.8 },
            ]}
          >
            <AppIcon
              name={opt.icon as any}
              size={13}
              color={
                active ? theme.colors.accentOn : theme.colors.textSecondary
              }
            />
            <Text
              style={[
                styles.toggleText,
                {
                  color: active
                    ? theme.colors.accentOn
                    : theme.colors.textSecondary,
                },
              ]}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function TripsTableView({
  trips,
  onPressTrip,
}: {
  trips: TripCardUI[];
  onPressTrip: (tripId: string) => void;
}) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const tableMinWidth = Math.max(width - 32, 680);

  return (
    <View style={styles.tableCard}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={Platform.OS === 'web'}
        contentContainerStyle={{ minWidth: '100%' }}
      >
        <View style={{ minWidth: tableMinWidth, width: '100%' }}>
          {/* Header Row */}
          <View style={styles.theadRow}>
            <Text style={[styles.thText, styles.colTrip]}>TRIP</Text>
            <Text style={[styles.thText, styles.colStatus]}>STATUS</Text>
            <Text style={[styles.thText, styles.colDates]}>DATES</Text>
            <Text style={[styles.thText, styles.colCrew]}>CREW</Text>
            <Text style={[styles.thText, styles.colMoney]}>SPENT</Text>
            <Text style={[styles.thText, styles.colMoney]}>BUDGET</Text>
            <Text style={[styles.thText, styles.colAction]}>OPEN</Text>
          </View>

          {/* Data Rows */}
          {trips.map((trip, index) => {
            const isLast = index === trips.length - 1;
            const statusColor =
              trip.status === 'active'
                ? theme.colors.positive
                : trip.status === 'planning'
                  ? '#0284C7'
                  : theme.colors.textSecondary;

            return (
              <Pressable
                key={trip.id || `${trip.title}-${index}`}
                onPress={() => {
                  if (!trip.id) return;
                  haptics.light();
                  onPressTrip(trip.id);
                }}
                style={({ pressed }) => [
                  styles.trRow,
                  isLast && { borderBottomWidth: 0 },
                  pressed && { backgroundColor: theme.colors.surfaceElevated },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Open trip ${trip.title}`}
              >
                {/* Trip Title + Thumbnail */}
                <View style={[styles.tdCell, styles.colTrip, styles.tripCell]}>
                  <Image
                    source={{
                      uri: trip.coverImage || GUARANTEED_FALLBACK_COVER,
                    }}
                    style={styles.thumb}
                    resizeMode="cover"
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.tripTitle} numberOfLines={1}>
                      {trip.title}
                    </Text>
                    {trip.stopCountLabel !== 'No Stops' ? (
                      <Text style={styles.tripSub} numberOfLines={1}>
                        {trip.stopCountLabel}
                      </Text>
                    ) : null}
                  </View>
                </View>

                {/* Status */}
                <View style={[styles.tdCell, styles.colStatus]}>
                  <View
                    style={[
                      styles.statusPill,
                      {
                        borderColor: statusColor,
                        backgroundColor: `${statusColor}16`,
                      },
                    ]}
                  >
                    <Text style={[styles.statusText, { color: statusColor }]}>
                      {trip.statusLabel}
                    </Text>
                  </View>
                </View>

                {/* Dates */}
                <View style={[styles.tdCell, styles.colDates]}>
                  <Text style={styles.cellText} numberOfLines={1}>
                    {trip.dateRange || 'Dates TBD'}
                  </Text>
                </View>

                {/* Crew */}
                <View style={[styles.tdCell, styles.colCrew]}>
                  <View style={styles.crewRow}>
                    <AppIcon
                      name="users"
                      size={12}
                      color={theme.colors.textTertiary}
                    />
                    <Text style={styles.cellText}>{trip.memberCount}</Text>
                  </View>
                </View>

                {/* Spent */}
                <View style={[styles.tdCell, styles.colMoney]}>
                  <Text
                    style={[
                      styles.moneyText,
                      trip.isOverBudget && { color: theme.colors.negative },
                    ]}
                    numberOfLines={1}
                  >
                    {trip.spentDisplay}
                  </Text>
                </View>

                {/* Budget + Bar */}
                <View style={[styles.tdCell, styles.colMoney]}>
                  <Text style={styles.cellText} numberOfLines={1}>
                    {trip.budgetDisplay}
                  </Text>
                  <View style={styles.miniTrack}>
                    <View
                      style={[
                        styles.miniFill,
                        {
                          width: `${Math.min(Math.max(trip.progressValue, 0), 100)}%`,
                          backgroundColor: trip.isOverBudget
                            ? theme.colors.negative
                            : theme.colors.accent,
                        },
                      ]}
                    />
                  </View>
                </View>

                {/* Action */}
                <View
                  style={[
                    styles.tdCell,
                    styles.colAction,
                    { alignItems: 'flex-end' },
                  ]}
                >
                  <View style={styles.openPill}>
                    <AppIcon
                      name="chevron-right"
                      size={14}
                      color={theme.colors.accent}
                    />
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    toggleWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 3,
      borderRadius: 999,
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.colors.border,
      gap: 2,
    },
    toggleBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
    },
    toggleText: {
      fontSize: 11.5,
      fontWeight: '700',
    },

    tableCard: {
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.card,
      overflow: 'hidden',
    },
    theadRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 10,
      backgroundColor: theme.colors.surfaceElevated,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    thText: {
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.6,
      color: theme.colors.textTertiary,
    },
    trRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 11,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    tdCell: {
      justifyContent: 'center',
    },
    colTrip: { flex: 2.2, minWidth: 165, paddingRight: 10 },
    colStatus: { flex: 0.9, minWidth: 82, paddingRight: 8 },
    colDates: { flex: 1.3, minWidth: 120, paddingRight: 8 },
    colCrew: { flex: 0.65, minWidth: 56, paddingRight: 8 },
    colMoney: {
      flex: 1,
      minWidth: 88,
      alignItems: 'flex-end',
      paddingRight: 8,
    },
    colAction: { flex: 0.5, minWidth: 44 },

    tripCell: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    thumb: {
      width: 34,
      height: 34,
      borderRadius: 8,
      backgroundColor: theme.colors.surfaceElevated,
    },
    tripTitle: {
      fontSize: 13,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    tripSub: {
      fontSize: 10.5,
      color: theme.colors.textTertiary,
      marginTop: 1,
    },
    statusPill: {
      alignSelf: 'flex-start',
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      borderWidth: 1,
    },
    statusText: {
      fontSize: 10,
      fontWeight: '800',
    },
    cellText: {
      fontSize: 12,
      fontWeight: '500',
      color: theme.colors.textSecondary,
    },
    crewRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    moneyText: {
      fontSize: 12.5,
      fontWeight: '800',
      color: theme.colors.textPrimary,
    },
    miniTrack: {
      width: 56,
      height: 4,
      borderRadius: 2,
      backgroundColor: theme.colors.surfaceElevated,
      marginTop: 4,
      overflow: 'hidden',
    },
    miniFill: {
      height: '100%',
      borderRadius: 2,
    },
    openPill: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
