import React, { useState, useMemo, useCallback, useRef } from 'react';
import {
  View,
  StyleSheet,
  RefreshControl,
  TouchableOpacity,
  FlatList,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useTheme } from '../../providers/ThemeProvider';
import { Typography } from '../ui/Typography';
import { GlobalBackground } from '../ui/GlobalBackground';
import { EmptyState, RetryErrorState, SegmentedTabs, Skeleton } from '../ui';
import AppIcon from '../common/AppIcon';
import { BookingCard } from '../local/BookingCard';
import { RejectBookingModal } from '../local/RejectBookingModal';
import {
  BookingRequestSheet,
  VendorSheetAction,
} from '../local/BookingRequestSheet';
import {
  classifyVendorInboxBookings,
  VendorInboxFilterGroup,
} from '../../utils/bookingHelpers';
import { appAlert } from '../../utils/dialog';
import {
  useAllVendorBookingRequests,
  useUpdateBookingRequestStatus,
} from '../../hooks/useLocal';
import { BookingRequest } from '../../types/local.types';
import { normalizeApiError } from '../../utils/error';
import { appLogger } from '../../services/logger/appLogger';
import { haptics } from '../../utils/haptics';
import { showToast } from '../../utils/toast';
import { getSessionEpoch, getSyncAccountId } from '../../db/sessionEpoch';

export interface VendorBookingsContentProps {
  embedded?: boolean;
  businessId?: string;
}

