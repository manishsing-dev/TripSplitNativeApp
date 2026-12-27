import { LocalSettlementPreview } from '../../../components/trips/LocalSettlementPreview';
// app/(app)/settlements.tsx
import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Platform,
  useWindowDimensions,
  Pressable,
  TextInput,
  RefreshControl,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { format } from 'date-fns';
import Animated, { FadeInDown, Layout } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';

import GlobalLoader from '../../../components/common/GlobalLoader';
import AppIcon from '../../../components/common/AppIcon';
import { GlobalBackground } from '../../../components/ui/GlobalBackground';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { CenterDialog } from '../../../components/ui/CenterDialog';
import { Card } from '../../../components/ui/Card';
import { Avatar } from '../../../components/ui/Avatar';
import { EmptyState } from '../../../components/ui/EmptyState';
import { useTheme } from '../../../providers/ThemeProvider';
import { useAuthStore } from '../../../stores/auth.store';
import { useSocket } from '../../../hooks/useSocket';
import {
  useSettlement,
  useCalculateSettlement,
  usePaymentLink,
  useConfirmTransaction,
  useDisputePayment,
  useSettleSingle,
  useRejectPayment,
  useRevertPayment,
  useRemindPayer,
  useTrip,
  useInfiniteTripExpenses,
  useTripSummary,
  useSettlementHistory,
  useSettleAll,
} from '../../../hooks';
import { formatCurrency } from '../../../utils/formatters';
import { haptics } from '../../../utils/haptics';
import { openUPIApp } from '../../../utils/upi';
import { settlementsApi } from '../../../services/api/settlements.api';
import { showToast } from '../../../utils/toast';
import {
  isOutstandingSettlement,
  canRevertSettlement,
  reviewedRevertTransaction,
  reviewedPayerTransaction,
  isVerifiedSettlementSnapshot,
  type SettlementPayerReview,
  matchesSettlementParticipant,
  settlementIdentity,
} from '../../../utils/settlementState';
import { getSessionEpoch, onSyncAccountChange } from '../../../db/sessionEpoch';
import {
  isCurrentPaymentHandoff,
  readLiveSettlementPaymentLink,
  reviewPaymentLinkTransaction,
} from '../../../services/liveSettlementPaymentLink';
import { exactMinorV1 } from '../../../utils/money/exactExpenseV1';
import type { Theme } from '../../../theme';

const CATEGORY_ICONS: Record<string, string> = {
  food: 'utensils',
  stay: 'hotel',
  transport: 'car',
  activity: 'compass',
  shopping: 'shopping-bag',
  health: 'heart-pulse',
  other: 'file-text',
};

