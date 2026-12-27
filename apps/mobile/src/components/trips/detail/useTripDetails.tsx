import { recentExpensePanelState } from '../../../utils/reportMoney';
import { getPassportTrip } from './passportModel';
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
import { format, differenceInCalendarDays } from 'date-fns';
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

  useFocusEffect(
    useCallback(() => {
      refetchTrip();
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
    if (!trip) {
      showToast.info('Loading', 'Trip data is still loading...');
      return;
    }

    haptics.medium();

    const cs = trip.baseCurrency === 'INR' ? '₹' : '';

    let textReport = `*✈️ ${trip.title} - Trip Report*\n`;
    textReport += `📅 _${format(new Date(trip.startDate), 'MMM d, yyyy')} - ${format(new Date(trip.endDate), 'MMM d, yyyy')}_\n\n`;
    textReport += `💰 *TOTAL SPENT:* ${cs}${trip.totalSpentBase.toLocaleString()}\n`;
    if (trip.totalBudget) {
      textReport += `🎯 *BUDGET:* ${cs}${trip.totalBudget.toLocaleString()}\n`;
    }

    textReport += `\n──────────────\n*📍 STOPS BREAKDOWN*\n──────────────\n`;
    if (trip.stops?.length > 0) {
      trip.stops.forEach((stop: any) => {
        textReport += `• ${stop.emoji || '📍'} *${stop.name}*\n  └ ${stop.totalSpentLocal.toLocaleString()} ${stop.currency} (${cs}${stop.totalSpentBase.toLocaleString()}) • _${stop.expenseCount} expenses_\n`;
      });
    } else {
      textReport += `_No stops added._\n`;
    }

    textReport += `\n──────────────\n*👥 BALANCES*\n──────────────\n`;
    trip.members.forEach((member: any) => {
      const net = member.totalPaidBase - member.totalOwesBase;
      const status =
        net > 0
          ? `🟢 *Gets back* ${cs}${net.toLocaleString()}`
          : net < 0
            ? `🔴 *Owes* ${cs}${Math.abs(net).toLocaleString()}`
            : `✅ *Settled*`;
      textReport += `👤 *${member.displayName}*\n  └ ${status}\n  └ _(Paid: ${cs}${member.totalPaidBase.toLocaleString()} | Share: ${cs}${member.totalOwesBase.toLocaleString()})_\n\n`;
    });

    textReport += `✨ _Generated with *Wakeru* App_ 🚀`;

    // HTML for PDF
    const stopsHtml =
      trip.stops
        ?.map(
          (stop: any) => `
            <div class="list-item">
                <div class="item-left">
                    <span class="item-emoji">${stop.emoji || '📍'}</span>
                    <div>
                        <div class="item-title">${stop.name}</div>
                        <div class="item-subtitle">${stop.expenseCount} expenses</div>
                    </div>
                </div>
                <div class="item-right">
                    <div class="item-amount">${stop.totalSpentLocal.toLocaleString()} ${stop.currency}</div>
                    <div class="item-subtitle">${cs}${stop.totalSpentBase.toLocaleString()}</div>
                </div>
            </div>
        `,
        )
        .join('') ||
      '<div class="list-item"><div class="item-title" style="color: #64748b; font-weight: 400">No stops yet</div></div>';

    const membersHtml = trip.members
      .map((member: any) => {
        const net = member.totalPaidBase - member.totalOwesBase;
        let badgeClass = 'settled';
        let badgeText = 'Settled';
        if (net > 0) {
          badgeClass = 'gets-back';
          badgeText = `Gets back ${cs}${net.toLocaleString()}`;
        } else if (net < 0) {
          badgeClass = 'owes';
          badgeText = `Owes ${cs}${Math.abs(net).toLocaleString()}`;
        }

        return `
            <div class="list-item">
                <div class="item-left">
                    <img src="${member.avatarUrl || `https://ui-avatars.com/api/?name=${member.displayName}&background=f1f5f9`}" class="avatar" />
                    <div>
                        <div class="item-title">${member.displayName}</div>
                        <div class="item-subtitle">Paid: ${cs}${member.totalPaidBase.toLocaleString()} &bull; Share: ${cs}${member.totalOwesBase.toLocaleString()}</div>
                    </div>
                </div>
                <div class="item-right">
                    <span class="badge ${badgeClass}">${badgeText}</span>
                </div>
            </div>
            `;
      })
      .join('');

    const html = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, minimum-scale=1.0, user-scalable=no" />
          <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
          <style>
            body { font-family: 'Inter', sans-serif; background-color: #f8fafc; color: #0f172a; padding: 30px; margin: 0; }
            .container { max-width: 800px; margin: 0 auto; }
            .header { text-align: center; margin-bottom: 30px; background: linear-gradient(135deg, ${theme.colors.primary}, ${theme.colors.secondary}); color: white; padding: 40px 30px; border-radius: 20px; box-shadow: 0 10px 15px -3px rgba(234, 88, 12, 0.3); }
            .title { font-size: 32px; font-weight: 800; margin: 0 0 10px 0; letter-spacing: -0.02em; }
            .date { font-size: 16px; opacity: 0.9; font-weight: 500; }
            .card { background: white; border-radius: 16px; padding: 24px; margin-bottom: 24px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -1px rgba(0, 0, 0, 0.03); border: 1px solid #f1f5f9; }
            .section-title { font-size: 20px; font-weight: 700; color: #0f172a; margin-top: 0; margin-bottom: 20px; border-bottom: 2px solid #f1f5f9; padding-bottom: 12px; }
            .summary-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 24px; }
            .stat-box { background: #f8fafc; padding: 20px; border-radius: 12px; text-align: center; border: 1px solid #e2e8f0; }
            .stat-label { font-size: 12px; color: #64748b; text-transform: uppercase; font-weight: 700; letter-spacing: 0.05em; margin-bottom: 8px; }
            .stat-value { font-size: 28px; font-weight: 800; color: #0f172a; letter-spacing: -0.02em; }
            .stat-value.budget { color: ${theme.colors.secondary}; }
            .list-item { display: flex; justify-content: space-between; align-items: center; padding: 16px 0; border-bottom: 1px solid #f1f5f9; }
            .list-item:last-child { border-bottom: none; padding-bottom: 0; }
            .item-left { display: flex; align-items: center; gap: 16px; }
            .item-emoji { font-size: 28px; background: #f1f5f9; width: 48px; height: 48px; display: flex; align-items: center; justify-content: center; border-radius: 12px; }
            .avatar { width: 48px; height: 48px; border-radius: 24px; object-fit: cover; border: 2px solid #fff; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
            .item-title { font-weight: 700; color: #1e293b; font-size: 16px; margin-bottom: 4px; }
            .item-subtitle { font-size: 14px; color: #64748b; font-weight: 500; }
            .item-right { text-align: right; }
            .item-amount { font-weight: 800; color: #0f172a; font-size: 18px; margin-bottom: 4px; }
            .badge { display: inline-block; padding: 6px 12px; border-radius: 9999px; font-size: 13px; font-weight: 700; }
            .badge.gets-back { background: #dcfce7; color: #166534; }
            .badge.owes { background: #fee2e2; color: #991b1b; }
            .badge.settled { background: #f1f5f9; color: #475569; }
            .footer { text-align: center; margin-top: 40px; font-size: 14px; color: #94a3b8; font-weight: 500; display: flex; align-items: center; justify-content: center; gap: 8px; }
            .footer span { color: ${theme.colors.secondary}; font-weight: 700; }
          </style>
        </head>
        <body>
          <div class="container">
              <div class="header">
                  <h1 class="title">${trip.title}</h1>
                  <div class="date">${format(new Date(trip.startDate), 'MMM d, yyyy')} &bull; ${format(new Date(trip.endDate), 'MMM d, yyyy')}</div>
              </div>

              <div class="summary-grid">
                  <div class="stat-box">
                      <div class="stat-label">Total Spent</div>
                      <div class="stat-value">${cs}${trip.totalSpentBase.toLocaleString()}</div>
                  </div>
                  <div class="stat-box">
                      <div class="stat-label">Trip Budget</div>
                      <div class="stat-value budget">${trip.totalBudget ? `${cs}${trip.totalBudget.toLocaleString()}` : 'Not set'}</div>
                  </div>
              </div>

              <div class="card">
                  <h2 class="section-title">📍 Stops Breakdown</h2>
                  ${stopsHtml}
              </div>

              <div class="card">
                  <h2 class="section-title">👥 Member Balances</h2>
                  ${membersHtml}
              </div>

              <div class="footer">
                  Generated with <span>Wakeru</span> 🚀
              </div>
          </div>
        </body>
        </html>
        `;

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
                const { uri } = await Print.printToFileAsync({ html });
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
    passportTrip: getPassportTrip(
      id,
      trip as any,
      user as any,
      Boolean(tripError || tripPlaceholder),
    ),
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
