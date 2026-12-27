import React, { useMemo } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Text,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useTheme } from '../../../providers/ThemeProvider';
import { GlobalBackground } from '../../../components/ui/GlobalBackground';
import { EmptyState } from '../../../components/ui/EmptyState';
import { BusinessThemeScope } from '@tripsplit/design-system';
import { ModeSwitch } from '../../../components/navigation/ModeSwitch';
import { writePersistedActiveMode } from '../../../utils/modePersistence';
import AppIcon from '../../../components/common/AppIcon';
import { appAlert } from '../../../utils/dialog';
import { haptics } from '../../../utils/haptics';
import {
  useAllVendorBookingRequests,
  useUpdateBookingRequestStatus,
  useVendorBusinessesDirectory,
  useActivateBusinessMode,
  useVendorDashboardSummary,
  useVendorOrganization,
  useVendorPayouts,
  useVendorSession,
} from '../../../hooks/useLocal';
import { useAuthStore } from '../../../stores/auth.store';
import { Business } from '../../../types/local.types';
import { classifyVendorInboxBookings } from '../../../utils/bookingHelpers';
import { normalizeApiError } from '../../../utils/error';
import { showToast } from '../../../utils/toast';

// Modular Executive Vendor Components
import { VendorListingCard } from './components/VendorListingCard';
import { VendorActivationCard } from './components/VendorActivationCard';
import { VendorHomeCockpit } from '../../../components/vendor/VendorHomeCockpit';

export default function VendorDashboardScreen() {
  return (
    <BusinessThemeScope>
      <VendorDashboardInner />
    </BusinessThemeScope>
  );
}