export default function SettlementScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  const { user } = useAuthStore();
  const { subscribeToTrip, unsubscribeFromTrip } = useSocket();

  const isDesktop = width >= 860;
  const styles = useMemo(
    () => createStyles(theme, isDesktop),
    [theme, isDesktop],
  );

  // Queries
  const {
    data: trip,
    isError: tripError,
    isPlaceholderData: tripPlaceholder,
  } = useTrip(tripId);
  const roomMember = trip?.members?.find(
    (member: { isActive?: boolean; userId: string; joinedAt?: string }) =>
      member.isActive === true &&
      [user?._id, user?.firebaseUid, (user as any)?.id].includes(member.userId),
  );
  const roomId =
    !tripError && !tripPlaceholder && roomMember ? trip?._id : undefined;
  const roomProof = React.useRef(trip);
  roomProof.current = trip;
  React.useEffect(() => {
    if (!roomId || !roomProof.current) return;
    subscribeToTrip(roomId, roomProof.current, tripId);
    return () => unsubscribeFromTrip(roomId);
  }, [
    tripId,
    roomId,
    roomMember?.joinedAt,
    user?._id,
    subscribeToTrip,
    unsubscribeFromTrip,
  ]);
  const {
    data: summaryData,
    isError: summaryError,
    refetch: refetchSummary,
  } = useTripSummary(tripId);
  const {
    data: settlementData,
    isLoading,
    isError: settlementError,
    isFetching: settlementFetching,
    isPlaceholderData: settlementPlaceholder,
    fetchStatus: settlementFetchStatus,
    refetch: refetchSettlement,
  } = useSettlement(tripId);
  const actionTripId = settlementData?.canonicalTripId || tripId;
  const {
    data: expensesData,
    refetch: refetchExpenses,
    hasNextPage,
    fetchNextPage,
  } = useInfiniteTripExpenses(tripId, { isSettled: 'false' });

  const { mutate: calculateSettlement, isPending: isCalculating } =
    useCalculateSettlement();
  const { mutate: getPaymentLink } = usePaymentLink();
  const { mutate: confirmTransaction } = useConfirmTransaction();
  const { mutate: disputePayment } = useDisputePayment();
  const { mutate: settleAll, isPending: isSettlingAll } = useSettleAll();
  const { mutate: settleSingle } = useSettleSingle();
  const { mutate: rejectPayment } = useRejectPayment();
  const { mutate: revertPayment } = useRevertPayment();
  const { mutate: remindPayer } = useRemindPayer();

  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [expandedTxn, setExpandedTxn] = useState<string | null>(null);
  const [activeTxnId, setActiveTxnId] = useState<string | null>(null);
  const [activeAction, setActiveAction] = useState<string | null>(null);

  // Rejection modal
  const [rejectModalVisible, setRejectModalVisible] = useState(false);
  const [rejecting, setRejecting] = useState<{
    transactionId: string;
    claimId: string;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [paymentClaim, setPaymentClaim] = useState<{
    id: string;
    recipient: string;
    balance: number;
    currency: string;
    exponent: number;
    from: string;
    to: string;
    review: SettlementPayerReview;
    epoch: number;
    receiptLocked: boolean;
  } | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const paymentClaimRef = React.useRef(paymentClaim);
  paymentClaimRef.current = paymentClaim;
  const payerReviewRequest = React.useRef(0);
  const closePaymentClaim = () => {
    if (activeAction === 'mark_paid') return;
    paymentClaimRef.current = null;
    setPaymentClaim(null);
  };

  // Premium Notice / Confirmation Modal
  const [noticeModal, setNoticeModal] = useState<{
    visible: boolean;
    type: 'warning' | 'upi' | 'confirm' | 'dispute';
    title: string;
    message: string;
    subMessage?: string;
    primaryActionText: string;
    secondaryActionText?: string;
    onPrimary: () => void;
    onSecondary?: () => void;
  } | null>(null);

  const paymentLinkRequest = React.useRef(0);
  const currentPaymentTrip = React.useRef(actionTripId);
  currentPaymentTrip.current = actionTripId;
  React.useEffect(() => {
    const unsubscribe = onSyncAccountChange(() => {
      paymentLinkRequest.current++;
      setActiveTxnId(null);
      setNoticeModal(previous => (previous?.type === 'upi' ? null : previous));
      setActiveAction(previous => (previous === 'pay' ? null : previous));
    });
    return () => {
      paymentLinkRequest.current++;
      unsubscribe();
    };
  }, []);

  const {
    data: historyData,
    isLoading: isLoadingHistory,
    isError: historyError,
    refetch: retryHistory,
  } = useSettlementHistory(actionTripId, {
    enabled:
      showHistory &&
      !!settlementData?.canonicalTripId &&
      settlementData?.settlement?.localPreview !== true,
  });
  const settlementHistory = useMemo(() => {
    if (Array.isArray(historyData)) return historyData;
    if (Array.isArray((historyData as any)?.data))
      return (historyData as any).data;
    if (Array.isArray((historyData as any)?.history))
      return (historyData as any).history;
    return [];
  }, [historyData]);

  const [isRefreshing, setIsRefreshing] = useState(false);

  React.useEffect(() => {
    if (hasNextPage) {
      fetchNextPage();
    }
  }, [hasNextPage, fetchNextPage]);

  const refreshData = useCallback(async () => {
    setIsRefreshing(true);
    haptics.selection();
    try {
      await Promise.all([
        refetchSettlement(),
        refetchSummary(),
        refetchExpenses(),
      ]);
    } finally {
      setIsRefreshing(false);
    }
  }, [refetchSettlement, refetchSummary, refetchExpenses]);

  const settlement = settlementData?.settlement;
  const transactions = settlement?.transactions || [];
  const allExpenses = useMemo(
    () => (expensesData?.pages || []).flatMap((page: any) => page.expenses),
    [expensesData],
  );
  const summaryMembers =
    summaryError || summaryData?.offlineSnapshot
      ? []
      : summaryData?.members || [];
  const baseCurrency = settlement?.baseCurrency || trip?.baseCurrency || 'INR';

  // Identity resolution
  const currentUids = useMemo(
    () =>
      new Set(
        [user?.firebaseUid, user?._id, (user as any)?.uid, (user as any)?.id]
          .filter(Boolean)
          .map(id => String(id).trim()),
      ),
    [user],
  );

  const getParticipantId = (p: unknown): string => settlementIdentity(p) || '';

  const isToMe = useCallback(
    (t: any) => matchesSettlementParticipant(t.to, currentUids),
    [currentUids],
  );
  const isFromMe = useCallback(
    (t: any) => matchesSettlementParticipant(t.from, currentUids),
    [currentUids],
  );

  const youPay = useMemo(
    () =>
      transactions.filter(
        (t: any) => isOutstandingSettlement(t) && isFromMe(t),
      ),
    [transactions, isFromMe],
  );
  const youReceive = useMemo(
    () =>
      transactions.filter((t: any) => isOutstandingSettlement(t) && isToMe(t)),
    [transactions, isToMe],
  );
  const others = useMemo(
    () =>
      transactions.filter(
        (t: any) => isOutstandingSettlement(t) && !isFromMe(t) && !isToMe(t),
      ),
    [transactions, isFromMe, isToMe],
  );

  const totalYouPay = useMemo(
    () => youPay.reduce((s: number, t: any) => s + t.amountBase, 0),
    [youPay],
  );
  const totalYouReceive = useMemo(
    () => youReceive.reduce((s: number, t: any) => s + t.amountBase, 0),
    [youReceive],
  );
  const netBalance = totalYouReceive - totalYouPay;
  const hasPersonalOutstanding = youPay.length > 0 || youReceive.length > 0;
  const completedTransfers = transactions.filter(
    (t: any) => t.status === 'confirmed',
  );

  const isTripAdmin = useMemo(() => {
    if (!trip || !currentUids.size) return false;
    const currentMember = trip.members?.find((m: any) =>
      matchesSettlementParticipant(m.userId, currentUids),
    );
    return (
      currentMember?.role === 'admin' ||
      matchesSettlementParticipant(trip.createdBy, currentUids)
    );
  }, [trip, currentUids]);

  // Breakdown mapping
  const breakdownsByTxnKey = useMemo(() => {
    const map = new Map<
      string,
      Array<{
        title: string;
        category: string;
        amount: number;
        date: string;
        stopName: string;
      }>
    >();
    if (!allExpenses.length || !transactions.length) return map;

    for (const txn of transactions) {
      const list = allExpenses
        .filter((exp: any) => {
          const toId = getParticipantId(txn.to);
          const fromId = getParticipantId(txn.from);
          const isPayer = getParticipantId(exp.paidBy) === toId;
          const isDebtor = exp.splits?.some(
            (s: any) => getParticipantId(s.userId) === fromId && !s.isPaid,
          );
          return isPayer && isDebtor;
        })
        .map((exp: any) => {
          const fromId = getParticipantId(txn.from);
          const split = exp.splits?.find(
            (s: any) => getParticipantId(s.userId) === fromId,
          );
          const stop = trip?.stops?.find((s: any) => s._id === exp.stopId);
          return {
            title: exp.title,
            category: exp.category,
            amount: split?.amountBase || 0,
            date: exp.date,
            stopName: stop?.name || '',
          };
        });
      map.set(`${txn.from}:${txn.to}`, list);
    }
    return map;
  }, [allExpenses, transactions, trip?.stops]);

  const getBreakdown = useCallback(
    (txn: any) => {
      return breakdownsByTxnKey.get(`${txn.from}:${txn.to}`) || [];
    },
    [breakdownsByTxnKey],
  );

  // Actions
  const handleCalculate = () => {
    haptics.selection();
    calculateSettlement(tripId, {
      onSuccess: () => refreshData(),
      onError: (err: any) => {
        showToast.error(
          'Settlement Notice',
          err?.message || 'Could not recalculate settlement',
        );
        refreshData();
      },
    });
  };

  const handlePay = (txnId: string) => {
    const txn = transactions.find((t: any) => t._id === txnId);
    const epoch = getSessionEpoch();
    const review = reviewPaymentLinkTransaction(txn);
    if (isCurrentPaymentHandoff(epoch) && txn && isFromMe(txn) && !review) {
      showToast.info(
        'UPI unavailable',
        'Only reviewed pending or rejected INR payments have a UPI link.',
      );
      return;
    }
    if (
      !isCurrentPaymentHandoff(epoch) ||
      !txn ||
      !isFromMe(txn) ||
      !review ||
      settlementError ||
      settlementFetching ||
      settlementPlaceholder ||
      settlementData?.canonicalTripId !== actionTripId ||
      !isVerifiedSettlementSnapshot(settlement, actionTripId)
    )
      return;
    const request = ++paymentLinkRequest.current;
    const current = () =>
      isCurrentPaymentHandoff(epoch) &&
      request === paymentLinkRequest.current &&
      currentPaymentTrip.current === actionTripId;
    setActiveTxnId(txnId);
    setActiveAction('pay');
    haptics.selection();
    getPaymentLink(
      { tripId: actionTripId, transactionId: txnId, review },
      {
        onSettled: () => {
          if (!current()) return;
          setActiveTxnId(null);
          setActiveAction(null);
        },
        onSuccess: (data: any) => {
          if (!current() || !data?.upiDeepLink) return;
          let consumed = false;
          setNoticeModal({
            visible: true,
            type: 'upi',
            title: 'Open UPI App',
            message:
              'Open your UPI app. This does not record or confirm a payment. Return here to report it only after paying.',
            primaryActionText: 'Pay via UPI',
            secondaryActionText: 'Cancel',
            onPrimary: () => {
              if (!current() || consumed) return;
              consumed = true;
              setNoticeModal(null);
              // Re-authorize the same link immediately before handoff. If the
              // account, membership or reviewed payment changed, never open it.
              void readLiveSettlementPaymentLink(
                actionTripId,
                txnId,
                review,
                epoch,
                data.upiDeepLink,
              )
                .then(async fresh => {
                  if (!current()) return;
                  const opened = await openUPIApp(fresh.upiDeepLink);
                  if (current() && !opened)
                    showToast.info(
                      'UPI unavailable',
                      'Pay outside Wakeru, then return to report it.',
                    );
                })
                .catch(() => {
                  if (current())
                    showToast.info(
                      'Review payment again',
                      'The payment link could not be reverified.',
                    );
                });
            },
            onSecondary: () => {
              consumed = true;
              if (current()) setNoticeModal(null);
            },
          });
        },
        onError: () => {
          if (!current()) return;
          setNoticeModal({
            visible: true,
            type: 'warning',
            title: 'UPI unavailable',
            message:
              'The payment link could not be opened. Pay outside Wakeru, then return and report the payment only after you have paid.',
            primaryActionText: 'Understood',
            onPrimary: () => {
              if (current()) setNoticeModal(null);
            },
          });
        },
      },
    );
  };

  const handleMarkPaid = async (txnId: string) => {
    const targetTxn = transactions.find(
      (t: any) => String(t._id) === String(txnId),
    );
    const target = reviewedPayerTransaction(targetTxn);
    if (
      !target ||
      !isFromMe(targetTxn) ||
      settlementError ||
      settlementFetching ||
      settlementPlaceholder ||
      settlementData?.canonicalTripId !== actionTripId ||
      !isVerifiedSettlementSnapshot(settlement, actionTripId)
    ) {
      showToast.info(
        'Refresh required',
        'Review the current outstanding payment and version before reporting it.',
      );
      return;
    }
    const epoch = getSessionEpoch();
    const request = ++payerReviewRequest.current;
    try {
      const prior = await settlementsApi.readSinglePaymentReview(
        actionTripId,
        target.id,
        target.review,
      );
      if (epoch !== getSessionEpoch() || request !== payerReviewRequest.current)
        return;
      setPaymentAmount(
        prior?.partialAmount == null ? '' : String(prior.partialAmount),
      );
      setPaymentClaim({
        id: target.id,
        recipient: targetTxn.toName || 'Recipient',
        balance: target.balance,
        currency: target.currency,
        exponent: target.exponent,
        from: target.from,
        to: target.to,
        review: target.review,
        epoch,
        receiptLocked: !!prior,
      });
    } catch {
      if (epoch === getSessionEpoch())
        showToast.info(
          'Review required',
          'Cannot recover the exact previous payment review. Refresh before reporting another payment.',
        );
    }
  };

  const submitPaymentClaim = async () => {
    const claim = paymentClaim;
    if (
      !claim ||
      activeAction === 'mark_paid' ||
      claim.epoch !== getSessionEpoch()
    )
      return;
    const enteredAmount = paymentAmount.trim();
    const partialAmount = enteredAmount ? Number(enteredAmount) : undefined;
    if (
      partialAmount !== undefined &&
      (!/^\d+(?:\.\d+)?$/.test(enteredAmount) ||
        exactMinorV1(partialAmount, claim.exponent) === null ||
        partialAmount <= 0 ||
        partialAmount > claim.balance)
    ) {
      showToast.info(
        'Invalid payment amount',
        `Enter a positive ${claim.currency} amount up to the reviewed balance, with at most ${claim.exponent} decimals.`,
      );
      return;
    }
    setActiveTxnId(claim.id);
    setActiveAction('mark_paid');
    haptics.selection();
    // First dispatch must review fresh authoritative state. A known uncertain
    // receipt, however, must replay its exact prior version/body rather than
    // silently becoming an action on a newer balance.
    if (!claim.receiptLocked) {
      try {
        const refreshed = await refetchSettlement();
        if (
          claim.epoch !== getSessionEpoch() ||
          paymentClaimRef.current !== claim
        ) {
          setActiveTxnId(null);
          setActiveAction(null);
          return;
        }
        const latest = reviewedPayerTransaction(
          refreshed.data?.settlement?.transactions?.find(
            (t: any) => t._id === claim.id,
          ),
        );
        if (
          refreshed.isError ||
          refreshed.data?.canonicalTripId !== actionTripId ||
          !isVerifiedSettlementSnapshot(
            refreshed.data?.settlement,
            actionTripId,
          ) ||
          !latest ||
          latest.review.version !== claim.review.version ||
          latest.review.claimId !== claim.review.claimId ||
          latest.from !== claim.from ||
          latest.to !== claim.to ||
          latest.balance !== claim.balance ||
          latest.currency !== claim.currency ||
          !currentUids.has(latest.from)
        ) {
          setPaymentClaim(null);
          setActiveTxnId(null);
          setActiveAction(null);
          showToast.info(
            'Payment changed',
            'Review the current transfer again before reporting a payment.',
          );
          return;
        }
      } catch {
        setActiveTxnId(null);
        setActiveAction(null);
        if (claim.epoch === getSessionEpoch())
          showToast.info(
            'Refresh required',
            'The current transfer could not be verified.',
          );
        return;
      }
    }
    if (claim.epoch !== getSessionEpoch()) return;
    setPaymentClaim({ ...claim, receiptLocked: true });
    settleSingle(
      {
        tripId: actionTripId,
        transactionId: claim.id,
        review: claim.review,
        partialAmount,
      },
      {
        onSettled: () => {
          if (claim.epoch !== getSessionEpoch()) return;
          setActiveTxnId(null);
          setActiveAction(null);
        },
        onSuccess: () => {
          if (claim.epoch !== getSessionEpoch()) return;
          setPaymentClaim(null);
          refreshData();
        },
      },
    );
  };

  const handleConfirm = (txnId: string, claimId?: string) => {
    if (!claimId) {
      showToast.info(
        'Refresh required',
        'Review the current payment claim before continuing.',
      );
      void refreshData();
      return;
    }
    setActiveTxnId(txnId);
    setActiveAction('confirm');
    haptics.selection();
    confirmTransaction(
      { tripId: actionTripId, transactionId: txnId, claimId },
      {
        onSettled: () => {
          setActiveTxnId(null);
          setActiveAction(null);
        },
        onSuccess: () => {
          refreshData();
        },
      },
    );
  };

  const promptReject = (txnId: string, claimId?: string) => {
    if (!claimId) {
      showToast.info(
        'Refresh required',
        'Review the current payment claim before continuing.',
      );
      void refreshData();
      return;
    }
    setRejecting({ transactionId: txnId, claimId });
    setRejectReason('');
    setRejectModalVisible(true);
  };

  const handleExecuteReject = () => {
    if (!rejecting) return;
    const reason =
      rejectReason.trim() || 'Payment not verified in bank account';
    setRejectModalVisible(false);
    haptics.warning();

    rejectPayment(
      { tripId: actionTripId, ...rejecting, reason },
      {
        onSuccess: () => {
          refreshData();
        },
      },
    );
  };

  const handleRevertPayment = (txnId: string, currentStatus?: string) => {
    if (!canRevertSettlement(currentStatus)) {
      return;
    }
    haptics.warning();
    const isDisp = currentStatus === 'disputed';
    const title = isDisp ? 'Clear Dispute & Revert?' : 'Undo Payment Claim?';
    const message = isDisp
      ? 'This will reset this disputed transfer back to pending status for a fresh payment or calculation.'
      : 'This withdraws your unconfirmed payment claim and resets the transfer back to pending.';

    const expected = reviewedRevertTransaction(
      transactions.find((t: any) => t._id === txnId),
    );
    if (!expected) {
      showToast.info(
        'Refresh required',
        'Review the current payment claim and version.',
      );
      return;
    }
    const epoch = getSessionEpoch();
    const execute = async () => {
      const result = await refetchSettlement();
      if (epoch !== getSessionEpoch()) return;
      const latest = result.data?.settlement?.transactions?.find(
        (t: any) => t._id === txnId,
      );
      const review = reviewedRevertTransaction(latest);
      if (
        result.isError ||
        result.data?.canonicalTripId !== actionTripId ||
        !review ||
        latest.status !== currentStatus ||
        review.claimId !== expected.claimId ||
        review.version !== expected.version
      ) {
        showToast.info(
          'Refresh required',
          'This payment has changed. Review the current transfer.',
        );
        return;
      }
      revertPayment(
        { tripId: actionTripId, transactionId: txnId, ...review },
        {
          onSuccess: () => {
            refreshData();
          },
        },
      );
    };

    setNoticeModal({
      visible: true,
      type: 'dispute',
      title,
      message,
      primaryActionText: 'Revert',
      secondaryActionText: 'Cancel',
      onPrimary: () => {
        setNoticeModal(null);
        execute();
      },
      onSecondary: () => setNoticeModal(null),
    });
  };

  const handleRemind = (txnId: string) => {
    setActiveTxnId(txnId);
    setActiveAction('remind');
    haptics.selection();
    remindPayer(
      { tripId: actionTripId, transactionId: txnId },
      {
        onSettled: () => {
          setActiveTxnId(null);
          setActiveAction(null);
        },
        onError: (error: any) => {
          showToast.fromError(
            error,
            'Please wait before sending another ping.',
          );
        },
      },
    );
  };

  const handleSettleAll = () => {
    haptics.success();
    const msg =
      'Mark all your outstanding payments as sent? Recipients will be notified to confirm.';

    const execute = () => {
      settleAll(
        { tripId: actionTripId },
        {
          onSuccess: () => {
            refreshData();
          },
        },
      );
    };

    setNoticeModal({
      visible: true,
      type: 'confirm',
      title: 'Settle All Balances',
      message: msg,
      primaryActionText: 'Settle All',
      secondaryActionText: 'Cancel',
      onPrimary: () => {
        setNoticeModal(null);
        execute();
      },
      onSecondary: () => setNoticeModal(null),
    });
  };

  const handleDispute = (txnId: string) => {
    haptics.warning();
    setNoticeModal({
      visible: true,
      type: 'dispute',
      title: 'Dispute Settlement',
      message: 'Flag this calculation for manual review by the group admin?',
      primaryActionText: 'Flag Dispute',
      secondaryActionText: 'Cancel',
      onPrimary: () => {
        setNoticeModal(null);
        disputePayment(
          { tripId: actionTripId, transactionId: txnId },
          {
            onSuccess: () => refreshData(),
          },
        );
      },
      onSecondary: () => setNoticeModal(null),
    });
  };

  const handleExport = async () => {
    haptics.selection();
    try {
      const res = await settlementsApi.exportSettlement(actionTripId, 'csv');
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        if (res.data?.url) {
          window.open(res.data.url, '_blank');
        } else if (res.data) {
          const blob = new Blob([res.data], { type: 'text/csv' });
          const url = window.URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `trip_${tripId}_settlements.csv`;
          a.click();
          window.URL.revokeObjectURL(url);
        }
        showToast.success('Export Ready 📄', 'Settlement CSV downloaded.');
      } else {
        showToast.success(
          'Export Ready 📄',
          'Your settlement CSV report has been generated.',
        );
      }
    } catch (err: any) {
      showToast.fromError(err, 'Could not generate settlement export');
    }
  };

  if (isLoading || settlementFetching || isCalculating) {
    return (
      <GlobalBackground>
        <View style={styles.loadingContainer}>
          <GlobalLoader
            variant="inline"
            size="large"
            color={theme.colors.primary}
          />
          <Text
            accessibilityRole="alert"
            style={[styles.loadingText, { color: theme.colors.textSecondary }]}
          >
            Computing debt-minimization settlement paths…
          </Text>
        </View>
      </GlobalBackground>
    );
  }

  if (
    settlementError ||
    settlementPlaceholder ||
    settlementFetchStatus === 'paused' ||
    !settlementData ||
    !settlementData.settlement
  ) {
    const notCalculated =
      !settlementError &&
      !settlementPlaceholder &&
      settlementFetchStatus !== 'paused' &&
      settlementData?.canonicalTripId === actionTripId &&
      settlementData?.settlement === null;
    return (
      <View style={{ padding: 24, alignItems: 'center', gap: 12 }}>
        <Text
          accessibilityRole="alert"
          style={{ color: theme.colors.textPrimary }}
        >
          {notCalculated
            ? 'Settlement balances have not been calculated.'
            : 'Settlement balances are unavailable. They are not confirmed as zero.'}
        </Text>
        <Pressable
          accessibilityRole="button"
          disabled={settlementFetching || isCalculating}
          hitSlop={12}
          onPress={() => {
            if (notCalculated)
              calculateSettlement(tripId, {
                onError: () =>
                  showToast.error(
                    'Settlement unavailable',
                    'Please try again.',
                  ),
              });
            else void refetchSettlement();
          }}
        >
          <Text style={{ color: theme.colors.accent }}>
            {settlementFetching || isCalculating
              ? 'Loading…'
              : notCalculated
                ? 'Calculate settlements'
                : 'Retry'}
          </Text>
        </Pressable>
      </View>
    );
  }

  if (settlementData.settlement.localPreview === true) {
    return (
      <LocalSettlementPreview
        transactions={settlementData.settlement.transactions}
        currency={settlementData.settlement.baseCurrency}
        refreshing={settlementFetching}
        onRefresh={() => refetchSettlement()}
      />
    );
  }

  const memberCount = trip?.members?.filter((m: any) => m.isActive).length || 0;
  const maxTransfers = Math.max(0, memberCount - 1);
  const hasUninitiatedOutgoing = youPay.some(
    (t: any) => t.status === 'pending' || t.status === 'rejected',
  );

  return (
    <View style={styles.root}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <GlobalBackground />
      </View>

      {/* Sticky Header Bar */}
      <View
        style={[
          styles.headerBar,
          { paddingTop: Platform.OS === 'web' ? 20 : insets.top + 10 },
        ]}
      >
        <View style={styles.headerInner}>
          <View style={styles.headerLeft}>
            <Pressable
              onPress={() => router.back()}
              style={({ pressed }) => [
                styles.iconBtn,
                { backgroundColor: theme.colors.surface },
                pressed && { opacity: 0.7 },
              ]}
              hitSlop={8}
            >
              <AppIcon
                name="arrow-left"
                size={18}
                color={theme.colors.textPrimary}
              />
            </Pressable>

            <View>
              <Text
                style={[
                  styles.headerTitle,
                  { color: theme.colors.textPrimary },
                ]}
              >
                Trip Settlements
              </Text>
              <Text
                style={[styles.headerSub, { color: theme.colors.textTertiary }]}
              >
                {trip?.title || 'Trip'} · Optimal transfer matrix
              </Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            <Pressable
              onPress={() => setShowHistory(true)}
              style={({ pressed }) => [
                styles.iconBtn,
                { backgroundColor: theme.colors.surface },
                pressed && { opacity: 0.7 },
              ]}
              hitSlop={8}
            >
              <AppIcon
                name="clock"
                size={15}
                color={theme.colors.textSecondary}
              />
            </Pressable>

            <Pressable
              onPress={handleExport}
              style={({ pressed }) => [
                styles.iconBtn,
                { backgroundColor: theme.colors.surface },
                pressed && { opacity: 0.7 },
              ]}
              hitSlop={8}
            >
              <AppIcon
                name="download"
                size={15}
                color={theme.colors.textSecondary}
              />
            </Pressable>

            <Pressable
              onPress={refreshData}
              disabled={isRefreshing || isCalculating}
              style={({ pressed }) => [
                styles.iconBtn,
                { backgroundColor: theme.colors.surface },
                pressed && { opacity: 0.7 },
              ]}
              hitSlop={8}
            >
              <AppIcon
                name="refresh-cw"
                size={15}
                color={theme.colors.textSecondary}
              />
            </Pressable>
          </View>
        </View>
      </View>

      {/* Main Content Body */}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + 80 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={refreshData}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        }
      >
        <View style={styles.mainWrapper}>
          {/* ── 2-COLUMN DESKTOP SPLIT / STACK ON MOBILE ── */}
          <View
            style={[styles.bentoSplitRow, !isDesktop && styles.stackLayout]}
          >
            {/* ── LEFT COLUMN: BALANCE SUMMARY & GROUP STANDINGS ── */}
            <View style={[styles.bentoCol, isDesktop && { flex: 1.1 }]}>
              {/* Executive Net Balance Hero Card */}
              <Card
                variant="outlined"
                padding={18}
                style={styles.balanceHeroCard}
              >
                <View style={styles.balanceTopRow}>
                  <View>
                    <Text style={styles.balanceHeroLabel}>
                      PERSONAL STANDING
                    </Text>
                    <Text
                      style={[
                        styles.balanceHeroAmount,
                        {
                          color:
                            netBalance === 0
                              ? theme.colors.textPrimary
                              : netBalance > 0
                                ? theme.colors.positive
                                : theme.colors.negative,
                        },
                      ]}
                    >
                      {netBalance === 0 ? '' : netBalance > 0 ? '+' : '−'}
                      {formatCurrency(Math.abs(netBalance), baseCurrency)}
                    </Text>
                    <Text style={styles.balanceHeroSub}>
                      {netBalance === 0
                        ? hasPersonalOutstanding
                          ? 'Net zero; transfers still outstanding'
                          : 'All personal balances are cleared'
                        : netBalance > 0
                          ? 'Total amount to be received'
                          : 'Total amount you owe to the crew'}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.standingPill,
                      {
                        backgroundColor: theme.colors.surfaceElevated,
                        borderWidth: 1,
                        borderColor: theme.colors.border,
                      },
                    ]}
                  >
                    <AppIcon
                      name={
                        netBalance === 0
                          ? 'check-circle'
                          : netBalance > 0
                            ? 'arrow-up-right'
                            : 'arrow-down-left'
                      }
                      size={12}
                      color={
                        netBalance === 0
                          ? theme.colors.textSecondary
                          : netBalance > 0
                            ? theme.colors.positive
                            : theme.colors.negative
                      }
                    />
                    <Text
                      style={[
                        styles.standingPillText,
                        {
                          color:
                            netBalance === 0
                              ? theme.colors.textSecondary
                              : netBalance > 0
                                ? theme.colors.positive
                                : theme.colors.negative,
                        },
                      ]}
                    >
                      {netBalance === 0
                        ? hasPersonalOutstanding
                          ? 'Transfers open'
                          : 'Settled'
                        : netBalance > 0
                          ? 'To Receive'
                          : 'To Pay'}
                    </Text>
                  </View>
                </View>

                {/* Settle All Action */}
                {hasUninitiatedOutgoing && (
                  <Pressable
                    onPress={handleSettleAll}
                    disabled={isSettlingAll}
                    style={styles.settleAllBtn}
                  >
                    <AppIcon
                      name="send"
                      size={14}
                      color={theme.colors.accentOn}
                    />
                    <Text style={styles.settleAllBtnText}>
                      {isSettlingAll
                        ? 'Processing Transfers...'
                        : 'Mark All My Outgoing Payments as Sent'}
                    </Text>
                  </Pressable>
                )}
              </Card>

              {/* Group Balances Horizontal Strip */}
              {summaryMembers.length > 0 && (
                <View
                  style={[
                    styles.panelCard,
                    { backgroundColor: theme.colors.surface },
                  ]}
                >
                  <View style={styles.panelHeader}>
                    <View
                      style={[
                        styles.panelIconWrap,
                        {
                          backgroundColor: theme.colors.surfaceElevated,
                          borderWidth: 1,
                          borderColor: theme.colors.border,
                        },
                      ]}
                    >
                      <AppIcon
                        name="users"
                        size={16}
                        color={theme.colors.accent}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.panelTitle,
                          { color: theme.colors.textPrimary },
                        ]}
                      >
                        Group Standings
                      </Text>
                      <Text
                        style={[
                          styles.panelSub,
                          { color: theme.colors.textTertiary },
                        ]}
                      >
                        Crew balances before optimization
                      </Text>
                    </View>
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.groupScroll}
                  >
                    {summaryMembers.map((m: any) => {
                      const isPositive = m.netBalance >= 0;
                      return (
                        <View
                          key={m.userId}
                          style={[
                            styles.memberTile,
                            { backgroundColor: theme.colors.background },
                          ]}
                        >
                          <Avatar
                            fallback={
                              m.displayName
                                ? m.displayName.charAt(0).toUpperCase()
                                : '?'
                            }
                            size="md"
                          />
                          <Text
                            style={[
                              styles.memberName,
                              { color: theme.colors.textPrimary },
                            ]}
                            numberOfLines={1}
                          >
                            {m.displayName || 'Member'}
                          </Text>
                          <Text
                            style={[
                              styles.memberAmount,
                              { color: isPositive ? '#10B981' : '#EF4444' },
                            ]}
                          >
                            {isPositive ? '+' : ''}
                            {formatCurrency(
                              Math.abs(m.netBalance),
                              baseCurrency,
                            )}
                          </Text>
                        </View>
                      );
                    })}
                  </ScrollView>
                </View>
              )}

              {/* Algorithm Explanation Panel */}
              <View
                style={[
                  styles.panelCard,
                  { backgroundColor: theme.colors.surface },
                ]}
              >
                <Pressable
                  onPress={() => setShowHowItWorks(!showHowItWorks)}
                  style={styles.helpToggleRow}
                >
                  <View
                    style={[
                      styles.panelIconWrap,
                      { backgroundColor: '#FEF3C7' },
                    ]}
                  >
                    <AppIcon name="help-circle" size={16} color="#D97706" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.panelTitle,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      Debt Minimization Engine
                    </Text>
                    <Text
                      style={[
                        styles.panelSub,
                        { color: theme.colors.textTertiary },
                      ]}
                    >
                      How settlements are calculated
                    </Text>
                  </View>
                  <AppIcon
                    name={showHowItWorks ? 'chevron-up' : 'chevron-down'}
                    size={16}
                    color={theme.colors.textTertiary}
                  />
                </Pressable>

                {showHowItWorks && (
                  <View
                    style={[
                      styles.helpContent,
                      { backgroundColor: theme.colors.background },
                    ]}
                  >
                    <Text
                      style={[
                        styles.helpText,
                        { color: theme.colors.textSecondary },
                      ]}
                    >
                      Rather than having {memberCount} travelers exchange dozens
                      of micro-transactions, our algorithm computes the
                      mathematical minimum required transfers.
                    </Text>
                    <Text
                      style={[
                        styles.helpText,
                        { color: theme.colors.textSecondary, marginTop: 6 },
                      ]}
                    >
                      This trip is completely settled with at most{' '}
                      <Text
                        style={{
                          fontWeight: '800',
                          color: theme.colors.primary,
                        }}
                      >
                        {maxTransfers} direct transfer
                        {maxTransfers !== 1 ? 's' : ''}
                      </Text>
                      .
                    </Text>
                  </View>
                )}
              </View>
            </View>

            {/* ── RIGHT COLUMN: OPTIMIZED TRANSFER PATHS ── */}
            <View style={[styles.bentoCol, isDesktop && { flex: 1.4 }]}>
              {/* YOU NEED TO PAY */}
              {youPay.length > 0 && (
                <View style={styles.sectionBlock}>
                  <Text style={[styles.sectionHeading, { color: '#EF4444' }]}>
                    YOUR OUTGOING PAYMENTS ({youPay.length})
                  </Text>
                  {youPay.map((txn: any, idx: number) => (
                    <Animated.View
                      key={txn._id}
                      entering={FadeInDown.delay(idx * 30)
                        .springify()
                        .damping(18)}
                      layout={Layout.springify()}
                    >
                      <BentoPaymentCard
                        txn={txn}
                        type="pay"
                        breakdown={getBreakdown(txn)}
                        expanded={expandedTxn === txn._id}
                        onToggle={() =>
                          setExpandedTxn(
                            expandedTxn === txn._id ? null : txn._id,
                          )
                        }
                        onPay={() => handlePay(txn._id)}
                        onMarkPaid={() => handleMarkPaid(txn._id)}
                        onConfirm={() => {}}
                        onReject={() => {}}
                        onRemind={() => {}}
                        onRevert={
                          reviewedRevertTransaction(txn)
                            ? () => handleRevertPayment(txn._id, txn.status)
                            : undefined
                        }
                        onDispute={() => handleDispute(txn._id)}
                        baseCurrency={baseCurrency}
                        styles={styles}
                        activeTxnId={activeTxnId}
                        activeAction={activeAction}
                      />
                    </Animated.View>
                  ))}
                </View>
              )}

              {/* YOU WILL RECEIVE */}
              {youReceive.length > 0 && (
                <View style={styles.sectionBlock}>
                  <Text style={[styles.sectionHeading, { color: '#10B981' }]}>
                    INCOMING PAYMENTS TO CONFIRM ({youReceive.length})
                  </Text>
                  {youReceive.map((txn: any, idx: number) => (
                    <Animated.View
                      key={txn._id}
                      entering={FadeInDown.delay(idx * 30)
                        .springify()
                        .damping(18)}
                      layout={Layout.springify()}
                    >
                      <BentoPaymentCard
                        txn={txn}
                        type="receive"
                        breakdown={getBreakdown(txn)}
                        expanded={expandedTxn === txn._id}
                        onToggle={() =>
                          setExpandedTxn(
                            expandedTxn === txn._id ? null : txn._id,
                          )
                        }
                        onPay={() => {}}
                        onMarkPaid={() => {}}
                        onConfirm={() => handleConfirm(txn._id, txn.claimId)}
                        onReject={() => promptReject(txn._id, txn.claimId)}
                        onRemind={() => handleRemind(txn._id)}
                        onRevert={
                          reviewedRevertTransaction(txn)
                            ? () => handleRevertPayment(txn._id, txn.status)
                            : undefined
                        }
                        onDispute={() => handleDispute(txn._id)}
                        baseCurrency={baseCurrency}
                        styles={styles}
                        activeTxnId={activeTxnId}
                        activeAction={activeAction}
                      />
                    </Animated.View>
                  ))}
                </View>
              )}

              {/* OTHER GROUP TRANSFERS */}
              {others.length > 0 && (
                <View style={styles.sectionBlock}>
                  <Text
                    style={[
                      styles.sectionHeading,
                      { color: theme.colors.textTertiary },
                    ]}
                  >
                    OTHER CREW TRANSFERS ({others.length})
                  </Text>
                  <View
                    style={[
                      styles.othersPanel,
                      { backgroundColor: theme.colors.surface },
                    ]}
                  >
                    {others.map((txn: any) => (
                      <View key={txn._id} style={styles.otherRow}>
                        <View style={styles.otherFlowGroup}>
                          <Text
                            style={[
                              styles.otherParticipant,
                              { color: theme.colors.textPrimary },
                            ]}
                          >
                            {txn.fromName
                              ? txn.fromName.split(' ')[0]
                              : 'Member'}
                          </Text>
                          <AppIcon
                            name="arrow-right"
                            size={13}
                            color={theme.colors.textTertiary}
                          />
                          <Text
                            style={[
                              styles.otherParticipant,
                              { color: theme.colors.textPrimary },
                            ]}
                          >
                            {txn.toName ? txn.toName.split(' ')[0] : 'Member'}
                          </Text>
                        </View>

                        <View style={styles.otherRightGroup}>
                          <Text
                            style={[
                              styles.otherAmountText,
                              { color: theme.colors.textPrimary },
                            ]}
                          >
                            {formatCurrency(
                              txn.amountBase,
                              txn.baseCurrency || baseCurrency,
                            )}
                          </Text>
                          <View
                            style={[
                              styles.statusPill,
                              {
                                backgroundColor:
                                  txn.status === 'confirmed'
                                    ? 'rgba(16,185,129,0.12)'
                                    : txn.status === 'initiated'
                                      ? 'rgba(245,158,11,0.12)'
                                      : 'rgba(113,113,122,0.1)',
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.statusPillText,
                                {
                                  color:
                                    txn.status === 'confirmed'
                                      ? '#059669'
                                      : txn.status === 'initiated'
                                        ? '#D97706'
                                        : theme.colors.textSecondary,
                                },
                              ]}
                            >
                              {txn.status === 'initiated' ? 'Sent' : txn.status}
                            </Text>
                          </View>
                          {isTripAdmin && !!reviewedRevertTransaction(txn) && (
                            <Pressable
                              onPress={() =>
                                handleRevertPayment(txn._id, txn.status)
                              }
                              hitSlop={8}
                              style={({ pressed }) => [
                                {
                                  padding: 4,
                                  borderRadius: 6,
                                  backgroundColor: theme.colors.background,
                                  marginLeft: 6,
                                },
                                pressed && { opacity: 0.6 },
                              ]}
                            >
                              <AppIcon
                                name="rotate-ccw"
                                size={12}
                                color={theme.colors.textSecondary}
                              />
                            </Pressable>
                          )}
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {completedTransfers.length > 0 && (
                <View style={styles.sectionBlock}>
                  <Text
                    style={[
                      styles.sectionHeading,
                      { color: theme.colors.positive },
                    ]}
                  >
                    COMPLETED TRANSFERS ({completedTransfers.length})
                  </Text>
                  <View
                    style={[
                      styles.othersPanel,
                      { backgroundColor: theme.colors.surface },
                    ]}
                  >
                    {completedTransfers.map((txn: any) => (
                      <View key={txn._id} style={styles.otherRow}>
                        <View style={styles.otherFlowGroup}>
                          <Text
                            style={[
                              styles.otherParticipant,
                              { color: theme.colors.textPrimary },
                            ]}
                          >
                            {txn.fromName || 'Member'}
                          </Text>
                          <AppIcon
                            name="arrow-right"
                            size={13}
                            color={theme.colors.textTertiary}
                          />
                          <Text
                            style={[
                              styles.otherParticipant,
                              { color: theme.colors.textPrimary },
                            ]}
                          >
                            {txn.toName || 'Member'}
                          </Text>
                        </View>
                        <View style={styles.otherRightGroup}>
                          <Text
                            style={[
                              styles.otherAmountText,
                              { color: theme.colors.textPrimary },
                            ]}
                          >
                            {formatCurrency(
                              txn.amountBase,
                              txn.baseCurrency || baseCurrency,
                            )}
                          </Text>
                          <Text
                            style={[
                              styles.statusPillText,
                              { color: theme.colors.positive },
                            ]}
                          >
                            Confirmed
                          </Text>
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* EMPTY STATE */}
              {transactions.length === 0 && (
                <EmptyState
                  icon="🎉"
                  title="All Balances Settled"
                  description="No outstanding settlement transfers required for this expedition."
                  actionLabel="Recalculate Balances"
                  onAction={handleCalculate}
                />
              )}
            </View>
          </View>
        </View>
      </ScrollView>

      {/* REJECT PAYMENT SHEET */}
      <BottomSheet
        visible={rejectModalVisible}
        onClose={() => setRejectModalVisible(false)}
        title="Reject Payment Claim"
        subtitle="Let the payer know why this payment wasn't confirmed so they can retry."
        snapPoints={['55%']}
        scrollable={false}
        testID="settlement-reject-sheet"
        footer={
          <View style={styles.modalActionRow}>
            <Pressable
              onPress={() => setRejectModalVisible(false)}
              style={[
                styles.modalCancelBtn,
                { borderColor: theme.colors.border },
              ]}
            >
              <Text
                style={[
                  styles.modalCancelText,
                  { color: theme.colors.textPrimary },
                ]}
              >
                Cancel
              </Text>
            </Pressable>

            <Pressable
              onPress={handleExecuteReject}
              style={[
                styles.modalConfirmBtn,
                { backgroundColor: theme.colors.negative },
              ]}
            >
              <Text style={styles.modalConfirmText}>Reject Claim</Text>
            </Pressable>
          </View>
        }
      >
        <TextInput
          style={[
            styles.reasonInput,
            {
              color: theme.colors.textPrimary,
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
            },
          ]}
          placeholder="e.g. Funds not reflected in bank account yet..."
          placeholderTextColor={theme.colors.textTertiary}
          value={rejectReason}
          onChangeText={setRejectReason}
          multiline
          numberOfLines={3}
        />
      </BottomSheet>

      {/* TIMELINE HISTORY SHEET */}
      <BottomSheet
        visible={showHistory}
        onClose={() => setShowHistory(false)}
        title="Settlement Timeline"
        subtitle={
          isLoadingHistory || historyError
            ? undefined
            : `${settlementHistory.length} recorded audit events`
        }
        snapPoints={['75%', '92%']}
        scrollable={false}
        testID="settlement-history-sheet"
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.historyScroll}
        >
          {isLoadingHistory ? (
            <View style={styles.historyLoadingBox}>
              <GlobalLoader
                variant="inline"
                size="small"
                color={theme.colors.primary}
              />
              <Text style={{ fontSize: 13, color: theme.colors.textSecondary }}>
                Fetching event timeline...
              </Text>
            </View>
          ) : historyError ? (
            <View style={styles.historyEmptyBox}>
              <Text
                accessibilityRole="alert"
                style={{ color: theme.colors.textPrimary }}
              >
                Could not load settlement history.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => retryHistory()}
                hitSlop={12}
              >
                <Text style={{ color: theme.colors.accent }}>Retry</Text>
              </Pressable>
            </View>
          ) : settlementHistory.length === 0 ? (
            <View style={styles.historyEmptyBox}>
              <AppIcon
                name="calendar"
                size={28}
                color={theme.colors.textTertiary}
              />
              <Text
                style={[
                  styles.emptyTitle,
                  { color: theme.colors.textPrimary, marginTop: 8 },
                ]}
              >
                No Settlement Events
              </Text>
              <Text
                style={[styles.emptySub, { color: theme.colors.textTertiary }]}
              >
                Transfers, confirmations, and re-calculations will appear here.
              </Text>
            </View>
          ) : (
            <View style={styles.timelineList}>
              {settlementHistory.map((h: any, idx: number) => {
                const isPartial = h.action === 'partial_payment_confirmed';
                const isConfirmed =
                  h.action === 'payment_confirmed' || isPartial;
                const isInitiated =
                  h.action === 'payment_initiated' ||
                  h.action === 'settle_all_initiated';
                const isRejected = h.action === 'payment_rejected';
                const isDisputed = h.action === 'payment_disputed';
                const isCalculated = h.action === 'calculated';
                const isReverted = h.action === 'payment_reverted';

                const iconName = isConfirmed
                  ? 'check-circle'
                  : isInitiated
                    ? 'send'
                    : isRejected
                      ? 'x-circle'
                      : isDisputed
                        ? 'alert-triangle'
                        : isCalculated
                          ? 'zap'
                          : isReverted
                            ? 'rotate-ccw'
                            : 'clock';

                const iconColor = isConfirmed
                  ? theme.colors.positive
                  : isInitiated
                    ? theme.colors.accent
                    : isRejected
                      ? theme.colors.negative
                      : isDisputed
                        ? theme.colors.warning
                        : isCalculated
                          ? '#06B6D4'
                          : isReverted
                            ? '#8B5CF6'
                            : theme.colors.textSecondary;

                const actionLabel =
                  h.action === 'calculated'
                    ? 'Balances Recalculated'
                    : h.action === 'payment_initiated'
                      ? 'Payment Dispatched'
                      : h.action === 'settle_all_initiated'
                        ? 'Bulk Payments Dispatched'
                        : h.action === 'payment_confirmed'
                          ? 'Payment Confirmed'
                          : h.action === 'payment_rejected'
                            ? 'Payment Rejected'
                            : h.action === 'payment_disputed'
                              ? 'Dispute Flagged'
                              : h.action === 'payment_reverted'
                                ? 'Payment Reverted'
                                : isPartial
                                  ? 'Partial Payment Confirmed'
                                  : h.action;

                return (
                  <View key={idx} style={styles.timelineItem}>
                    <View
                      style={[
                        styles.timelineIconAura,
                        { backgroundColor: `${iconColor}15` },
                      ]}
                    >
                      <AppIcon
                        name={iconName as any}
                        size={13}
                        color={iconColor}
                      />
                    </View>
                    <View
                      style={[
                        styles.timelineCard,
                        { backgroundColor: theme.colors.background },
                      ]}
                    >
                      <View style={styles.timelineCardTop}>
                        <Text
                          style={[
                            styles.timelineActionTitle,
                            { color: theme.colors.textPrimary },
                          ]}
                        >
                          {actionLabel}
                        </Text>
                        {h.amount ? (
                          <Text
                            style={[
                              styles.timelineAmountText,
                              { color: iconColor },
                            ]}
                          >
                            {formatCurrency(
                              Number(h.amount) || 0,
                              baseCurrency,
                            )}
                          </Text>
                        ) : null}
                      </View>
                      <Text
                        style={[
                          styles.timelineDateText,
                          { color: theme.colors.textTertiary },
                        ]}
                      >
                        By {h.actorName || 'System'} ·{' '}
                        {h.timestamp
                          ? format(new Date(h.timestamp), 'MMM d, h:mm a')
                          : 'Recent'}
                      </Text>
                      {h.metadata?.reason ? (
                        <Text
                          style={[
                            styles.timelineReasonText,
                            { color: theme.colors.danger },
                          ]}
                        >
                          Reason: {h.metadata.reason}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </ScrollView>
      </BottomSheet>

      <CenterDialog
        visible={paymentClaim !== null}
        onClose={closePaymentClaim}
        title="Send payment claim"
        description={
          paymentClaim
            ? `Only report a payment you have already made to ${paymentClaim.recipient}. The reviewed balance is ${paymentClaim.currency} ${paymentClaim.balance.toLocaleString('en-IN', { minimumFractionDigits: paymentClaim.exponent, maximumFractionDigits: paymentClaim.exponent })}. The recipient must confirm receipt.${paymentClaim.receiptLocked ? ' A previous reviewed request is saved; retry only that exact amount.' : ''}`
            : undefined
        }
        primaryAction={{
          label: paymentClaim?.receiptLocked
            ? 'Retry exact claim'
            : 'Send payment claim',
          onPress: () => {
            void submitPaymentClaim();
          },
          disabled: activeAction === 'mark_paid',
        }}
        secondaryAction={{
          label: 'Cancel',
          onPress: closePaymentClaim,
        }}
        testID="settlement-payment-claim"
      >
        <TextInput
          accessibilityLabel={`Payment amount (${paymentClaim?.currency || baseCurrency})`}
          placeholder="Leave blank for the full balance"
          placeholderTextColor={theme.colors.textTertiary}
          keyboardType="decimal-pad"
          value={paymentAmount}
          editable={
            !paymentClaim?.receiptLocked && activeAction !== 'mark_paid'
          }
          onChangeText={value => {
            if (!paymentClaim?.receiptLocked && activeAction !== 'mark_paid')
              setPaymentAmount(value);
          }}
          style={[
            styles.reasonInput,
            {
              color: theme.colors.textPrimary,
              borderColor: theme.colors.border,
            },
          ]}
        />
      </CenterDialog>

      {/* NOTICE / CONFIRMATION DIALOG */}
      <CenterDialog
        visible={!!noticeModal?.visible}
        onClose={() => setNoticeModal(null)}
        title={noticeModal?.title}
        description={noticeModal?.message}
        tone={
          noticeModal?.type === 'dispute'
            ? 'destructive'
            : noticeModal?.type === 'warning'
              ? 'warning'
              : 'success'
        }
        primaryAction={
          noticeModal
            ? {
                label: noticeModal.primaryActionText,
                variant:
                  noticeModal.type === 'dispute' ? 'destructive' : 'primary',
                onPress: () => {
                  haptics.selection();
                  noticeModal.onPrimary();
                },
              }
            : undefined
        }
        secondaryAction={
          noticeModal?.secondaryActionText
            ? {
                label: noticeModal.secondaryActionText,
                onPress: () => {
                  haptics.light();
                  if (noticeModal.onSecondary) {
                    noticeModal.onSecondary();
                  } else {
                    setNoticeModal(null);
                  }
                },
              }
            : undefined
        }
        testID="settlement-notice-dialog"
      >
        {noticeModal?.subMessage ? (
          <View
            style={{
              backgroundColor: theme.colors.surfaceElevated,
              padding: 12,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <Text
              style={{
                color: theme.colors.textSecondary,
                fontSize: 12,
                lineHeight: 18,
                textAlign: 'center',
              }}
            >
              💡 {noticeModal.subMessage}
            </Text>
          </View>
        ) : null}
      </CenterDialog>
    </View>
  );
}

// ─── Bento Payment Card Sub-Component ────────────────────────
function BentoPaymentCard({
  txn,
  type,
  breakdown,
  expanded,
  onToggle,
  onPay,
  onMarkPaid,
  onConfirm,
  onReject,
  onRemind,
  onRevert,
  onDispute,
  baseCurrency,
  styles,
  activeTxnId,
  activeAction,
}: {
  txn: any;
  type: 'pay' | 'receive';
  breakdown: any[];
  expanded: boolean;
  onToggle: () => void;
  onPay: () => void;
  onMarkPaid: () => void;
  onConfirm: () => void;
  onReject: () => void;
  onRemind: () => void;
  onRevert?: () => void;
  onDispute: () => void;
  baseCurrency: string;
  styles: any;
  activeTxnId?: string | null;
  activeAction?: string | null;
}) {
  const theme = useTheme();
  const personName = type === 'pay' ? txn.toName : txn.fromName;
  const isPending = txn.status === 'pending';
  const isInitiated = txn.status === 'initiated';
  const isConfirmed = txn.status === 'confirmed';
  const isDisputed = txn.status === 'disputed';
  const isRejected =
    txn.status === 'rejected' || (txn.rejectedAt && txn.status === 'pending');

  const themeColor = type === 'pay' ? '#EF4444' : '#10B981';

  return (
    <View
      style={[
        styles.paymentCard,
        { backgroundColor: theme.colors.surface },
        isConfirmed && { opacity: 0.6 },
      ]}
    >
      {/* Top Main Row */}
      <Pressable onPress={onToggle} style={styles.paymentCardHeader}>
        <View style={styles.payerLeftGroup}>
          <Avatar
            fallback={personName ? personName.charAt(0).toUpperCase() : '?'}
            size="md"
          />
          <View style={{ gap: 2, flex: 1 }}>
            <View
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
            >
              <Text
                style={[
                  styles.payerNameText,
                  { color: theme.colors.textPrimary },
                ]}
                numberOfLines={1}
              >
                {personName || 'Traveler'}
              </Text>
              <View
                style={[
                  styles.statusTag,
                  {
                    backgroundColor: isConfirmed
                      ? 'rgba(16,185,129,0.12)'
                      : isInitiated
                        ? 'rgba(245,158,11,0.12)'
                        : isDisputed
                          ? 'rgba(239,68,68,0.12)'
                          : 'rgba(113,113,122,0.1)',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.statusTagText,
                    {
                      color: isConfirmed
                        ? '#059669'
                        : isInitiated
                          ? '#D97706'
                          : isDisputed
                            ? '#EF4444'
                            : theme.colors.textSecondary,
                    },
                  ]}
                >
                  {isInitiated
                    ? 'Sent (Pending Confirmation)'
                    : isConfirmed
                      ? 'Confirmed'
                      : isDisputed
                        ? 'Disputed'
                        : isRejected
                          ? 'Rejected'
                          : 'Unsettled'}
                </Text>
              </View>
            </View>
            <Text
              style={[
                styles.payerActionSub,
                { color: theme.colors.textTertiary },
              ]}
            >
              {type === 'pay'
                ? 'Direct transfer to companion'
                : 'Incoming reimbursement'}
            </Text>
          </View>
        </View>

        <View style={styles.payerRightGroup}>
          <Text style={[styles.transferAmount, { color: themeColor }]}>
            {type === 'pay' ? '−' : '+'}
            {formatCurrency(txn.amountBase, txn.baseCurrency || baseCurrency)}
          </Text>
          {txn.claimedAmountBase !== undefined && isInitiated ? (
            <Text
              style={[
                styles.payerActionSub,
                { color: theme.colors.textSecondary },
              ]}
            >
              Claim:{' '}
              {formatCurrency(
                txn.claimedAmountBase,
                txn.baseCurrency || baseCurrency,
              )}
            </Text>
          ) : null}

          {breakdown.length > 0 && (
            <View
              style={[
                styles.detailChevronPill,
                { backgroundColor: theme.colors.background },
              ]}
            >
              <Text
                style={[
                  styles.detailChevronText,
                  { color: theme.colors.textSecondary },
                ]}
              >
                {expanded ? 'Hide Details' : 'View Split'}
              </Text>
              <AppIcon
                name={expanded ? 'chevron-up' : 'chevron-down'}
                size={11}
                color={theme.colors.textSecondary}
              />
            </View>
          )}
        </View>
      </Pressable>

      {/* Rejection Notice */}
      {isRejected && txn.rejectionReason && !isConfirmed && (
        <View
          style={[
            styles.rejectionNoticeBox,
            { backgroundColor: 'rgba(239,68,68,0.1)' },
          ]}
        >
          <AppIcon name="alert-triangle" size={14} color="#EF4444" />
          <Text style={[styles.rejectionNoticeText, { color: '#EF4444' }]}>
            Verification rejected: "{txn.rejectionReason}". Payer can
            re-dispatch transfer.
          </Text>
        </View>
      )}

      {/* Actions */}
      {!isConfirmed && !isDisputed && (
        <View style={styles.actionClusterRow}>
          <Pressable
            onPress={onDispute}
            style={[
              styles.disputeIconBtn,
              { borderColor: theme.colors.borderLight },
            ]}
          >
            <AppIcon name="flag" size={15} color="#EF4444" />
          </Pressable>

          {/* PAYER CONTROLS */}
          {type === 'pay' && (isPending || isRejected) && (
            <>
              <Pressable
                onPress={onMarkPaid}
                disabled={activeTxnId === txn._id}
                style={({ pressed }) => [
                  styles.actionBtnSecondary,
                  { borderColor: theme.colors.borderLight },
                  activeTxnId === txn._id && { opacity: 0.6 },
                  pressed && { opacity: 0.8, transform: [{ scale: 0.98 }] },
                ]}
              >
                {activeTxnId === txn._id && activeAction === 'mark_paid' ? (
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <GlobalLoader
                      variant="inline"
                      size="small"
                      color={theme.colors.textPrimary}
                    />
                    <Text
                      style={[
                        styles.actionBtnSecondaryText,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      Recording…
                    </Text>
                  </View>
                ) : (
                  <Text
                    style={[
                      styles.actionBtnSecondaryText,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    Report Payment
                  </Text>
                )}
              </Pressable>

              <Pressable
                onPress={onPay}
                disabled={activeTxnId === txn._id}
                style={({ pressed }) => [
                  styles.actionBtnPrimary,
                  { backgroundColor: theme.colors.accent },
                  activeTxnId === txn._id && { opacity: 0.6 },
                  pressed && { opacity: 0.8, transform: [{ scale: 0.98 }] },
                ]}
              >
                {activeTxnId === txn._id && activeAction === 'pay' ? (
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <GlobalLoader
                      variant="inline"
                      size="small"
                      color="#FFFFFF"
                    />
                    <Text style={styles.actionBtnPrimaryText}>Launching…</Text>
                  </View>
                ) : (
                  <>
                    <AppIcon name="zap" size={14} color="#FFFFFF" />
                    <Text style={styles.actionBtnPrimaryText}>Pay via UPI</Text>
                  </>
                )}
              </Pressable>
            </>
          )}

          {type === 'pay' && isInitiated && (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                flex: 1,
                gap: 8,
              }}
            >
              <View style={[styles.awaitingConfirmationWrap, { flex: 1 }]}>
                <AppIcon name="clock" size={13} color="#D97706" />
                <Text
                  style={[
                    styles.awaitingConfirmationText,
                    { color: theme.colors.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  Awaiting confirmation from {personName}
                </Text>
              </View>
              {onRevert && (
                <Pressable
                  onPress={onRevert}
                  disabled={activeTxnId === txn._id}
                  style={({ pressed }) => [
                    styles.actionBtnSecondary,
                    {
                      borderColor: theme.colors.borderLight,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                    },
                    activeTxnId === txn._id && { opacity: 0.6 },
                    pressed && { opacity: 0.7, transform: [{ scale: 0.98 }] },
                  ]}
                >
                  <AppIcon
                    name="rotate-ccw"
                    size={12}
                    color={theme.colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.actionBtnSecondaryText,
                      { color: theme.colors.textSecondary, fontSize: 12 },
                    ]}
                  >
                    Undo
                  </Text>
                </Pressable>
              )}
            </View>
          )}

          {/* RECEIVER CONTROLS */}
          {type === 'receive' && (isPending || isRejected) && (
            <>
              <Pressable
                onPress={onRemind}
                disabled={activeTxnId === txn._id}
                style={({ pressed }) => [
                  styles.actionBtnSecondary,
                  { borderColor: theme.colors.borderLight },
                  activeTxnId === txn._id && { opacity: 0.6 },
                  pressed && { opacity: 0.8, transform: [{ scale: 0.98 }] },
                ]}
              >
                {activeTxnId === txn._id && activeAction === 'remind' ? (
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <GlobalLoader
                      variant="inline"
                      size="small"
                      color={theme.colors.textPrimary}
                    />
                    <Text
                      style={[
                        styles.actionBtnSecondaryText,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      Pinging…
                    </Text>
                  </View>
                ) : (
                  <>
                    <AppIcon
                      name="bell"
                      size={13}
                      color={theme.colors.textPrimary}
                    />
                    <Text
                      style={[
                        styles.actionBtnSecondaryText,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      Ping Payer
                    </Text>
                  </>
                )}
              </Pressable>
              <Pressable
                onPress={onConfirm}
                disabled={activeTxnId === txn._id}
                style={({ pressed }) => [
                  styles.actionBtnPrimary,
                  { backgroundColor: '#10B981' },
                  activeTxnId === txn._id && { opacity: 0.6 },
                  pressed && { opacity: 0.8, transform: [{ scale: 0.98 }] },
                ]}
              >
                {activeTxnId === txn._id && activeAction === 'confirm' ? (
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <GlobalLoader
                      variant="inline"
                      size="small"
                      color="#FFFFFF"
                    />
                    <Text style={styles.actionBtnPrimaryText}>Confirming…</Text>
                  </View>
                ) : (
                  <>
                    <AppIcon name="check" size={14} color="#FFFFFF" />
                    <Text style={styles.actionBtnPrimaryText}>
                      Confirm Received
                    </Text>
                  </>
                )}
              </Pressable>
            </>
          )}

          {type === 'receive' &&
            isInitiated &&
            typeof txn.claimId === 'string' &&
            !!txn.claimId && (
              <>
                <Pressable
                  onPress={onReject}
                  disabled={activeTxnId === txn._id}
                  style={({ pressed }) => [
                    styles.actionBtnDanger,
                    { borderColor: 'rgba(239,68,68,0.2)' },
                    activeTxnId === txn._id && { opacity: 0.6 },
                    pressed && { opacity: 0.8, transform: [{ scale: 0.98 }] },
                  ]}
                >
                  <AppIcon name="x" size={13} color="#EF4444" />
                  <Text
                    style={[styles.actionBtnDangerText, { color: '#EF4444' }]}
                  >
                    Reject
                  </Text>
                </Pressable>
                <Pressable
                  onPress={onConfirm}
                  disabled={activeTxnId === txn._id}
                  style={({ pressed }) => [
                    styles.actionBtnPrimary,
                    { backgroundColor: '#10B981' },
                    activeTxnId === txn._id && { opacity: 0.6 },
                    pressed && { opacity: 0.8, transform: [{ scale: 0.98 }] },
                  ]}
                >
                  {activeTxnId === txn._id && activeAction === 'confirm' ? (
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <GlobalLoader
                        variant="inline"
                        size="small"
                        color="#FFFFFF"
                      />
                      <Text style={styles.actionBtnPrimaryText}>
                        Confirming…
                      </Text>
                    </View>
                  ) : (
                    <>
                      <AppIcon name="check" size={14} color="#FFFFFF" />
                      <Text style={styles.actionBtnPrimaryText}>
                        Confirm Received
                      </Text>
                    </>
                  )}
                </Pressable>
              </>
            )}
        </View>
      )}

      {/* WAK-10: Confirmed settlements are locked and cannot be reverted */}

      {/* Disputed Settlement Actions */}
      {isDisputed && onRevert && (
        <View
          style={[
            styles.actionClusterRow,
            { justifyContent: 'flex-end', paddingTop: 6 },
          ]}
        >
          <Pressable
            onPress={onRevert}
            style={({ pressed }) => [
              styles.actionBtnSecondary,
              {
                borderColor: theme.colors.borderLight,
                paddingHorizontal: 12,
                paddingVertical: 6,
              },
              pressed && { opacity: 0.7 },
            ]}
          >
            <AppIcon
              name="rotate-ccw"
              size={12}
              color={theme.colors.textSecondary}
            />
            <Text
              style={[
                styles.actionBtnSecondaryText,
                { color: theme.colors.textSecondary, fontSize: 12 },
              ]}
            >
              Reset Dispute
            </Text>
          </Pressable>
        </View>
      )}

      {/* Expanded Expense Breakdown */}
      {expanded && breakdown.length > 0 && (
        <View
          style={[
            styles.breakdownCard,
            { backgroundColor: theme.colors.background },
          ]}
        >
          <Text
            style={[
              styles.breakdownHeading,
              { color: theme.colors.textTertiary },
            ]}
          >
            LINKED EXPENSE BREAKDOWN
          </Text>
          {breakdown.map((item, i) => (
            <View key={i} style={styles.breakdownRow}>
              <View
                style={[
                  styles.breakdownIconWrap,
                  { backgroundColor: theme.colors.surface },
                ]}
              >
                <AppIcon
                  name={CATEGORY_ICONS[item.category] || ('file-text' as any)}
                  size={13}
                  color={theme.colors.textPrimary}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.breakdownTitle,
                    { color: theme.colors.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {item.title}
                </Text>
                <Text
                  style={[
                    styles.breakdownMeta,
                    { color: theme.colors.textTertiary },
                  ]}
                >
                  {item.stopName ? `${item.stopName} · ` : ''}
                  {format(new Date(item.date), 'MMM d')}
                </Text>
              </View>
              <Text
                style={[
                  styles.breakdownAmount,
                  { color: theme.colors.textPrimary },
                ]}
              >
                {formatCurrency(item.amount, txn.baseCurrency || baseCurrency)}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

// ─── STYLES ──────────────────────────────────────────────────

function createStyles(theme: Theme, isDesktop: boolean) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: 'transparent' },
    loadingContainer: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 32,
      gap: 10,
    },
    loadingText: { fontSize: 13, fontWeight: '600' },
    scrollView: { flex: 1 },
    scrollContent: {
      paddingTop: 16,
      paddingHorizontal: 16,
    },
    mainWrapper: {
      maxWidth: 1300,
      alignSelf: 'center',
      width: '100%',
      gap: 16,
    },

    // Header Bar
    headerBar: {
      paddingHorizontal: 16,
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: theme.isDark
        ? 'rgba(255,255,255,0.06)'
        : 'rgba(15,23,42,0.05)',
      zIndex: 10,
    },
    headerInner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      maxWidth: 1300,
      alignSelf: 'center',
      width: '100%',
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    iconBtn: {
      width: 36,
      height: 36,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.isDark
        ? 'rgba(255,255,255,0.06)'
        : 'rgba(15,23,42,0.05)',
    },
    headerTitle: {
      fontSize: 18,
      fontWeight: '900',
      letterSpacing: -0.4,
    },
    headerSub: {
      fontSize: 12,
      fontWeight: '500',
      marginTop: 1,
    },

    // Bento Split Grid
    bentoSplitRow: {
      flexDirection: 'row',
      gap: 16,
      alignItems: 'flex-start',
    },
    stackLayout: {
      flexDirection: 'column',
    },
    bentoCol: {
      gap: 14,
      width: '100%',
    },

    // Hero Balance Card
    balanceHeroCard: {
      gap: 16,
    },
    balanceTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
    },
    balanceHeroLabel: {
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 0.8,
      color: theme.colors.textTertiary,
    },
    balanceHeroAmount: {
      fontSize: 32,
      fontWeight: '900',
      letterSpacing: -0.8,
      marginTop: 2,
    },
    balanceHeroSub: {
      fontSize: 12,
      color: theme.colors.textSecondary,
      fontWeight: '500',
      marginTop: 2,
    },
    standingPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 999,
    },
    standingPillText: {
      fontSize: 10,
      fontWeight: '700',
    },
    settleAllBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: theme.colors.accent,
      paddingVertical: 12,
      borderRadius: 12,
    },
    settleAllBtnText: {
      color: theme.colors.accentOn,
      fontSize: 13,
      fontWeight: '700',
    },

    // Panels
    panelCard: {
      borderRadius: 20,
      padding: 16,
      borderWidth: 1,
      borderColor: theme.isDark
        ? 'rgba(255,255,255,0.06)'
        : 'rgba(15,23,42,0.05)',

      ...Platform.select({
        web: {
          boxShadow: '0 4px 16px rgba(0,0,0,0.02)',
        } as any,

        default: {
          shadowColor: '#000',

          shadowOffset: {
            width: 0,
            height: 4,
          },

          shadowOpacity: 0.1,
          shadowRadius: 10,
          elevation: 4,
        },
      }),

      gap: 12,
    },
    panelHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    panelIconWrap: {
      width: 32,
      height: 32,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    panelTitle: {
      fontSize: 15,
      fontWeight: '800',
      letterSpacing: -0.2,
    },
    panelSub: {
      fontSize: 11,
      fontWeight: '500',
      marginTop: 1,
    },

    // Group Standings
    groupScroll: {
      gap: 10,
      paddingVertical: 2,
    },
    memberTile: {
      alignItems: 'center',
      padding: 12,
      borderRadius: 16,
      minWidth: 100,
      gap: 4,
    },
    memberName: {
      fontSize: 12,
      fontWeight: '700',
      maxWidth: 80,
      textAlign: 'center',
    },
    memberAmount: {
      fontSize: 13,
      fontWeight: '900',
    },

    // Help Box
    helpToggleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    helpContent: {
      padding: 12,
      borderRadius: 14,
      marginTop: 2,
    },
    helpText: {
      fontSize: 12,
      lineHeight: 17,
      fontWeight: '500',
    },

    // Sections
    sectionBlock: {
      gap: 8,
    },
    sectionHeading: {
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.8,
      paddingLeft: 2,
    },

    // Others Table
    othersPanel: {
      borderRadius: 18,
      padding: 12,
      borderWidth: 1,
      borderColor: theme.isDark
        ? 'rgba(255,255,255,0.06)'
        : 'rgba(15,23,42,0.05)',
      gap: 8,
    },
    otherRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 6,
    },
    otherFlowGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      flex: 1,
    },
    otherParticipant: {
      fontSize: 13,
      fontWeight: '700',
    },
    otherRightGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    otherAmountText: {
      fontSize: 13,
      fontWeight: '800',
    },
    statusPill: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 6,
    },
    statusPillText: {
      fontSize: 9.5,
      fontWeight: '800',
      letterSpacing: 0.4,
    },

    // Payment Row Card
    paymentCard: {
      borderRadius: 20,
      padding: 16,
      borderWidth: 1,
      borderColor: theme.isDark
        ? 'rgba(255,255,255,0.06)'
        : 'rgba(15,23,42,0.05)',

      ...Platform.select({
        web: {
          boxShadow: '0 4px 16px rgba(0,0,0,0.02)',
        } as any,

        default: {
          shadowColor: '#000',

          shadowOffset: {
            width: 0,
            height: 4,
          },

          shadowOpacity: 0.1,
          shadowRadius: 10,
          elevation: 4,
        },
      }),

      gap: 12,
    },
    paymentCardHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    payerLeftGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      flex: 1,
    },
    payerNameText: {
      fontSize: 14,
      fontWeight: '800',
      letterSpacing: -0.2,
    },
    statusTag: {
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 6,
    },
    statusTagText: {
      fontSize: 9,
      fontWeight: '800',
    },
    payerActionSub: {
      fontSize: 11,
      fontWeight: '500',
    },
    payerRightGroup: {
      alignItems: 'flex-end',
      gap: 4,
    },
    transferAmount: {
      fontSize: 16,
      fontWeight: '900',
      letterSpacing: -0.3,
    },
    detailChevronPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 6,
    },
    detailChevronText: {
      fontSize: 10,
      fontWeight: '700',
    },
    rejectionNoticeBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 10,
      borderRadius: 12,
    },
    rejectionNoticeText: {
      fontSize: 11.5,
      fontWeight: '600',
      flex: 1,
      lineHeight: 16,
    },
    actionClusterRow: {
      flexDirection: 'row',
      gap: 8,
      marginTop: 2,
    },
    disputeIconBtn: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
    },
    actionBtnPrimary: {
      flex: 1.2,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 10,
      borderRadius: 12,
    },
    actionBtnPrimaryText: {
      color: '#FFFFFF',
      fontSize: 12.5,
      fontWeight: '800',
    },
    actionBtnSecondary: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 10,
      borderRadius: 12,
      borderWidth: 1,
    },
    actionBtnSecondaryText: {
      fontSize: 12.5,
      fontWeight: '800',
    },
    actionBtnDanger: {
      flex: 0.8,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      paddingVertical: 10,
      borderRadius: 12,
      borderWidth: 1,
    },
    actionBtnDangerText: {
      fontSize: 12,
      fontWeight: '800',
    },
    awaitingConfirmationWrap: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 8,
    },
    awaitingConfirmationText: {
      fontSize: 12,
      fontWeight: '600',
      fontStyle: 'italic',
    },
    breakdownCard: {
      padding: 12,
      borderRadius: 16,
      gap: 8,
    },
    breakdownHeading: {
      fontSize: 9,
      fontWeight: '800',
      letterSpacing: 0.6,
      marginBottom: 2,
    },
    breakdownRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    breakdownIconWrap: {
      width: 28,
      height: 28,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    breakdownTitle: {
      fontSize: 12.5,
      fontWeight: '700',
    },
    breakdownMeta: {
      fontSize: 10.5,
    },
    breakdownAmount: {
      fontSize: 12.5,
      fontWeight: '800',
    },

    // Modals
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(15, 23, 42, 0.75)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 16,
    },
    modalCard: {
      width: '100%',
      maxWidth: 440,
      borderRadius: 22,
      padding: 20,
      gap: 12,

      ...Platform.select({
        web: {
          boxShadow: '0 24px 48px rgba(0,0,0,0.25)',
        } as any,

        default: {
          shadowColor: '#000',

          shadowOffset: {
            width: 0,
            height: 4,
          },

          shadowOpacity: 0.1,
          shadowRadius: 10,
          elevation: 4,
        },
      }),
    },
    modalTitle: {
      fontSize: 16,
      fontWeight: '900',
      letterSpacing: -0.3,
    },
    modalSub: {
      fontSize: 12,
      fontWeight: '500',
      lineHeight: 17,
    },
    reasonInput: {
      borderRadius: 14,
      borderWidth: 1,
      padding: 12,
      fontSize: 13,
      minHeight: 70,
      textAlignVertical: 'top',
    },
    modalActionRow: {
      flexDirection: 'row',
      gap: 8,
      marginTop: 4,
    },
    modalCancelBtn: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 12,
      borderRadius: 12,
      borderWidth: 1,
    },
    modalCancelText: {
      fontSize: 13,
      fontWeight: '700',
    },
    modalConfirmBtn: {
      flex: 1.2,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 12,
      borderRadius: 12,
    },
    modalConfirmText: {
      color: '#FFFFFF',
      fontSize: 13,
      fontWeight: '800',
    },

    // History Modal
    historyModalCard: {
      width: '100%',
      maxWidth: 540,
      maxHeight: '85%',
      borderRadius: 24,
      padding: 20,
      gap: 14,

      ...Platform.select({
        web: {
          boxShadow: '0 24px 48px rgba(0,0,0,0.25)',
        } as any,

        default: {
          shadowColor: '#000',

          shadowOffset: {
            width: 0,
            height: 4,
          },

          shadowOpacity: 0.1,
          shadowRadius: 10,
          elevation: 4,
        },
      }),
    },
    historyModalHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: theme.isDark
        ? 'rgba(255,255,255,0.06)'
        : 'rgba(15,23,42,0.04)',
    },
    modalCloseCircle: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.isDark
        ? 'rgba(255,255,255,0.05)'
        : 'rgba(0,0,0,0.03)',
    },
    historyScroll: {
      paddingBottom: 10,
    },
    historyLoadingBox: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 36,
      gap: 10,
    },
    historyEmptyBox: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 36,
    },
    emptyTitle: {
      fontSize: 15,
      fontWeight: '800',
    },
    emptySub: {
      fontSize: 12,
      textAlign: 'center',
      marginTop: 2,
    },
    timelineList: {
      gap: 10,
    },
    timelineItem: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
    },
    timelineIconAura: {
      width: 28,
      height: 28,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 4,
    },
    timelineCard: {
      flex: 1,
      padding: 12,
      borderRadius: 14,
      gap: 2,
    },
    timelineCardTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    timelineActionTitle: {
      fontSize: 13,
      fontWeight: '800',
    },
    timelineAmountText: {
      fontSize: 13,
      fontWeight: '900',
    },
    timelineDateText: {
      fontSize: 11,
      fontWeight: '500',
    },
    timelineReasonText: {
      fontSize: 11,
      fontWeight: '600',
      marginTop: 2,
    },
  });
}
