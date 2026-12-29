// components/friends/FriendSidebar.tsx
import React, { useState, useCallback, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  Platform,
  Pressable,
  TextInput,
} from 'react-native';
import { appAlert } from '../../utils/dialog';
import { BottomSheet } from '../ui/BottomSheet';
import Animated, {
  Easing,
  FadeIn,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../../providers/ThemeProvider';
import { haptics } from '../../utils/haptics';

import { EmptyState } from '../ui/EmptyState';
import { Avatar } from '../ui/Avatar';
import { TripTabs } from '../ui/TripTabs';
import AppIcon from '../common/AppIcon';

import { FilterBar, FilterOption } from './FilterBar';
import { PremiumFriendCard } from './PremiumFriendCard';
import { RequestCard } from './RequestCard';
import { SearchUserCard } from './SearchUserCard';
import { SponsoredFriendCard } from '../ads/SponsoredFriendCard';
import { useAds } from '../../hooks/useAds';
import { insertAdsIntoList, isAdItem } from '../../utils/insertAdsIntoList';

import {
  useFriends,
  usePendingRequests,
  useFriendSuggestions,
  useAcceptFriendRequest,
  useDeclineFriendRequest,
  useRemoveFriend,
  useSendFriendRequest,
  useSearchUsers,
  useBlockFriend,
  useMuteFriend,
} from '../../hooks/useFriends';
import { useAuthStore } from '../../stores/auth.store';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';

import type { Theme } from '../../theme';

interface FriendSidebarProps {
  selectedUserId: string | null;
  onSelectFriend: (userId: string) => void;
  onRequestModal: (user: any) => void;
}

type TabId = 0 | 1 | 2;

const DANGER = '#EF4444';

// ─── Helpers ─────────────────────────────────────────────────
function hairlineFor(theme: Theme) {
  return theme.colors.border;
}

// ─── Search field ────────────────────────────────────────────
function SearchField({
  value,
  onChangeText,
  placeholder,
}: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
}) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);

  return (
    <View
      style={[
        fieldStyles.box,
        {
          backgroundColor: theme.colors.surfaceElevated,
          borderColor: focused ? theme.colors.accent : theme.colors.border,
        },
      ]}
    >
      <AppIcon
        name="search"
        size={16}
        color={focused ? theme.colors.accent : theme.colors.textTertiary}
      />
      <TextInput
        style={[
          fieldStyles.input,
          { color: theme.colors.textPrimary },
          Platform.select({ web: { outlineStyle: 'none' } as any }),
        ]}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.textTertiary}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        accessibilityLabel={placeholder}
      />
      {value.length > 0 && (
        <Pressable
          onPress={() => onChangeText('')}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
        >
          <AppIcon name="x" size={14} color={theme.colors.textTertiary} />
        </Pressable>
      )}
    </View>
  );
}

const fieldStyles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
  },
  input: { flex: 1, fontSize: 14, fontWeight: '500', padding: 0 },
});

// ─── Loading skeleton ────────────────────────────────────────
function SkeletonList({ rows = 5 }: { rows?: number }) {
  const theme = useTheme();
  const pulse = useSharedValue(0.55);

  useEffect(() => {
    pulse.value = withRepeat(
      withTiming(1, { duration: 850, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
    return () => cancelAnimation(pulse);
  }, [pulse]);

  const animated = useAnimatedStyle(() => ({ opacity: pulse.value }));
  const bone = theme.isDark ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.07)';

  return (
    <Animated.View style={[{ gap: 10 }, animated]} accessibilityLabel="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <View
          key={i}
          style={[
            skeletonStyles.row,
            {
              borderColor: hairlineFor(theme),
              backgroundColor: theme.colors.surface,
            },
          ]}
        >
          <View style={[skeletonStyles.avatar, { backgroundColor: bone }]} />
          <View style={{ flex: 1, gap: 8 }}>
            <View
              style={[
                skeletonStyles.line,
                { width: '55%', backgroundColor: bone },
              ]}
            />
            <View
              style={[
                skeletonStyles.line,
                { width: '32%', height: 8, backgroundColor: bone },
              ]}
            />
          </View>
        </View>
      ))}
    </Animated.View>
  );
}

const skeletonStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  line: { height: 11, borderRadius: 6 },
});

