// app/(app)/requests.tsx
import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  RefreshControl,
  StyleSheet,
  Platform,
  Pressable,
  useWindowDimensions,
} from 'react-native';
import { router, Stack } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  FadeInDown,
  FadeInUp,
  Layout,
} from 'react-native-reanimated';

import { useTheme } from '../../providers/ThemeProvider';
import {
  usePendingInvitations,
  useSentInvitations,
  useCancelInvitation,
  useAcceptInvitation,
  useDeclineInvitation,
} from '../../hooks/useInvitations';
import {
  useAdminJoinRequests,
  useApproveJoinRequest,
  useRejectJoinRequest,
} from '../../hooks/useJoinRequests';
import { showConfirmDialog } from '../../utils/dialog';
import { haptics } from '../../utils/haptics';

import { GlobalBackground } from '../../components/ui/GlobalBackground';
import { Card } from '../../components/ui/Card';
import { TripTabs } from '../../components/ui/TripTabs';
import { Avatar } from '../../components/ui/Avatar';
import { EmptyState } from '../../components/ui/EmptyState';
import {
  captureInvitationReview,
  currentCollaborationScope,
} from '../../hooks/useCollaborationScope';
import { sameInboxScope } from '../../utils/collaborationInbox';
import { typeScale, radius } from '@tripsplit/design-system';
import AppIcon from '../../components/common/AppIcon';
import GlobalLoader from '../../components/common/GlobalLoader';
import type { Theme } from '../../theme';

// ─── Types ───────────────────────────────────────────────────
interface Invitation {
  _id: string;
  updatedAt?: string;
  status?: string;
  tripTitle?: string;
  fromName?: string;
  message?: string;
  tripId?: { _id: string; title: string };
  fromUser?: { displayName: string; photoURL?: string };
}

interface JoinRequest {
  _id: string;
  updatedAt?: string;
  status?: string;
  tripId: string | { _id: string; title?: string };
  tripTitle?: string;
  userName?: string;
  fromName?: string;
  message?: string;
  user?: { displayName: string; photoURL?: string };
}

const WEB = Platform.OS === 'web' && typeof window !== 'undefined';

// ─── Sub-Components ──────────────────────────────────────────

