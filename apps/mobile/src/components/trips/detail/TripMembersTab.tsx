import { captureInvitationReview } from '../../../hooks/useCollaborationScope';
import GlobalLoader from '../../common/GlobalLoader';
import AppIcon from '../../common/AppIcon';
import React from 'react';
import { View, Text, TextInput, Platform, Pressable } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { format } from 'date-fns';
import { appAlert } from '../../../utils/dialog';
import { GlassCard } from '../../ui/GlassCard';
import { Badge } from '../../ui/Badge';
import { MemberRow } from './TripControls';
import { type TripDetails } from './useTripDetails';

export const TripMembersTab = ({
  styles,
  theme,
  members,
  cs,
  settlementData,
  settlementBalancesAvailable,
  isTripAdmin,
  pendingRequests,
  approveRequest,
  isApproving,
  rejectRequest,
  isRejecting,
  trip,
  handleShareInvite,
  setShowInviteFriendModal,
  handleInvite,
  searchQuery,
  setSearchQuery,
  isSearching,
  searchResults,
  isAddingMember,
  addTripMember,
  id,
}: Pick<
  TripDetails,
  | 'styles'
  | 'theme'
  | 'members'
  | 'cs'
  | 'settlementData'
  | 'settlementBalancesAvailable'
  | 'isTripAdmin'
  | 'pendingRequests'
  | 'approveRequest'
  | 'isApproving'
  | 'rejectRequest'
  | 'isRejecting'
  | 'trip'
  | 'handleShareInvite'
  | 'setShowInviteFriendModal'
  | 'handleInvite'
  | 'searchQuery'
  | 'setSearchQuery'
  | 'isSearching'
  | 'searchResults'
  | 'isAddingMember'
  | 'addTripMember'
  | 'id'
>) => (
  <View style={styles.tabContent}>
    <View style={{ marginBottom: 24 }}>
      <Text
        style={[
          styles.sectionHeader,
          { marginBottom: 16, color: theme.colors.textPrimary },
        ]}
      >
        Travelers ({members.length})
      </Text>
      <View style={Platform.OS === 'web' ? styles.webGrid : { gap: 16 }}>
        {members.map((member: any) => (
          <View
            key={member.userId}
            style={Platform.OS === 'web' ? styles.webGridItem : {}}
          >
            <MemberRow
              member={member}
              currencySymbol={cs}
              settlementTransactions={settlementData?.settlement?.transactions}
              settlementBalancesAvailable={settlementBalancesAvailable}
            />
          </View>
        ))}
      </View>
    </View>

    {/* Join Requests */}
    {isTripAdmin && pendingRequests && pendingRequests.length > 0 && (
      <GlassCard
        style={[styles.membersCard, { borderColor: theme.colors.primary }]}
        intensity={theme.isDark ? 12 : 6}
      >
        <Text
          style={[styles.sectionHeader, { color: theme.colors.textPrimary }]}
        >
          Requests ({pendingRequests.length})
        </Text>
        {pendingRequests.map((req: any, idx: number) => (
          <View key={req._id}>
            <View style={styles.requestRow}>
              <View
                style={[
                  styles.requestAvatar,
                  { backgroundColor: theme.colors.primaryBg },
                ]}
              >
                <Text
                  style={[
                    styles.requestAvatarText,
                    { color: theme.colors.primary },
                  ]}
                >
                  {req.userName.charAt(0)}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.requestName,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  {req.userName}
                </Text>
                <Text
                  style={[
                    styles.requestSub,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  Requested to join
                </Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable
                  style={[
                    styles.reqBtn,
                    { backgroundColor: theme.colors.success },
                  ]}
                  onPress={() => {
                    const review = captureInvitationReview(req);
                    if (review) approveRequest(review);
                  }}
                  disabled={isApproving}
                >
                  <Text style={styles.reqBtnText}>Accept</Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.reqBtn,
                    { backgroundColor: theme.colors.danger },
                  ]}
                  onPress={() => {
                    const review = captureInvitationReview(req);
                    if (review) rejectRequest(review);
                  }}
                  disabled={isRejecting}
                >
                  <Text style={styles.reqBtnText}>Deny</Text>
                </Pressable>
              </View>
            </View>
            {idx < pendingRequests.length - 1 && (
              <View
                style={[
                  styles.divider,
                  { backgroundColor: theme.colors.borderLight },
                ]}
              />
            )}
          </View>
        ))}
      </GlassCard>
    )}

    {/* Invite Card */}
    {trip.inviteCode ? (
      <GlassCard
        style={[styles.memberCard, { marginTop: 8 }]}
        intensity={theme.isDark ? 12 : 6}
      >
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
          }}
        >
          <Pressable
            onLongPress={async () => {
              await Clipboard.setStringAsync(trip.inviteCode);
              appAlert('Copied!');
            }}
          >
            <Text
              style={[
                styles.inviteLabel,
                { color: theme.colors.textSecondary },
              ]}
            >
              Invite Code
            </Text>
            <Text
              style={[
                styles.inviteCode,
                {
                  color: theme.colors.textPrimary,
                  marginTop: 8,
                  marginBottom: 4,
                },
              ]}
            >
              {trip.inviteCode}
            </Text>
            <Text style={{ fontSize: 12, color: theme.colors.textTertiary }}>
              Tap to copy
            </Text>
            {trip.inviteCodeExpiresAt && (
              <Text
                style={{
                  fontSize: 12,
                  color: theme.colors.textTertiary,
                  marginTop: 4,
                }}
              >
                Valid until{' '}
                {format(new Date(trip.inviteCodeExpiresAt), 'MMM d, h:mm a')}
              </Text>
            )}
          </Pressable>
          <Pressable
            style={[
              styles.inviteShareBtn,
              { backgroundColor: theme.colors.primaryBg },
            ]}
            onPress={handleShareInvite}
          >
            <AppIcon name="share-2" size={18} color={theme.colors.primary} />
          </Pressable>
        </View>
        <Pressable
          style={[
            styles.primaryButton,
            { backgroundColor: theme.colors.primary, marginTop: 16 },
          ]}
          onPress={() => setShowInviteFriendModal(true)}
        >
          <Text style={styles.primaryButtonText}>+ Invite Friends</Text>
        </Pressable>
      </GlassCard>
    ) : (
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Pressable
          style={[
            styles.addStopBtn,
            { borderColor: theme.colors.border, flex: 1 },
          ]}
          onPress={handleInvite}
        >
          <Text style={[styles.addStopText, { color: theme.colors.primary }]}>
            Generate Link
          </Text>
        </Pressable>
        <Pressable
          style={[
            styles.addStopBtn,
            {
              borderColor: theme.colors.primary,
              backgroundColor: theme.colors.primary,
              flex: 1,
            },
          ]}
          onPress={() => setShowInviteFriendModal(true)}
        >
          <Text style={[styles.addStopText, { color: theme.colors.surface }]}>
            Invite Friends
          </Text>
        </Pressable>
      </View>
    )}

    {/* Manual Search */}
    <Text
      style={[
        styles.sectionHeader,
        { marginTop: 24, color: theme.colors.textPrimary },
      ]}
    >
      Add Manually
    </Text>
    <GlassCard style={styles.searchWrap} intensity={theme.isDark ? 10 : 5}>
      <AppIcon name="search" size={16} color={theme.colors.textTertiary} />
      <TextInput
        style={[styles.searchInput, { color: theme.colors.textPrimary }]}
        placeholder="Search by email or name..."
        placeholderTextColor={theme.colors.textTertiary}
        value={searchQuery}
        onChangeText={setSearchQuery}
      />
    </GlassCard>

    {isSearching && (
      <GlobalLoader
        variant="inline"
        color={theme.colors.primary}
        style={{ marginTop: 16 }}
      />
    )}

    {searchResults.length > 0 && (
      <View style={{ marginTop: 16, gap: 12 }}>
        {searchResults.map((usr: any) => {
          const isAlreadyMember = members.some(
            (m: any) => m.userId === usr._id && m.isActive,
          );
          return (
            <GlassCard
              key={usr._id}
              style={styles.searchResultCard}
              intensity={theme.isDark ? 8 : 4}
            >
              <View
                style={[
                  styles.requestAvatar,
                  { backgroundColor: theme.colors.primaryBg },
                ]}
              >
                <Text
                  style={[
                    styles.requestAvatarText,
                    { color: theme.colors.primary },
                  ]}
                >
                  {usr.displayName.charAt(0)}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.requestName,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  {usr.displayName}
                </Text>
                <Text
                  style={[
                    styles.requestSub,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {usr.email}
                </Text>
              </View>
              {isAlreadyMember ? (
                <Badge label="Joined" variant="success" />
              ) : (
                <Pressable
                  style={[
                    styles.reqBtn,
                    { backgroundColor: theme.colors.primary },
                  ]}
                  disabled={isAddingMember}
                  onPress={() =>
                    addTripMember(
                      { tripId: id, userId: usr._id },
                      {
                        onSuccess: () => {
                          setSearchQuery('');
                          appAlert('Added!');
                        },
                      },
                    )
                  }
                >
                  <Text style={styles.reqBtnText}>Add</Text>
                </Pressable>
              )}
            </GlassCard>
          );
        })}
      </View>
    )}
  </View>
);
