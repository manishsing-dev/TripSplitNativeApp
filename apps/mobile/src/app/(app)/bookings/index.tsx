import {
  cancellationMessage,
  type CancellationScope,
} from '../../../utils/bookingCancellationReview';
import { useRegionStore } from '../../../stores/region.store';
import { getSessionEpoch, getSyncAccountId } from '../../../db/sessionEpoch';
import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useTheme } from '../../../providers/ThemeProvider';
import { Typography } from '../../../components/ui/Typography';
import { GlobalBackground } from '../../../components/ui/GlobalBackground';
import { EmptyState } from '../../../components/ui/EmptyState';
import AppIcon from '../../../components/common/AppIcon';
import { BookingCard } from '../../../components/local';
import {
  useTravelerBookings,
  useCancelBookingRequest,
} from '../../../hooks/useLocal';
import { BookingRequest } from '../../../types/local.types';
import { networkStateService } from '../../../services/network/networkState';
import { localNotificationService } from '../../../services/notifications/localNotificationService';
import { useAuthStore, getUserRoles } from '../../../stores/auth.store';
import { appAlert, showConfirmDialog } from '../../../utils/dialog';
import { haptics } from '../../../utils/haptics';

type FilterTab = 'ALL' | 'REQUESTED' | 'ACCEPTED' | 'COMPLETED' | 'CANCELLED';