function InvitationCard({
  invitation,
  onAccept,
  onDecline,
  isAccepting,
  isDeclining,
}: {
  invitation: Invitation;
  onAccept: (id: string) => void;
  onDecline: (id: string) => void;
  isAccepting: boolean;
  isDeclining: boolean;
}) {
  const theme = useTheme();
  const inviterName =
    invitation.fromUser?.displayName || invitation.fromName || 'Trip Organizer';
  const tripName =
    invitation.tripTitle || invitation.tripId?.title || 'Untitled Trip';

  return (
    <Card variant="outlined" padding={16} style={styles.card}>
      <View style={styles.cardHeader}>
        <View
          style={[
            styles.iconAura,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
              borderWidth: 1,
            },
          ]}
        >
          <AppIcon name="mail" size={18} color={theme.colors.accent} />
        </View>

        <View style={styles.cardHeaderInfo}>
          <View style={styles.badgeRow}>
            <View
              style={[
                styles.typeBadge,
                { backgroundColor: `${theme.colors.accent}1A` },
              ]}
            >
              <Text
                style={[styles.typeBadgeText, { color: theme.colors.accent }]}
              >
                INVITATION
              </Text>
            </View>
          </View>
          <Text
            style={[styles.tripTitle, { color: theme.colors.textPrimary }]}
            numberOfLines={1}
          >
            {tripName}
          </Text>
        </View>
      </View>

      <View style={styles.senderRow}>
        <Avatar
          url={invitation.fromUser?.photoURL}
          fallback={inviterName.charAt(0)}
          size="sm"
        />
        <View style={{ flex: 1 }}>
          <Text
            style={[styles.senderLabel, { color: theme.colors.textTertiary }]}
          >
            Invited by
          </Text>
          <Text
            style={[styles.senderName, { color: theme.colors.textPrimary }]}
          >
            {inviterName}
          </Text>
        </View>
      </View>

      {invitation.message ? (
        <View
          style={[
            styles.messageBox,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
              borderWidth: 1,
            },
          ]}
        >
          <Text
            style={[styles.messageText, { color: theme.colors.textSecondary }]}
          >
            "{invitation.message}"
          </Text>
        </View>
      ) : null}

      {/* Action Cluster */}
      <View style={styles.actionRow}>
        <Pressable
          onPress={() => onAccept(invitation._id)}
          disabled={isAccepting || isDeclining}
          style={({ pressed }) => [
            styles.actionBtn,
            { backgroundColor: theme.colors.accent },
            pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] },
          ]}
        >
          {isAccepting ? (
            <GlobalLoader
              variant="inline"
              size="small"
              color={theme.colors.accentOn}
            />
          ) : (
            <>
              <AppIcon name="check" size={14} color={theme.colors.accentOn} />
              <Text
                style={[styles.acceptBtnText, { color: theme.colors.accentOn }]}
              >
                Accept
              </Text>
            </>
          )}
        </Pressable>

        <Pressable
          onPress={() => onDecline(invitation._id)}
          disabled={isAccepting || isDeclining}
          style={({ pressed }) => [
            styles.actionBtn,
            styles.declineBtn,
            { borderColor: theme.colors.border },
            pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] },
          ]}
        >
          {isDeclining ? (
            <GlobalLoader
              variant="inline"
              size="small"
              color={theme.colors.negative}
            />
          ) : (
            <>
              <AppIcon name="x" size={14} color={theme.colors.negative} />
              <Text
                style={[
                  styles.declineBtnText,
                  { color: theme.colors.negative },
                ]}
              >
                Decline
              </Text>
            </>
          )}
        </Pressable>
      </View>
    </Card>
  );
}

function JoinRequestCard({
  request,
  onApprove,
  onReject,
  isApproving,
  isRejecting,
}: {
  request: JoinRequest;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  isApproving: boolean;
  isRejecting: boolean;
}) {
  const theme = useTheme();
  const requesterName =
    request.user?.displayName ||
    request.userName ||
    request.fromName ||
    'Traveler';
  const tripName =
    request.tripTitle ||
    (typeof request.tripId === 'object' ? request.tripId.title : 'Trip');

  return (
    <Card variant="outlined" padding={16} style={styles.card}>
      <View style={styles.cardHeader}>
        <View
          style={[
            styles.iconAura,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
              borderWidth: 1,
            },
          ]}
        >
          <AppIcon name="user-plus" size={18} color={theme.colors.positive} />
        </View>

        <View style={styles.cardHeaderInfo}>
          <View style={styles.badgeRow}>
            <View
              style={[
                styles.typeBadge,
                { backgroundColor: `${theme.colors.positive}1A` },
              ]}
            >
              <Text
                style={[styles.typeBadgeText, { color: theme.colors.positive }]}
              >
                JOIN REQUEST
              </Text>
            </View>
          </View>
          <Text
            style={[styles.tripTitle, { color: theme.colors.textPrimary }]}
            numberOfLines={1}
          >
            {tripName}
          </Text>
        </View>
      </View>

      <View style={styles.senderRow}>
        <Avatar
          url={request.user?.photoURL}
          fallback={requesterName.charAt(0)}
          size="sm"
        />
        <View style={{ flex: 1 }}>
          <Text
            style={[styles.senderLabel, { color: theme.colors.textTertiary }]}
          >
            Requested by
          </Text>
          <Text
            style={[styles.senderName, { color: theme.colors.textPrimary }]}
          >
            {requesterName}
          </Text>
        </View>
      </View>

      {request.message ? (
        <View
          style={[
            styles.messageBox,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
              borderWidth: 1,
            },
          ]}
        >
          <Text
            style={[styles.messageText, { color: theme.colors.textSecondary }]}
          >
            "{request.message}"
          </Text>
        </View>
      ) : null}

      {/* Action Cluster */}
      <View style={styles.actionRow}>
        <Pressable
          onPress={() => onApprove(request._id)}
          disabled={isApproving || isRejecting}
          style={({ pressed }) => [
            styles.actionBtn,
            { backgroundColor: theme.colors.accent },
            pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] },
          ]}
        >
          {isApproving ? (
            <GlobalLoader
              variant="inline"
              size="small"
              color={theme.colors.accentOn}
            />
          ) : (
            <>
              <AppIcon name="check" size={14} color={theme.colors.accentOn} />
              <Text
                style={[
                  styles.approveBtnText,
                  { color: theme.colors.accentOn },
                ]}
              >
                Approve
              </Text>
            </>
          )}
        </Pressable>

        <Pressable
          onPress={() => onReject(request._id)}
          disabled={isApproving || isRejecting}
          style={({ pressed }) => [
            styles.actionBtn,
            styles.declineBtn,
            { borderColor: theme.colors.border },
            pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] },
          ]}
        >
          {isRejecting ? (
            <GlobalLoader
              variant="inline"
              size="small"
              color={theme.colors.negative}
            />
          ) : (
            <>
              <AppIcon name="x" size={14} color={theme.colors.negative} />
              <Text
                style={[
                  styles.declineBtnText,
                  { color: theme.colors.negative },
                ]}
              >
                Reject
              </Text>
            </>
          )}
        </Pressable>
      </View>
    </Card>
  );
}

