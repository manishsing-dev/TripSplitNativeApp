// app/(app)/invitations.tsx
import React, { useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Platform,
  useWindowDimensions,
  Pressable,
  RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, Stack } from 'expo-router';
import Animated, { FadeInDown, Layout } from 'react-native-reanimated';

import GlobalLoader from '../../components/common/GlobalLoader';
import AppIcon from '../../components/common/AppIcon';
import { GlobalBackground } from '../../components/ui/GlobalBackground';
import { Card } from '../../components/ui/Card';
import { Avatar } from '../../components/ui/Avatar';
import { EmptyState } from '../../components/ui/EmptyState';
import { typeScale, radius } from '@tripsplit/design-system';
import {
  usePendingInvitations,
  useAcceptInvitation,
  useDeclineInvitation,
} from '../../hooks/useInvitations';
import {
  captureInvitationReview,
  currentCollaborationScope,
} from '../../hooks/useCollaborationScope';
import { sameInboxScope } from '../../utils/collaborationInbox';
import { useTheme } from '../../providers/ThemeProvider';
import { useResponsive } from '../../hooks/useResponsive';
import { showToast } from '../../utils/toast';
import { showConfirmDialog } from '../../utils/dialog';
import { haptics } from '../../utils/haptics';
import { format } from 'date-fns';
import type { Theme } from '../../theme';

interface Invitation {
  _id: string;
  tripTitle?: string;
  fromName?: string;
  message?: string;
  status: string;
  tripId?: {
    _id: string;
    title: string;
    coverImage?: string;
    startDate?: string;
    endDate?: string;
    status?: string;
  };
  fromUserId?: { displayName?: string; photoURL?: string; email?: string };
  fromUser?: { displayName?: string; photoURL?: string; email?: string };
  createdAt?: string;
  updatedAt?: string;
}

