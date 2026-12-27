import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { tabularNumbersStyle } from '@tripsplit/design-system';
import { useTheme } from '../../../providers/ThemeProvider';
import { GlobalBackground } from '../../../components/ui/GlobalBackground';
import { Button } from '../../../components/ui/Button';
import AppIcon from '../../../components/common/AppIcon';
import { CloneBlueprintModal } from '../../../components/community/CloneBlueprintModal';
import { useBlueprintDetail } from '../../../hooks/useCommunity';
import { formatCurrency } from '../../../utils/formatters';
import { haptics } from '../../../utils/haptics';

const TABULAR_NUMS = tabularNumbersStyle ?? {
  fontVariant: ['tabular-nums'] as const,
  fontWeight: '700' as const,
};

export default function CommunityBlueprintDetailScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const {
    data: blueprint,
    isLoading,
    refetch,
  } = useBlueprintDetail(Array.isArray(slug) ? slug[0] : slug);
  const [budgetExpanded, setBudgetExpanded] = useState(true);
  const [showCloneModal, setShowCloneModal] = useState(false);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler(event => {
    scrollY.value = event.contentOffset.y;
  });

  const stickyHeaderStyle = useAnimatedStyle(() => {
    const opacity = interpolate(
      scrollY.value,
      [140, 210],
      [0, 1],
      Extrapolation.CLAMP,
    );
    const translateY = interpolate(
      scrollY.value,
      [140, 210],
      [-10, 0],
      Extrapolation.CLAMP,
    );
    return {
      opacity,
      transform: [{ translateY }],
    };
  });

  if (isLoading && !blueprint) {
    return (
      <GlobalBackground>
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.mutedText, { color: colors.textSecondary }]}>
            Loading trip blueprint...
          </Text>
        </View>
      </GlobalBackground>
    );
  }

  if (!blueprint) {
    return (
      <GlobalBackground>
        <View style={styles.centerBox}>
          <AppIcon name="map" size={32} color={colors.textTertiary} />
          <Text style={[styles.heroTitle, { color: colors.textPrimary }]}>
            Blueprint unavailable
          </Text>
          <Button
            title="Try Again"
            variant="outline"
            onPress={() => {
              void refetch();
            }}
          />
          <Button
            title="Go Back"
            variant="outline"
            onPress={() => router.back()}
          />
        </View>
      </GlobalBackground>
    );
  }

  const currency = blueprint.currency || 'INR';
  const perPersonFormatted = formatCurrency(
    (blueprint.estimatedPerPersonMinor || 0) / 100,
    currency,
  );
  const totalStops = (blueprint.days || []).reduce(
    (sum, d) => sum + (d.stops?.length || 0),
    0,
  );

  return (
    <GlobalBackground>
      {/* Animated Sticky Header on Scroll */}
      <Animated.View
        pointerEvents="box-none"
        style={[
          styles.stickyHeader,
          stickyHeaderStyle,
          {
            paddingTop: Math.max(insets.top, 10),
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <Pressable
          onPress={() => router.back()}
          style={[
            styles.stickyBackBtn,
            {
              backgroundColor: colors.surfaceMuted,
              borderColor: colors.border,
            },
          ]}
        >
          <AppIcon name="arrow-left" size={18} color={colors.textPrimary} />
        </Pressable>
        <Text
          style={[styles.stickyTitle, { color: colors.textPrimary }]}
          numberOfLines={1}
        >
          {blueprint.title} • ~{perPersonFormatted}/pax
        </Text>
      </Animated.View>

      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingBottom: Math.max(insets.bottom, 16) + 108,
        }}
      >
        {/* Hero Cover */}
        <View style={styles.heroWrap}>
          {blueprint.coverPhotoUrl ? (
            <Image
              source={{ uri: blueprint.coverPhotoUrl }}
              style={styles.heroImg}
              resizeMode="cover"
            />
          ) : (
            <View
              style={[
                styles.heroPlaceholder,
                { backgroundColor: colors.primaryBg },
              ]}
            >
              <AppIcon name="map" size={44} color={colors.primary} />
            </View>
          )}
          <LinearGradient
            colors={['transparent', colors.overlay]}
            locations={[0.3, 1]}
            style={StyleSheet.absoluteFill}
          />

          <Pressable
            onPress={() => router.back()}
            style={[
              styles.floatingBackBtn,
              {
                top: Math.max(insets.top, 12) + 8,
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <AppIcon name="arrow-left" size={18} color={colors.textPrimary} />
          </Pressable>

          <View style={styles.heroTextBox}>
            <View
              style={[
                styles.regionPill,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <AppIcon name="map-pin" size={12} color={colors.primary} />
              <Text style={[styles.regionText, { color: colors.textPrimary }]}>
                {blueprint.destinationCity}, {blueprint.destinationCountry}
              </Text>
            </View>
            <Text style={[styles.heroTitle, { color: colors.accentOn }]}>
              {blueprint.title}
            </Text>
            <Text style={[styles.heroCreator, { color: colors.accentOn }]}>
              By {blueprint.creatorSnapshot?.displayName || 'Wakeru Traveler'}
            </Text>
          </View>
        </View>

        <View style={styles.bodyPad}>
          {/* Stat Pills Row */}
          <View style={styles.statsRow}>
            {[
              { label: 'DURATION', val: `${blueprint.durationDays} Days` },
              { label: 'PER PERSON', val: `~${perPersonFormatted}` },
              { label: 'STOPS', val: `${totalStops}` },
              { label: 'CLONES', val: `${blueprint.cloneCount || 0}` },
            ].map(stat => (
              <View
                key={stat.label}
                style={[
                  styles.statCard,
                  {
                    backgroundColor: colors.surfaceElevated || colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text
                  style={[styles.statLabel, { color: colors.textTertiary }]}
                >
                  {stat.label}
                </Text>
                <Text
                  style={[styles.statVal, { color: colors.textPrimary }]}
                  numberOfLines={1}
                >
                  {stat.val}
                </Text>
              </View>
            ))}
          </View>

          {/* Summary */}
          <Text style={[styles.summaryText, { color: colors.textSecondary }]}>
            {blueprint.summary}
          </Text>

          {/* Collapsible Anonymized Budget Breakdown */}
          {Array.isArray(blueprint.budgetBenchmarks) &&
          blueprint.budgetBenchmarks.length > 0 ? (
            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: colors.surfaceElevated || colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <Pressable
                onPress={() => {
                  haptics.selection();
                  setBudgetExpanded(v => !v);
                }}
                style={styles.sectionHeaderRow}
              >
                <View style={styles.sectionHeaderLeft}>
                  <AppIcon name="pie-chart" size={16} color={colors.primary} />
                  <Text
                    style={[styles.sectionTitle, { color: colors.textPrimary }]}
                  >
                    Anonymized Budget Breakdown
                  </Text>
                </View>
                <AppIcon
                  name={budgetExpanded ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={colors.textSecondary}
                />
              </Pressable>

              {budgetExpanded ? (
                <View style={styles.benchmarksList}>
                  {blueprint.budgetBenchmarks.map((bm, idx) => (
                    <View
                      key={`${bm.category}-${idx}`}
                      style={[
                        styles.benchmarkRow,
                        { borderTopColor: colors.border },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            styles.benchmarkLabel,
                            { color: colors.textPrimary },
                          ]}
                        >
                          {bm.label}
                        </Text>
                        <Text
                          style={[
                            styles.benchmarkSub,
                            { color: colors.textTertiary },
                          ]}
                        >
                          {bm.costBasis === 'PER_PERSON'
                            ? 'Per person estimate'
                            : bm.costBasis === 'PER_NIGHT'
                              ? 'Per night estimate'
                              : 'Per group estimate'}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.benchmarkAmount,
                          { color: colors.textPrimary },
                        ]}
                      >
                        {formatCurrency(
                          (bm.estimatedMinor || 0) / 100,
                          currency,
                        )}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Day-by-Day Timeline */}
          <Text style={[styles.timelineHeading, { color: colors.textPrimary }]}>
            Day-by-Day Itinerary
          </Text>

          {(blueprint.days || []).map(day => (
            <View
              key={`day-${day.dayNumber}`}
              style={[
                styles.dayCard,
                {
                  backgroundColor: colors.surfaceElevated || colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <View
                style={[styles.dayHeader, { borderBottomColor: colors.border }]}
              >
                <View
                  style={[
                    styles.dayPill,
                    {
                      backgroundColor: colors.primaryBg,
                      borderColor: colors.primaryBorder,
                    },
                  ]}
                >
                  <Text style={[styles.dayPillText, { color: colors.primary }]}>
                    DAY {day.dayNumber}
                  </Text>
                </View>
                <Text
                  style={[styles.dayTitle, { color: colors.textPrimary }]}
                  numberOfLines={2}
                >
                  {day.title}
                </Text>
              </View>

              <View style={styles.stopsCol}>
                {(day.stops || []).map((stop, sIdx) => {
                  const vendor = stop.vendorRef;
                  const isPartner = Boolean(vendor?.isWakeruPartner);
                  const isPaused =
                    isPartner && vendor?.liveStatus === 'UNAVAILABLE_OR_PAUSED';

                  return (
                    <View
                      key={`stop-${day.dayNumber}-${sIdx}`}
                      style={[
                        styles.stopItem,
                        {
                          backgroundColor: colors.surfaceMuted,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <View style={styles.stopTopRow}>
                        <Text
                          style={[styles.stopTime, { color: colors.primary }]}
                        >
                          {stop.startTimeLabel || stop.timeWindow}
                        </Text>
                        <Text
                          style={[
                            styles.stopCat,
                            { color: colors.textTertiary },
                          ]}
                        >
                          {stop.category}
                        </Text>
                      </View>

                      <Text
                        style={[
                          styles.stopTitle,
                          { color: colors.textPrimary },
                        ]}
                      >
                        {stop.title}
                      </Text>

                      {stop.location?.name ? (
                        <View style={styles.locRow}>
                          <AppIcon
                            name="map-pin"
                            size={12}
                            color={colors.textTertiary}
                          />
                          <Text
                            style={[
                              styles.locText,
                              { color: colors.textSecondary },
                            ]}
                            numberOfLines={1}
                          >
                            {stop.location.name}
                          </Text>
                        </View>
                      ) : null}

                      {stop.creatorTip ? (
                        <View
                          style={[
                            styles.tipBox,
                            {
                              backgroundColor: colors.surface,
                              borderColor: colors.border,
                            },
                          ]}
                        >
                          <AppIcon
                            name="sparkles"
                            size={12}
                            color={colors.primary}
                          />
                          <Text
                            style={[
                              styles.tipText,
                              { color: colors.textSecondary },
                            ]}
                          >
                            {stop.creatorTip}
                          </Text>
                        </View>
                      ) : null}

                      {/* Embedded Live Wakeru Partner Card */}
                      {isPartner && vendor ? (
                        <View
                          testID={`partner-vendor-card-${day.dayNumber}-${sIdx}`}
                          style={[
                            styles.vendorCard,
                            {
                              backgroundColor: colors.surface,
                              borderColor: isPaused
                                ? colors.border
                                : colors.primaryBorder,
                            },
                          ]}
                        >
                          <View style={styles.vendorHeaderRow}>
                            <View style={{ flex: 1, gap: 2 }}>
                              <Text
                                style={[
                                  styles.vendorName,
                                  { color: colors.textPrimary },
                                ]}
                                numberOfLines={1}
                              >
                                {vendor.businessNameSnapshot ||
                                  'Wakeru Partner'}
                              </Text>
                              {vendor.serviceTitleSnapshot ? (
                                <Text
                                  style={[
                                    styles.vendorService,
                                    { color: colors.textSecondary },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {vendor.serviceTitleSnapshot}
                                </Text>
                              ) : null}
                            </View>

                            {isPaused ? (
                              <View
                                style={[
                                  styles.pausedBadge,
                                  {
                                    backgroundColor: colors.surfaceMuted,
                                    borderColor: colors.border,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.pausedText,
                                    { color: colors.textTertiary },
                                  ]}
                                >
                                  Seasonal / Currently Unavailable
                                </Text>
                              </View>
                            ) : (
                              <View
                                style={[
                                  styles.liveBadge,
                                  { backgroundColor: colors.successBg },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.liveText,
                                    { color: colors.success },
                                  ]}
                                >
                                  Live Partner
                                </Text>
                              </View>
                            )}
                          </View>

                          <View style={styles.vendorMetaRow}>
                            {typeof vendor.currentPriceMinor === 'number' &&
                            vendor.currentPriceMinor > 0 ? (
                              <Text
                                style={[
                                  styles.vendorPrice,
                                  { color: colors.textPrimary },
                                ]}
                              >
                                {formatCurrency(
                                  vendor.currentPriceMinor / 100,
                                  vendor.currency || currency,
                                )}
                              </Text>
                            ) : null}
                            {Number(vendor.reviewCount || 0) > 0 ? (
                              <Text
                                style={[
                                  styles.vendorRating,
                                  { color: colors.textSecondary },
                                ]}
                              >
                                ★ {Number(vendor.ratingAvg || 0).toFixed(1)} (
                                {vendor.reviewCount})
                              </Text>
                            ) : null}
                          </View>
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      </Animated.ScrollView>

      {/* Sticky Bottom CTA */}
      <View
        style={[
          styles.stickyBottomBar,
          {
            paddingBottom: Math.max(insets.bottom, 12) + 8,
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
          },
        ]}
      >
        <View style={{ flex: 1 }}>
          <Text style={[styles.bottomLabel, { color: colors.textTertiary }]}>
            EST. BUDGET / PERSON
          </Text>
          <Text style={[styles.bottomPrice, { color: colors.textPrimary }]}>
            ~{perPersonFormatted}
          </Text>
        </View>
        <Button
          testID="use-this-plan-btn"
          title="Use This Plan"
          variant="primary"
          onPress={() => {
            haptics.medium();
            setShowCloneModal(true);
          }}
        />
      </View>

      <CloneBlueprintModal
        visible={showCloneModal}
        onClose={() => setShowCloneModal(false)}
        blueprint={blueprint}
      />
    </GlobalBackground>
  );
}

const createStyles = (colors: any) =>
  StyleSheet.create({
    centerBox: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      padding: 24,
    },
    mutedText: {
      fontSize: 14,
    },
    stickyHeader: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      zIndex: 30,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 16,
      paddingBottom: 10,
      borderBottomWidth: 1,
    },
    stickyBackBtn: {
      width: 34,
      height: 34,
      borderRadius: 10,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stickyTitle: {
      flex: 1,
      fontSize: 15,
      fontWeight: '700',
    },
    heroWrap: {
      height: 256,
      position: 'relative',
      backgroundColor: colors.surfaceMuted,
    },
    heroImg: {
      width: '100%',
      height: '100%',
    },
    heroPlaceholder: {
      width: '100%',
      height: '100%',
      alignItems: 'center',
      justifyContent: 'center',
    },
    floatingBackBtn: {
      position: 'absolute',
      left: 16,
      width: 38,
      height: 38,
      borderRadius: 12,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroTextBox: {
      position: 'absolute',
      left: 16,
      right: 16,
      bottom: 18,
      gap: 6,
    },
    regionPill: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
      borderWidth: 1,
    },
    regionText: {
      fontSize: 11,
      fontWeight: '700',
    },
    heroTitle: {
      fontSize: 22,
      fontWeight: '900',
      letterSpacing: -0.4,
      flexShrink: 1,
    },
    heroCreator: {
      fontSize: 12,
      fontWeight: '600',
      opacity: 0.9,
    },
    bodyPad: {
      padding: 16,
      gap: 16,
    },
    statsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    statCard: {
      flexGrow: 1,
      minWidth: '22%',
      borderRadius: 16,
      borderWidth: 1,
      padding: 10,
      gap: 3,
    },
    statLabel: {
      fontSize: 9,
      fontWeight: '700',
      letterSpacing: 0.5,
    },
    statVal: {
      fontSize: 14,
      fontWeight: '800',
      ...TABULAR_NUMS,
    },
    summaryText: {
      fontSize: 14,
      lineHeight: 20,
    },
    sectionCard: {
      borderRadius: 24,
      borderWidth: 1,
      padding: 16,
      gap: 12,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    sectionHeaderLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      flex: 1,
    },
    sectionTitle: {
      fontSize: 15,
      fontWeight: '800',
      flexShrink: 1,
    },
    benchmarksList: {
      gap: 10,
    },
    benchmarkRow: {
      borderTopWidth: 1,
      paddingTop: 10,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    benchmarkLabel: {
      fontSize: 13,
      fontWeight: '700',
    },
    benchmarkSub: {
      fontSize: 11,
      marginTop: 1,
    },
    benchmarkAmount: {
      fontSize: 14,
      fontWeight: '800',
      ...TABULAR_NUMS,
    },
    timelineHeading: {
      fontSize: 17,
      fontWeight: '800',
      letterSpacing: -0.2,
    },
    dayCard: {
      borderRadius: 24,
      borderWidth: 1,
      padding: 14,
      gap: 12,
    },
    dayHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingBottom: 10,
      borderBottomWidth: 1,
    },
    dayPill: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
      borderWidth: 1,
    },
    dayPillText: {
      fontSize: 11,
      fontWeight: '800',
    },
    dayTitle: {
      flex: 1,
      fontSize: 15,
      fontWeight: '800',
    },
    stopsCol: {
      gap: 10,
    },
    stopItem: {
      borderRadius: 18,
      borderWidth: 1,
      padding: 12,
      gap: 6,
    },
    stopTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    stopTime: {
      fontSize: 11,
      fontWeight: '800',
    },
    stopCat: {
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 0.5,
    },
    stopTitle: {
      fontSize: 15,
      fontWeight: '700',
      flexShrink: 1,
    },
    locRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    locText: {
      fontSize: 12,
      flexShrink: 1,
    },
    tipBox: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 6,
      padding: 9,
      borderRadius: 12,
      borderWidth: 1,
      marginTop: 2,
    },
    tipText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 16,
    },
    vendorCard: {
      marginTop: 4,
      borderRadius: 16,
      borderWidth: 1,
      padding: 12,
      gap: 6,
    },
    vendorHeaderRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
    },
    vendorName: {
      fontSize: 14,
      fontWeight: '800',
    },
    vendorService: {
      fontSize: 12,
    },
    pausedBadge: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 999,
      borderWidth: 1,
    },
    pausedText: {
      fontSize: 10,
      fontWeight: '700',
    },
    liveBadge: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 999,
    },
    liveText: {
      fontSize: 10,
      fontWeight: '800',
    },
    vendorMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    vendorPrice: {
      fontSize: 14,
      fontWeight: '800',
      ...TABULAR_NUMS,
    },
    vendorRating: {
      fontSize: 12,
      fontWeight: '600',
    },
    stickyBottomBar: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      borderTopWidth: 1,
      paddingHorizontal: 16,
      paddingTop: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    bottomLabel: {
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 0.6,
    },
    bottomPrice: {
      fontSize: 18,
      fontWeight: '900',
      ...TABULAR_NUMS,
    },
  });
