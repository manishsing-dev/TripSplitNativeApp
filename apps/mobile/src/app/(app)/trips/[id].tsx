import AppIcon from '../../../components/common/AppIcon';
import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Share,
  Platform,
  Pressable,
  ImageBackground,
  StatusBar,
} from 'react-native';
import { router } from 'expo-router';
import { format } from 'date-fns';
import { LinearGradient } from 'expo-linear-gradient';
import { showToast } from '../../../utils/toast';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { InviteFriendModal } from '../../../components/trips/InviteFriendModal';
import SettlementTab from '../../../components/trips/SettlementTab';
import { TripLocalTab } from '../../../components/trips/TripLocalTab';
import PlannerTab from '../../../components/trips/PlannerTab';
import ExpensesTab from '../../../components/trips/ExpensesTab';
import { AvatarGroup } from '../../../components/ui/AvatarGroup';
import { InviteCard } from '../../../components/trips/InviteCard';
import { TripCompletionSheet } from '../../../components/trips/TripCompletionSheet';
import { PublishBlueprintSheet } from '../../../components/community/PublishBlueprintSheet';
import { haptics } from '../../../utils/haptics';
import { GlobalBackground } from '../../../components/ui/GlobalBackground';
import { TabBar } from '../../../components/ui/TabBar';
import { getTripCoverImage } from '../../../utils/tripImage';
import { TripChat } from '../../../components/trips/detail/TripChat';
import {
  TABS,
  chatEnabled,
} from '../../../components/trips/detail/TripControls';
import { useTripDetails } from '../../../components/trips/detail/useTripDetails';
import { TripOverviewTab } from '../../../components/trips/detail/TripOverviewTab';
import { TripStopsTab } from '../../../components/trips/detail/TripStopsTab';
import { TripMembersTab } from '../../../components/trips/detail/TripMembersTab';
import { TripStickyHeaderContent } from '../../../components/trips/detail/TripStickyHeaderContent';
import { TripCinematicHeaderText } from '../../../components/trips/detail/TripCinematicHeaderText';
import { TripRightSummaryColumn } from '../../../components/trips/detail/TripRightSummaryColumn';