export default function InvitationsScreen() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const router = useRouter();

  const isDesktop = width >= 860;

  const {
    data: invitations,
    isLoading,
    isError,
    isRefetching,
    refetch,
  } = usePendingInvitations();
  const { mutate: acceptInv, isPending: isAccepting } = useAcceptInvitation();
  const { mutate: declineInv, isPending: isDeclining } = useDeclineInvitation();
  const isResponding = isAccepting || isDeclining;

  // Pending invites from canonical system
  const pendingInvites: Invitation[] = useMemo(() => {
    if (!invitations) return [];
    const list = Array.isArray(invitations)
      ? invitations
      : (invitations as any)?.invitations || [];
    return list.filter((i: any) => i.status === 'pending');
  }, [invitations]);

  const handleAction = useCallback(
    (item: Invitation, action: 'accept' | 'decline') => {
      const review = captureInvitationReview(item);
      if (!review) {
        showToast.warning(
          'Invitation unavailable',
          'Refresh the current inbox.',
        );
        return;
      }
      haptics.medium();

      const confirmAction = () => {
        if (!sameInboxScope(review.scope, currentCollaborationScope())) return;
        if (action === 'accept') {
          acceptInv(review, {
            onSuccess: () => {
              if (!sameInboxScope(review.scope, currentCollaborationScope()))
                return;
              haptics.success();
              const destTripId = review.tripId;
              showToast.success(
                'Trip Joined Successfully',
                "You're now part of this expedition",
                destTripId
                  ? {
                      action: {
                        label: 'Open Trip',
                        onPress: () =>
                          router.push(`/(app)/trips/${destTripId}` as any),
                      },
                    }
                  : undefined,
              );
              if (destTripId) {
                router.push(`/(app)/trips/${destTripId}` as any);
              }
            },
            onError: (error: any) => {
              showToast.fromError(error, 'Failed to accept invitation');
            },
          });
        } else {
          declineInv(review, {
            onSuccess: () => {
              haptics.success();
              showToast.info(
                'Invitation Declined',
                'The trip invitation was declined.',
              );
            },
            onError: (error: any) => {
              showToast.fromError(error, 'Failed to decline invitation');
            },
          });
        }
      };

      if (action === 'decline') {
        if (Platform.OS === 'web') {
          if (
            typeof window !== 'undefined' &&
            window.confirm(
              'Are you sure you want to decline this trip invitation?',
            )
          ) {
            confirmAction();
          }
        } else {
          showConfirmDialog({
            title: 'Decline Invitation',
            message: 'Are you sure you want to decline this invitation?',
            confirmLabel: 'Decline',
            destructive: true,
            onConfirm: confirmAction,
          });
        }
      } else {
        confirmAction();
      }
    },
    [acceptInv, declineInv, router],
  );

  const renderItem = ({ item, index }: { item: Invitation; index: number }) => {
    const inviterName =
      item.fromUserId?.displayName ||
      item.fromUser?.displayName ||
      item.fromName ||
      'Trip Organizer';
    const inviterPhoto = item.fromUserId?.photoURL || item.fromUser?.photoURL;
    const tripTitle =
      item.tripId?.title || item.tripTitle || 'Untitled Expedition';

    return (
      <Animated.View
        entering={FadeInDown.delay(index * 30)
          .springify()
          .damping(18)}
        layout={Layout.springify()}
        style={styles.cardCol}
      >
        <Card variant="outlined" padding={16} style={styles.invitationCard}>
          {/* Card Top: Type Pill & Icon */}
          <View style={styles.cardHeader}>
            <View
              style={[
                styles.iconAura,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <AppIcon name="mail" size={18} color={theme.colors.accent} />
            </View>

            <View style={styles.headerTextGroup}>
              <View style={styles.badgeRow}>
                <View
                  style={[
                    styles.typeBadge,
                    { backgroundColor: `${theme.colors.accent}1A` },
                  ]}
                >
                  <Text style={styles.typeBadgeText}>TRIP INVITATION</Text>
                </View>
              </View>
              <Text
                style={[
                  typeScale.body,
                  { color: theme.colors.textPrimary, fontWeight: '700' },
                ]}
                numberOfLines={1}
              >
                {tripTitle}
              </Text>
              {item.tripId?.startDate && item.tripId?.endDate && (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    marginTop: 4,
                  }}
                >
                  <AppIcon
                    name="calendar"
                    size={12}
                    color={theme.colors.accent}
                  />
                  <Text
                    style={[
                      typeScale.caption,
                      { color: theme.colors.textSecondary, fontWeight: '500' },
                    ]}
                  >
                    {format(new Date(item.tripId.startDate), 'MMM d')} –{' '}
                    {format(new Date(item.tripId.endDate), 'MMM d, yyyy')}
                  </Text>
                </View>
              )}
            </View>
          </View>

          {/* Inviter Identity */}
          <View
            style={[
              styles.inviterBlock,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <Avatar
              url={inviterPhoto}
              fallback={inviterName.charAt(0).toUpperCase()}
              size="md"
            />
            <View style={{ flex: 1, gap: 1 }}>
              <Text
                style={[typeScale.micro, { color: theme.colors.textTertiary }]}
              >
                Invited by
              </Text>
              <Text
                style={[
                  typeScale.body,
                  {
                    fontSize: 14,
                    color: theme.colors.textPrimary,
                    fontWeight: '700',
                  },
                ]}
                numberOfLines={1}
              >
                {inviterName}
              </Text>
            </View>
          </View>

          {/* Optional Message */}
          {item.message ? (
            <View
              style={[
                styles.messageBox,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <AppIcon
                name="message-square"
                size={13}
                color={theme.colors.textTertiary}
              />
              <Text
                style={[
                  styles.messageText,
                  { color: theme.colors.textSecondary },
                ]}
                numberOfLines={3}
              >
                "{item.message}"
              </Text>
            </View>
          ) : null}

          {/* Actions */}
          <View style={styles.actionRow}>
            <Pressable
              onPress={() => handleAction(item, 'accept')}
              disabled={isResponding}
              style={({ pressed }) => [
                styles.actionBtn,
                styles.acceptBtn,
                pressed && { opacity: 0.88, transform: [{ scale: 0.98 }] },
              ]}
            >
              <AppIcon name="check" size={14} color={theme.colors.accentOn} />
              <Text style={styles.acceptBtnText}>Accept & Join</Text>
            </Pressable>

            <Pressable
              onPress={() => handleAction(item, 'decline')}
              disabled={isResponding}
              style={({ pressed }) => [
                styles.actionBtn,
                styles.declineBtn,
                { borderColor: theme.colors.border },
                pressed && { opacity: 0.88, transform: [{ scale: 0.98 }] },
              ]}
            >
              <AppIcon name="x" size={14} color={theme.colors.negative} />
              <Text style={styles.declineBtnText}>Decline</Text>
            </Pressable>
          </View>
        </Card>
      </Animated.View>
    );
  };

  if (isLoading && !isRefetching) {
    return (
      <GlobalBackground>
        <View style={styles.loadingContainer}>
          <GlobalLoader
            variant="inline"
            size="large"
            color={theme.colors.primary}
          />
          <Text
            style={[styles.loadingSub, { color: theme.colors.textSecondary }]}
          >
            Checking pending invitations…
          </Text>
        </View>
      </GlobalBackground>
    );
  }

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: false }} />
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
                styles.headerBtn,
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
                Pending Invitations
              </Text>
              <Text
                style={[styles.headerSub, { color: theme.colors.textTertiary }]}
              >
                {pendingInvites.length} pending trip request
                {pendingInvites.length !== 1 ? 's' : ''}
              </Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            <Pressable
              onPress={() => {
                haptics.light();
                refetch();
              }}
              style={({ pressed }) => [
                styles.headerBtn,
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
      <View
        style={[styles.mainWrapper, isDesktop && styles.desktopMainWrapper]}
      >
        {/* Top Bento Status Tile */}
        {pendingInvites.length > 0 && (
          <Card variant="outlined" padding={16} style={styles.overviewTile}>
            <View style={styles.overviewTopRow}>
              <View
                style={[
                  styles.overviewIconWrap,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderColor: theme.colors.border,
                    borderWidth: 1,
                  },
                ]}
              >
                <AppIcon name="inbox" size={16} color={theme.colors.accent} />
              </View>
              <Text style={styles.overviewTag}>EXPEDITION ACCESS</Text>
            </View>
            <Text
              style={[
                typeScale.body,
                { color: theme.colors.textPrimary, fontWeight: '700' },
              ]}
            >
              You have {pendingInvites.length} trip invite
              {pendingInvites.length !== 1 ? 's' : ''} awaiting your response
            </Text>
            <Text
              style={[typeScale.caption, { color: theme.colors.textTertiary }]}
            >
              Accepting will grant you full access to trip itineraries, group
              chats, and expense split tracking.
            </Text>
          </Card>
        )}

        <FlatList
          data={pendingInvites}
          keyExtractor={item => item._id}
          renderItem={renderItem}
          numColumns={isDesktop ? 2 : 1}
          key={isDesktop ? 'desktop-grid' : 'mobile-list'}
          columnWrapperStyle={
            isDesktop ? styles.desktopColumnWrapper : undefined
          }
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: insets.bottom + 90 },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => {
                haptics.light();
                refetch();
              }}
              tintColor={theme.colors.primary}
              colors={[theme.colors.primary]}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <EmptyState
                icon="📬"
                title={
                  isError
                    ? 'Invitations unavailable'
                    : isRefetching
                      ? 'Refreshing invitations'
                      : 'No Pending Invitations'
                }
                description={
                  isError
                    ? 'Refresh the current account inbox before taking action.'
                    : isRefetching
                      ? 'Checking current invitations…'
                      : 'You are all caught up! New group trip invitations from your travel companions will appear here.'
                }
                actionLabel={
                  isError ? 'Retry' : isRefetching ? undefined : 'Explore Trips'
                }
                onAction={
                  isError
                    ? () => {
                        refetch();
                      }
                    : isRefetching
                      ? undefined
                      : () => router.replace('/(app)/(tabs)/home')
                }
              />
            </View>
          }
        />
      </View>
    </View>
  );
}