// ─── Manage sheet (replaces window.prompt / Alert list) ──────
function ManageFriendSheet({
  friend,
  onClose,
  onMute,
  onBlock,
  onRemove,
}: {
  friend: any | null;
  onClose: () => void;
  onMute: () => void;
  onBlock: () => void;
  onRemove: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [confirm, setConfirm] = useState<'block' | 'remove' | null>(null);

  useEffect(() => {
    setConfirm(null);
  }, [friend?.userId]);

  const hairline = hairlineFor(theme);
  const name: string = friend?.displayName || 'this person';

  const actions = [
    {
      key: 'mute',
      icon: 'bell-off',
      title: 'Mute activity',
      sub: 'Stop seeing their updates',
      danger: false,
      onPress: onMute,
    },
    {
      key: 'block',
      icon: 'slash',
      title: 'Block',
      sub: 'They can no longer contact you',
      danger: true,
      onPress: () => setConfirm('block'),
    },
    {
      key: 'remove',
      icon: 'user-minus',
      title: 'Remove friend',
      sub: 'Take them off your companions',
      danger: true,
      onPress: () => setConfirm('remove'),
    },
  ];

  return (
    <BottomSheet
      visible={!!friend}
      onClose={onClose}
      title={
        confirm
          ? confirm === 'block'
            ? `Block ${name}?`
            : `Remove ${name}?`
          : name
      }
      subtitle={confirm ? undefined : 'Manage this companion'}
      snapPoints={['48%', '65%']}
      scrollable
      testID="friend-manage-sheet"
    >
      {friend && (
        <View>
          {confirm ? (
            <View style={{ gap: 14, paddingBottom: 8 }}>
              <Text
                style={[
                  sheetStyles.confirmBody,
                  { color: theme.colors.textSecondary },
                ]}
              >
                {confirm === 'block'
                  ? 'They will no longer be able to contact you or see your activity.'
                  : 'They will be removed from your companions. You can add them again later.'}
              </Text>
              <View style={sheetStyles.confirmRow}>
                <Pressable
                  onPress={() => setConfirm(null)}
                  style={({ pressed }) => [
                    sheetStyles.btn,
                    { borderColor: hairline, borderWidth: 1 },
                    pressed && { opacity: 0.75 },
                  ]}
                  accessibilityRole="button"
                >
                  <Text
                    style={[
                      sheetStyles.btnText,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    Cancel
                  </Text>
                </Pressable>
                <Pressable
                  onPress={confirm === 'block' ? onBlock : onRemove}
                  style={({ pressed }) => [
                    sheetStyles.btn,
                    { backgroundColor: DANGER },
                    pressed && { opacity: 0.85 },
                  ]}
                  accessibilityRole="button"
                >
                  <Text style={[sheetStyles.btnText, { color: '#FFFFFF' }]}>
                    {confirm === 'block' ? 'Block' : 'Remove'}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <>
              <View style={sheetStyles.header}>
                <Avatar
                  url={friend.photoURL}
                  fallback={name.charAt(0).toUpperCase()}
                  size="md"
                />
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      sheetStyles.name,
                      { color: theme.colors.textPrimary },
                    ]}
                    numberOfLines={1}
                  >
                    {name}
                  </Text>
                  <Text
                    style={[
                      sheetStyles.sub,
                      { color: theme.colors.textTertiary },
                    ]}
                  >
                    {friend.email || 'Companion'}
                  </Text>
                </View>
              </View>

              <View
                style={[sheetStyles.divider, { backgroundColor: hairline }]}
              />

              {actions.map(a => (
                <Pressable
                  key={a.key}
                  onPress={() => {
                    haptics.light();
                    a.onPress();
                  }}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    sheetStyles.action,
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <View
                    style={[
                      sheetStyles.actionIcon,
                      {
                        backgroundColor: a.danger
                          ? 'rgba(239,68,68,0.10)'
                          : theme.colors.surfaceElevated,
                      },
                    ]}
                  >
                    <AppIcon
                      name={a.icon as any}
                      size={16}
                      color={a.danger ? DANGER : theme.colors.textSecondary}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        sheetStyles.actionTitle,
                        {
                          color: a.danger ? DANGER : theme.colors.textPrimary,
                        },
                      ]}
                    >
                      {a.title}
                    </Text>
                    <Text
                      style={[
                        sheetStyles.actionSub,
                        { color: theme.colors.textTertiary },
                      ]}
                    >
                      {a.sub}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </>
          )}
        </View>
      )}
    </BottomSheet>
  );
}

const sheetStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
  },
  sheet: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingBottom: 12,
  },
  name: { fontSize: 16, fontWeight: '800', letterSpacing: -0.3 },
  sub: { fontSize: 12, fontWeight: '500', marginTop: 1 },
  divider: { height: StyleSheet.hairlineWidth, marginBottom: 6 },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  actionIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionTitle: { fontSize: 14, fontWeight: '700' },
  actionSub: { fontSize: 12, fontWeight: '500', marginTop: 1 },
  confirmTitle: { fontSize: 17, fontWeight: '800', letterSpacing: -0.3 },
  confirmBody: { fontSize: 13, fontWeight: '500', lineHeight: 19 },
  confirmRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  btn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { fontSize: 14, fontWeight: '700' },
});