function SentInvitationCard({
  invitation,
  onRevoke,
  isRevoking,
}: {
  invitation: any;
  onRevoke: (id: string) => void;
  isRevoking: boolean;
}) {
  const theme = useTheme();
  const recipientName = invitation.toName || 'Invited Traveler';
  const tripName =
    invitation.tripTitle || invitation.tripId?.title || 'Expedition';

  return (
    <Card variant="outlined" padding={16} style={styles.card}>
      <View style={styles.cardHeader}>
        <View
          style={[
            styles.iconAura,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
              borderWidth: 1,
            },
          ]}
        >
          <AppIcon name="send" size={18} color={theme.colors.accent} />
        </View>

        <View style={styles.cardHeaderInfo}>
          <View style={styles.badgeRow}>
            <View
              style={[
                styles.typeBadge,
                { backgroundColor: `${theme.colors.accent}1A` },
              ]}
            >
              <Text
                style={[styles.typeBadgeText, { color: theme.colors.accent }]}
              >
                OUTGOING INVITE
              </Text>
            </View>
          </View>
          <Text
            style={[styles.tripTitle, { color: theme.colors.textPrimary }]}
            numberOfLines={1}
          >
            {tripName}
          </Text>
        </View>
      </View>

      <View style={styles.senderRow}>
        <Avatar fallback={recipientName.charAt(0).toUpperCase()} size="sm" />
        <View style={{ flex: 1 }}>
          <Text
            style={[styles.senderLabel, { color: theme.colors.textTertiary }]}
          >
            Invited
          </Text>
          <Text
            style={[styles.senderName, { color: theme.colors.textPrimary }]}
          >
            {recipientName}
          </Text>
        </View>
        <View
          style={{
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderRadius: 6,
            backgroundColor: `${theme.colors.warning}1A`,
          }}
        >
          <Text
            style={{
              fontSize: 11,
              fontWeight: '700',
              color: theme.colors.warning,
            }}
          >
            Pending
          </Text>
        </View>
      </View>

      {invitation.message ? (
        <View
          style={[
            styles.messageBox,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
              borderWidth: 1,
            },
          ]}
        >
          <Text
            style={[styles.messageText, { color: theme.colors.textSecondary }]}
          >
            "{invitation.message}"
          </Text>
        </View>
      ) : null}

      <View style={[styles.actionRow, { justifyContent: 'flex-end' }]}>
        <Pressable
          onPress={() => onRevoke(invitation._id)}
          disabled={isRevoking}
          style={({ pressed }) => [
            styles.actionBtn,
            styles.declineBtn,
            {
              borderColor: theme.colors.negative,
              backgroundColor: `${theme.colors.negative}10`,
            },
            pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] },
          ]}
        >
          {isRevoking ? (
            <GlobalLoader
              variant="inline"
              size="small"
              color={theme.colors.negative}
            />
          ) : (
            <>
              <AppIcon name="trash-2" size={14} color={theme.colors.negative} />
              <Text
                style={[
                  styles.declineBtnText,
                  { color: theme.colors.negative },
                ]}
              >
                Revoke Invite
              </Text>
            </>
          )}
        </Pressable>
      </View>
    </Card>
  );
}

