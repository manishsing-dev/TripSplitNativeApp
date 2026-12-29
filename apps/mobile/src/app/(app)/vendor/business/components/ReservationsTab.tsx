import React from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Text,
  Platform,
} from 'react-native';
import {
  CompactFilterToolbar,
  CompactFilterGroup,
} from '../../../../../components/ui/CompactFilterToolbar';
import { useTheme } from '../../../../../providers/ThemeProvider';
import AppIcon from '../../../../../components/common/AppIcon';
import { Badge } from '../../../../../components/ui/Badge';
import { EmptyState } from '../../../../../components/ui/EmptyState';
import { formatAmount, formatDate } from '../../../../../utils/formatters';
import { haptics } from '../../../../../utils/haptics';

interface ReservationsTabProps {
  reservations: any[];
  onCompleteReservation: (resId: string) => void;
  isCompleting: boolean;
}

type ReservationFilter = 'ALL' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';

export function ReservationsTab({
  reservations,
  onCompleteReservation,
  isCompleting,
}: ReservationsTabProps) {
  const theme = useTheme();
  const [filter, setFilter] = React.useState<ReservationFilter>('ALL');

  const safeReservations: any[] = React.useMemo(() => {
    if (Array.isArray(reservations)) return reservations;
    const raw = reservations as any;
    if (Array.isArray(raw?.reservations)) return raw.reservations;
    if (Array.isArray(raw?.data)) return raw.data;
    return [];
  }, [reservations]);

  const counts = React.useMemo(() => {
    return {
      all: safeReservations.length,
      confirmed: safeReservations.filter(r => {
        const s = (r?.status || '').toUpperCase();
        return s === 'CONFIRMED' || s === 'ACCEPTED';
      }).length,
      completed: safeReservations.filter(
        r => (r?.status || '').toUpperCase() === 'COMPLETED',
      ).length,
      cancelled: safeReservations.filter(r => {
        const s = (r?.status || '').toUpperCase();
        return s === 'CANCELLED' || s === 'DECLINED' || s === 'REJECTED';
      }).length,
    };
  }, [safeReservations]);

  const filteredReservations = React.useMemo(() => {
    return safeReservations.filter(r => {
      if (!r) return false;
      const s = (r?.status || '').toUpperCase();
      if (filter === 'ALL') return true;
      if (filter === 'CONFIRMED') return s === 'CONFIRMED' || s === 'ACCEPTED';
      if (filter === 'COMPLETED') return s === 'COMPLETED';
      if (filter === 'CANCELLED') {
        return s === 'CANCELLED' || s === 'DECLINED' || s === 'REJECTED';
      }
      return true;
    });
  }, [safeReservations, filter]);

  return (
    <View style={styles.container}>
      {/* Header Row */}
      <View style={styles.headerRow}>
        <Text style={[styles.title, { color: theme.colors.textPrimary }]}>
          Confirmed Reservations ({safeReservations.length})
        </Text>
        <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}>
          Guaranteed reservations with active guest vouchers
        </Text>
      </View>

      <CompactFilterToolbar
        activeCount={filter === 'ALL' ? 0 : 1}
        onReset={() => setFilter('ALL')}
        title="Reservation filters"
      >
        <CompactFilterGroup<ReservationFilter>
          label="Status"
          value={filter}
          options={[
            { id: 'ALL', label: `All (${counts.all})` },
            { id: 'CONFIRMED', label: `Active (${counts.confirmed})` },
            { id: 'COMPLETED', label: `Completed (${counts.completed})` },
            { id: 'CANCELLED', label: `Cancelled (${counts.cancelled})` },
          ]}
          onChange={value => {
            haptics.selection();
            setFilter(value);
          }}
        />
      </CompactFilterToolbar>

      {/* Reservations Feed */}
      {filteredReservations.length === 0 ? (
        <EmptyState
          icon="check-circle"
          title={`No ${filter !== 'ALL' ? filter.toLowerCase() : ''} reservations`}
          description={
            filter === 'ALL'
              ? 'Confirmed reservations will show guest arrival schedules, vouchers, and check-in status.'
              : `There are currently no reservations in "${filter.toLowerCase()}" status.`
          }
          actionLabel={filter !== 'ALL' ? 'Show All Reservations' : undefined}
          onAction={filter !== 'ALL' ? () => setFilter('ALL') : undefined}
        />
      ) : (
        filteredReservations.map((res, idx) => {
          if (!res) return null;
          const status = (res?.status || 'CONFIRMED').toUpperCase();
          const isCompleted = status === 'COMPLETED';
          const code = String(res?.id || res?._id || idx)
            .slice(-6)
            .toUpperCase();
          return (
            <View
              key={res?.id || idx}
              style={[
                styles.resCard,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.borderLight,
                },
              ]}
            >
              <View style={styles.cardHeader}>
                <View>
                  <Text
                    style={[
                      styles.resCode,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    CONFIRMATION #{res.bookingReference || code}
                  </Text>
                  <Text
                    style={[
                      styles.guestName,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    {res.guestName ||
                      (res.partySize
                        ? `Guest Party (${res.partySize})`
                        : 'Confirmed Guest')}
                  </Text>
                </View>

                <Badge
                  label={res.status?.toUpperCase() || 'CONFIRMED'}
                  variant={
                    isCompleted
                      ? 'verified'
                      : status === 'CANCELLED' ||
                          status === 'DECLINED' ||
                          status === 'REJECTED'
                        ? 'danger'
                        : 'primary'
                  }
                />
              </View>

              <View style={styles.detailsGrid}>
                {(res.startAt || res.checkInDate) && (
                  <View style={styles.detailItem}>
                    <Text
                      style={[
                        styles.detailKey,
                        { color: theme.colors.textSecondary },
                      ]}
                    >
                      Check-in:
                    </Text>
                    <Text
                      style={[
                        styles.detailVal,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      {formatDate(res.startAt || res.checkInDate)}
                    </Text>
                  </View>
                )}

                {res.endAt && (
                  <View style={styles.detailItem}>
                    <Text
                      style={[
                        styles.detailKey,
                        { color: theme.colors.textSecondary },
                      ]}
                    >
                      Check-out:
                    </Text>
                    <Text
                      style={[
                        styles.detailVal,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      {formatDate(res.endAt)}
                    </Text>
                  </View>
                )}

                {(res.priceSnapshotMinor != null ||
                  res.totalAmountMinor != null) && (
                  <View style={styles.detailItem}>
                    <Text
                      style={[
                        styles.detailKey,
                        { color: theme.colors.textSecondary },
                      ]}
                    >
                      Total Value:
                    </Text>
                    <Text
                      style={[
                        styles.detailVal,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      {formatAmount(
                        (res.priceSnapshotMinor ??
                          (res.totalAmountMinor || 0) * 100) / 100,
                        res.currency || 'INR',
                      )}
                    </Text>
                  </View>
                )}
              </View>

              {(status === 'CANCELLED' ||
                status === 'DECLINED' ||
                status === 'REJECTED') &&
                (res.cancellationReason ||
                  res.rejectionReason ||
                  res.reason) && (
                  <View
                    style={[
                      styles.rejectionRow,
                      {
                        backgroundColor: theme.colors.dangerBg,
                        borderColor: theme.colors.dangerLight,
                      },
                    ]}
                  >
                    <AppIcon
                      name="alert-circle"
                      size={12}
                      color={theme.colors.danger}
                    />
                    <Text
                      style={[
                        styles.rejectionText,
                        { color: theme.colors.danger },
                      ]}
                      numberOfLines={2}
                    >
                      Reason:{' '}
                      {res.cancellationReason ||
                        res.rejectionReason ||
                        res.reason}
                    </Text>
                  </View>
                )}

              {!isCompleted &&
                status !== 'CANCELLED' &&
                status !== 'DECLINED' &&
                status !== 'REJECTED' && (
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      onPress={() => {
                        haptics.selection();
                        onCompleteReservation(res.id || res._id);
                      }}
                      disabled={isCompleting}
                      style={[
                        styles.completeBtn,
                        { backgroundColor: theme.colors.primary },
                      ]}
                    >
                      <AppIcon
                        name="check"
                        size={13}
                        color={theme.colors.textInverse}
                      />
                      <Text
                        style={[
                          styles.completeBtnText,
                          { color: theme.colors.textInverse },
                        ]}
                      >
                        {isCompleting
                          ? 'Completing...'
                          : 'Mark Checkout Complete'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
            </View>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  headerRow: {
    marginBottom: 6,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 11,
    marginTop: 2,
  },
  resCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  resCode: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  guestName: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 2,
  },
  detailsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(150, 150, 150, 0.1)',
  },
  detailItem: {
    gap: 2,
  },
  detailKey: {
    fontSize: 11,
  },
  detailVal: {
    fontSize: 13,
    fontWeight: '700',
  },
  actionRow: {
    marginTop: 12,
  },
  completeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
  },
  completeBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  rejectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 10,
  },
  rejectionText: {
    fontSize: 11,
    fontWeight: '600',
    flex: 1,
  },
});