// ─── Main component ──────────────────────────────────────────
export function FriendSidebar({
  selectedUserId,
  onSelectFriend,
  onRequestModal,
}: FriendSidebarProps) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useAuthStore();
  const { isAdFree } = useAds();

  const [activeTab, setActiveTab] = useState<TabId>(0);
  // Separate inputs: filtering your friends is not the same as searching everyone.
  const [friendQuery, setFriendQuery] = useState('');
  const [findQuery, setFindQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterOption>('All');
  const [refreshing, setRefreshing] = useState(false);
  const [managing, setManaging] = useState<any | null>(null);

  const debouncedFriendQuery = useDebouncedValue(friendQuery.trim());
  const debouncedFindQuery = useDebouncedValue(findQuery.trim());

  // Queries
  const {
    data: friends = [],
    isLoading: friendsLoading,
    refetch: refetchFriends,
  } = useFriends(debouncedFriendQuery || undefined);
  const {
    data: requests = [],
    isLoading: requestsLoading,
    refetch: refetchRequests,
  } = usePendingRequests();
  const { data: suggestions = [] } = useFriendSuggestions({
    enabled: activeTab === 2,
  });
  const { data: searchResults = [], isFetching: searchFetching } =
    useSearchUsers(debouncedFindQuery, 0);

  // Mutations
  const accept = useAcceptFriendRequest();
  const decline = useDeclineFriendRequest();
  const { mutate: removeFriend } = useRemoveFriend();
  const { mutate: blockFriend } = useBlockFriend();
  const { mutate: muteFriend } = useMuteFriend();
  const { isPending: sending } = useSendFriendRequest();

  const isProcessing = useCallback(
    (id: string) =>
      (accept.isPending && (accept as any).variables === id) ||
      (decline.isPending && (decline as any).variables === id),
    [accept, decline],
  );

  const me = user?.firebaseUid;
  const pendingCount = requests.filter(
    (r: any) => r.status === 'pending' && r.toUserId === me,
  ).length;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    haptics.light();
    await Promise.all([refetchFriends(), refetchRequests()]);
    setRefreshing(false);
  }, [refetchFriends, refetchRequests]);

  // ─── Friend management ───
  const notify = (title: string, message: string) => {
    if (Platform.OS !== 'web') appAlert(title, message);
  };

  const runManage = (kind: 'mute' | 'block' | 'remove') => {
    const target = managing;
    if (!target) return;
    const done = (title: string, message: string) => {
      setManaging(null);
      notify(title, message);
    };
    if (kind === 'mute') {
      muteFriend(target.userId, {
        onSuccess: () => done('Muted', `${target.displayName} has been muted.`),
      });
    } else if (kind === 'block') {
      blockFriend(target.userId, {
        onSuccess: () =>
          done('Blocked', `${target.displayName} has been blocked.`),
      });
    } else {
      removeFriend(target.userId, {
        onSuccess: () =>
          done('Removed', `${target.displayName} has been removed.`),
      });
    }
  };

  // ─── Friends filter ───
  const filteredFriends = useMemo(() => {
    if (!friends || friends.length === 0) return [];
    if (activeFilter === 'Favorites')
      return friends.filter((f: any) => f.isFavorite);
    if (activeFilter === 'Online')
      return friends.filter((f: any) => f.isOnline);
    if (activeFilter === 'Recent') {
      return [...friends].sort(
        (a: any, b: any) => (b.lastActivity || 0) - (a.lastActivity || 0),
      );
    }
    if (activeFilter === 'Most Active') {
      return [...friends].sort(
        (a: any, b: any) =>
          (b.totalSharedTrips || b.tripsTogether || 0) -
          (a.totalSharedTrips || a.tripsTogether || 0),
      );
    }
    return friends;
  }, [friends, activeFilter]);

  const refreshControl = (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={onRefresh}
      tintColor={theme.colors.accent}
      colors={[theme.colors.accent]}
    />
  );

  // ─── Friends tab ───
  const renderFriendsList = () => {
    if (friendsLoading && !refreshing) return <SkeletonList />;

    if (filteredFriends.length === 0) {
      const hasQuery = friendQuery.trim().length > 0;
      const hasFilter = activeFilter !== 'All';
      return (
        <EmptyState
          icon="👥"
          title={hasQuery || hasFilter ? 'No matches' : 'No companions yet'}
          description={
            hasQuery
              ? `Nobody matches "${friendQuery.trim()}".`
              : hasFilter
                ? `None of your friends match "${activeFilter}" right now.`
                : 'Add your travel buddies to share trips and keep balances in one place.'
          }
          actionLabel={!hasQuery && !hasFilter ? 'Find friends' : undefined}
          onAction={!hasQuery && !hasFilter ? () => setActiveTab(2) : undefined}
        />
      );
    }

    const friendsWithAds = insertAdsIntoList<any>(filteredFriends, 5, isAdFree);

    return (
      <FlatList<any>
        data={friendsWithAds}
        keyExtractor={(item: any) => (isAdItem(item) ? item.adId : item.userId)}
        renderItem={({ item }: { item: any }) =>
          isAdItem(item) ? (
            <SponsoredFriendCard />
          ) : (
            <PremiumFriendCard
              friend={item}
              isSelected={selectedUserId === item.userId}
              onPress={() => onSelectFriend(item.userId)}
              onAction={action => {
                if (action === 'more') setManaging(item);
                else onSelectFriend(item.userId);
              }}
            />
          )
        }
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={refreshControl}
      />
    );
  };

  // ─── Requests tab (grouped: received / sent) ───
  const requestRows = useMemo(() => {
    const incoming = requests.filter((r: any) => r.toUserId === me);
    const sent = requests.filter((r: any) => r.toUserId !== me);
    const rows: any[] = [];
    if (incoming.length) {
      rows.push({
        kind: 'header',
        key: 'h-in',
        title: 'Received',
        count: incoming.length,
      });
      incoming.forEach((r: any) =>
        rows.push({ kind: 'request', key: r._id, request: r }),
      );
    }
    if (sent.length) {
      rows.push({
        kind: 'header',
        key: 'h-out',
        title: 'Sent',
        count: sent.length,
      });
      sent.forEach((r: any) =>
        rows.push({ kind: 'request', key: r._id, request: r }),
      );
    }
    return rows;
  }, [requests, me]);

  const renderRequestsList = () => {
    if (requestsLoading && !refreshing) return <SkeletonList rows={3} />;

    if (requests.length === 0) {
      return (
        <EmptyState
          icon="📬"
          title="You're all caught up"
          description="New friend requests and invitations will show up here."
        />
      );
    }

    return (
      <FlatList
        data={requestRows}
        keyExtractor={(row: any) => row.key}
        renderItem={({ item: row }: { item: any }) =>
          row.kind === 'header' ? (
            <View style={styles.sectionHeader}>
              <Text
                style={[
                  styles.sectionTitle,
                  { color: theme.colors.textPrimary },
                ]}
              >
                {row.title}
              </Text>
              <Text
                style={[
                  styles.sectionCount,
                  { color: theme.colors.textTertiary },
                ]}
              >
                {row.count}
              </Text>
            </View>
          ) : (
            <RequestCard
              request={row.request}
              onAccept={() => {
                haptics.medium();
                accept.mutate(row.request._id);
              }}
              onDecline={() => {
                haptics.light();
                decline.mutate(row.request._id);
              }}
              isPending={isProcessing(row.request._id)}
            />
          )
        }
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={refreshControl}
      />
    );
  };

  // ─── Find & add tab ───
  const renderFindList = () => {
    const typed = findQuery.trim();
    const settling = typed !== debouncedFindQuery;

    let body: React.ReactNode;

    if (typed.length === 0) {
      body =
        suggestions.length > 0 ? (
          <View style={{ flex: 1, gap: 10 }}>
            <View style={styles.sectionHeader}>
              <Text
                style={[
                  styles.sectionTitle,
                  { color: theme.colors.textPrimary },
                ]}
              >
                Suggested for you
              </Text>
              <Text
                style={[
                  styles.sectionSub,
                  { color: theme.colors.textTertiary },
                ]}
              >
                People in your extended network
              </Text>
            </View>
            <FlatList
              data={suggestions}
              keyExtractor={(item: any) => item.userId}
              renderItem={({ item }: { item: any }) => (
                <SearchUserCard
                  user={item}
                  onAdd={() => onRequestModal(item)}
                  isPending={sending}
                />
              )}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            />
          </View>
        ) : (
          <EmptyState
            icon="🧭"
            title="Find people to travel with"
            description="Search by name, email or handle to send a friend request."
          />
        );
    } else if (typed.length < 2) {
      body = (
        <EmptyState
          icon="🔍"
          title="Keep typing"
          description="Enter at least 2 characters to search."
        />
      );
    } else if (settling || searchFetching) {
      body = <SkeletonList rows={3} />;
    } else if (searchResults.length === 0) {
      body = (
        <EmptyState
          icon="🔍"
          title="No one found"
          description={`We couldn't find anyone matching "${typed}". Try a different spelling or an email address.`}
        />
      );
    } else {
      body = (
        <FlatList
          data={searchResults}
          keyExtractor={(item: any) => item.userId}
          renderItem={({ item }: { item: any }) => (
            <SearchUserCard
              user={item}
              onAdd={() => onRequestModal(item)}
              isPending={sending}
            />
          )}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        />
      );
    }

    return (
      <View style={{ flex: 1, gap: 12 }}>
        <SearchField
          value={findQuery}
          onChangeText={setFindQuery}
          placeholder="Search by name, email or handle"
        />
        {body}
      </View>
    );
  };

  return (
    <View style={styles.root}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text
            style={[styles.headerTitle, { color: theme.colors.textPrimary }]}
          >
            Companions
          </Text>
          <Text
            style={[styles.headerSub, { color: theme.colors.textTertiary }]}
          >
            {friends.length === 1 ? '1 friend' : `${friends.length} friends`}
          </Text>
        </View>

        <Pressable
          onPress={onRefresh}
          disabled={refreshing}
          style={({ pressed }) => [
            styles.iconBtn,
            pressed && { opacity: 0.7, transform: [{ scale: 0.95 }] },
          ]}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Refresh companions"
        >
          <AppIcon
            name="refresh-cw"
            size={15}
            color={
              refreshing ? theme.colors.accent : theme.colors.textSecondary
            }
          />
        </Pressable>
      </View>

      {/* Tabs */}
      <TripTabs<TabId>
        tabs={[
          { id: 0, label: 'Friends', icon: 'users' },
          {
            id: 1,
            label: 'Requests',
            icon: 'inbox',
            badge: pendingCount > 0 ? pendingCount : undefined,
          },
          { id: 2, label: 'Find', icon: 'user-plus' },
        ]}
        activeTab={activeTab}
        onChange={setActiveTab}
        variant="segmented"
        size="sm"
      />

      {/* Friends-tab controls */}
      {activeTab === 0 && (
        <View style={styles.filterSection}>
          <FilterBar
            search={
              <SearchField
                value={friendQuery}
                onChangeText={setFriendQuery}
                placeholder="Filter by name or email"
              />
            }
            filters={['All', 'Favorites', 'Recent', 'Most Active', 'Online']}
            activeFilter={activeFilter}
            onSelectFilter={setActiveFilter}
          />
        </View>
      )}

      {/* Content: a short fade when the tab changes */}
      <Animated.View
        key={activeTab}
        entering={FadeIn.duration(160)}
        style={styles.contentBody}
      >
        {activeTab === 0 && renderFriendsList()}
        {activeTab === 1 && renderRequestsList()}
        {activeTab === 2 && renderFindList()}
      </Animated.View>

      <ManageFriendSheet
        friend={managing}
        onClose={() => setManaging(null)}
        onMute={() => runManage('mute')}
        onBlock={() => runManage('block')}
        onRemove={() => runManage('remove')}
      />
    </View>
  );
}