export default function TravelerBookingsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const user = useAuthStore(s => s.user);
  const hasVendorRole = useMemo(
    () => getUserRoles(user).includes('vendor'),
    [user],
  );
  const cancelBookingMutation = useCancelBookingRequest();

  const [activeTab, setActiveTab] = useState<FilterTab>('ALL');
  const [isOnline, setIsOnline] = useState(
    () => networkStateService?.getStatus?.()?.isOnline ?? true,
  );

  useEffect(() => {
    if (!networkStateService?.subscribe) return;
    return networkStateService.subscribe(s => setIsOnline(s.isOnline));
  }, []);

  const { data: rawBookings = [], isLoading, refetch } = useTravelerBookings();

  const bookings: BookingRequest[] = useMemo(() => {
    if (Array.isArray(rawBookings)) return rawBookings;
    const raw = rawBookings as any;
    if (Array.isArray(raw?.bookings)) return raw.bookings;
    if (Array.isArray(raw?.data)) return raw.data;
    if (Array.isArray(raw?.requests)) return raw.requests;
    return [];
  }, [rawBookings]);

  const filteredBookings = useMemo(() => {
    return bookings.filter(b => {
      if (!b) return false;
      if (activeTab === 'ALL') return true;
      const status = (b.status || '').toUpperCase();
      if (activeTab === 'REQUESTED') {
        return status === 'REQUESTED' || status === 'PENDING';
      }
      if (activeTab === 'ACCEPTED') {
        return status === 'ACCEPTED' || status === 'CONFIRMED';
      }
      if (activeTab === 'COMPLETED') {
        return status === 'COMPLETED';
      }
      if (activeTab === 'CANCELLED') {
        return (
          status === 'CANCELLED' ||
          status === 'DECLINED' ||
          status === 'REJECTED' ||
          status === 'EXPIRED'
        );
      }
      return status === activeTab;
    });
  }, [bookings, activeTab]);

  const counts = useMemo(() => {
    return {
      all: bookings.length,
      requested: bookings.filter(b => {
        const s = ((b?.status as string) || '').toUpperCase();
        return s === 'REQUESTED' || s === 'PENDING';
      }).length,
      accepted: bookings.filter(b => {
        const s = ((b?.status as string) || '').toUpperCase();
        return s === 'ACCEPTED' || s === 'CONFIRMED';
      }).length,
      completed: bookings.filter(b => {
        const s = ((b?.status as string) || '').toUpperCase();
        return s === 'COMPLETED';
      }).length,
      cancelled: bookings.filter(b => {
        const s = ((b?.status as string) || '').toUpperCase();
        return (
          s === 'CANCELLED' ||
          s === 'DECLINED' ||
          s === 'REJECTED' ||
          s === 'EXPIRED'
        );
      }).length,
    };
  }, [bookings]);

  const handleCancel = (bookingId: string) => {
    const owner = getSyncAccountId();
    const booking = bookings.find(b => b.id === bookingId);
    if (!owner || !booking) return;
    if ((booking as any)._isOfflineCached || !isOnline) {
      appAlert(
        'Cancellation unavailable',
        'Connect and refresh the current booking to review cancellation.',
      );
      return;
    }
    const scope: CancellationScope = {
      bookingId,
      owner,
      epoch: getSessionEpoch(),
      region: useRegionStore.getState().regionCode,
    };
    const current = () =>
      scope.owner === getSyncAccountId() &&
      scope.epoch === getSessionEpoch() &&
      scope.region === useRegionStore.getState().regionCode;
    showConfirmDialog({
      title: 'Cancel Booking Request',
      message:
        'Cancel this booking? Any online payment refund requires separate review; no amount or refund is promised.',
      cancelLabel: 'Keep Reservation',
      confirmLabel: 'Cancel Request',
      destructive: true,
      onConfirm: async () => {
        if (!current()) return;
        try {
          const result = await cancelBookingMutation.mutateAsync(scope);
          if (current())
            appAlert(
              'Booking cancelled',
              cancellationMessage(result.refundStatus),
            );
        } catch (err: any) {
          if (current())
            appAlert(
              'Cancellation not verified',
              err.message || 'Refresh your booking before retrying.',
            );
        }
      },
    });
  };

  const tabs: { key: FilterTab; label: string; count: number }[] = [
    { key: 'ALL', label: 'All Itineraries', count: counts.all },
    { key: 'REQUESTED', label: 'Pending Host', count: counts.requested },
    { key: 'ACCEPTED', label: 'Confirmed', count: counts.accepted },
    { key: 'COMPLETED', label: 'Completed Stays', count: counts.completed },
    { key: 'CANCELLED', label: 'Past & Cancelled', count: counts.cancelled },
  ];

  return (
    <GlobalBackground>
      <View
        style={[
          styles.container,
          { paddingTop: insets.top + (Platform.OS === 'web' ? 16 : 8) },
        ]}
      >
        {/* Executive Luxury Header */}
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
              size={18}
              color={theme.colors.textPrimary}
            />
          </TouchableOpacity>

          <View style={styles.headerTitleWrap}>
            <Typography
              variant="caption"
              weight="bold"
              style={[styles.overline, { color: theme.colors.textSecondary }]}
            >
              TRAVELER RESERVATION PORTFOLIO
            </Typography>
            <Typography
              variant="h2"
              weight="extrabold"
              style={[styles.screenTitle, { color: theme.colors.textPrimary }]}
            >
              My Bookings
            </Typography>
          </View>

          {hasVendorRole && (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                haptics.light();
                router.push('/(app)/vendor/bookings' as any);
              }}
              style={[
                styles.merchantBtn,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.primary,
                },
              ]}
            >
              <AppIcon
                name="briefcase"
                size={13}
                color={theme.colors.primary}
              />
              <Typography
                variant="caption"
                weight="bold"
                style={{ color: theme.colors.primary, fontSize: 11 }}
              >
                Merchant Hub
              </Typography>
            </TouchableOpacity>
          )}
        </View>

        {/* Offline Notice Banner */}
        {!isOnline && (
          <View
            style={[
              styles.offlineNotice,
              {
                backgroundColor: theme.colors.warningBg,
                borderColor: theme.colors.warningLight,
              },
            ]}
          >
            <AppIcon name="wifi-off" size={13} color={theme.colors.warning} />
            <Typography
              variant="caption"
              weight="bold"
              style={{
                color: theme.colors.warning,
                marginLeft: 6,
                fontSize: 11,
              }}
            >
              Offline Mode • Showing on-device verified check-in passes
            </Typography>
          </View>
        )}

        {/* Luxury Segment Filter Strip */}
        <View style={styles.tabsRow}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabsScrollContent}
          >
            {tabs.map(tab => {
              const isSelected = activeTab === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  activeOpacity={0.8}
                  onPress={() => {
                    haptics.selection();
                    setActiveTab(tab.key);
                  }}
                  style={[
                    styles.tabChip,
                    {
                      backgroundColor: isSelected
                        ? theme.colors.primary
                        : theme.colors.card,
                      borderColor: isSelected
                        ? theme.colors.primary
                        : theme.colors.borderLight,
                    },
                  ]}
                >
                  <Typography
                    variant="caption"
                    weight={isSelected ? 'bold' : 'medium'}
                    style={{
                      color: isSelected
                        ? theme.colors.textInverse
                        : theme.colors.textPrimary,
                      fontSize: 12,
                    }}
                  >
                    {tab.label}
                  </Typography>

                  {tab.count > 0 && (
                    <View
                      style={[
                        styles.countPill,
                        {
                          backgroundColor: isSelected
                            ? 'rgba(255, 255, 255, 0.25)'
                            : theme.colors.primaryBg,
                        },
                      ]}
                    >
                      <Typography
                        variant="caption"
                        weight="bold"
                        style={{
                          color: isSelected
                            ? theme.colors.textInverse
                            : theme.colors.textPrimary,
                          fontSize: 10,
                        }}
                      >
                        {tab.count}
                      </Typography>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Bookings Feed */}
        <ScrollView
          style={styles.list}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: insets.bottom + 40 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={isLoading}
              onRefresh={refetch}
              tintColor={theme.colors.primary}
              colors={[theme.colors.primary]}
            />
          }
          showsVerticalScrollIndicator={false}
        >
          {filteredBookings.length === 0 && !isLoading ? (
            <EmptyState
              icon="calendar"
              title="No bookings in this category"
              description="Explore luxury hotels, boutique resorts, and private stays to request your next retreat."
              actionLabel="Discover Curated Sanctuaries"
              onAction={() => router.push('/(app)/explore' as any)}
            />
          ) : (
            filteredBookings.map((b, idx) => {
              const bookingId = b?.id || (b as any)?._id;

              return (
                <BookingCard
                  key={bookingId || b?.bookingReference || String(idx)}
                  booking={b}
                  onPress={() => {
                    if (bookingId) {
                      haptics.light();
                      router.push({
                        pathname: `/(app)/bookings/${bookingId}`,
                      } as any);
                    }
                  }}
                  onCancel={() => {
                    if (bookingId) {
                      handleCancel(bookingId);
                    }
                  }}
                />
              );
            })
          )}
        </ScrollView>
      </View>
    </GlobalBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 14,
  },
  merchantBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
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
    marginLeft: 14,
  },
  overline: {
    fontSize: 10,
    letterSpacing: 0.8,
  },
  screenTitle: {
    fontSize: 22,
    letterSpacing: -0.3,
    marginTop: 1,
  },
  tabsRow: {
    marginBottom: 14,
  },
  tabsScrollContent: {
    paddingHorizontal: 16,
    gap: 8,
  },
  tabChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  countPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 10,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 16,
  },
  offlineNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    marginBottom: 12,
    borderWidth: 1,
  },
});