// ─── STYLES ──────────────────────────────────────────────────

function createStyles(theme: Theme) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: 'transparent',
    },
    loadingContainer: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 32,
      gap: 10,
    },
    loadingSub: {
      fontSize: 13,
      fontWeight: '600',
    },

    // Header Bar
    headerBar: {
      paddingHorizontal: 16,
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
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
    headerBtn: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.colors.border,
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

    // Main Container
    mainWrapper: {
      flex: 1,
      paddingTop: 14,
      paddingHorizontal: 16,
      gap: 14,
    },
    desktopMainWrapper: {
      maxWidth: 1300,
      alignSelf: 'center',
      width: '100%',
      paddingHorizontal: 24,
    },

    // Bento Overview Tile
    overviewTile: {
      gap: 6,
    },
    overviewTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 2,
    },
    overviewIconWrap: {
      width: 28,
      height: 28,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    overviewTag: {
      fontSize: 10,
      fontWeight: '700',
      color: theme.colors.accent,
      letterSpacing: 0.6,
    },

    // List & Grid
    listContent: {
      gap: 12,
      paddingTop: 4,
    },
    desktopColumnWrapper: {
      gap: 12,
    },
    cardCol: {
      flex: 1,
    },
    emptyWrap: {
      paddingTop: 40,
    },

    // Invitation Card
    invitationCard: {
      gap: 12,
    },
    cardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    iconAura: {
      width: 40,
      height: 40,
      borderRadius: 12,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerTextGroup: {
      flex: 1,
      gap: 3,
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
      fontSize: 9.5,
      fontWeight: '700',
      color: theme.colors.accent,
      letterSpacing: 0.6,
    },

    // Inviter Identity Box
    inviterBlock: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 10,
      borderRadius: 12,
      borderWidth: 1,
    },

    // Message
    messageBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 10,
      borderRadius: 12,
      borderWidth: 1,
    },
    messageText: {
      ...typeScale.caption,
      fontStyle: 'italic',
      flex: 1,
      lineHeight: 17,
    },

    // Actions
    actionRow: {
      flexDirection: 'row',
      gap: 8,
      marginTop: 2,
    },
    actionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 10,
      borderRadius: radius.button,
    },
    acceptBtn: {
      flex: 1.4,
      backgroundColor: theme.colors.accent,
    },
    acceptBtnText: {
      color: theme.colors.accentOn,
      fontSize: 13,
      fontWeight: '700',
    },
    declineBtn: {
      flex: 1,
      backgroundColor: 'transparent',
      borderWidth: 1,
    },
    declineBtnText: {
      color: theme.colors.negative,
      fontSize: 13,
      fontWeight: '700',
    },
  });
}