// ─── Styles ──────────────────────────────────────────────────
function createStyles(theme: Theme) {
  return StyleSheet.create({
    root: { flex: 1, gap: 14 },

    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    headerTitle: { fontSize: 20, fontWeight: '800', letterSpacing: -0.5 },
    headerSub: { fontSize: 12, fontWeight: '500', marginTop: 2 },
    iconBtn: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: hairlineFor(theme),
      backgroundColor: theme.colors.surfaceElevated,
    },

    filterSection: { gap: 10 },

    contentBody: { flex: 1 },
    listContent: { gap: 10, paddingBottom: 40 },

    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 8,
      paddingHorizontal: 2,
      paddingTop: 4,
    },
    sectionTitle: { fontSize: 14, fontWeight: '800', letterSpacing: -0.2 },
    sectionCount: { fontSize: 12, fontWeight: '700' },
    sectionSub: { fontSize: 12, fontWeight: '500' },
  });
}
// // components/friends/FriendSidebar.tsx
// import React, { useState, useCallback, useMemo } from 'react';
// import {
//   View,
//   Text,
//   StyleSheet,
//   FlatList,
//   RefreshControl,
//   Platform,
//   Alert,
//   Pressable,
//   TextInput,
// } from 'react-native';
// import Animated, { FadeInDown, Layout } from 'react-native-reanimated';

