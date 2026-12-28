import { recentExpensePanelState } from '../../../utils/reportMoney';
import GlobalLoader from '../../common/GlobalLoader';
import AppIcon from '../../common/AppIcon';
import React, {
  useState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import {
  View,
  Text,
  Share,
  Platform,
  useWindowDimensions,
  Pressable,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import * as Print from 'expo-print';
import { captureRef } from 'react-native-view-shot';
import { differenceInCalendarDays } from 'date-fns';
import { loadTripCompletionReport } from '../../../services/report/tripReport.service';
import { SITE_URL } from '../../../config/branding';
import {
  useTrip,
  useArchiveTrip,
  useUnarchiveTrip,
  useGenerateInvite,
  useSearchUsers,
  useAddTripMember,
  useSettlement,
  useInfiniteTripExpenses,
  useArrivalConcierge,
} from '../../../hooks';
import {
  usePendingJoinRequests,
  useApproveJoinRequest,
  useRejectJoinRequest,
} from '../../../hooks/useJoinRequests';
import { useAuthStore } from '../../../stores/auth.store';
import { useSocket } from '../../../hooks/useSocket';
import { useTheme } from '../../../providers/ThemeProvider';
import {
  appAlert,
  showActionSheetDialog,
  showConfirmDialog,
} from '../../../utils/dialog';
import { showToast } from '../../../utils/toast';
import { isUserTripAdmin } from '../../../utils/tripPermissions';
import { haptics } from '../../../utils/haptics';
import { TABS } from './TripControls';
import { useStyles } from './tripStyles';

export function useTripDetails() {
  const theme = useTheme();

  const styles = useStyles();

  const insets = useSafeAreaInsets();

  const { width } = useWindowDimensions();

  const isSmallScreen = width < 380;

  const isWebDesktop = Platform.OS === 'web' && width > 768;

  const isWideDesktop = Platform.OS === 'web' && width >= 1024;

  const showRightSummary = isWideDesktop && width >= 1360;

  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();

  const { subscribeToTrip, unsubscribeFromTrip } = useSocket();

  const [activeTab, setActiveTab] = useState(0);

  useEffect(() => {
    if (tab !== undefined) {
      const tabNum = parseInt(tab, 10);
      if (!isNaN(tabNum) && tabNum >= 0 && tabNum < TABS.length) {
        setActiveTab(tabNum);
      } else {
        const idx = TABS.findIndex(t => t.toLowerCase() === tab.toLowerCase());
        if (idx !== -1) {
          setActiveTab(idx);
        }
      }
    }
  }, [tab]);

  const [activeSubView, setActiveSubView] = useState<
    | 'overview'
    | 'summary'
    | 'insights'
    | 'analytics'
    | 'story'
    | 'rankings'
    | 'map'
  >('overview');

  const [refreshing, setRefreshing] = useState(false);

  const {
    data: trip,
    isLoading,
    isError: tripError,
    isPlaceholderData: tripPlaceholder,
    refetch: refetchTrip,
  } = useTrip(id);

  const roomUser = useAuthStore(state => state.user);
  const roomMember = trip?.members?.find(
    (member: { isActive?: boolean; userId: string; joinedAt?: string }) =>
      member.isActive === true &&
      [roomUser?._id, roomUser?.firebaseUid, (roomUser as any)?.id].includes(
        member.userId,
      ),
  );
  const roomId =
    !tripError && !tripPlaceholder && roomMember ? trip?._id : undefined;
  const roomProof = useRef(trip);
  roomProof.current = trip;
  useEffect(() => {
    if (!roomId || !roomProof.current) return;
    subscribeToTrip(roomId, roomProof.current, id);
    return () => unsubscribeFromTrip(roomId);
  }, [
    id,
    roomId,
    roomMember?.joinedAt,
    roomUser?._id,
    subscribeToTrip,
    unsubscribeFromTrip,
  ]);

  const {
    data: settlementData,
    isError: settlementError,
    isFetching: settlementFetching,
    isPlaceholderData: settlementPlaceholder,
    fetchStatus: settlementFetchStatus,
  } = useSettlement(id as string);
  const settlementBalancesAvailable =
    !settlementError &&
    !settlementFetching &&
    !settlementPlaceholder &&
    settlementFetchStatus !== 'paused' &&
    settlementData?.settlement?.localPreview !== true &&
    Array.isArray(settlementData?.settlement?.transactions);

  const { user } = useAuthStore();

  const isTripAdmin = useMemo(() => isUserTripAdmin(trip, user), [trip, user]);

  const concierge = useArrivalConcierge({
    tripId: (id as string) || '',
    stops: trip?.stops || [],
    enabled: Boolean(id && trip),
  });

  const reportFocused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      reportFocused.current = true;
      refetchTrip();
      return () => {
        reportFocused.current = false;
      };
    }, [refetchTrip]),
  );

  const { mutate: archiveTrip } = useArchiveTrip();

  const { mutate: unarchiveTrip } = useUnarchiveTrip();

  const { mutate: generateInvite } = useGenerateInvite();

  const { mutate: addTripMember, isPending: isAddingMember } =
    useAddTripMember();

  const { data: pendingRequests } = usePendingJoinRequests(
    id as string,
    isTripAdmin,
  );

  const { mutate: approveRequest, isPending: isApproving } =
    useApproveJoinRequest(id as string);

  const { mutate: rejectRequest, isPending: isRejecting } =
    useRejectJoinRequest(id as string);

  const [searchQuery, setSearchQuery] = useState('');

  const { data: searchResults = [], isFetching: isSearching } =
    useSearchUsers(searchQuery);

  const inviteCardRef = useRef<View>(null);

  const [isSharing, setIsSharing] = useState(false);

  const [showInviteFriendModal, setShowInviteFriendModal] = useState(false);

  const [showCompletionSheet, setShowCompletionSheet] = useState(false);

  const [showMoreActionsModal, setShowMoreActionsModal] = useState(false);

  const [showPublishBlueprintSheet, setShowPublishBlueprintSheet] =
    useState(false);

  // Fetch recent expenses for the overview tab
  const recentExpenseQuery = useInfiniteTripExpenses(id as string, {
    limit: 5,
  });
  const expensesInfiniteData = recentExpenseQuery.data;
  const recentExpensesState = recentExpensePanelState(recentExpenseQuery);
  const retryRecentExpenses = recentExpenseQuery.refetch;

  const recentExpenses = useMemo(() => {
    return expensesInfiniteData?.pages?.[0]?.expenses?.slice(0, 4) || [];
  }, [expensesInfiniteData]);

  // Build completion data when trip exists
  const completionData = trip
    ? {
        tripTitle: trip.title,
        totalSpent: trip.totalSpentBase || 0,
        currency: trip.baseCurrency || 'INR',
        memberCount: trip.members?.filter((m: any) => m.isActive).length || 0,
        durationDays:
          trip.startDate && trip.endDate
            ? Math.max(
                1,
                differenceInCalendarDays(
                  new Date(trip.endDate),
                  new Date(trip.startDate),
                ) + 1,
              )
            : 1,
        stopCount: trip.stops?.length || 0,
        inviteCode: trip.inviteCode,
      }
    : null;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refetchTrip()]);
    setRefreshing(false);
  }, [refetchTrip]);

  const handleArchive = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (
        window.confirm(
          'Are you sure you want to complete and archive this trip?',
        )
      ) {
        archiveTrip(id, {
          onSuccess: () => {
            haptics.success?.() ?? haptics.medium();
            setShowCompletionSheet(true);
          },
        });
      }
    } else {
      showConfirmDialog({
        title: 'Complete Trip',
        message: 'Mark this trip as done and archive it?',
        cancelLabel: 'Cancel',
        confirmLabel: 'Complete Trip',
        onConfirm: () =>
          archiveTrip(id, {
            onSuccess: () => {
              haptics.success?.() ?? haptics.medium();
              setShowCompletionSheet(true);
            },
          }),
      });
    }
  };

  const handleUnarchive = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm('Restore trip to active list?')) {
        unarchiveTrip(id, {
          onSuccess: () => router.replace('/(app)/(tabs)/home'),
        });
      }
    } else {
      showConfirmDialog({
        title: 'Unarchive Trip',
        message: 'Restore to active list?',
        cancelLabel: 'Cancel',
        confirmLabel: 'Unarchive',
        onConfirm: () =>
          unarchiveTrip(id, {
            onSuccess: () => router.replace('/(app)/(tabs)/home'),
          }),
      });
    }
  };

  const handleInvite = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm('Generate an invite code valid for 7 days?')) {
        generateInvite({ tripId: id, expiresInDays: 7 });
      }
    } else {
      showActionSheetDialog({
        title: 'Generate Invite Link',
        message: 'How many days should it be valid?',
        cancelLabel: 'Cancel',
        options: [
          {
            label: '3 days',
            onPress: () => generateInvite({ tripId: id, expiresInDays: 3 }),
          },
          {
            label: '7 days',
            onPress: () => generateInvite({ tripId: id, expiresInDays: 7 }),
          },
          {
            label: '14 days',
            onPress: () => generateInvite({ tripId: id, expiresInDays: 14 }),
          },
        ],
      });
    }
  };

  const handleShareInvite = async () => {
    haptics.medium();
    if (trip?.inviteCode) {
      try {
        const webUrl =
          Platform.OS === 'web' && typeof window !== 'undefined'
            ? `${window.location.origin}/join/${trip.inviteCode}`
            : `${SITE_URL}/join/${trip.inviteCode}`;
        const message = `Join my trip "${trip.title}" on Wakeru!\nCode: ${trip.inviteCode}\nJoin: ${webUrl}\nApp: wakeru://join/${trip.inviteCode}`;

        if (Platform.OS === 'web') {
          if (typeof navigator !== 'undefined' && navigator.share)
            await navigator.share({ title: 'Trip Invite', text: message });
          else {
            await Clipboard.setStringAsync(message);
            appAlert('Copied!', 'Invite details copied.');
          }
          return;
        }

        setIsSharing(true);
        await Clipboard.setStringAsync(message);
        await new Promise(resolve => setTimeout(resolve, 100));

        const uri = await captureRef(inviteCardRef, {
          format: 'png',
          quality: 1,
        });
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(uri, {
            dialogTitle: `Join ${trip.title}`,
            UTI: 'public.image',
            mimeType: 'image/png',
          });
        } else {
          await Share.share({ message });
        }
      } catch (err) {
        showToast.error('Share Failed', 'Failed to share invite card.');
      } finally {
        setIsSharing(false);
      }
    } else {
      handleInvite();
    }
  };

  const handleGenerateReport = async () => {
    if (!trip || tripError || tripPlaceholder || !roomMember || !trip._id) {
      showToast.warning(
        'Report Unavailable',
        'Verify your current trip membership first.',
      );
      return;
    }
    const tripId = trip._id;
    haptics.medium();
    let report: Awaited<ReturnType<typeof loadTripCompletionReport>>;
    try {
      report = await loadTripCompletionReport(
        tripId,
        () => reportFocused.current && roomProof.current?._id === tripId,
      );
    } catch {
      showToast.error(
        'Report Unavailable',
        'Verify your current membership and refresh the online trip.',
      );
      return;
    }
    const { text: textReport, html, current } = report;
    if (!current()) return;

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (
        window.confirm(
          'Would you like to print/save this report as a PDF?\n(Click Cancel to copy the text report to your clipboard instead)',
        )
      ) {
        try {
          const printWindow = window.open('', '_blank');
          if (printWindow) {
            printWindow.document.write(html);
            printWindow.document.close();
            printWindow.focus();
            // Slight delay to ensure fonts/styles load before printing
            setTimeout(() => {
              if (!current()) {
                printWindow.close();
                return;
              }
              printWindow.print();
              printWindow.close();
            }, 250);
          } else {
            showToast.warning(
              'Popup Blocked',
              'Please allow popups to view and print the report.',
            );
          }
        } catch (error) {
          showToast.error('Export Failed', 'Could not generate PDF report.');
        }
      } else {
        try {
          if (!current()) return;
          await Clipboard.setStringAsync(textReport);
          showToast.success(
            'Copied to Clipboard',
            'Text report copied to clipboard!',
          );
        } catch (error) {
          showToast.error('Copy Failed', 'Could not copy text report.');
        }
      }
    } else {
      showActionSheetDialog({
        title: 'Share Report',
        message: 'How would you like to share this trip report?',
        cancelLabel: 'Cancel',
        options: [
          {
            label: 'Share Text',
            onPress: async () => {
              try {
                if (!current()) return;
                await Share.share({
                  message: textReport,
                  title: `${trip.title} Trip Report`,
                });
              } catch (error) {
                showToast.error('Share Failed', 'Could not share text report.');
              }
            },
          },
          {
            label: 'Share PDF Document',
            onPress: async () => {
              try {
                if (!current()) return;
                const { uri } = await Print.printToFileAsync({ html });
                if (!current()) return;
                await Sharing.shareAsync(uri, {
                  UTI: '.pdf',
                  mimeType: 'application/pdf',
                });
              } catch (error) {
                showToast.error('PDF Failed', 'Could not generate PDF report.');
              }
            },
          },
        ],
      });
    }
  };

  if (!trip && isLoading)
    return {
      fallback: (
        <View
          style={[
            styles.container,
            { justifyContent: 'center', alignItems: 'center' },
          ]}
        >
          <GlobalLoader
            variant="inline"
            size="large"
            color={theme.colors.primary}
          />
        </View>
      ),
    } as const;

  if (!trip)
    return {
      fallback: (
        <View
          style={[
            styles.container,
            { justifyContent: 'center', alignItems: 'center', padding: 24 },
          ]}
        >
          <AppIcon name="alert-circle" size={48} color={theme.colors.warning} />
          <Text
            style={{
              color: theme.colors.textPrimary,
              fontSize: 18,
              fontWeight: '700',
              marginTop: 16,
            }}
          >
            Trip Not Found
          </Text>
          <Text
            style={{
              color: theme.colors.textSecondary,
              fontSize: 14,
              textAlign: 'center',
              marginTop: 8,
            }}
          >
            This trip may have been removed or is unavailable offline.
          </Text>
          <Pressable
            onPress={() => router.back()}
            style={{
              marginTop: 24,
              paddingVertical: 10,
              paddingHorizontal: 20,
              backgroundColor: theme.colors.primary,
              borderRadius: 12,
            }}
          >
            <Text style={{ color: '#FFF', fontWeight: '600' }}>Go Back</Text>
          </Pressable>
        </View>
      ),
    } as const;

  const members = trip.members || [];

  const activeMembers = members.filter((m: any) => m.isActive);

  const memberNames = activeMembers.map(
    (m: any) => m.displayName || 'Traveler',
  );

  const memberUrls = activeMembers.map((m: any) => m.avatarUrl || '');

  const budget = trip.totalBudget || 0;

  const spent = trip.totalSpentBase || 0;

  const progressPercent =
    budget > 0 ? Math.min((spent / budget) * 100, 100) : 0;

  const isOverBudget = progressPercent >= 100;

  const s = new Date(trip.startDate);

  const e = new Date(trip.endDate);

  const dur = differenceInCalendarDays(e, s);

  const cs = trip.baseCurrency === 'INR' ? '₹' : '';
  return {
    theme,
    dur,
    cs,
    styles,
    concierge,
    id,
    setActiveTab,
    setShowInviteFriendModal,
    setActiveSubView,
    setShowPublishBlueprintSheet,
    setShowMoreActionsModal,
    activeSubView,
    trip,
    budget,
    isOverBudget,
    spent,
    progressPercent,
    recentExpenses,
    recentExpensesState,
    retryRecentExpenses,
    members,
    settlementData:
      settlementData?.settlement?.localPreview === true
        ? undefined
        : settlementData,
    settlementBalancesAvailable,
    isTripAdmin,
    pendingRequests,
    approveRequest,
    isApproving,
    rejectRequest,
    isRejecting,
    handleShareInvite,
    handleInvite,
    searchQuery,
    setSearchQuery,
    isSearching,
    searchResults,
    isAddingMember,
    addTripMember,
    activeMembers,
    memberUrls,
    memberNames,
    s,
    e,
    activeTab,
    inviteCardRef,
    user,
    showInviteFriendModal,
    isWideDesktop,
    insets,
    refreshing,
    onRefresh,
    showRightSummary,
    isWebDesktop,
    showCompletionSheet,
    completionData,
    setShowCompletionSheet,
    handleGenerateReport,
    showPublishBlueprintSheet,
    showMoreActionsModal,
    handleUnarchive,
    handleArchive,
  };
}

export type TripDetails = Extract<
  ReturnType<typeof useTripDetails>,
  { theme: unknown }
>;
