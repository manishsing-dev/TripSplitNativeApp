import React, {
  useState,
  useMemo,
  useCallback,
  useEffect,
  useRef,
  useSyncExternalStore,
} from 'react';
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
import { useAuthStore } from '../../../stores/auth.store';
import { useRegionStore } from '../../../stores/region.store';
import { isAdminUser } from '../../../utils/roleHelpers';
import {
  pendingAdminListing,
  confirmedAdminListingReview,
  confirmedAdminMediaReview,
} from '../../../utils/adminReviewGuard';
import {
  getSessionEpoch,
  getSyncAccountId,
  onSyncAccountChange,
} from '../../../db/sessionEpoch';
import { localAdminApi } from '../../../services/api/local/admin.api';
import { useTheme } from '../../../providers/ThemeProvider';
import { Typography } from '../../../components/ui/Typography';
import { Input } from '../../../components/ui/Input';
import { Button } from '../../../components/ui/Button';
import { GlobalBackground } from '../../../components/ui/GlobalBackground';
import AppIcon from '../../../components/common/AppIcon';
import { appAlert, showConfirmDialog } from '../../../utils/dialog';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue';
import {
  useAdminOverview,
  useAdminBusinessesPaged,
  useAdminMediaQueuePaged,
  useAdminVendorsPaged,
  useVerifyBusiness,
  useReviewMedia,
  useSuspendVendor,
  useReinstateVendor,
} from '../../../hooks/useLocal';
import {
  Business,
  BusinessMedia,
  VendorProfile,
} from '../../../types/local.types';

// Modular Admin Components
import { AdminKpiBar } from './components/AdminKpiBar';
import { AdminTabBar, AdminTab } from './components/AdminTabBar';
import { BusinessAuditCard } from './components/BusinessAuditCard';
import { BusinessInspectModal } from './components/BusinessInspectModal';
import { VendorInspectModal } from './components/VendorInspectModal';
import { AdminRejectDialog } from './components/AdminRejectDialog';
import { MediaQueueView } from './components/MediaQueueView';
import { VendorsListView } from './components/VendorsListView';
import { AdminServicesQueueView } from './components/AdminServicesQueueView';
import { AdminPayoutsView } from './components/AdminPayoutsView';
import { AdminSupportView } from './components/AdminSupportView';

type BusinessStatusFilter = 'ALL' | 'PENDING' | 'VERIFIED' | 'REJECTED';
type VendorStatusFilter = 'ALL' | 'ACTIVE' | 'SUSPENDED';

function normalizeStatus(status?: string): 'VERIFIED' | 'REJECTED' | 'PENDING' {
  const s = (status || '').toUpperCase();
  if (s === 'VERIFIED' || s === 'APPROVED') return 'VERIFIED';
  if (s === 'REJECTED' || s === 'REVOKED') return 'REJECTED';
  return 'PENDING';
}