// import { useTheme } from '../../providers/ThemeProvider';
// import { haptics } from '../../utils/haptics';
// import { showToast } from '../../utils/toast';

// import { EmptyState } from '../ui/EmptyState';
// import { TripTabs, TripTabItem } from '../ui/TripTabs';
// import AppIcon from '../common/AppIcon';
// import GlobalLoader from '../common/GlobalLoader';

// import { FilterBar, FilterOption } from './FilterBar';
// import { PremiumFriendCard } from './PremiumFriendCard';
// import { RequestCard } from './RequestCard';
// import { SearchUserCard } from './SearchUserCard';
// import { SponsoredFriendCard } from '../ads/SponsoredFriendCard';
// import { useAds } from '../../hooks/useAds';
// import { insertAdsIntoList, isAdItem } from '../../utils/insertAdsIntoList';

// import {
//   useFriends,
//   usePendingRequests,
//   useFriendSuggestions,
//   useAcceptFriendRequest,
//   useDeclineFriendRequest,
//   useRemoveFriend,
//   useSendFriendRequest,
//   useSearchUsers,
//   useBlockFriend,
//   useMuteFriend,
// } from '../../hooks/useFriends';
// import { useAuthStore } from '../../stores/auth.store';

// import type { Theme } from '../../theme';

// interface FriendSidebarProps {
//   selectedUserId: string | null;
//   onSelectFriend: (userId: string) => void;
//   onRequestModal: (user: any) => void;
// }

// const TABS = [
//   { key: 'friends', label: 'Friends', icon: 'users' },
//   { key: 'requests', label: 'Requests', icon: 'inbox' },
//   { key: 'find', label: 'Find & Add', icon: 'user-plus' },
// ] as const;

// export function FriendSidebar({
//   selectedUserId,
//   onSelectFriend,
//   onRequestModal,
// }: FriendSidebarProps) {
//   const theme = useTheme();
//   const styles = useMemo(() => createStyles(theme), [theme]);
//   const { user } = useAuthStore();
//   const { isAdFree } = useAds();

//   const [activeTab, setActiveTab] = useState<0 | 1 | 2>(0);
//   const [searchQuery, setSearchQuery] = useState('');
//   const [activeFilter, setActiveFilter] = useState<FilterOption>('All');
//   const [refreshing, setRefreshing] = useState(false);

//   // Queries
//   const {
//     data: friends = [],
//     isLoading: friendsLoading,
//     refetch: refetchFriends,
//   } = useFriends(searchQuery || undefined);
//   const {
//     data: requests = [],
//     isLoading: requestsLoading,
//     refetch: refetchRequests,
//   } = usePendingRequests();
//   const { data: suggestions = [] } = useFriendSuggestions({ enabled: activeTab === 2 });
//   const { data: searchResults = [], isFetching: searchLoading } = useSearchUsers(searchQuery);

//   // Mutations
//   const { mutate: acceptRequest, isPending: accepting } = useAcceptFriendRequest();
//   const { mutate: declineRequest, isPending: declining } = useDeclineFriendRequest();
//   const { mutate: removeFriend } = useRemoveFriend();
//   const { mutate: blockFriend } = useBlockFriend();
//   const { mutate: muteFriend } = useMuteFriend();
//   const { isPending: sending } = useSendFriendRequest();

//   const isRequestProcessing = accepting || declining;
//   const pendingCount = requests.filter(
//     (r: any) => r.status === 'pending' && r.toUserId === user?.firebaseUid
//   ).length;

//   const onRefresh = useCallback(async () => {
//     setRefreshing(true);
//     haptics.light();
//     await Promise.all([refetchFriends(), refetchRequests()]);
//     setRefreshing(false);
//   }, [refetchFriends, refetchRequests]);

