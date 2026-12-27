import React, { useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  RefreshControl,
  StyleSheet,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../providers/ThemeProvider';
import { useAuthStore } from '../../../stores/auth.store';
import {
  useAllVendorBookingRequests,
  useUpdateBookingRequestStatus,
  useVendorBusinessesSummary,
  useVendorDashboardSummary,
  useVendorOrganization,
  useVendorPayouts,
  useVendorSession,
} from '../../../hooks/useLocal';
import { classifyVendorInboxBookings } from '../../../utils/bookingHelpers';
import { VendorHomeCockpit } from '../../../components/vendor/VendorHomeCockpit';
import { showToast } from '../../../utils/toast';
import { normalizeApiError } from '../../../utils/error';
import { BusinessShellHeader } from '../../../components/navigation/BusinessShellHeader';
import {
  Card,
  ChecklistRow,
  EmptyState,
  RetryErrorState,
  SectionHeader,
  Skeleton,
  StatusChip,
} from '../../../components/ui';
import {
  getBusinessCompleteness,
  getBusinessCounts,
  getBusinessStatusDisplay,
} from '../../../utils/businessSelectors';
import type { Business } from '../../../types/local.types';

export default function BusinessHomeTabScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const user = useAuthStore(s => s.user);
  const firstName = user?.displayName?.split(' ')[0] || 'Partner';

  const {
    data: sessionData,
    isLoading: isSessionLoading,
    isError: sessionError,
    refetch: refetchSession,
  } = useVendorSession();
  const hasVendor = !!(sessionData?.hasVendorAccount && sessionData?.vendor);

  const {
    data: dashboard,
    isLoading: isDashLoading,
    isRefetching: isDashRefetching,
    error: dashError,
    refetch: refetchDashboard,
  } = useVendorDashboardSummary(hasVendor);

  const {
    data: businessesPageData,
    isLoading: isBizLoading,
    error: businessError,
    isRefetching: isBizRefetching,
    refetch: refetchBusinesses,
  } = useVendorBusinessesSummary({
    page: 1,
    limit: 20,
    enabled: hasVendor,
    vendorId: sessionData?.vendor?.id,
  });

  const { data: organization, refetch: refetchOrg } =
    useVendorOrganization(hasVendor);
  const { data: payoutsData, refetch: refetchPayouts } =
    useVendorPayouts(hasVendor);
  const { data: rawBookings = [], refetch: refetchBookings } =
    useAllVendorBookingRequests({ statusGroup: 'new', enabled: hasVendor });
  const updateStatusMutation = useUpdateBookingRequestStatus();

  const businesses: Business[] = useMemo(
    () =>
      Array.isArray(businessesPageData?.items) ? businessesPageData.items : [],
    [businessesPageData],
  );

  const pendingBookings = useMemo(
    () => classifyVendorInboxBookings(rawBookings, 'new'),
    [rawBookings],
  );

  const handleRefresh = () => {
    refetchSession();
    if (hasVendor) {
      refetchDashboard();
      refetchBusinesses();
      refetchOrg();
      refetchPayouts();
      refetchBookings();
    }
  };

  const attentionItems = useMemo(() => {
    const items: Array<{
      id: string;
      type: string;
      title: string;
      subtitle: string;
      businessId?: string;
    }> = [];
    if ((dashboard?.pendingRequestsTotal ?? 0) > 0) {
      items.push({
        id: 'att-pending-req',
        type: 'pending_requests',
        title: `${dashboard!.pendingRequestsTotal} pending booking request${
          dashboard!.pendingRequestsTotal === 1 ? '' : 's'
        }`,
        subtitle: 'Tap to review and respond to travelers',
      });
    }
    if ((dashboard?.unreadMessages ?? 0) > 0) {
      items.push({
        id: 'att-unread-msg',
        type: 'unread_messages',
        title: `${dashboard!.unreadMessages} unread customer message${
          dashboard!.unreadMessages === 1 ? '' : 's'
        }`,
        subtitle: 'Reply quickly to boost response score',
      });
    }
    for (const b of businesses) {
      const comp = getBusinessCompleteness(b);
      if (comp.score < 100) {
        items.push({
          id: `att-comp-${b.id}`,
          type: 'incomplete_profile',
          title: `Complete ${b.businessName} (${comp.score}%)`,
          subtitle: comp.summaryText,
          businessId: b.id,
        });
      }
    }
    return items;
  }, [dashboard, businesses]);

  const isRefetching = isDashRefetching || isBizRefetching;
  const isLoading =
    isSessionLoading || (hasVendor && (isDashLoading || isBizLoading));

  const handleAttentionPress = (item: {
    type: string;
    businessId?: string;
  }) => {
    if (item.type === 'pending_requests') {
      router.navigate('/(app)/(business-tabs)/bookings' as any);
      return;
    }
    if (item.type === 'unread_messages') {
      router.navigate('/(app)/(business-tabs)/inbox' as any);
      return;
    }
    if (item.businessId) {
      router.push(`/(app)/vendor/business/${item.businessId}` as any);
      return;
    }
    router.navigate('/(app)/(business-tabs)/businesses' as any);
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      <BusinessShellHeader
        title={`Welcome, ${firstName}`}
        subtitle="Business Home"
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 92 },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={handleRefresh}
            tintColor={theme.colors.businessAccent}
            colors={[theme.colors.businessAccent]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {sessionError || (!isSessionLoading && !sessionData) ? (
          <RetryErrorState
            title="Could not verify business session"
            message="Retry to verify your current partner account."
            onRetry={handleRefresh}
          />
        ) : isLoading && !dashboard ? (
          <View style={styles.skeletonCol}>
            <View style={styles.kpiRow}>
              <Skeleton width="48%" height={116} borderRadius={18} />
              <Skeleton width="48%" height={116} borderRadius={18} />
            </View>
            <View style={styles.kpiRow}>
              <Skeleton width="48%" height={116} borderRadius={18} />
              <Skeleton width="48%" height={116} borderRadius={18} />
            </View>
            <Skeleton height={160} borderRadius={18} />
          </View>
        ) : dashError || businessError ? (
          <RetryErrorState
            title="Could not load business dashboard"
            message={
              ((dashError || businessError) as any)?.message ||
              'Please check your connection and try again.'
            }
            onRetry={handleRefresh}
            isRetrying={isRefetching}
          />
        ) : businesses.length === 0 ? (
          <EmptyState
            icon="business"
            title="Add your first business"
            description="Create a business profile for your hotel, cafe, rental, or tour so travelers can discover and book with you."
            actionLabel="Add Business"
            onAction={() => router.push('/(app)/vendor/business/create' as any)}
          />
        ) : (
          <>
            <SectionHeader
              title="Today & This Month"
              subtitle={`${businesses.length} business${
                businesses.length === 1 ? '' : 'es'
              } · ${dashboard?.verifiedCount ?? 0} verified`}
              actionLabel="All Businesses"
              onActionPress={() =>
                router.navigate('/(app)/(business-tabs)/businesses' as any)
              }
            />

            <VendorHomeCockpit
              vendorProfile={sessionData?.vendor}
              organization={organization}
              businesses={businesses}
              dashboardStats={dashboard}
              payoutsData={payoutsData}
              pendingBookings={pendingBookings}
              onAddBusiness={() =>
                router.push('/(app)/vendor/business/create' as any)
              }
              onOpenServices={bizId =>
                router.push(
                  bizId
                    ? (`/(app)/vendor/business/${bizId}?tab=services` as any)
                    : ('/(app)/vendor/business/create' as any),
                )
              }
              onOpenAvailability={bizId =>
                router.push(
                  bizId
                    ? (`/(app)/vendor/business/${bizId}?tab=availability` as any)
                    : ('/(app)/vendor/business/create' as any),
                )
              }
              onOpenKyc={bizId =>
                router.push(
                  bizId
                    ? (`/(app)/vendor/business/${bizId}?tab=settings` as any)
                    : ('/(app)/vendor/organization' as any),
                )
              }
              onOpenPayouts={() =>
                router.navigate('/(app)/vendor/payouts' as any)
              }
              onOpenBookings={() =>
                router.navigate('/(app)/(business-tabs)/bookings' as any)
              }
              onInspectBooking={() =>
                router.navigate('/(app)/(business-tabs)/bookings' as any)
              }
              onAcceptBooking={async booking => {
                try {
                  await updateStatusMutation.mutateAsync({
                    requestId: booking.id || (booking as any)._id,
                    status: 'ACCEPTED',
                  });
                  showToast.success('Booking accepted');
                  refetchBookings();
                } catch (err) {
                  showToast.error(normalizeApiError(err).message);
                }
              }}
              onDeclineBooking={async booking => {
                try {
                  await updateStatusMutation.mutateAsync({
                    requestId: booking.id || (booking as any)._id,
                    status: 'DECLINED',
                  });
                  showToast.success('Booking declined');
                  refetchBookings();
                } catch (err) {
                  showToast.error(normalizeApiError(err).message);
                }
              }}
            />

            <View style={styles.sectionBlock}>
              <SectionHeader
                title="Needs Attention"
                subtitle="Next actions across your businesses"
              />
              <Card variant="outlined" padding={16}>
                {attentionItems.length > 0 ? (
                  attentionItems
                    .slice(0, 5)
                    .map((item, idx, arr) => (
                      <ChecklistRow
                        key={item.id}
                        label={item.title}
                        subtitle={item.subtitle}
                        actionLabel={
                          item.type === 'pending_requests'
                            ? 'Review'
                            : item.type === 'unread_messages'
                              ? 'Reply'
                              : 'Fix'
                        }
                        onPress={() => handleAttentionPress(item)}
                        showDivider={idx < arr.length - 1}
                      />
                    ))
                ) : (
                  <ChecklistRow
                    completed
                    label="Everything is up to date"
                    subtitle="All business profiles are 100% complete and zero requests await action."
                  />
                )}
              </Card>
            </View>

            <View style={styles.sectionBlock}>
              <SectionHeader
                title="My Businesses"
                actionLabel="+ Add Business"
                onActionPress={() =>
                  router.push('/(app)/vendor/business/create' as any)
                }
              />
              <Card variant="outlined" padding={16}>
                {businesses.slice(0, 4).map((b, idx, arr) => {
                  const status = getBusinessStatusDisplay(b);
                  const counts = getBusinessCounts(b);
                  const comp = getBusinessCompleteness(b);
                  return (
                    <ChecklistRow
                      key={b.id}
                      completed={comp.score >= 100}
                      label={b.businessName}
                      subtitle={`${counts.services} service${
                        counts.services === 1 ? '' : 's'
                      } · ${counts.photos} photo${
                        counts.photos === 1 ? '' : 's'
                      } · ${comp.score}% complete · ${status.label}`}
                      actionLabel="Open"
                      onPress={() =>
                        router.push(`/(app)/vendor/business/${b.id}` as any)
                      }
                      showDivider={idx < arr.length - 1}
                    />
                  );
                })}
              </Card>
            </View>

            <View style={styles.footerRow}>
              <StatusChip
                variant="verified"
                label={`${dashboard?.verifiedCount ?? 0} Verified`}
              />
              <StatusChip
                variant="under_review"
                label={`${dashboard?.underReviewCount ?? 0} Under Review`}
              />
            </View>

            <View style={styles.sectionBlock}>
              <Card variant="outlined" padding={14}>
                <ChecklistRow
                  label="Payouts, Escrow & GST Wallet"
                  subtitle="Review recorded balances and payout history"
                  actionLabel="Open"
                  onPress={() => router.push('/(app)/vendor/payouts' as any)}
                  showDivider
                />
                <ChecklistRow
                  label="Brand & Organization Portfolio"
                  subtitle="Edit parent operator brand details & view reliability score"
                  actionLabel="Manage"
                  onPress={() =>
                    router.push('/(app)/vendor/organization' as any)
                  }
                />
              </Card>
            </View>
          </>
        )}

        <View style={styles.footerPad}>
          <Text
            style={[styles.footerNote, { color: theme.colors.textTertiary }]}
          >
            Live figures from Business Hub
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    gap: 14,
  },
  skeletonCol: {
    gap: 14,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 12,
  },
  sectionBlock: {
    marginTop: 6,
  },
  footerRow: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 4,
  },
  footerPad: {
    paddingTop: 4,
    alignItems: 'center',
  },
  footerNote: {
    fontSize: 11,
  },
});