export default function AdminPortalScreen() {
  const theme = useTheme();
  const authAdmin = useAuthStore(
    state => state.isAuthenticated && isAdminUser(state.user),
  );
  const epoch = useSyncExternalStore(
    onSyncAccountChange,
    getSessionEpoch,
    getSessionEpoch,
  );
  const owner = getSyncAccountId();
  const region = useRegionStore(state => state.regionCode);
  if (!owner || !authAdmin)
    return (
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          padding: 24,
          backgroundColor: theme.colors.background,
          gap: 14,
        }}
      >
        <Typography variant="h2">Administrator access required</Typography>
        <Typography variant="body">
          Sign in with your current authorized administrator account.
        </Typography>
        <Button title="Go back" onPress={() => router.back()} />
      </View>
    );
  return (
    <ScopedAdminPortal
      key={`${owner}:${epoch}:${region}`}
      owner={owner}
      epoch={epoch}
      region={region}
    />
  );
}
function ScopedAdminPortal({
  owner,
  epoch,
  region,
}: {
  owner: string;
  epoch: number;
  region: string;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const actionInFlight = useRef(false);
  const currentAdmin = () =>
    owner === getSyncAccountId() &&
    epoch === getSessionEpoch() &&
    region === useRegionStore.getState().regionCode &&
    useAuthStore.getState().isAuthenticated &&
    isAdminUser(useAuthStore.getState().user);

  const [activeTab, setActiveTab] = useState<AdminTab>('VERIFY');
  const [searchQuery, setSearchQuery] = useState('');
  const [bizFilter, setBizFilter] = useState<BusinessStatusFilter>('ALL');
  const [vendorFilter, setVendorFilter] = useState<VendorStatusFilter>('ALL');

  const [selectedInspectBusinessId, setSelectedInspectBusinessId] = useState<
    string | null
  >(null);
  const [selectedInspectVendor, setSelectedInspectVendor] =
    useState<VendorProfile | null>(null);

  const [rejectDialogVisible, setRejectDialogVisible] = useState(false);
  const [rejectBusinessId, setRejectBusinessId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectMediaId, setRejectMediaId] = useState<string | null>(null);

  const [processingBizId, setProcessingBizId] = useState<string | null>(null);
  const [processingMediaId, setProcessingMediaId] = useState<string | null>(
    null,
  );
  const [processingVendorId, setProcessingVendorId] = useState<string | null>(
    null,
  );

  const debouncedSearch = useDebouncedValue(searchQuery.trim(), 250);
  const [bizPage, setBizPage] = useState(1);
  const [mediaPage, setMediaPage] = useState(1);
  const [vendorPage, setVendorPage] = useState(1);
  const [accumulatedBiz, setAccumulatedBiz] = useState<Business[]>([]);
  const [accumulatedMedia, setAccumulatedMedia] = useState<BusinessMedia[]>([]);
  const [accumulatedVendors, setAccumulatedVendors] = useState<VendorProfile[]>(
    [],
  );

  useEffect(() => {
    setBizPage(1);
    setAccumulatedBiz([]);
  }, [bizFilter, debouncedSearch]);

  useEffect(() => {
    setVendorPage(1);
    setAccumulatedVendors([]);
  }, [vendorFilter, debouncedSearch]);

  // Queries: single overview + lazy active-tab paginated lists
  const { data: overview, refetch: refetchOverview } = useAdminOverview();

  const {
    data: businessesPageData,
    refetch: refetchBiz,
    isRefetching: isRefetchingBiz,
    isFetching: isFetchingBiz,
  } = useAdminBusinessesPaged({
    page: bizPage,
    limit: 20,
    status: bizFilter === 'ALL' ? undefined : bizFilter.toLowerCase(),
    search: debouncedSearch || undefined,
    enabled: activeTab === 'VERIFY',
  });

  const {
    data: mediaPageData,
    refetch: refetchMedia,
    isRefetching: isRefetchingMedia,
    isFetching: isFetchingMedia,
  } = useAdminMediaQueuePaged({
    page: mediaPage,
    limit: 20,
    enabled: activeTab === 'MEDIA',
  });

  const {
    data: vendorsPageData,
    refetch: refetchVendors,
    isRefetching: isRefetchingVendors,
    isFetching: isFetchingVendors,
  } = useAdminVendorsPaged({
    page: vendorPage,
    limit: 20,
    status: vendorFilter === 'ALL' ? undefined : vendorFilter.toLowerCase(),
    search: debouncedSearch || undefined,
    enabled: activeTab === 'VENDORS',
  });

  useEffect(() => {
    const items = businessesPageData?.items;
    if (!Array.isArray(items)) return;
    setAccumulatedBiz(prev => {
      if (bizPage <= 1) return items;
      const seen = new Set(prev.map(b => b.id));
      return [...prev, ...items.filter(b => !seen.has(b.id))];
    });
  }, [businessesPageData, bizPage]);

  useEffect(() => {
    const items = mediaPageData?.items;
    if (!Array.isArray(items)) return;
    setAccumulatedMedia(prev => {
      if (mediaPage <= 1) return items;
      const seen = new Set(prev.map(m => m.id));
      return [...prev, ...items.filter(m => !seen.has(m.id))];
    });
  }, [mediaPageData, mediaPage]);

  useEffect(() => {
    const items = vendorsPageData?.items;
    if (!Array.isArray(items)) return;
    setAccumulatedVendors(prev => {
      if (vendorPage <= 1) return items;
      const seen = new Set(prev.map(v => v.id));
      return [...prev, ...items.filter(v => !seen.has(v.id))];
    });
  }, [vendorsPageData, vendorPage]);

  const businesses = accumulatedBiz;
  const mediaQueue = accumulatedMedia;
  const vendors = accumulatedVendors;
  const hasMoreBiz = Boolean(businessesPageData?.pagination?.hasMore);
  const hasMoreMedia = Boolean(mediaPageData?.pagination?.hasMore);
  const hasMoreVendors = Boolean(vendorsPageData?.pagination?.hasMore);

  // Mutations
  const verifyMutation = useVerifyBusiness();
  const reviewMediaMutation = useReviewMedia();
  const suspendVendorMutation = useSuspendVendor();
  const reinstateVendorMutation = useReinstateVendor();

  const handleReinstateVendor = useCallback(
    (vendor: VendorProfile) => {
      showConfirmDialog({
        title: 'Reinstate Merchant Account',
        message: `Restore "${vendor.name}" (${vendor.email}) ? The server determines which associated listings can be restored.`,
        cancelLabel: 'Cancel',
        confirmLabel: 'Reinstate',
        onConfirm: async () => {
          if (!currentAdmin() || actionInFlight.current) return;
          actionInFlight.current = true;
          try {
            setProcessingVendorId(vendor.id);
            const result = await reinstateVendorMutation.mutateAsync({
              id: vendor.id,
            });
            if (!currentAdmin()) return;
            if (result?.success !== true) {
              appAlert(
                'Outcome unavailable',
                'Refresh the merchant queue before retrying.',
              );
              refetchVendors();
              return;
            }
            refetchVendors();
            refetchBiz();
            appAlert(
              'Merchant Reinstated',
              `${vendor.name} has been restored.`,
            );
          } catch (err: any) {
            appAlert('Error', err.message || 'Vendor reinstatement failed.');
          } finally {
            actionInFlight.current = false;
            if (currentAdmin()) setProcessingVendorId(null);
          }
        },
      });
    },
    [reinstateVendorMutation, refetchVendors, refetchBiz],
  );

  // Vendor Lookup Map
  const vendorMap = useMemo(() => {
    const map: Record<string, VendorProfile> = {};
    vendors.forEach(v => {
      map[v.id] = v;
    });
    return map;
  }, [vendors]);

  // Executive Telemetry Counts
  const metrics = useMemo(() => {
    let pendingBiz = 0;
    let verifiedBiz = 0;
    let rejectedBiz = 0;

    businesses.forEach(b => {
      const st = normalizeStatus(b.verificationStatus);
      if (st === 'VERIFIED') verifiedBiz++;
      else if (st === 'REJECTED') rejectedBiz++;
      else pendingBiz++;
    });

    const activeVendors = vendors.filter(v => v.status === 'ACTIVE').length;
    const suspendedVendors = vendors.filter(
      v => v.status === 'SUSPENDED',
    ).length;

    return {
      pendingBiz: overview?.pendingBusinesses ?? pendingBiz,
      verifiedBiz: overview?.verifiedBusinesses ?? verifiedBiz,
      rejectedBiz,
      totalBusinesses: overview?.totalBusinesses ?? businesses.length,
      mediaCount: overview?.pendingMedia ?? mediaQueue.length,
      totalVendors: overview?.totalVendors ?? vendors.length,
      activeVendors,
      suspendedVendors,
    };
  }, [businesses, mediaQueue.length, vendors, overview]);

  // Filtered Businesses
  const filteredBusinesses = useMemo(() => {
    return businesses.filter(b => {
      const st = normalizeStatus(b.verificationStatus);
      if (bizFilter !== 'ALL' && st !== bizFilter) return false;

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const nameMatch = b.businessName?.toLowerCase().includes(q);
      const cityMatch = b.city?.toLowerCase().includes(q);
      const catMatch = b.category?.toLowerCase().includes(q);
      const vendor = vendorMap[b.vendorId];
      const ownerMatch =
        vendor?.name?.toLowerCase().includes(q) ||
        vendor?.email?.toLowerCase().includes(q);

      return Boolean(nameMatch || cityMatch || catMatch || ownerMatch);
    });
  }, [businesses, bizFilter, searchQuery, vendorMap]);

  // Filtered Vendors
  const filteredVendors = useMemo(() => {
    return vendors.filter(v => {
      if (vendorFilter !== 'ALL' && v.status !== vendorFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        v.name?.toLowerCase().includes(q) ||
        v.email?.toLowerCase().includes(q) ||
        v.phone?.toLowerCase().includes(q)
      );
    });
  }, [vendors, vendorFilter, searchQuery]);

  // Approve only a freshly read review target; approval alone is not publication.
  const submitReview = async (
    businessId: string,
    status: 'VERIFIED' | 'REJECTED',
    reason?: string,
  ) => {
    if (!currentAdmin() || actionInFlight.current) return;
    actionInFlight.current = true;
    setProcessingBizId(businessId);
    try {
      const preflight = await localAdminApi.getBusinessById(businessId, {
        view: 'full',
      });
      if (!currentAdmin()) return;
      if (!pendingAdminListing(preflight, businessId)) {
        appAlert(
          'Review changed',
          'The server no longer confirms an open review for this listing. Refresh the queue.',
        );
        await refetchBiz();
        return;
      }
      const result = await verifyMutation.mutateAsync({
        id: businessId,
        status,
        rejectionReason: reason,
      });
      if (!currentAdmin()) return;
      const validAck = confirmedAdminListingReview(result, businessId, status);
      const after = await localAdminApi.getBusinessById(businessId, {
        view: 'full',
      });
      if (!currentAdmin()) return;
      const valid =
        validAck && confirmedAdminListingReview(after, businessId, status);
      await refetchBiz();
      if (!currentAdmin()) return;
      if (!valid) {
        appAlert(
          'Review outcome unavailable',
          'Refresh and inspect the listing before attempting any other action.',
        );
        return;
      }
      setRejectDialogVisible(false);
      setRejectBusinessId(null);
      setRejectReason('');
      appAlert(
        status === 'VERIFIED' ? 'Review approved' : 'Review rejected',
        'Server verification status was updated. Publication and booking eligibility are separate checks.',
      );
    } catch (err: any) {
      if (currentAdmin()) {
        await refetchBiz();
        appAlert(
          'Review outcome uncertain',
          err.message || 'Refresh before taking another action.',
        );
      }
    } finally {
      actionInFlight.current = false;
      if (currentAdmin()) setProcessingBizId(null);
    }
  };
  const handleVerify = (
    businessId: string,
    status: 'VERIFIED' | 'REJECTED',
  ) => {
    if (!currentAdmin() || !businessId || actionInFlight.current) return;
    const selected = businesses.find(b => b.id === businessId);
    if (!selected) {
      appAlert(
        'Review listing',
        'Refresh the review queue before taking action.',
      );
      return;
    }
    if (status === 'REJECTED') {
      setRejectBusinessId(businessId);
      setRejectMediaId(null);
      setRejectReason('');
      setRejectDialogVisible(true);
      return;
    }
    showConfirmDialog({
      title: 'Approve this listing review?',
      message: `Confirm you have inspected the evidence for ${selected.businessName}. Approval does not prove publication or booking eligibility.`,
      confirmLabel: 'Approve review',
      cancelLabel: 'Cancel',
      onConfirm: () => submitReview(businessId, status),
    });
  };
  const handleConfirmReject = async () => {
    if (rejectMediaId && rejectReason.trim()) {
      await submitMediaReview(rejectMediaId, 'REJECTED', rejectReason.trim());
      return;
    }
    if (!rejectBusinessId || !rejectReason.trim()) {
      appAlert(
        'Reason required',
        'Enter the real reason for this review decision.',
      );
      return;
    }
    await submitReview(rejectBusinessId, 'REJECTED', rejectReason.trim());
  };

  // Media requires an exact current queue item, then explicit moderation.
  const readCurrentMedia = async (mediaId: string) => {
    if (selectedInspectBusinessId) {
      const res = await localAdminApi.getBusinessSection<BusinessMedia>(
        selectedInspectBusinessId,
        'media',
        { page: 1, limit: 50 },
      );
      return res?.success === true && Array.isArray(res.data)
        ? res.data.find(
            row =>
              row.id === mediaId &&
              row.businessId === selectedInspectBusinessId,
          )
        : undefined;
    }
    const res = await localAdminApi.getMediaQueue({
      page: mediaPage,
      limit: 20,
    });
    return res?.success === true && Array.isArray(res.data)
      ? res.data.find(row => row.id === mediaId)
      : undefined;
  };
  const submitMediaReview = async (
    mediaId: string,
    status: 'APPROVED' | 'REJECTED',
    reason?: string,
  ) => {
    if (!currentAdmin() || actionInFlight.current) return;
    actionInFlight.current = true;
    setProcessingMediaId(mediaId);
    try {
      const target = await readCurrentMedia(mediaId);
      if (!currentAdmin()) return;
      if (
        !target ||
        String(target.moderationStatus).toUpperCase() !== 'PENDING'
      ) {
        appAlert(
          'Review changed',
          'This photo is not confirmed as pending on the current page. Refresh and inspect again.',
        );
        await refetchMedia();
        return;
      }
      const result = await reviewMediaMutation.mutateAsync({
        id: mediaId,
        status,
        reason,
        expectedStatus: 'PENDING',
      });
      if (!currentAdmin()) return;
      const after = await readCurrentMedia(mediaId);
      if (!currentAdmin()) return;
      const valid =
        result?.success === true &&
        (confirmedAdminMediaReview(result.data, mediaId, status) ||
          confirmedAdminMediaReview(after, mediaId, status));
      await refetchMedia();
      if (!currentAdmin()) return;
      if (!valid) {
        appAlert(
          'Review outcome unavailable',
          'Refresh and inspect this photo before another action.',
        );
        return;
      }
      setRejectDialogVisible(false);
      setRejectMediaId(null);
      setRejectReason('');
      appAlert(
        'Media review saved',
        'The server confirmed the moderation decision.',
      );
    } catch (err: any) {
      if (currentAdmin()) {
        await refetchMedia();
        appAlert(
          'Review outcome unavailable',
          err.message || 'Refresh before retrying.',
        );
      }
    } finally {
      actionInFlight.current = false;
      if (currentAdmin()) setProcessingMediaId(null);
    }
  };
  const handleReviewMedia = (
    mediaId: string,
    status: 'APPROVED' | 'REJECTED',
  ) => {
    if (!currentAdmin() || !mediaId || actionInFlight.current) return;
    if (status === 'REJECTED') {
      setRejectMediaId(mediaId);
      setRejectBusinessId(null);
      setRejectReason('');
      setRejectDialogVisible(true);
      return;
    }
    showConfirmDialog({
      title: 'Approve selected media?',
      message:
        'Confirm you have inspected this specific photo for marketplace policy.',
      cancelLabel: 'Cancel',
      confirmLabel: 'Approve photo',
      onConfirm: () => submitMediaReview(mediaId, status),
    });
  };

  // Vendor Suspension Handler
  const handleSuspendVendor = useCallback(
    (vendor: VendorProfile) => {
      showConfirmDialog({
        title: 'Suspend Merchant Account',
        message: `Are you sure you want to suspend "${vendor.name}" (${vendor.email})? The server determines the effect on listings and reservations.`,
        cancelLabel: 'Cancel',
        confirmLabel: 'Suspend Account',
        destructive: true,
        onConfirm: async () => {
          if (!currentAdmin() || actionInFlight.current) return;
          actionInFlight.current = true;
          try {
            setProcessingVendorId(vendor.id);
            const result = await suspendVendorMutation.mutateAsync(vendor.id);
            if (!currentAdmin()) return;
            if (result?.success !== true) {
              appAlert(
                'Outcome unavailable',
                'Refresh the merchant queue before retrying.',
              );
              refetchVendors();
              return;
            }
            refetchVendors();
            appAlert('Account Suspended', `${vendor.name} has been suspended.`);
          } catch (err: any) {
            appAlert('Error', err.message || 'Vendor suspension failed.');
          } finally {
            actionInFlight.current = false;
            if (currentAdmin()) setProcessingVendorId(null);
          }
        },
      });
    },
    [suspendVendorMutation, refetchVendors],
  );

  const isRefreshing =
    activeTab === 'VERIFY'
      ? isRefetchingBiz
      : activeTab === 'MEDIA'
        ? isRefetchingMedia
        : isRefetchingVendors;

  const handleRefreshAll = () => {
    refetchOverview();
    if (activeTab === 'VERIFY') refetchBiz();
    if (activeTab === 'MEDIA') refetchMedia();
    if (activeTab === 'VENDORS') refetchVendors();
  };

  return (
    <GlobalBackground>
      <View
        style={[
          styles.container,
          {
            paddingTop:
              Math.max(insets.top, 32) + (Platform.OS === 'web' ? 16 : 6),
          },
        ]}
      >
        {/* Top Header */}
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={[
              styles.iconBtn,
              {
                backgroundColor: 'rgba(255, 255, 255, 0.12)',
                borderColor: 'rgba(255, 255, 255, 0.2)',
              },
            ]}
          >
            <AppIcon name="arrow-left" size={18} color="#FFFFFF" />
          </TouchableOpacity>

          <View style={{ flex: 1, marginLeft: 12 }}>
            <Typography
              variant="h2"
              weight="bold"
              style={{ color: '#FFFFFF', letterSpacing: -0.3 }}
            >
              Admin Operations
            </Typography>
            <Typography
              variant="caption"
              style={{ color: 'rgba(255, 255, 255, 0.75)' }}
            >
              Trust, verification & marketplace compliance
            </Typography>
          </View>

          <TouchableOpacity
            onPress={handleRefreshAll}
            style={[
              styles.iconBtn,
              {
                backgroundColor: 'rgba(255, 255, 255, 0.12)',
                borderColor: 'rgba(255, 255, 255, 0.2)',
              },
            ]}
          >
            <AppIcon name="refresh-cw" size={16} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        {/* Executive KPI Telemetry Strip */}
        <AdminKpiBar
          pendingCount={metrics.pendingBiz}
          mediaCount={metrics.mediaCount}
          verifiedCount={metrics.verifiedBiz}
          vendorCount={metrics.totalVendors}
          activeTab={activeTab}
          bizFilter={bizFilter}
          onSelectPending={() => {
            setActiveTab('VERIFY');
            setBizFilter('PENDING');
          }}
          onSelectMedia={() => setActiveTab('MEDIA')}
          onSelectVerified={() => {
            setActiveTab('VERIFY');
            setBizFilter('VERIFIED');
          }}
          onSelectVendors={() => {
            setActiveTab('VENDORS');
            setVendorFilter('ALL');
          }}
        />

        {/* Segmented Tab Controller */}
        <AdminTabBar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          bizCount={metrics.totalBusinesses}
          mediaCount={metrics.mediaCount}
          vendorCount={metrics.totalVendors}
        />

        {/* Search & Sub-Filter Toolbar */}
        {activeTab !== 'MEDIA' && (
          <View style={styles.filterToolbar}>
            <Input
              placeholder={
                activeTab === 'VERIFY'
                  ? 'Search business, city, category, or owner...'
                  : 'Search merchant name, email, or phone...'
              }
              value={searchQuery}
              onChangeText={setSearchQuery}
            />

            {activeTab === 'VERIFY' ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.subFilterRow}
              >
                {(
                  [
                    { key: 'ALL', label: `All (${businesses.length})` },
                    {
                      key: 'PENDING',
                      label: `Pending (${metrics.pendingBiz})`,
                    },
                    {
                      key: 'VERIFIED',
                      label: `Verified (${metrics.verifiedBiz})`,
                    },
                    {
                      key: 'REJECTED',
                      label: `Rejected (${metrics.rejectedBiz})`,
                    },
                  ] as const
                ).map(pill => {
                  const active = bizFilter === pill.key;
                  return (
                    <TouchableOpacity
                      key={pill.key}
                      onPress={() => setBizFilter(pill.key)}
                      style={[
                        styles.subFilterChip,
                        {
                          backgroundColor: active
                            ? `${theme.colors.primary}18`
                            : theme.colors.surface,
                          borderColor: active
                            ? theme.colors.primary
                            : theme.colors.borderLight,
                        },
                      ]}
                    >
                      <Typography
                        variant="caption"
                        weight={active ? 'bold' : 'medium'}
                        style={{
                          color: active
                            ? theme.colors.primary
                            : theme.colors.textSecondary,
                          fontSize: 11,
                        }}
                      >
                        {pill.label}
                      </Typography>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.subFilterRow}
              >
                {(
                  [
                    { key: 'ALL', label: `All (${vendors.length})` },
                    {
                      key: 'ACTIVE',
                      label: `Active (${metrics.activeVendors})`,
                    },
                    {
                      key: 'SUSPENDED',
                      label: `Suspended (${metrics.suspendedVendors})`,
                    },
                  ] as const
                ).map(pill => {
                  const active = vendorFilter === pill.key;
                  return (
                    <TouchableOpacity
                      key={pill.key}
                      onPress={() => setVendorFilter(pill.key)}
                      style={[
                        styles.subFilterChip,
                        {
                          backgroundColor: active
                            ? `${theme.colors.primary}18`
                            : theme.colors.surface,
                          borderColor: active
                            ? theme.colors.primary
                            : theme.colors.borderLight,
                        },
                      ]}
                    >
                      <Typography
                        variant="caption"
                        weight={active ? 'bold' : 'medium'}
                        style={{
                          color: active
                            ? theme.colors.primary
                            : theme.colors.textSecondary,
                          fontSize: 11,
                        }}
                      >
                        {pill.label}
                      </Typography>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
          </View>
        )}

        {/* Main Scroll Feed */}
        <ScrollView
          style={styles.content}
          contentContainerStyle={[
            styles.scrollBody,
            { paddingBottom: insets.bottom + 40 },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefreshAll}
            />
          }
        >
          {/* TAB 1: BUSINESSES */}
          {activeTab === 'VERIFY' && (
            <View style={{ gap: 10 }}>
              {filteredBusinesses.map(b => (
                <BusinessAuditCard
                  key={b.id}
                  business={b}
                  vendor={vendorMap[b.vendorId]}
                  isBusy={processingBizId === b.id}
                  onInspect={bizId => setSelectedInspectBusinessId(bizId)}
                  onQuickVerify={bizId => handleVerify(bizId, 'VERIFIED')}
                />
              ))}
              {hasMoreBiz ? (
                <Button
                  title={
                    isFetchingBiz ? 'Loading more...' : 'Load More Businesses'
                  }
                  variant="outline"
                  disabled={isFetchingBiz}
                  onPress={() => setBizPage(p => p + 1)}
                />
              ) : null}
            </View>
          )}

          {/* TAB 2: MEDIA MODERATION QUEUE */}
          {activeTab === 'MEDIA' && (
            <View style={{ gap: 10 }}>
              <MediaQueueView
                mediaQueue={mediaQueue}
                processingMediaId={processingMediaId}
                onReviewMedia={handleReviewMedia}
                onInspectBusiness={bizId => setSelectedInspectBusinessId(bizId)}
              />
              {hasMoreMedia ? (
                <Button
                  title={
                    isFetchingMedia ? 'Loading more...' : 'Load More Media'
                  }
                  variant="outline"
                  disabled={isFetchingMedia}
                  onPress={() => setMediaPage(p => p + 1)}
                />
              ) : null}
            </View>
          )}

          {/* TAB 3: REGISTERED MERCHANTS */}
          {activeTab === 'VENDORS' && (
            <View style={{ gap: 10 }}>
              <VendorsListView
                vendors={filteredVendors}
                businesses={businesses}
                processingVendorId={processingVendorId}
                onInspectVendor={vendor => setSelectedInspectVendor(vendor)}
                onSuspendVendor={handleSuspendVendor}
                onReinstateVendor={handleReinstateVendor}
              />
              {hasMoreVendors ? (
                <Button
                  title={
                    isFetchingVendors ? 'Loading more...' : 'Load More Vendors'
                  }
                  variant="outline"
                  disabled={isFetchingVendors}
                  onPress={() => setVendorPage(p => p + 1)}
                />
              ) : null}
            </View>
          )}

          {/* TAB 4: PENDING SERVICES APPROVAL */}
          {activeTab === 'SERVICES' && (
            <AdminServicesQueueView
              onInspectBusiness={bizId => setSelectedInspectBusinessId(bizId)}
            />
          )}

          {/* TAB 5: PAYOUT KYC & BATCHES */}
          {activeTab === 'PAYOUTS' && <AdminPayoutsView />}

          {/* TAB 6: SUPPORT TICKETS */}
          {activeTab === 'SUPPORT' && <AdminSupportView />}
        </ScrollView>

        {/* Full Business Dossier Inspection Modal */}
        <BusinessInspectModal
          businessId={selectedInspectBusinessId}
          visible={!!selectedInspectBusinessId}
          onClose={() => setSelectedInspectBusinessId(null)}
          onVerify={handleVerify}
          onReviewMedia={handleReviewMedia}
          vendors={vendors}
          isVerifying={verifyMutation.isPending}
          processingMediaId={processingMediaId}
        />

        {/* Vendor Account Dossier Modal */}
        <VendorInspectModal
          vendor={selectedInspectVendor}
          visible={!!selectedInspectVendor}
          onClose={() => setSelectedInspectVendor(null)}
          businesses={businesses}
          onInspectBusiness={bizId => setSelectedInspectBusinessId(bizId)}
          onSuspendVendor={handleSuspendVendor}
          onReinstateVendor={handleReinstateVendor}
        />

        {/* Rejection Preset Dialog */}
        <AdminRejectDialog
          visible={rejectDialogVisible}
          onClose={() => setRejectDialogVisible(false)}
          reason={rejectReason}
          onReasonChange={setRejectReason}
          onConfirm={handleConfirmReject}
          isLoading={verifyMutation.isPending || reviewMediaMutation.isPending}
          media={Boolean(rejectMediaId)}
        />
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
    marginBottom: 12,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterToolbar: {
    paddingHorizontal: 16,
    marginBottom: 10,
    gap: 8,
  },
  subFilterRow: {
    gap: 6,
    paddingVertical: 2,
  },
  subFilterChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  content: {
    flex: 1,
  },
  scrollBody: {
    paddingHorizontal: 16,
    paddingTop: 4,
  },
});