//   const handleFriendAction = useCallback(
//     (friend: any) => {
//       if (Platform.OS === 'web' && typeof window !== 'undefined') {
//         const action = window.prompt(
//           `Manage ${friend.displayName}: Type 'Mute', 'Block', or 'Remove'.`
//         );
//         if (!action) return;
//         const lowerAction = action.toLowerCase();
//         if (lowerAction === 'mute') {
//           muteFriend(friend.userId);
//         } else if (lowerAction === 'block') {
//           blockFriend(friend.userId);
//         } else if (lowerAction === 'remove') {
//           removeFriend(friend.userId);
//         }
//         return;
//       }

//       Alert.alert('Manage Companion', `Options for ${friend.displayName}`, [
//         { text: 'Cancel', style: 'cancel' },
//         {
//           text: 'Mute Activity',
//           onPress: () =>
//             muteFriend(friend.userId, {
//               onSuccess: () => Alert.alert('Muted', `${friend.displayName} has been muted`),
//             }),
//         },
//         {
//           text: 'Block User',
//           style: 'destructive',
//           onPress: () =>
//             blockFriend(friend.userId, {
//               onSuccess: () => Alert.alert('Blocked', `${friend.displayName} has been blocked`),
//             }),
//         },
//         {
//           text: 'Remove Friend',
//           style: 'destructive',
//           onPress: () =>
//             removeFriend(friend.userId, {
//               onSuccess: () => Alert.alert('Removed', `${friend.displayName} has been removed`),
//             }),
//         },
//       ]);
//     },
//     [muteFriend, blockFriend, removeFriend]
//   );

//   // ─── Filter Logic for Friends ───
//   const filteredFriends = useMemo(() => {
//     if (!friends || friends.length === 0) return [];
//     if (activeFilter === 'Favorites') return friends.filter((f: any) => f.isFavorite);
//     if (activeFilter === 'Online') return friends.filter((f: any) => f.isOnline);
//     if (activeFilter === 'Recent') {
//       return [...friends].sort((a: any, b: any) => (b.lastActivity || 0) - (a.lastActivity || 0));
//     }
//     if (activeFilter === 'Most Active') {
//       return [...friends].sort(
//         (a: any, b: any) =>
//           (b.totalSharedTrips || b.tripsTogether || 0) -
//           (a.totalSharedTrips || a.tripsTogether || 0)
//       );
//     }
//     return friends;
//   }, [friends, activeFilter]);

//   // ─── Friends List Tab ───
//   const renderFriendsList = () => {
//     if (friendsLoading && !refreshing) {
//       return (
//         <View style={styles.centerContainer}>
//           <GlobalLoader variant="inline" size="large" color={theme.colors.primary} />
//           <Text style={[styles.loadingSub, { color: theme.colors.textSecondary }]}>
//             Loading travel companions…
//           </Text>
//         </View>
//       );
//     }

//     if (filteredFriends.length === 0) {
//       return (
//         <EmptyState
//           icon="👥"
//           title="No Companions Found"
//           description={
//             searchQuery
//               ? `No friends match "${searchQuery}".`
//               : activeFilter !== 'All'
//               ? `No friends match filter "${activeFilter}".`
//               : 'Add your travel buddies to start tracking joint balances and trips.'
//           }
//           actionLabel={!searchQuery && activeFilter === 'All' ? 'Find Friends' : undefined}
//           onAction={!searchQuery && activeFilter === 'All' ? () => setActiveTab(2) : undefined}
//         />
//       );
//     }

//     const friendsWithAds = insertAdsIntoList<any>(filteredFriends, 5, isAdFree);

//     return (
//       <FlatList<any>
//         data={friendsWithAds}
//         keyExtractor={(item: any) => (isAdItem(item) ? item.adId : item.userId)}
//         renderItem={({ item, index }: { item: any; index: number }) => {
//           if (isAdItem(item)) {
//             return (
//               <Animated.View
//                 entering={FadeInDown.delay(index * 20).springify().damping(18)}
//                 layout={Layout.springify()}
//               >
//                 <SponsoredFriendCard />
//               </Animated.View>
//             );
//           }
//           return (
//             <Animated.View
//               entering={FadeInDown.delay(index * 20).springify().damping(18)}
//               layout={Layout.springify()}
//             >
//               <PremiumFriendCard
//                 friend={item}
//                 isSelected={selectedUserId === item.userId}
//                 onPress={() => onSelectFriend(item.userId)}
//                 onAction={(action) => {
//                   if (action === 'more') handleFriendAction(item);
//                   else Alert.alert('Action', `${action} for ${item.displayName}`);
//                 }}
//               />
//             </Animated.View>
//           );
//         }}
//         contentContainerStyle={styles.listScrollContent}
//         showsVerticalScrollIndicator={false}
//         refreshControl={
//           <RefreshControl
//             refreshing={refreshing}
//             onRefresh={onRefresh}
//             tintColor={theme.colors.primary}
//             colors={[theme.colors.primary]}
//           />
//         }
//       />
//     );
//   };

//   // ─── Requests Tab ───
//   const renderRequestsList = () => {
//     if (requestsLoading && !refreshing) {
//       return (
//         <View style={styles.centerContainer}>
//           <GlobalLoader variant="inline" size="large" color={theme.colors.primary} />
//         </View>
//       );
//     }