export function VendorBookingsContent({
  embedded = false,
  businessId,
}: VendorBookingsContentProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [activeGroup, setActiveGroup] = useState<VendorInboxFilterGroup>('new');
  const [selectedBooking, setSelectedBooking] = useState<BookingRequest | null>(
    null,
  );
  const [rejectTargetBooking, setRejectTargetBooking] =
    useState<BookingRequest | null>(null);

  const {
    data: rawBookings = [],
    isLoading,
    isRefetching,
    error: bookingsError,
    refetch,
  } = useAllVendorBookingRequests({ statusGroup: 'all', limit: 50 });

  const allBookings = useMemo(() => {
    const list = Array.isArray(rawBookings)
      ? (rawBookings as BookingRequest[])
      : [];
    if (!businessId) return list;
    return list.filter(
      b => b?.businessId === businessId || b?.business?.id === businessId,
    );
  }, [rawBookings, businessId]);

  const updateStatusMutation = useUpdateBookingRequestStatus();
  const statusInFlight = useRef(false);

  const handleStatusTransition = useCallback(
    async (
      booking: BookingRequest,
      targetStatus: VendorSheetAction,
      reason?: string,
    ) => {
      const bookingId = booking.id;
      const epoch = getSessionEpoch();
      if (!bookingId || !getSyncAccountId() || statusInFlight.current) return;
      const targetId =
        targetStatus === 'COMPLETED' ? booking.reservation?.id : bookingId;
      if (!targetId) {
        appAlert(
          'Reservation unavailable',
          'Open the confirmed reservation before completing it.',
        );
        return;
      }
      statusInFlight.current = true;
      haptics.medium();
      try {
        const response = await updateStatusMutation.mutateAsync({
          requestId: targetId,
          status: targetStatus,
          rejectionReason: reason,
        });
        if (epoch !== getSessionEpoch()) return;
        if (
          response.data?.businessId !==
          (booking.businessId || booking.business?.id)
        ) {
          appAlert(
            'Review booking',
            'The returned listing does not match. Refresh before taking another action.',
          );
          void refetch();
          return;
        }
        haptics.success();
        showToast.success('Booking status updated from server confirmation.');
        setSelectedBooking(null);
        setRejectTargetBooking(null);
        refetch();
      } catch (err: any) {
        if (epoch !== getSessionEpoch()) return;
        void refetch();
        const normalized = normalizeApiError(err);
        appLogger.warn(
          'VENDOR',
          `Booking update failed [${normalized.code}]: ${normalized.message}`,
          { bookingId, targetStatus },
        );
        if (
          normalized.code === 'DATES_UNAVAILABLE' ||
          normalized.code === 'BOOKING_EXPIRED' ||
          normalized.code === 'SELF_BOOKING_NOT_ALLOWED'
        ) {
          appAlert('Unable to Update', normalized.message);
        } else {
          showToast.error(
            normalized.message || 'Could not update booking status',
          );
        }
      } finally {
        statusInFlight.current = false;
      }
    },
    [updateStatusMutation, refetch],
  );

  const handleSheetAction = useCallback(
    async (bookingId: string, status: VendorSheetAction, reason?: string) => {
      const target = allBookings.find(b => b.id === bookingId);
      if (!target) return;
      await handleStatusTransition(target, status, reason);
    },
    [allBookings, handleStatusTransition],
  );

  const counts = useMemo(
    () => ({
      new: classifyVendorInboxBookings(allBookings, 'new').length,
      upcoming: classifyVendorInboxBookings(allBookings, 'upcoming').length,
      completed: classifyVendorInboxBookings(allBookings, 'completed').length,
      cancelled: classifyVendorInboxBookings(allBookings, 'cancelled').length,
    }),
    [allBookings],
  );

  const filteredBookings = useMemo(
    () => classifyVendorInboxBookings(allBookings, activeGroup),
    [allBookings, activeGroup],
  );

  const tabs = useMemo(
    () => [
      { key: 'new' as const, label: 'New', count: counts.new },
      { key: 'upcoming' as const, label: 'Upcoming', count: counts.upcoming },
      {
        key: 'completed' as const,
        label: 'Completed',
        count: counts.completed,
      },
      {
        key: 'cancelled' as const,
        label: 'Cancelled',
        count: counts.cancelled,
      },
    ],
    [counts],
  );

  const body = (
    <View
      style={[
        styles.container,
        !embedded && { paddingTop: Math.max(insets.top + 8, 44) },
      ]}
    >
      {!embedded && (
        <View style={styles.header}>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => {
              haptics.light();
              router.back();
            }}
            style={[
              styles.backBtn,
              {
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.borderLight,
              },
            ]}
          >
            <AppIcon
              name="arrow-left"
              size={20}
              color={theme.colors.textPrimary}
            />
          </TouchableOpacity>

          <View style={styles.headerTitleWrap}>
            <Typography
              variant="caption"
              weight="bold"
              style={[styles.overline, { color: theme.colors.primary }]}
            >
              BOOKINGS
            </Typography>
            <Typography
              variant="h3"
              weight="bold"
              style={{ color: theme.colors.textPrimary }}
            >
              Requests & Bookings
            </Typography>
          </View>

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => refetch()}
            style={[
              styles.backBtn,
              {
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.borderLight,
              },
            ]}
          >
            <AppIcon
              name="refresh-cw"
              size={16}
              color={theme.colors.textSecondary}
            />
          </TouchableOpacity>
        </View>
      )}

      <View
        style={[
          styles.tabsStripWrap,
          { borderBottomColor: theme.colors.borderLight },
        ]}
      >
        <SegmentedTabs<VendorInboxFilterGroup>
          tabs={tabs}
          activeKey={activeGroup}
          onChange={setActiveGroup}
          variant="elevated-pill"
          accentColor={theme.colors.businessAccent}
        />
      </View>

      {isLoading && allBookings.length === 0 ? (
        <View style={styles.loadingWrap}>
          <Skeleton height={132} borderRadius={18} />
          <Skeleton height={132} borderRadius={18} />
        </View>
      ) : bookingsError && allBookings.length === 0 ? (
        <View style={styles.errorWrap}>
          <RetryErrorState
            title="Could not load bookings"
            message={normalizeApiError(bookingsError).message}
            onRetry={() => refetch()}
            isRetrying={isRefetching}
          />
        </View>
      ) : (
        <FlatList
          data={filteredBookings}
          keyExtractor={(item, idx) =>
            item?.id ||
            (item as any)?._id ||
            item?.bookingReference ||
            String(idx)
          }
          contentContainerStyle={[
            styles.feedContent,
            {
              paddingBottom: Math.max(insets.bottom, 20) + (embedded ? 90 : 40),
            },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={refetch}
              tintColor={theme.colors.primary}
              colors={[theme.colors.primary]}
            />
          }
          ListEmptyComponent={
            !isLoading ? (
              <EmptyState
                icon="calendar"
                title={`No ${activeGroup} requests`}
                description={
                  activeGroup === 'new'
                    ? 'New traveler booking inquiries appear here. Accept or decline them in one tap.'
                    : `No bookings currently in "${activeGroup}".`
                }
                actionLabel={
                  activeGroup !== 'new' ? 'View New Requests' : undefined
                }
                onAction={
                  activeGroup !== 'new'
                    ? () => setActiveGroup('new')
                    : undefined
                }
              />
            ) : null
          }
          renderItem={({ item }) => (
            <BookingCard
              booking={item}
              variant="vendor"
              isVendor={true}
              onPress={() => {
                haptics.light();
                setSelectedBooking(item);
              }}
              onMessage={() => {
                haptics.light();
                const convId = (item as any)?.conversationId;
                if (convId) {
                  router.push(`/vendor/inbox/${convId}` as any);
                } else {
                  router.push('/(business-tabs)/inbox' as any);
                }
              }}
              onAccept={() => handleStatusTransition(item, 'ACCEPTED')}
              onCancel={() => {
                haptics.light();
                setRejectTargetBooking(item);
              }}
            />
          )}
        />
      )}

      <BookingRequestSheet
        booking={selectedBooking}
        visible={!!selectedBooking}
        onClose={() => setSelectedBooking(null)}
        isSubmitting={updateStatusMutation.isPending}
        onAction={handleSheetAction}
      />

      <RejectBookingModal
        visible={!!rejectTargetBooking}
        onClose={() => setRejectTargetBooking(null)}
        bookingReference={rejectTargetBooking?.bookingReference}
        guestName={rejectTargetBooking?.travelerName}
        onConfirm={reason => {
          if (rejectTargetBooking) {
            handleStatusTransition(rejectTargetBooking, 'DECLINED', reason);
          }
        }}
        isLoading={updateStatusMutation.isPending}
      />
    </View>
  );

  if (embedded) {
    return (
      <View
        style={[styles.container, { backgroundColor: theme.colors.background }]}
      >
        {body}
      </View>
    );
  }

  return <GlobalBackground disableWallpaper>{body}</GlobalBackground>;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
  },
  headerTitleWrap: {
    flex: 1,
    marginLeft: 12,
  },
  overline: {
    fontSize: 10,
    letterSpacing: 0.8,
  },
  tabsStripWrap: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  loadingWrap: {
    padding: 16,
    gap: 12,
  },
  errorWrap: {
    flex: 1,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  feedContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
  },
});
