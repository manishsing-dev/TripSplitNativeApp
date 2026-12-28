// app/(app)/quick-actions.tsx
import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Linking,
  Share,
  useWindowDimensions,
  Pressable,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { typeScale, motion } from '@tripsplit/design-system';

import { useAuthStore } from '../../stores/auth.store';
import { useMyTrips } from '../../hooks';
import { appAlert, showConfirmDialog } from '../../utils/dialog';
import { haptics } from '../../utils/haptics';
import { useTheme } from '../../providers/ThemeProvider';
import { GlobalBackground } from '../../components/ui/GlobalBackground';
import AppIcon from '../../components/common/AppIcon';

// ─── Hero Card Component ─────────────────────────────────────
function HeroActionCard({
  icon,
  title,
  subtitle,
  badge,
  primary,
  testID,
  onPress,
  delay,
}: {
  icon: string;
  title: string;
  subtitle: string;
  badge?: string;
  primary?: boolean;
  testID?: string;
  onPress: () => void;
  delay: number;
}) {
  const { colors } = useTheme();
  const pressScale = motion?.pressScale ?? 0.98;

  return (
    <Animated.View entering={FadeInDown.delay(delay).duration(260)}>
      <Pressable
        testID={testID}
        onPress={() => {
          haptics.light();
          onPress();
        }}
        style={({ pressed }) => [
          heroStyles.card,
          {
            backgroundColor: primary
              ? colors.primary
              : colors.surfaceElevated || colors.surface,
            borderColor: primary ? colors.primary : colors.border,
          },
          pressed && { transform: [{ scale: pressScale }], opacity: 0.94 },
        ]}
      >
        <View style={heroStyles.topRow}>
          <View
            style={[
              heroStyles.iconWrap,
              {
                backgroundColor: primary ? colors.surface : colors.primaryBg,
                borderColor: primary ? colors.surface : colors.primaryBorder,
              },
            ]}
          >
            <AppIcon name={icon as any} size={20} color={colors.primary} />
          </View>

          {badge ? (
            <View
              style={[
                heroStyles.badgePill,
                {
                  backgroundColor: primary
                    ? colors.surface
                    : colors.surfaceMuted,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text
                style={[
                  heroStyles.badgeText,
                  {
                    color: primary ? colors.textPrimary : colors.textSecondary,
                  },
                ]}
                numberOfLines={1}
              >
                {badge}
              </Text>
            </View>
          ) : (
            <View
              style={[
                heroStyles.arrowPill,
                {
                  backgroundColor: primary
                    ? colors.surface
                    : colors.surfaceMuted,
                  borderColor: colors.border,
                },
              ]}
            >
              <AppIcon
                name="arrow-right"
                size={13}
                color={primary ? colors.textPrimary : colors.textSecondary}
              />
            </View>
          )}
        </View>

        <View style={heroStyles.textBlock}>
          <Text
            style={[
              heroStyles.title,
              { color: primary ? colors.accentOn : colors.textPrimary },
            ]}
            numberOfLines={1}
          >
            {title}
          </Text>
          <Text
            style={[
              heroStyles.subtitle,
              { color: primary ? colors.accentOn : colors.textSecondary },
              primary && { opacity: 0.9 },
            ]}
            numberOfLines={1}
          >
            {subtitle}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

// ─── Utility Shortcut Tile ───────────────────────────────────
function QuickToolCard({
  icon,
  label,
  sub,
  testID,
  onPress,
  delay,
}: {
  icon: string;
  label: string;
  sub?: string;
  testID?: string;
  onPress: () => void;
  delay: number;
}) {
  const { colors } = useTheme();
  const pressScale = motion?.pressScale ?? 0.98;

  return (
    <Animated.View entering={FadeInDown.delay(delay).duration(240)}>
      <Pressable
        testID={testID}
        onPress={() => {
          haptics.light();
          onPress();
        }}
        style={({ pressed }) => [
          toolStyles.card,
          {
            backgroundColor: colors.surfaceElevated || colors.surface,
            borderColor: colors.border,
          },
          pressed && { transform: [{ scale: pressScale }], opacity: 0.92 },
        ]}
      >
        <View
          style={[
            toolStyles.iconAura,
            {
              backgroundColor: colors.primaryBg,
              borderColor: colors.primaryBorder,
            },
          ]}
        >
          <AppIcon name={icon as any} size={18} color={colors.primary} />
        </View>
        <Text
          style={[toolStyles.label, { color: colors.textPrimary }]}
          numberOfLines={1}
        >
          {label}
        </Text>
        {sub ? (
          <Text
            style={[toolStyles.sub, { color: colors.textTertiary }]}
            numberOfLines={1}
          >
            {sub}
          </Text>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

// ─── Main Screen Component ───────────────────────────────────
export default function QuickActionsScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 860;
  const isTablet = width >= 640 && width < 860;

  const { user } = useAuthStore();
  const userName = user?.displayName?.split(' ')[0] || 'Traveler';

  const { data: myTripsData } = useMyTrips({ includeArchived: false });
  const latestActiveTrip = useMemo(() => {
    const raw =
      myTripsData?.pages?.flatMap((p: any) => p?.trips || []) ||
      (myTripsData as any)?.trips ||
      [];
    return (
      raw.find((t: any) => t && !t.isArchived && t.status === 'active') ||
      raw.find((t: any) => t && !t.isArchived) ||
      null
    );
  }, [myTripsData]);

  const contentWidth = isDesktop ? Math.min(width - 48, 1050) : width - 32;
  const heroColWidth = isDesktop
    ? Math.floor((contentWidth - 36) / 4)
    : Math.floor((contentWidth - 12) / 2);
  const toolColWidth = isDesktop
    ? Math.floor((contentWidth - 72) / 4)
    : isTablet
      ? Math.floor((contentWidth - 24) / 3)
      : Math.floor((contentWidth - 12) / 2);

  const closeMenu = () => {
    haptics.light();
    router.back();
  };

  const handleAction = (route: string) => {
    haptics.medium();
    router.push(route as any);
  };

  const handleScanReceipt = async () => {
    haptics.medium();
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      showConfirmDialog({
        title: 'Permission Required',
        message: 'Camera access is required to scan receipts.',
        confirmLabel: 'Settings',
        onConfirm: () => Linking.openSettings(),
      });
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (!result.canceled && result.assets?.[0]) {
      router.push({
        pathname: '/(app)/receipts/confirm',
        params: {
          imageUri: result.assets[0].uri,
          tripId: latestActiveTrip?._id || '',
        },
      } as any);
    }
  };

  const handleShare = async () => {
    haptics.medium();
    try {
      await Share.share({
        message:
          'Join me on Wakeru — the ultimate tool for splitting expenses & traveling together!',
      });
    } catch (error: any) {
      appAlert('Notice', error.message);
    }
  };

  const heroActions = [
    {
      icon: 'credit-card',
      title: 'Add Expense',
      subtitle: latestActiveTrip?.title
        ? `To ${latestActiveTrip.title}`
        : 'Pick trip & split cost',
      badge: latestActiveTrip?.baseCurrency || undefined,
      primary: true,
      testID: 'quick-action-add-expense',
      onPress: () => handleAction('/expenses/create'),
    },
    {
      icon: 'map',
      title: 'New Trip',
      subtitle: 'Plan itinerary & stops',
      testID: 'quick-action-new-trip',
      onPress: () => handleAction('/create-trip'),
    },
    {
      icon: 'camera',
      title: 'Scan Receipt',
      subtitle: 'Auto-extract items',
      testID: 'quick-action-scan-receipt',
      onPress: handleScanReceipt,
    },
    {
      icon: 'file-text',
      title: 'Receipts Vault',
      subtitle: 'Review & convert scans',
      testID: 'quick-action-receipts-vault',
      onPress: () => handleAction('/receipts'),
    },
    {
      icon: 'check-circle',
      title: 'Settle Balances',
      subtitle: 'Clear pending IOUs',
      testID: 'quick-action-settle',
      onPress: () => handleAction('/settlements'),
    },
  ];

  const tools = [
    {
      icon: 'search',
      label: 'Search Travel',
      sub: 'Trips and trip details',
      testID: 'quick-tool-search',
      onPress: () => handleAction('/search'),
    },
    {
      icon: 'compass',
      label: 'Community Plans',
      sub: 'Clone itineraries',
      testID: 'quick-tool-community',
      onPress: () => handleAction('/community'),
    },
    {
      icon: 'map-pin',
      label: 'Explore Local',
      sub: 'Stays & experiences',
      testID: 'quick-tool-explore',
      onPress: () => handleAction('/explore'),
    },
    {
      icon: 'user-plus',
      label: 'Join Trip',
      sub: 'Enter invite code',
      testID: 'quick-tool-join',
      onPress: () => handleAction('/trips/join'),
    },
    {
      icon: 'bar-chart-2',
      label: 'Analytics',
      sub: 'Spend insights',
      testID: 'quick-tool-analytics',
      onPress: () => handleAction('/analytics'),
    },
    {
      icon: 'users',
      label: 'Companions',
      sub: 'Friends & groups',
      testID: 'quick-tool-friends',
      onPress: () => handleAction('/friends'),
    },
    {
      icon: 'sliders',
      label: 'Preferences',
      sub: 'Theme & appearance',
      testID: 'quick-tool-preferences',
      onPress: () => handleAction('/appearance'),
    },
    {
      icon: 'lock',
      label: 'Privacy & Lock',
      sub: 'Biometrics & data',
      testID: 'quick-tool-privacy',
      onPress: () => handleAction('/privacy'),
    },
    {
      icon: 'share-2',
      label: 'Share App',
      sub: 'Invite friends',
      testID: 'quick-tool-share',
      onPress: handleShare,
    },
  ];

  return (
    <View style={styles.root}>
      <GlobalBackground>
        <View style={styles.container}>
          <Pressable style={StyleSheet.absoluteFill} onPress={closeMenu} />

          <View
            style={[
              styles.contentWrapper,
              isDesktop && styles.desktopContentWrapper,
              { paddingTop: Math.max(insets.top, 12) + 12 },
            ]}
          >
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={[
                styles.scrollBody,
                { paddingBottom: Math.max(insets.bottom, 16) + 88 },
              ]}
            >
              {/* Editorial Header */}
              <View style={styles.headerRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.eyebrow, { color: colors.primary }]}>
                    QUICK COMMAND CENTER
                  </Text>
                  <Text
                    style={[
                      typeScale.title,
                      { color: colors.textPrimary, fontWeight: '800' },
                    ]}
                    numberOfLines={1}
                  >
                    Hey {userName}
                  </Text>
                  <Text
                    style={[typeScale.caption, { color: colors.textSecondary }]}
                  >
                    Instant shortcuts for trips, splits & curated plans
                  </Text>
                </View>

                <Pressable
                  testID="quick-actions-close"
                  onPress={closeMenu}
                  style={[
                    styles.closeBtn,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                  hitSlop={8}
                >
                  <AppIcon name="x" size={18} color={colors.textPrimary} />
                </Pressable>
              </View>

              {/* Active Trip Context Pill */}
              {latestActiveTrip ? (
                <Pressable
                  onPress={() => handleAction(`/trips/${latestActiveTrip._id}`)}
                  style={[
                    styles.activeTripBanner,
                    {
                      backgroundColor: colors.primaryBg,
                      borderColor: colors.primaryBorder,
                    },
                  ]}
                >
                  <View style={styles.activeTripLeft}>
                    <AppIcon name="plane" size={15} color={colors.primary} />
                    <Text
                      style={[
                        styles.activeTripText,
                        { color: colors.textPrimary },
                      ]}
                      numberOfLines={1}
                    >
                      Active Trip: {latestActiveTrip.title}
                    </Text>
                  </View>
                  <Text
                    style={[styles.activeTripCta, { color: colors.primary }]}
                  >
                    Open →
                  </Text>
                </Pressable>
              ) : null}

              {/* Primary Bento Grid */}
              <Text
                style={[styles.sectionLabel, { color: colors.textTertiary }]}
              >
                PRIMARY ACTIONS
              </Text>

              <View style={styles.heroGrid}>
                {heroActions.map((action, idx) => (
                  <View key={action.title} style={{ width: heroColWidth }}>
                    <HeroActionCard {...action} delay={30 + idx * 25} />
                  </View>
                ))}
              </View>

              {/* Tools & Preferences Grid */}
              <Text
                style={[
                  styles.sectionLabel,
                  { color: colors.textTertiary, marginTop: 24 },
                ]}
              >
                TOOLS, DISCOVERY & PREFERENCES
              </Text>

              <View style={styles.toolsGrid}>
                {tools.map((tool, idx) => (
                  <View key={tool.label} style={{ width: toolColWidth }}>
                    <QuickToolCard {...tool} delay={90 + idx * 20} />
                  </View>
                ))}
              </View>
            </ScrollView>
          </View>
        </View>
      </GlobalBackground>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { flex: 1 },
  contentWrapper: {
    flex: 1,
    paddingHorizontal: 16,
  },
  desktopContentWrapper: {
    maxWidth: 1100,
    alignSelf: 'center',
    width: '100%',
    paddingHorizontal: 24,
  },
  scrollBody: {
    paddingTop: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 16,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  activeTripBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 18,
  },
  activeTripLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  activeTripText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
  },
  activeTripCta: {
    fontSize: 12,
    fontWeight: '800',
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.9,
    marginBottom: 10,
    paddingLeft: 2,
  },
  heroGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  toolsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
});

const heroStyles = StyleSheet.create({
  card: {
    height: 136,
    borderRadius: 24,
    borderWidth: 1,
    padding: 15,
    justifyContent: 'space-between',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  iconWrap: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowPill: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  textBlock: {
    gap: 3,
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 1,
  },
});

const toolStyles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
    gap: 8,
    minHeight: 102,
    justifyContent: 'center',
  },
  iconAura: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  sub: {
    fontSize: 11,
    flexShrink: 1,
  },
});