//     if (requests.length === 0) {
//       return (
//         <EmptyState
//           icon="📬"
//           title="No Pending Requests"
//           description="All friend requests and invitations have been resolved."
//         />
//       );
//     }

//     return (
//       <FlatList
//         data={requests}
//         keyExtractor={(item) => item._id}
//         renderItem={({ item, index }) => (
//           <Animated.View
//             entering={FadeInDown.delay(index * 20).springify().damping(18)}
//             layout={Layout.springify()}
//           >
//             <RequestCard
//               request={item}
//               onAccept={() => {
//                 haptics.medium();
//                 acceptRequest(item._id);
//               }}
//               onDecline={() => {
//                 haptics.light();
//                 declineRequest(item._id);
//               }}
//               isPending={isRequestProcessing}
//             />
//           </Animated.View>
//         )}
//         contentContainerStyle={styles.listScrollContent}
//         showsVerticalScrollIndicator={false}
//         refreshControl={
//           <RefreshControl
//             refreshing={refreshing}
//             onRefresh={onRefresh}
//             tintColor={theme.colors.primary}
//             colors={[theme.colors.primary]}
//           />
//         }
//       />
//     );
//   };

//   // ─── Find & Add Tab ───
//   const renderFindList = () => {
//     return (
//       <View style={{ flex: 1, gap: 12 }}>
//         {/* Search Field */}
//         <View
//           style={[
//             styles.searchBox,
//             {
//               backgroundColor: theme.isDark ? 'rgba(30, 41, 59, 0.7)' : 'rgba(241, 245, 249, 0.85)',
//               borderColor: theme.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(226,232,240,0.9)',
//             },
//           ]}
//         >
//           <AppIcon name="search" size={16} color={theme.colors.textTertiary} />
//           <TextInput
//             style={[styles.searchInput, { color: theme.colors.textPrimary }]}
//             placeholder="Search by name, email, or handle..."
//             placeholderTextColor={theme.colors.textTertiary}
//             value={searchQuery}
//             onChangeText={setSearchQuery}
//           />
//           {searchQuery.length > 0 && (
//             <Pressable onPress={() => setSearchQuery('')} hitSlop={6}>
//               <AppIcon name="x" size={14} color={theme.colors.textTertiary} />
//             </Pressable>
//           )}
//         </View>

//         {searchQuery.length >= 2 ? (
//           searchLoading ? (
//             <View style={styles.centerContainer}>
//               <GlobalLoader variant="inline" size="large" color={theme.colors.primary} />
//             </View>
//           ) : searchResults.length === 0 ? (
//             <EmptyState
//               icon="🔍"
//               title="No Users Found"
//               description={`We couldn't find anyone matching "${searchQuery}".`}
//             />
//           ) : (
//             <FlatList
//               data={searchResults}
//               keyExtractor={(item) => item.userId}
//               renderItem={({ item, index }) => (
//                 <Animated.View
//                   entering={FadeInDown.delay(index * 20).springify().damping(18)}
//                   layout={Layout.springify()}
//                 >
//                   <SearchUserCard
//                     user={item}
//                     onAdd={() => onRequestModal(item)}
//                     isPending={sending}
//                   />
//                 </Animated.View>
//               )}
//               contentContainerStyle={styles.listScrollContent}
//               showsVerticalScrollIndicator={false}
//             />
//           )
//         ) : suggestions.length > 0 ? (
//           <View style={{ flex: 1, gap: 8 }}>
//             <View style={styles.suggestedHeader}>
//               <Text style={[styles.suggestedTitle, { color: theme.colors.textPrimary }]}>
//                 Suggested Companions
//               </Text>
//               <Text style={[styles.suggestedSub, { color: theme.colors.textTertiary }]}>
//                 Travelers in your extended network
//               </Text>
//             </View>

//             <FlatList
//               data={suggestions}
//               keyExtractor={(item) => item.userId}
//               renderItem={({ item, index }) => (
//                 <Animated.View
//                   entering={FadeInDown.delay(index * 20).springify().damping(18)}
//                   layout={Layout.springify()}
//                 >
//                   <SearchUserCard
//                     user={item}
//                     onAdd={() => onRequestModal(item)}
//                     isPending={sending}
//                   />
//                 </Animated.View>
//               )}
//               contentContainerStyle={styles.listScrollContent}
//               showsVerticalScrollIndicator={false}
//             />
//           </View>
//         ) : (
//           <EmptyState
//             icon="🧭"
//             title="Discover Companions"
//             description="Type a name or email address above to connect and plan trips together."
//           />
//         )}
//       </View>
//     );
//   };

//   return (
//     <View style={styles.root}>
//       {/* ── Top Header Controls: Title & Refresh ── */}
//       <View style={styles.headerRow}>
//         <View style={styles.headerTitleWrap}>
//           <Text style={[styles.headerTitle, { color: theme.colors.textPrimary }]}>
//             Companions
//           </Text>
//           {friends.length > 0 && (
//             <View style={[styles.countBadge, { backgroundColor: `${theme.colors.primary}18` }]}>
//               <Text style={[styles.countBadgeText, { color: theme.colors.primary }]}>
//                 {friends.length}
//               </Text>
//             </View>
//           )}
//         </View>