function VendorDashboardInner() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const user = useAuthStore(s => s.user);

  const {
    data: sessionData,
    isLoading: isSessionLoading,
    isError: sessionError,
    refetch: refetchSession,
  } = useVendorSession();

  const hasVendor = !!(sessionData?.hasVendorAccount && sessionData?.vendor);
  const profile = sessionData?.vendor;

  const {
    data: businessesPageData,
    isLoading: isBizLoading,
    isFetching: isBizFetching,
    error: bizError,
    refetch: refetchBiz,
    hasNextPage: hasMoreBusinesses,
    fetchNextPage,
  } = useVendorBusinessesDirectory({
    limit: 20,
    enabled: hasVendor,
    vendorId: profile?.id,
  });
  const rawBusinesses = businessesPageData?.items ?? [];
  const { data: dashboardStats, refetch: refetchDash } =
    useVendorDashboardSummary(hasVendor);
  const { data: organization, refetch: refetchOrg } =
    useVendorOrganization(hasVendor);
  const { data: payoutsData, refetch: refetchPayouts } =
    useVendorPayouts(hasVendor);
  const { data: rawBookings = [], refetch: refetchBookings } =
    useAllVendorBookingRequests({ statusGroup: 'new', enabled: hasVendor });
  const updateStatusMutation = useUpdateBookingRequestStatus();

  const pendingBookings = useMemo(
    () => classifyVendorInboxBookings(rawBookings, 'new'),
    [rawBookings],
  );

  const businesses: Business[] = useMemo(() => {
    if (Array.isArray(rawBusinesses)) return rawBusinesses;
    return [];
  }, [rawBusinesses]);

  const activateBusinessMode = useActivateBusinessMode();
  const isLoading = isSessionLoading || (hasVendor && isBizLoading);

  const [businessFilter, setBusinessFilter] = React.useState<
    'ALL' | 'VERIFIED' | 'PENDING'
  >('ALL');

  // A loaded page is not the complete directory. Prefer explicit counts.
  const totalBusinessesCount =
    dashboardStats?.businessesCount ?? businessesPageData?.pagination.total;
  const complete = Boolean(
    businessesPageData &&
    !hasMoreBusinesses &&
    businesses.length === businessesPageData.pagination.total,
  );
  const verifiedCount =
    dashboardStats?.verifiedCount ??
    (complete
      ? businesses.filter(
          b => b.verificationStatus.toLowerCase() === 'verified',
        ).length
      : undefined);
  const pendingCount =
    dashboardStats?.underReviewCount ??
    (complete
      ? businesses.filter(
          b => b.verificationStatus.toLowerCase() !== 'verified',
        ).length
      : undefined);

  const filteredBusinesses = useMemo(() => {
    return businesses.filter(b => {
      const isVer = b.verificationStatus?.toUpperCase() === 'VERIFIED';
      if (businessFilter === 'ALL') return true;
      if (businessFilter === 'VERIFIED') return isVer;
      if (businessFilter === 'PENDING') return !isVer;
      return true;
    });
  }, [businesses, businessFilter]);

  const handleActivate = async () => {
    try {
      await activateBusinessMode.mutateAsync(user?.phoneNumber);
      writePersistedActiveMode('vendor');
      await refetchSession();
      if (refetchBiz) refetchBiz();
      router.replace('/(app)/(business-tabs)/home' as any);
    } catch (e: any) {
      console.error('Failed to activate business mode', e);
      const isUnavailable =
        e?.message?.toLowerCase().includes('unavailable') ||
        e?.statusCode === 500;
      const msg = isUnavailable
        ? 'The business service is starting up on the server. Please retry in a moment.'
        : e?.message || 'Could not activate Business Mode. Please try again.';
      appAlert('Business Activation', msg);
    }
  };

  const handleRefresh = () => {
    refetchSession();
    if (hasVendor) {
      refetchBiz();
      refetchDash();
      refetchOrg();
      refetchPayouts();
      refetchBookings();
    }
  };

  const handleManageBusiness = (id: string) => {
    router.push(`/(app)/vendor/business/${id}` as any);
  };

  const handlePreviewBusiness = (id: string) => {
    router.push(`/explore/business/${id}?preview=vendor` as any);
  };

  return (
    <GlobalBackground intensity="subtle">
      <View
        style={[
          styles.container,
          {
            paddingTop: Math.max(insets.top + 8, 44),
            backgroundColor: 'transparent',
          },
        ]}
      >
        {/* Top Executive Header */}
        <View style={styles.header}>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => {
              haptics.light();
              router.back();
            }}
            style={[
              styles.iconBtn,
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
            <Text
              style={[
                styles.headerOverline,
                { color: theme.colors.textSecondary },
              ]}
            >
              MY BUSINESSES
            </Text>
            <Text
              style={[styles.headerTitle, { color: theme.colors.textPrimary }]}
            >
              Business Home
            </Text>
          </View>

          <ModeSwitch compact />
        </View>

        {/* Main Scroll Content */}
        <ScrollView
          style={styles.content}
          contentContainerStyle={[
            styles.scrollBody,
            { paddingBottom: Math.max(insets.bottom, 16) + 92 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={isLoading}
              onRefresh={handleRefresh}
              tintColor={theme.colors.textPrimary}
            />
          }
          showsVerticalScrollIndicator={false}
        >
          {/* State 1: User hasn't activated Business Mode yet */}
          {sessionError || (!isSessionLoading && !sessionData) ? (
            <EmptyState
              icon="alert-circle"
              title="Could not verify business session"
              description="Retry to verify your current partner account."
              actionLabel="Retry"
              onAction={handleRefresh}
            />
          ) : !hasVendor && sessionData?.hasVendorAccount === false ? (
            <VendorActivationCard
              displayName={user?.displayName}
              email={user?.email}
              isActivating={activateBusinessMode.isPending}
              onActivate={handleActivate}
            />
          ) : !hasVendor || isLoading ? (
            <Text style={{ color: theme.colors.textSecondary }}>
              Checking current business account…
            </Text>
          ) : bizError ? (
            <EmptyState
              icon="alert-circle"
              title="Could not load businesses"
              description="Retry to verify the listing directory."
              actionLabel="Retry"
              onAction={handleRefresh}
            />
          ) : (
            <>
              {/* State 2: Executive Vendor Cockpit */}
              <VendorHomeCockpit
                vendorProfile={profile}
                organization={organization}
                businesses={businesses}
                dashboardStats={dashboardStats}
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
                  router.push('/(app)/vendor/payouts' as any)
                }
                onOpenBookings={() =>
                  router.push('/(app)/vendor/bookings' as any)
                }
                onInspectBooking={() =>
                  router.push('/(app)/vendor/bookings' as any)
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

              {/* Managed Businesses Section Header */}
              <View style={styles.sectionHeader}>
                <View>
                  <Text
                    style={[
                      styles.sectionTitle,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    My Businesses
                  </Text>
                  <Text
                    style={[
                      styles.sectionSubtitle,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    {totalBusinessesCount === undefined
                      ? 'Listing count unavailable'
                      : `${totalBusinessesCount} registered business${
                          totalBusinessesCount === 1 ? '' : 'es'
                        }`}
                  </Text>
                </View>

                <TouchableOpacity
                  onPress={() => {
                    haptics.light();
                    router.push('/(app)/explore' as any);
                  }}
                  activeOpacity={0.8}
                  style={[
                    styles.addBizBtn,
                    {
                      backgroundColor: theme.colors.surface,
                      borderWidth: 1,
                      borderColor: theme.colors.borderLight,
                    },
                  ]}
                >
                  <AppIcon
                    name="compass"
                    size={13}
                    color={theme.colors.textPrimary}
                  />
                  <Text
                    style={[
                      styles.addBizBtnText,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    Marketplace
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Listings Filter Strip */}
              {businesses.length > 0 && (
                <View style={styles.bizFilterStrip}>
                  <TouchableOpacity
                    onPress={() => {
                      haptics.selection();
                      setBusinessFilter('ALL');
                    }}
                    style={[
                      styles.bizFilterPill,
                      {
                        backgroundColor:
                          businessFilter === 'ALL'
                            ? theme.colors.businessAccent
                            : theme.colors.surface,
                        borderColor:
                          businessFilter === 'ALL'
                            ? theme.colors.businessAccent
                            : theme.colors.borderLight,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.bizFilterText,
                        {
                          color:
                            businessFilter === 'ALL'
                              ? theme.colors.businessAccentOn
                              : theme.colors.textPrimary,
                        },
                      ]}
                    >
                      All ({totalBusinessesCount ?? '—'})
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => {
                      haptics.selection();
                      setBusinessFilter('VERIFIED');
                    }}
                    style={[
                      styles.bizFilterPill,
                      {
                        backgroundColor:
                          businessFilter === 'VERIFIED'
                            ? theme.colors.businessAccent
                            : theme.colors.surface,
                        borderColor:
                          businessFilter === 'VERIFIED'
                            ? theme.colors.businessAccent
                            : theme.colors.borderLight,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.bizFilterText,
                        {
                          color:
                            businessFilter === 'VERIFIED'
                              ? theme.colors.businessAccentOn
                              : theme.colors.textPrimary,
                        },
                      ]}
                    >
                      Verified ({verifiedCount ?? '—'})
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => {
                      haptics.selection();
                      setBusinessFilter('PENDING');
                    }}
                    style={[
                      styles.bizFilterPill,
                      {
                        backgroundColor:
                          businessFilter === 'PENDING'
                            ? theme.colors.businessAccent
                            : theme.colors.surface,
                        borderColor:
                          businessFilter === 'PENDING'
                            ? theme.colors.businessAccent
                            : theme.colors.borderLight,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.bizFilterText,
                        {
                          color:
                            businessFilter === 'PENDING'
                              ? theme.colors.businessAccentOn
                              : theme.colors.textPrimary,
                        },
                      ]}
                    >
                      Not verified ({pendingCount ?? '—'})
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Businesses Feed */}
              {bizError && !isLoading ? (
                <EmptyState
                  icon="alert-circle"
                  title="Could not load businesses"
                  description={
                    (bizError as any)?.message ||
                    'Please check your connection and try again.'
                  }
                  actionLabel="Retry"
                  onAction={handleRefresh}
                />
              ) : filteredBusinesses.length === 0 && !isLoading ? (
                <EmptyState
                  icon="store"
                  title={
                    businessFilter === 'ALL'
                      ? 'No businesses yet'
                      : 'No businesses matching filter'
                  }
                  description={
                    businessFilter === 'ALL'
                      ? 'Add your hotel, rental, cafe, or activity to reach travelers on Wakeru.'
                      : `You have no ${businessFilter.toLowerCase()} businesses.`
                  }
                  actionLabel={
                    businessFilter !== 'ALL'
                      ? 'Show All Businesses'
                      : 'Add Business'
                  }
                  onAction={() =>
                    businessFilter !== 'ALL'
                      ? setBusinessFilter('ALL')
                      : router.push('/(app)/vendor/business/create' as any)
                  }
                />
              ) : (
                <>
                  {filteredBusinesses.map((b: any) => {
                    const validId = b.id || b._id;
                    return (
                      <VendorListingCard
                        key={validId}
                        business={b}
                        onManage={handleManageBusiness}
                        onPreview={handlePreviewBusiness}
                      />
                    );
                  })}
                  {hasMoreBusinesses && (
                    <TouchableOpacity
                      onPress={() => void fetchNextPage()}
                      disabled={isBizFetching}
                      style={[
                        styles.bizFilterPill,
                        {
                          alignSelf: 'center',
                          marginTop: 8,
                          paddingHorizontal: 18,
                          paddingVertical: 9,
                          backgroundColor: theme.colors.surface,
                          borderColor: theme.colors.borderLight,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.bizFilterText,
                          { color: theme.colors.textPrimary },
                        ]}
                      >
                        {isBizFetching
                          ? 'Loading more...'
                          : 'Load More Businesses'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </>
              )}
            </>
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
    paddingBottom: 14,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleWrap: {
    flex: 1,
    marginLeft: 12,
  },
  headerOverline: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginTop: 1,
  },
  switchModeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
  },
  switchModeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  content: {
    flex: 1,
  },
  scrollBody: {
    paddingHorizontal: 16,
    paddingTop: 6,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    marginTop: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  sectionSubtitle: {
    fontSize: 11,
    marginTop: 1,
  },
  addBizBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  addBizBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  bizFilterStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  bizFilterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  bizFilterText: {
    fontSize: 11,
    fontWeight: '600',
  },
});