export default function TripDetailScreen() {
  const model = useTripDetails();
  if (!model.theme) return model.fallback;
  const {
    styles,
    inviteCardRef,
    trip,
    user,
    showInviteFriendModal,
    setShowInviteFriendModal,
    id,
    isWideDesktop,
    activeTab,
    setActiveTab,
    insets,
    refreshing,
    onRefresh,
    theme,
    showRightSummary,
    isTripAdmin,
    s,
    e,
    dur,
    activeMembers,
    memberUrls,
    memberNames,
    isWebDesktop,
    showCompletionSheet,
    completionData,
    setShowCompletionSheet,
    handleGenerateReport,
    showPublishBlueprintSheet,
    setShowPublishBlueprintSheet,
    showMoreActionsModal,
    setShowMoreActionsModal,
    setActiveSubView,
    handleUnarchive,
    handleArchive,
  } = model;
  return (
    <View style={styles.container}>
      <View style={{ position: 'absolute', left: -9999, top: -9999 }}>
        <InviteCard
          ref={inviteCardRef}
          trip={trip}
          userName={user?.displayName || 'Your friend'}
        />
      </View>

      <InviteFriendModal
        visible={showInviteFriendModal}
        onClose={() => setShowInviteFriendModal(false)}
        tripId={id as string}
      />

      {/* Global Gradient Background */}
      <View style={StyleSheet.absoluteFill}>
        <GlobalBackground />
      </View>

      {isWideDesktop ? (
        <View style={styles.desktopLayout}>
          {/* LEFT NAVIGATION SIDEBAR */}
          <View style={styles.desktopSidebar}>
            {<TripStickyHeaderContent {...model} />}
            {<TripCinematicHeaderText {...model} />}

            <View style={{ marginTop: 16 }}>
              <TabBar
                tabs={TABS.map((tab, index) => ({
                  key: String(index),
                  label: tab,
                }))}
                activeKey={String(activeTab)}
                onTabChange={key => setActiveTab(parseInt(key, 10))}
                variant="segmented"
                orientation="vertical"
              />
            </View>
          </View>

          {/* MIDDLE MAIN CONTENT */}
          <View style={styles.desktopMainContent}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{
                paddingBottom: insets.bottom + 120,
                paddingTop: 16,
              }}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={theme.colors.primary}
                />
              }
            >
              <View style={styles.contentBody}>
                {chatEnabled && activeTab === 7 && user && (
                  <TripChat
                    key={String(id) + ':' + (user._id || user.firebaseUid)}
                    tripId={String(id)}
                  />
                )}
                {activeTab === 0 && <TripOverviewTab {...model} />}
                {activeTab === 1 && (
                  <PlannerTab
                    tripId={id as string}
                    showHero={false}
                    scrollEnabled={false}
                    hideSideColumn={true}
                  />
                )}
                {activeTab === 2 && <ExpensesTab tripId={id as string} />}
                {activeTab === 3 && <TripStopsTab {...model} />}
                {activeTab === 4 && <TripMembersTab {...model} />}
                {activeTab === 5 && <SettlementTab tripId={id as string} />}
                {activeTab === 6 && (
                  <TripLocalTab
                    tripId={id as string}
                    destinationCity={
                      trip?.destination || trip?.stops?.[0]?.name || 'Goa'
                    }
                    stops={trip?.stops ?? []}
                  />
                )}
              </View>
            </ScrollView>
          </View>

          {/* RIGHT SUMMARY COLUMN */}
          {showRightSummary && <TripRightSummaryColumn {...model} />}
        </View>
      ) : (
        <>
          {/* MOBILE/TABLET LAYOUT */}
          <View style={{ zIndex: 10 }}>
            <View style={styles.cinematicHeroWrapper}>
              <ImageBackground
                source={{ uri: getTripCoverImage(trip) }}
                style={styles.cinematicHeroBg}
                imageStyle={{
                  borderBottomLeftRadius: 28,
                  borderBottomRightRadius: 28,
                }}
              >
                <LinearGradient
                  colors={[
                    'rgba(0,0,0,0.35)',
                    'rgba(15,23,42,0.55)',
                    'rgba(15,23,42,0.95)',
                  ]}
                  locations={[0, 0.45, 1]}
                  style={StyleSheet.absoluteFill}
                />
                {/* Top Nav Bar */}
                <View
                  style={[
                    styles.heroTopBar,
                    {
                      paddingTop:
                        Platform.OS === 'web'
                          ? 16
                          : Math.max(
                              insets.top,
                              Platform.OS === 'android'
                                ? (StatusBar.currentHeight ?? 38)
                                : 24,
                            ) + 8,
                    },
                  ]}
                >
                  <Pressable
                    onPress={() => router.back()}
                    style={styles.heroGlassIconBtn}
                  >
                    <AppIcon name="arrow-left" size={18} color="#FFFFFF" />
                  </Pressable>

                  <View style={styles.heroTopCenter}>
                    <View
                      style={[
                        styles.heroStatusBadge,
                        {
                          backgroundColor: trip.isArchived
                            ? 'rgba(148, 163, 184, 0.25)'
                            : 'rgba(16, 185, 129, 0.25)',
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.heroStatusDot,
                          {
                            backgroundColor: trip.isArchived
                              ? '#94A3B8'
                              : '#10B981',
                          },
                        ]}
                      />
                      <Text
                        style={[
                          styles.heroStatusText,
                          { color: trip.isArchived ? '#CBD5E1' : '#34D399' },
                        ]}
                      >
                        {trip.isArchived ? 'Archived' : 'Active'}
                      </Text>
                    </View>
                  </View>

                  <Pressable
                    onPress={() => {
                      if (!isTripAdmin) {
                        showToast.info(
                          'Admin Only',
                          'Only trip admins can access trip settings.',
                        );
                        return;
                      }
                      router.push(`/(app)/trips/${id}/settings`);
                    }}
                    style={[
                      styles.heroGlassIconBtn,
                      !isTripAdmin && { opacity: 0.72 },
                    ]}
                    accessibilityLabel="Trip Settings"
                  >
                    <AppIcon
                      name="settings"
                      size={18}
                      color={isTripAdmin ? '#FFFFFF' : 'rgba(255,255,255,0.85)'}
                    />
                  </Pressable>
                </View>

                {/* Hero Bottom: Title, Dates, Member Avatars */}
                <View style={styles.heroBottomContent}>
                  <Text
                    style={styles.heroTripTitle}
                    numberOfLines={2}
                    adjustsFontSizeToFit
                  >
                    {trip.title}
                  </Text>
                  <View style={styles.heroSubtitleRow}>
                    <Text style={styles.heroTripDates}>
                      {format(s, 'MMM d')} – {format(e, 'MMM d, yyyy')} • {dur}{' '}
                      {dur === 1 ? 'Day' : 'Days'} • {activeMembers.length}{' '}
                      {activeMembers.length === 1 ? 'Member' : 'Members'}
                    </Text>
                    {activeMembers.length > 0 && (
                      <AvatarGroup
                        urls={memberUrls}
                        names={memberNames}
                        max={3}
                        size={28}
                        heroRing
                      />
                    )}
                  </View>
                </View>
              </ImageBackground>
            </View>

            <View
              style={[
                styles.tabsContainer,
                { marginHorizontal: 16, marginTop: 12, overflow: 'hidden' },
              ]}
            >
              <TabBar
                tabs={TABS.map((tab, index) => ({
                  key: String(index),
                  label: tab,
                }))}
                activeKey={String(activeTab)}
                onTabChange={key => setActiveTab(parseInt(key, 10))}
                scrollable={true}
                variant="segmented"
              />
            </View>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={theme.colors.primary}
              />
            }
          >
            <View
              style={[
                styles.contentBody,
                isWebDesktop && styles.webDesktopContent,
              ]}
            >
              {chatEnabled && activeTab === 7 && user && (
                <TripChat
                  key={String(id) + ':' + (user._id || user.firebaseUid)}
                  tripId={String(id)}
                />
              )}
              {activeTab === 0 && <TripOverviewTab {...model} />}
              {activeTab === 1 && (
                <PlannerTab
                  tripId={id as string}
                  showHero={false}
                  scrollEnabled={false}
                  hideSideColumn={true}
                />
              )}
              {activeTab === 2 && <ExpensesTab tripId={id as string} />}
              {activeTab === 3 && <TripStopsTab {...model} />}
              {activeTab === 4 && <TripMembersTab {...model} />}
              {activeTab === 5 && <SettlementTab tripId={id as string} />}
              {activeTab === 6 && (
                <TripLocalTab
                  tripId={id as string}
                  destinationCity={
                    trip?.destination || trip?.stops?.[0]?.name || 'Goa'
                  }
                  stops={trip?.stops ?? []}
                />
              )}
            </View>
          </ScrollView>
        </>
      )}

      {/* FAB */}
      <Pressable
        style={({ pressed }) => [
          styles.fab,
          {
            bottom: insets.bottom + 24,
            backgroundColor: theme.colors.secondary,
          },
          pressed && { transform: [{ scale: 0.95 }] },
        ]}
        onPress={() => {
          haptics.medium();
          router.push(`/(app)/trips/${id}/add-expense`);
        }}
      >
        <LinearGradient
          colors={theme.gradients.secondary}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <AppIcon name="plus" size={28} color="#FFF" />
      </Pressable>

      <TripCompletionSheet
        visible={showCompletionSheet}
        data={completionData}
        onClose={() => setShowCompletionSheet(false)}
        onViewReport={handleGenerateReport}
      />

      <PublishBlueprintSheet
        visible={showPublishBlueprintSheet}
        onClose={() => setShowPublishBlueprintSheet(false)}
        trip={trip}
        itineraryStops={(trip.stops || []).map((st: any) => ({
          id: String(st._id || st.name),
          title: String(st.name || 'Stop'),
          existingTip: st.notes,
        }))}
      />

      {/* More Actions Sheet */}
      <BottomSheet
        visible={showMoreActionsModal}
        onClose={() => setShowMoreActionsModal(false)}
        title="Trip Actions & Tools"
        snapPoints={['55%', '78%']}
        scrollable={true}
        testID="trip-more-actions-sheet"
      >
        <View style={styles.moreModalGrid}>
          <Pressable
            style={styles.moreModalItem}
            onPress={() => {
              setShowMoreActionsModal(false);
              setActiveTab(5); // Settle
            }}
          >
            <View
              style={[
                styles.moreModalIconWrap,
                { backgroundColor: `${theme.colors.secondary}15` },
              ]}
            >
              <AppIcon
                name="credit-card"
                size={20}
                color={theme.colors.secondary}
              />
            </View>
            <Text
              style={[
                styles.moreModalLabel,
                { color: theme.colors.textPrimary },
              ]}
            >
              Settle Up
            </Text>
          </Pressable>

          <Pressable
            style={styles.moreModalItem}
            onPress={() => {
              setShowMoreActionsModal(false);
              setActiveSubView('analytics');
            }}
          >
            <View
              style={[
                styles.moreModalIconWrap,
                { backgroundColor: 'rgba(59, 130, 246, 0.15)' },
              ]}
            >
              <AppIcon name="bar-chart-2" size={20} color="#3B82F6" />
            </View>
            <Text
              style={[
                styles.moreModalLabel,
                { color: theme.colors.textPrimary },
              ]}
            >
              Analytics
            </Text>
          </Pressable>

          <Pressable
            style={styles.moreModalItem}
            onPress={() => {
              setShowMoreActionsModal(false);
              setActiveSubView('rankings');
            }}
          >
            <View
              style={[
                styles.moreModalIconWrap,
                { backgroundColor: 'rgba(245, 158, 11, 0.15)' },
              ]}
            >
              <AppIcon name="award" size={20} color="#F59E0B" />
            </View>
            <Text
              style={[
                styles.moreModalLabel,
                { color: theme.colors.textPrimary },
              ]}
            >
              Rankings
            </Text>
          </Pressable>

          <Pressable
            style={styles.moreModalItem}
            onPress={() => {
              setShowMoreActionsModal(false);
              setActiveSubView('story');
            }}
          >
            <View
              style={[
                styles.moreModalIconWrap,
                { backgroundColor: 'rgba(168, 85, 247, 0.15)' },
              ]}
            >
              <AppIcon name="play-circle" size={20} color="#A855F7" />
            </View>
            <Text
              style={[
                styles.moreModalLabel,
                { color: theme.colors.textPrimary },
              ]}
            >
              Trip Story
            </Text>
          </Pressable>

          <Pressable
            style={styles.moreModalItem}
            onPress={() => {
              setShowMoreActionsModal(false);
              router.push(`/(app)/trips/${id}/map`);
            }}
          >
            <View
              style={[
                styles.moreModalIconWrap,
                { backgroundColor: 'rgba(16, 185, 129, 0.15)' },
              ]}
            >
              <AppIcon name="map-pin" size={20} color="#10B981" />
            </View>
            <Text
              style={[
                styles.moreModalLabel,
                { color: theme.colors.textPrimary },
              ]}
            >
              Map View
            </Text>
          </Pressable>

          <Pressable
            style={styles.moreModalItem}
            onPress={() => {
              setShowMoreActionsModal(false);
              setShowPublishBlueprintSheet(true);
            }}
          >
            <View
              style={[
                styles.moreModalIconWrap,
                { backgroundColor: theme.colors.primaryBg },
              ]}
            >
              <AppIcon name="share-2" size={20} color={theme.colors.primary} />
            </View>
            <Text
              style={[
                styles.moreModalLabel,
                { color: theme.colors.textPrimary },
              ]}
            >
              Share Plan (Blueprint)
            </Text>
          </Pressable>

          <Pressable
            style={styles.moreModalItem}
            onPress={() => {
              setShowMoreActionsModal(false);
              handleGenerateReport();
            }}
          >
            <View
              style={[
                styles.moreModalIconWrap,
                { backgroundColor: 'rgba(6, 182, 212, 0.15)' },
              ]}
            >
              <AppIcon name="file-text" size={20} color="#06B6D4" />
            </View>
            <Text
              style={[
                styles.moreModalLabel,
                { color: theme.colors.textPrimary },
              ]}
            >
              PDF Report
            </Text>
          </Pressable>

          <Pressable
            style={styles.moreModalItem}
            onPress={() => {
              setShowMoreActionsModal(false);
              if (trip.isArchived) handleUnarchive();
              else handleArchive();
            }}
          >
            <View
              style={[
                styles.moreModalIconWrap,
                { backgroundColor: 'rgba(239, 68, 68, 0.15)' },
              ]}
            >
              <AppIcon
                name={trip.isArchived ? 'refresh-cw' : 'archive'}
                size={20}
                color="#EF4444"
              />
            </View>
            <Text
              style={[
                styles.moreModalLabel,
                { color: theme.colors.textPrimary },
              ]}
            >
              {trip.isArchived ? 'Unarchive' : 'Archive'}
            </Text>
          </Pressable>

          <Pressable
            style={[styles.moreModalItem, !isTripAdmin && { opacity: 0.45 }]}
            onPress={() => {
              setShowMoreActionsModal(false);
              if (!isTripAdmin) {
                showToast.info(
                  'Admin Only',
                  'Only trip admins can access trip settings.',
                );
                return;
              }
              router.push(`/(app)/trips/${id}/settings`);
            }}
          >
            <View
              style={[
                styles.moreModalIconWrap,
                { backgroundColor: 'rgba(148, 163, 184, 0.15)' },
              ]}
            >
              <AppIcon name="settings" size={20} color="#94A3B8" />
            </View>
            <Text
              style={[
                styles.moreModalLabel,
                { color: theme.colors.textPrimary },
              ]}
            >
              Settings
            </Text>
            {!isTripAdmin && (
              <Text
                style={{
                  fontSize: 11,
                  color: theme.colors.textTertiary,
                  marginLeft: 'auto',
                }}
              >
                Admin only
              </Text>
            )}
          </Pressable>
        </View>
      </BottomSheet>
    </View>
  );
}