//         {/* Refresh Action */}
//         <Pressable
//           onPress={onRefresh}
//           disabled={refreshing}
//           style={({ pressed }) => [
//             styles.refreshBtn,
//             {
//               backgroundColor: theme.isDark ? 'rgba(30, 41, 59, 0.75)' : 'rgba(241, 245, 249, 0.95)',
//               borderColor: theme.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(226,232,240,0.9)',
//             },
//             pressed && { opacity: 0.7, transform: [{ scale: 0.95 }] },
//           ]}
//           hitSlop={8}
//           accessibilityLabel="Refresh companions"
//         >
//           <AppIcon
//             name="refresh-cw"
//             size={13}
//             color={refreshing ? theme.colors.accent : theme.colors.textSecondary}
//           />
//         </Pressable>
//       </View>

//       {/* ── 3-Tab Segmented Selector (Full Width, Zero Clipping) ── */}
//       <View style={styles.tabContainer}>
//         <TripTabs<0 | 1 | 2>
//           tabs={[
//             { id: 0, label: 'Friends', icon: 'users' },
//             { id: 1, label: 'Requests', icon: 'inbox', badge: pendingCount > 0 ? pendingCount : undefined },
//             { id: 2, label: 'Find & Add', icon: 'user-plus' },
//           ]}
//           activeTab={activeTab}
//           onChange={(idx) => setActiveTab(idx)}
//           variant="segmented"
//           size="sm"
//         />
//       </View>

//       {/* ── Search / Filter Bar (Friends Tab Only) ── */}
//       {activeTab === 0 && (
//         <View style={styles.filterSection}>
//           <View
//             style={[
//               styles.searchBox,
//               {
//                 backgroundColor: theme.isDark ? 'rgba(30, 41, 59, 0.7)' : 'rgba(241, 245, 249, 0.85)',
//                 borderColor: theme.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(226,232,240,0.9)',
//               },
//             ]}
//           >
//             <AppIcon name="search" size={16} color={theme.colors.textTertiary} />
//             <TextInput
//               style={[styles.searchInput, { color: theme.colors.textPrimary }]}
//               placeholder="Filter companions by name or email..."
//               placeholderTextColor={theme.colors.textTertiary}
//               value={searchQuery}
//               onChangeText={setSearchQuery}
//             />
//             {searchQuery.length > 0 && (
//               <Pressable onPress={() => setSearchQuery('')} hitSlop={6}>
//                 <AppIcon name="x" size={14} color={theme.colors.textTertiary} />
//               </Pressable>
//             )}
//           </View>

//           <FilterBar
//             filters={['All', 'Favorites', 'Recent', 'Most Active', 'Online']}
//             activeFilter={activeFilter}
//             onSelectFilter={setActiveFilter}
//           />
//         </View>
//       )}

//       {/* ── Content View ── */}
//       <View style={styles.contentBody}>
//         {activeTab === 0 && renderFriendsList()}
//         {activeTab === 1 && renderRequestsList()}
//         {activeTab === 2 && renderFindList()}
//       </View>
//     </View>
//   );
// }

// // ─── STYLES ──────────────────────────────────────────────────

// function createStyles(theme: Theme) {
//   return StyleSheet.create({
//     root: {
//       flex: 1,
//       gap: 14,
//     },
//     centerContainer: {
//       flex: 1,
//       alignItems: 'center',
//       justifyContent: 'center',
//       paddingVertical: 40,
//       gap: 8,
//     },
//     loadingSub: {
//       fontSize: 12,
//       fontWeight: '600',
//     },

//     // Header Controls
//     headerRow: {
//       flexDirection: 'row',
//       alignItems: 'center',
//       justifyContent: 'space-between',
//       paddingHorizontal: 2,
//     },
//     headerTitleWrap: {
//       flexDirection: 'row',
//       alignItems: 'center',
//       gap: 8,
//     },
//     headerTitle: {
//       fontSize: 17,
//       fontWeight: '800',
//       letterSpacing: -0.3,
//     },
//     countBadge: {
//       paddingHorizontal: 8,
//       paddingVertical: 2,
//       borderRadius: 999,
//     },
//     countBadgeText: {
//       fontSize: 11,
//       fontWeight: '700',
//     },
//     tabContainer: {
//       width: '100%',
//     },
//     refreshBtn: {
//       width: 40,
//       height: 40,
//       borderRadius: 14,
//       alignItems: 'center',
//       justifyContent: 'center',
//       borderWidth: 1,
//     },

//     // Filter Section
//     filterSection: {
//       gap: 10,
//     },
//     searchBox: {
//       flexDirection: 'row',
//       alignItems: 'center',
//       gap: 10,
//       paddingHorizontal: 14,
//       paddingVertical: 10,
//       borderRadius: 14,
//       borderWidth: 1,
//     },
//     searchInput: {
//       flex: 1,
//       fontSize: 13,
//       fontWeight: '500',
//       padding: 0,
//     },

//     // Content Body
//     contentBody: {
//       flex: 1,
//     },
//     listScrollContent: {
//       gap: 10,
//       paddingBottom: 40,
//     },

//     // Suggestions Header
//     suggestedHeader: {
//       gap: 2,
//       marginBottom: 4,
//       paddingHorizontal: 2,
//     },
//     suggestedTitle: {
//       fontSize: 13,
//       fontWeight: '800',
//       letterSpacing: -0.2,
//     },
//     suggestedSub: {
//       fontSize: 11,
//       fontWeight: '500',
//     },
//   });
// }