// ─── Main Screen ─────────────────────────────────────────────

export default function RequestsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 860;

  const [activeTab, setActiveTab] = useState<'incoming' | 'sent'>('incoming');
  const [revokingId, setRevokingId] = useState<string | null>(null);

  // Incoming Invitations
  const {
    data: invitationsData,
    isLoading: loadingInv,
    isError: errorInv,
    isRefetching: refetchingInv,
    refetch: refetchInv,
  } = usePendingInvitations();
  const { mutate: acceptInv, isPending: isAcceptingInv } =
    useAcceptInvitation();
  const { mutate: declineInv, isPending: isDecliningInv } =
    useDeclineInvitation();

  // Admin Join Requests
  const {
    data: requestsData,
    isLoading: loadingReq,
    isError: errorReq,
    isRefetching: refetchingReq,
    refetch: refetchReq,
  } = useAdminJoinRequests();

  // Outgoing / Sent Invitations (only fetched when viewing sent tab)
  const {
    data: sentData,
    isLoading: loadingSent,
    isError: errorSent,
    isRefetching: refetchingSent,
    refetch: refetchSent,
  } = useSentInvitations({
    enabled: activeTab === 'sent',
  });
  const { mutate: cancelInv } = useCancelInvitation();

  const invitations: Invitation[] = useMemo(() => {
    if (!invitationsData) return [];
    return Array.isArray(invitationsData)
      ? invitationsData
      : (invitationsData as any)?.invitations || [];
  }, [invitationsData]);

  const requests: JoinRequest[] = useMemo(() => {
    if (!requestsData) return [];
    return Array.isArray(requestsData)
      ? requestsData
      : (requestsData as any)?.requests || [];
  }, [requestsData]);

  const sentInvitations: any[] = useMemo(() => {
    if (!sentData) return [];
    return Array.isArray(sentData)
      ? sentData
      : (sentData as any)?.invitations || [];
  }, [sentData]);

  const isLoading =
    activeTab === 'sent' ? loadingSent : loadingInv || loadingReq;
  const isRefreshing =
    activeTab === 'sent' ? refetchingSent : refetchingInv || refetchingReq;
  const totalCount = invitations.length + requests.length;

  const handleRefresh = useCallback(() => {
    haptics.light();
    if (activeTab === 'sent') {
      refetchSent();
    } else {
      refetchInv();
      refetchReq();
    }
  }, [activeTab, refetchInv, refetchReq, refetchSent]);

  // Actions
  const handleAcceptInvite = useCallback(
    (id: string) => {
      haptics.medium();
      const review = captureInvitationReview(
        invitations.find(inv => inv._id === id),
      );
      if (review) acceptInv(review);
    },
    [acceptInv, invitations],
  );

  const handleDeclineInvite = useCallback(
    (id: string) => {
      haptics.light();
      const review = captureInvitationReview(
        invitations.find(inv => inv._id === id),
      );
      if (!review) return;
      if (WEB) {
        if (window.confirm('Decline this invitation?')) declineInv(review);
      } else {
        showConfirmDialog({
          title: 'Decline Invitation',
          message: 'Are you sure you want to decline?',
          confirmLabel: 'Decline',
          destructive: true,
          onConfirm: () => {
            if (sameInboxScope(review.scope, currentCollaborationScope()))
              declineInv(review);
          },
        });
      }
    },
    [declineInv, invitations],
  );

  const handleRevokeInvite = useCallback(
    (id: string) => {
      haptics.warning();
      const review = captureInvitationReview(
        sentInvitations.find(inv => inv._id === id),
      );
      if (!review) return;
      const execute = () => {
        if (!sameInboxScope(review.scope, currentCollaborationScope())) return;
        setRevokingId(id);
        cancelInv(review, {
          onSettled: () => setRevokingId(null),
        });
      };
      if (WEB) {
        if (window.confirm('Revoke and cancel this sent invitation?'))
          execute();
      } else {
        showConfirmDialog({
          title: 'Revoke Invitation',
          message: 'Are you sure you want to cancel this pending invitation?',
          confirmLabel: 'Revoke',
          cancelLabel: 'Keep',
          destructive: true,
          onConfirm: execute,
        });
      }
    },
    [cancelInv, sentInvitations],
  );

  const inboxError = activeTab === 'sent' ? errorSent : errorInv || errorReq;
  if (inboxError)
    return (
      <GlobalBackground>
        <EmptyState
          icon="alert-circle"
          title="Current requests unavailable"
          description="Refresh the authorized inbox before taking action."
          actionLabel="Retry"
          onAction={handleRefresh}
        />
      </GlobalBackground>
    );
  if (isLoading) {
    return (
      <GlobalBackground>
        <View style={styles.loadingContainer}>
          <GlobalLoader
            variant="inline"
            size="large"
            color={theme.colors.primary}
          />
          <Text
            style={[styles.loadingText, { color: theme.colors.textSecondary }]}
          >
            Loading requests & invitations…
          </Text>
        </View>
      </GlobalBackground>
    );
  }

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: false }} />

      <View style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}>
        <GlobalBackground />
      </View>

      {/* Sticky Header */}
      <View
        style={[
          styles.headerBar,
          {
            paddingTop:
              Platform.OS === 'web' ? 20 : Math.max(insets.top, 24) + 10,
          },
        ]}
      >
        <View
          style={[styles.headerInner, isDesktop && styles.desktopHeaderInner]}
        >
          <View style={styles.headerLeft}>
            <Pressable
              onPress={() => {
                haptics.light();
                router.back();
              }}
              style={({ pressed }) => [
                styles.headerIconBtn,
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
                Trip Requests & Invites
              </Text>
              <Text
                style={[styles.headerSub, { color: theme.colors.textTertiary }]}
              >
                {totalCount} total pending item{totalCount !== 1 ? 's' : ''}
              </Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            <Pressable
              onPress={handleRefresh}
              disabled={isRefreshing}
              style={({ pressed }) => [
                styles.headerIconBtn,
                { backgroundColor: theme.colors.surface },
                pressed && { opacity: 0.7 },
              ]}
              hitSlop={8}
            >
              <AppIcon
                name="refresh-cw"
                size={15}
                color={
                  isRefreshing
                    ? theme.colors.primary
                    : theme.colors.textSecondary
                }
              />
            </Pressable>
          </View>
        </View>
      </View>

      {/* Main Content */}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          isDesktop && styles.desktopScrollContent,
          { paddingBottom: insets.bottom + 80 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        }
      >
        <View style={styles.mainWrapper}>
          {/* ── BENTO METRICS HEADER ── */}
          <View style={styles.bentoMetricsRow}>
            <Card variant="outlined" padding={12} style={styles.bentoTile}>
              <View style={styles.bentoTileTop}>
                <View
                  style={[
                    styles.tileIconWrap,
                    {
                      backgroundColor: theme.colors.surfaceElevated,
                      borderColor: theme.colors.border,
                      borderWidth: 1,
                    },
                  ]}
                >
                  <AppIcon name="inbox" size={13} color={theme.colors.accent} />
                </View>
                <Text
                  style={[
                    styles.tileLabel,
                    { color: theme.colors.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  INCOMING
                </Text>
              </View>
              <Text
                style={[styles.tileValue, { color: theme.colors.textPrimary }]}
              >
                {totalCount}
              </Text>
              <Text
                style={[styles.tileSub, { color: theme.colors.textTertiary }]}
                numberOfLines={1}
              >
                Invites & joins
              </Text>
            </Card>

            <Card variant="outlined" padding={12} style={styles.bentoTile}>
              <View style={styles.bentoTileTop}>
                <View
                  style={[
                    styles.tileIconWrap,
                    {
                      backgroundColor: theme.colors.surfaceElevated,
                      borderColor: theme.colors.border,
                      borderWidth: 1,
                    },
                  ]}
                >
                  <AppIcon
                    name="user-check"
                    size={13}
                    color={theme.colors.positive}
                  />
                </View>
                <Text
                  style={[
                    styles.tileLabel,
                    { color: theme.colors.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  APPROVALS
                </Text>
              </View>
              <Text
                style={[styles.tileValue, { color: theme.colors.positive }]}
              >
                {requests.length}
              </Text>
              <Text
                style={[styles.tileSub, { color: theme.colors.textTertiary }]}
                numberOfLines={1}
              >
                Admin requests
              </Text>
            </Card>

            <Card variant="outlined" padding={12} style={styles.bentoTile}>
              <View style={styles.bentoTileTop}>
                <View
                  style={[
                    styles.tileIconWrap,
                    {
                      backgroundColor: theme.colors.surfaceElevated,
                      borderColor: theme.colors.border,
                      borderWidth: 1,
                    },
                  ]}
                >
                  <AppIcon name="send" size={13} color={theme.colors.accent} />
                </View>
                <Text
                  style={[
                    styles.tileLabel,
                    { color: theme.colors.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  SENT
                </Text>
              </View>
              <Text style={[styles.tileValue, { color: theme.colors.accent }]}>
                {sentInvitations.length}
              </Text>
              <Text
                style={[styles.tileSub, { color: theme.colors.textTertiary }]}
                numberOfLines={1}
              >
                Pending invites
              </Text>
            </Card>
          </View>

          {/* ── SEGMENTED TAB SELECTOR ── */}
          <TripTabs<'incoming' | 'sent'>
            tabs={[
              {
                id: 'incoming',
                label: 'Incoming',
                icon: 'inbox',
                badge: totalCount,
              },
              {
                id: 'sent',
                label: 'Sent by You',
                icon: 'send',
                badge: sentInvitations.length,
              },
            ]}
            activeTab={activeTab}
            onChange={setActiveTab}
            variant="segmented"
            size="sm"
          />

          {/* ── TAB CONTENT ── */}
          {activeTab === 'incoming' ? (
            totalCount === 0 ? (
              <Animated.View
                entering={FadeInUp.delay(100).springify().damping(18)}
              >
                <EmptyState
                  icon="inbox"
                  title="All Caught Up"
                  description="You don't have any pending trip invitations or member join requests right now."
                  actionLabel="Explore Dashboard"
                  onAction={() => router.replace('/(app)/(tabs)/home')}
                />
              </Animated.View>
            ) : (
              <View style={styles.sectionsContainer}>
                {/* INVITATIONS SECTION */}
                {invitations.length > 0 && (
                  <View style={styles.sectionBlock}>
                    <View style={styles.sectionHeaderRow}>
                      <View style={styles.sectionTitleGroup}>
                        <View
                          style={[
                            styles.sectionIndicatorDot,
                            { backgroundColor: theme.colors.accent },
                          ]}
                        />
                        <Text
                          style={[
                            styles.sectionHeading,
                            { color: theme.colors.textPrimary },
                          ]}
                        >
                          Trip Invitations
                        </Text>
                      </View>
                      <View style={styles.countBadge}>
                        <Text
                          style={[
                            styles.countBadgeText,
                            { color: theme.colors.textSecondary },
                          ]}
                        >
                          {invitations.length}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.cardsGrid}>
                      {invitations.map((inv, idx) => (
                        <Animated.View
                          key={inv._id}
                          entering={FadeInDown.delay(idx * 40)
                            .springify()
                            .damping(18)}
                          layout={Layout.springify()}
                          style={styles.cardCol}
                        >
                          <InvitationCard
                            invitation={inv}
                            onAccept={handleAcceptInvite}
                            onDecline={handleDeclineInvite}
                            isAccepting={isAcceptingInv}
                            isDeclining={isDecliningInv}
                          />
                        </Animated.View>
                      ))}
                    </View>
                  </View>
                )}

                {/* JOIN REQUESTS SECTION */}
                {requests.length > 0 && (
                  <View style={styles.sectionBlock}>
                    <View style={styles.sectionHeaderRow}>
                      <View style={styles.sectionTitleGroup}>
                        <View
                          style={[
                            styles.sectionIndicatorDot,
                            { backgroundColor: '#10B981' },
                          ]}
                        />
                        <Text
                          style={[
                            styles.sectionHeading,
                            { color: theme.colors.textPrimary },
                          ]}
                        >
                          Member Join Requests
                        </Text>
                      </View>
                      <View style={styles.countBadge}>
                        <Text
                          style={[
                            styles.countBadgeText,
                            { color: theme.colors.textSecondary },
                          ]}
                        >
                          {requests.length}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.cardsGrid}>
                      {requests.map((req, idx) => {
                        const tripIdStr =
                          typeof req.tripId === 'string'
                            ? req.tripId
                            : req.tripId?._id || '';
                        return (
                          <JoinRequestItemContainer
                            key={req._id}
                            request={req}
                            tripId={tripIdStr}
                            index={idx}
                          />
                        );
                      })}
                    </View>
                  </View>
                )}
              </View>
            )
          ) : /* OUTGOING / SENT INVITATIONS TAB */
          sentInvitations.length === 0 ? (
            <Animated.View
              entering={FadeInUp.delay(100).springify().damping(18)}
            >
              <EmptyState
                icon="send"
                title="No Outgoing Invitations"
                description="You have not sent any pending invitations to co-travelers yet."
                actionLabel="Plan a Trip"
                onAction={() => router.push('/(app)/create-trip')}
              />
            </Animated.View>
          ) : (
            <View style={styles.sectionsContainer}>
              <View style={styles.sectionBlock}>
                <View style={styles.sectionHeaderRow}>
                  <View style={styles.sectionTitleGroup}>
                    <View
                      style={[
                        styles.sectionIndicatorDot,
                        { backgroundColor: '#8B5CF6' },
                      ]}
                    />
                    <Text
                      style={[
                        styles.sectionHeading,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      Pending Sent Invitations
                    </Text>
                  </View>
                  <View style={styles.countBadge}>
                    <Text
                      style={[
                        styles.countBadgeText,
                        { color: theme.colors.textSecondary },
                      ]}
                    >
                      {sentInvitations.length}
                    </Text>
                  </View>
                </View>

                <View style={styles.cardsGrid}>
                  {sentInvitations.map((inv, idx) => (
                    <Animated.View
                      key={inv._id}
                      entering={FadeInDown.delay(idx * 40)
                        .springify()
                        .damping(18)}
                      layout={Layout.springify()}
                      style={styles.cardCol}
                    >
                      <SentInvitationCard
                        invitation={inv}
                        onRevoke={handleRevokeInvite}
                        isRevoking={revokingId === inv._id}
                      />
                    </Animated.View>
                  ))}
                </View>
              </View>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

// Wrapper to isolate mutation hooks per trip request
function JoinRequestItemContainer({
  request,
  tripId,
  index,
}: {
  request: JoinRequest;
  tripId: string;
  index: number;
}) {
  const { mutate: approveReq, isPending: isApproving } =
    useApproveJoinRequest(tripId);
  const { mutate: rejectReq, isPending: isRejecting } =
    useRejectJoinRequest(tripId);

  const handleApprove = useCallback(
    (id: string) => {
      haptics.medium();
      const review = captureInvitationReview(request);
      if (review && review.id === id) approveReq(review);
    },
    [approveReq, request],
  );

  const handleReject = useCallback(
    (id: string) => {
      haptics.light();
      const review = captureInvitationReview(request);
      if (!review || review.id !== id) return;
      if (WEB) {
        if (
          window.confirm(
            `Reject ${request.userName || request.fromName || 'traveler'}?`,
          )
        )
          rejectReq(review);
      } else {
        showConfirmDialog({
          title: 'Reject Request',
          message: `Reject ${request.userName || request.fromName || 'traveler'}?`,
          confirmLabel: 'Reject',
          destructive: true,
          onConfirm: () => {
            if (sameInboxScope(review.scope, currentCollaborationScope()))
              rejectReq(review);
          },
        });
      }
    },
    [rejectReq, request],
  );

  return (
    <Animated.View
      entering={FadeInDown.delay(index * 40)
        .springify()
        .damping(18)}
      layout={Layout.springify()}
      style={styles.cardCol}
    >
      <JoinRequestCard
        request={request}
        onApprove={handleApprove}
        onReject={handleReject}
        isApproving={isApproving}
        isRejecting={isRejecting}
      />
    </Animated.View>
  );
}

// ─── STYLES ──────────────────────────────────────────────────

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'transparent' },
  scrollView: { flex: 1 },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
  },
  loadingText: { fontSize: 13, fontWeight: '600' },

  // Header Bar
  headerBar: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(128,128,128,0.16)',
    zIndex: 10,
  },
  headerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  desktopHeaderInner: {
    maxWidth: 1300,
    alignSelf: 'center',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(128,128,128,0.18)',
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(128,128,128,0.18)',
  },
  headerTitle: {
    ...typeScale.title,
    fontSize: 20,
    fontWeight: '700',
  },
  headerSub: {
    ...typeScale.caption,
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },

  // Main Scroll Body
  scrollContent: {
    paddingTop: 16,
    paddingHorizontal: 16,
  },
  desktopScrollContent: {
    maxWidth: 1300,
    alignSelf: 'center',
    width: '100%',
    paddingHorizontal: 24,
  },
  mainWrapper: {
    gap: 14,
  },

  // Bento Metrics Row
  bentoMetricsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  bentoTile: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'space-between',
  },
  bentoTileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  tileIconWrap: {
    width: 24,
    height: 24,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileLabel: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  tileValue: {
    ...typeScale.title,
    fontSize: 20,
    fontWeight: '700',
  },
  tileSub: {
    ...typeScale.micro,
    marginTop: 2,
  },

  // Sections
  sectionsContainer: {
    gap: 20,
  },
  sectionBlock: {
    gap: 12,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  sectionTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionIndicatorDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  sectionHeading: {
    ...typeScale.body,
    fontWeight: '700',
  },
  countBadge: {
    backgroundColor: 'rgba(128,128,128,0.14)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  countBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },

  // Cards Grid
  cardsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  cardCol: {
    flex: 1,
    minWidth: Platform.OS === 'web' ? 360 : '100%',
  },

  // Individual Request Card
  card: {
    gap: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconAura: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardHeaderInfo: {
    flex: 1,
    gap: 2,
  },
  badgeRow: {
    flexDirection: 'row',
  },
  typeBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  typeBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  tripTitle: {
    ...typeScale.body,
    fontWeight: '700',
  },

  // Sender details
  senderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 2,
  },
  senderLabel: {
    ...typeScale.micro,
  },
  senderName: {
    ...typeScale.body,
    fontSize: 14,
    fontWeight: '600',
  },

  // Message Block
  messageBox: {
    padding: 10,
    borderRadius: 12,
  },
  messageText: {
    ...typeScale.caption,
    fontStyle: 'italic',
    lineHeight: 17,
  },

  // Action Buttons
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: radius.button,
  },
  acceptBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  approveBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  declineBtn: {
    backgroundColor: 'transparent',
    borderWidth: 1,
  },
  declineBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
