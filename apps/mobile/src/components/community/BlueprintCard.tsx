import React, { useMemo } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { motion, tabularNumbersStyle } from '@tripsplit/design-system';
import { useTheme } from '../../providers/ThemeProvider';
import AppIcon from '../common/AppIcon';
import { formatCurrency } from '../../utils/formatters';
import { haptics } from '../../utils/haptics';
import type { CommunityBlueprint } from '../../types/community.types';

const PRESS_SCALE = motion?.pressScale ?? 0.98;
const TABULAR_NUMS = tabularNumbersStyle ?? {
  fontVariant: ['tabular-nums'] as const,
  fontWeight: '700' as const,
};

export interface BlueprintCardProps {
  blueprint: CommunityBlueprint;
  onPress: () => void;
  testID?: string;
}

export function BlueprintCard({
  blueprint,
  onPress,
  testID,
}: BlueprintCardProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const partnerCount = useMemo(() => {
    if (typeof blueprint.partnerCount === 'number') {
      return blueprint.partnerCount;
    }
    let count = 0;
    for (const day of blueprint.days || []) {
      for (const stop of day.stops || []) {
        if (stop.vendorRef?.isWakeruPartner) count += 1;
      }
    }
    return count;
  }, [blueprint.days, blueprint.partnerCount]);

  const stopCount = useMemo(() => {
    if (typeof blueprint.stopCount === 'number') {
      return blueprint.stopCount;
    }
    return (blueprint.days || []).reduce(
      (sum, d) => sum + (d.stops?.length || 0),
      0,
    );
  }, [blueprint.days, blueprint.stopCount]);

  const perPersonMajor = (blueprint.estimatedPerPersonMinor || 0) / 100;
  const formattedPerPerson = formatCurrency(
    perPersonMajor,
    blueprint.currency || 'INR',
  );

  const durationText = `${blueprint.durationDays}D • ${blueprint.destinationCity}`;

  return (
    <Animated.View style={[styles.cardOuter, animatedStyle]}>
      <Pressable
        testID={testID || `blueprint-card-${blueprint.slug}`}
        onPressIn={() => {
          scale.value = withSpring(PRESS_SCALE, {
            damping: 18,
            stiffness: 320,
          });
        }}
        onPressOut={() => {
          scale.value = withSpring(1, { damping: 18, stiffness: 320 });
        }}
        onPress={() => {
          haptics.light();
          onPress();
        }}
        style={styles.cardInner}
      >
        {/* Inset Cover Photo + Scrim */}
        <View style={styles.mediaWrap}>
          {blueprint.coverPhotoUrl ? (
            <Image
              source={{ uri: blueprint.coverPhotoUrl }}
              style={styles.coverImage}
              resizeMode="cover"
            />
          ) : (
            <View
              style={[
                styles.placeholderArt,
                { backgroundColor: colors.primaryBg },
              ]}
            >
              <AppIcon name="map" size={32} color={colors.primary} />
            </View>
          )}

          <LinearGradient
            colors={['transparent', colors.overlay]}
            locations={[0.35, 1]}
            style={StyleSheet.absoluteFill}
          />

          {/* Top Pills Row */}
          <View style={styles.topOverlayRow}>
            <View
              style={[
                styles.durationPill,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <AppIcon name="calendar" size={12} color={colors.primary} />
              <Text
                style={[styles.durationText, { color: colors.textPrimary }]}
                numberOfLines={1}
              >
                {durationText}
              </Text>
            </View>

            <View
              style={[
                styles.clonePill,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <AppIcon name="copy" size={11} color={colors.success} />
              <Text
                style={[styles.clonePillText, { color: colors.textPrimary }]}
              >
                Cloned {blueprint.cloneCount || 0}x
              </Text>
            </View>
          </View>

          {/* Creator Badge over bottom-left scrim */}
          <View style={styles.bottomOverlayRow}>
            <View
              style={[
                styles.creatorBadge,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <AppIcon name="user-check" size={12} color={colors.primary} />
              <Text
                style={[styles.creatorText, { color: colors.textPrimary }]}
                numberOfLines={1}
              >
                {blueprint.creatorSnapshot?.displayName || 'Wakeru Traveler'}
              </Text>
            </View>

            {partnerCount > 0 ? (
              <View
                style={[
                  styles.partnerBadge,
                  {
                    backgroundColor: colors.successBg,
                    borderColor: colors.border,
                  },
                ]}
              >
                <AppIcon name="shield-check" size={12} color={colors.success} />
                <Text style={[styles.partnerText, { color: colors.success }]}>
                  {partnerCount} Verified Stay{partnerCount > 1 ? 's' : ''}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Body Content */}
        <View style={styles.body}>
          <Text
            style={[styles.title, { color: colors.textPrimary }]}
            numberOfLines={2}
          >
            {blueprint.title}
          </Text>

          <Text
            style={[styles.summary, { color: colors.textSecondary }]}
            numberOfLines={2}
          >
            {blueprint.summary}
          </Text>

          {/* Tags */}
          {Array.isArray(blueprint.tags) && blueprint.tags.length > 0 ? (
            <View style={styles.tagsRow}>
              {blueprint.tags.slice(0, 3).map(tag => (
                <View
                  key={tag}
                  style={[
                    styles.tagChip,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[styles.tagText, { color: colors.textSecondary }]}
                  >
                    #{tag}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          {/* Footer: Per-person budget & stops spec */}
          <View style={[styles.footer, { borderTopColor: colors.border }]}>
            <View style={styles.priceCol}>
              <Text style={[styles.priceLabel, { color: colors.textTertiary }]}>
                EST. PER PERSON
              </Text>
              <Text style={[styles.priceValue, { color: colors.textPrimary }]}>
                ~{formattedPerPerson}
                <Text
                  style={[styles.priceSub, { color: colors.textSecondary }]}
                >
                  {' '}
                  /person
                </Text>
              </Text>
            </View>

            <View style={styles.metaRight}>
              <View
                style={[
                  styles.stopsBadge,
                  {
                    backgroundColor: colors.primaryBg,
                    borderColor: colors.primaryBorder,
                  },
                ]}
              >
                <AppIcon name="map-pin" size={12} color={colors.primary} />
                <Text style={[styles.stopsText, { color: colors.primary }]}>
                  {stopCount} stops
                </Text>
              </View>
            </View>
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const createStyles = (colors: any) =>
  StyleSheet.create({
    cardOuter: {
      borderRadius: 24,
      backgroundColor: colors.surfaceElevated || colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
    },
    cardInner: {
      padding: 12,
      gap: 12,
    },
    mediaWrap: {
      height: 176,
      borderRadius: 18,
      overflow: 'hidden',
      position: 'relative',
      backgroundColor: colors.surfaceMuted,
    },
    coverImage: {
      width: '100%',
      height: '100%',
    },
    placeholderArt: {
      width: '100%',
      height: '100%',
      alignItems: 'center',
      justifyContent: 'center',
    },
    topOverlayRow: {
      position: 'absolute',
      top: 10,
      left: 10,
      right: 10,
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      gap: 6,
    },
    durationPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      borderWidth: 1,
      maxWidth: '62%',
    },
    durationText: {
      fontSize: 12,
      fontWeight: '700',
      flexShrink: 1,
    },
    clonePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderRadius: 999,
      borderWidth: 1,
    },
    clonePillText: {
      fontSize: 11,
      fontWeight: '700',
      ...TABULAR_NUMS,
    },
    bottomOverlayRow: {
      position: 'absolute',
      bottom: 10,
      left: 10,
      right: 10,
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
    },
    creatorBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 999,
      borderWidth: 1,
      maxWidth: '58%',
    },
    creatorText: {
      fontSize: 11,
      fontWeight: '700',
      flexShrink: 1,
    },
    partnerBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 999,
      borderWidth: 1,
    },
    partnerText: {
      fontSize: 11,
      fontWeight: '700',
    },
    body: {
      paddingHorizontal: 4,
      gap: 6,
    },
    title: {
      fontSize: 17,
      fontWeight: '800',
      letterSpacing: -0.3,
      flexShrink: 1,
    },
    summary: {
      fontSize: 13,
      lineHeight: 18,
      flexShrink: 1,
    },
    tagsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginTop: 2,
    },
    tagChip: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      borderWidth: 1,
    },
    tagText: {
      fontSize: 11,
      fontWeight: '600',
    },
    footer: {
      marginTop: 4,
      paddingTop: 10,
      borderTopWidth: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    priceCol: {
      flex: 1,
      gap: 2,
    },
    priceLabel: {
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 0.6,
    },
    priceValue: {
      fontSize: 16,
      fontWeight: '800',
      ...TABULAR_NUMS,
    },
    priceSub: {
      fontSize: 12,
      fontWeight: '500',
    },
    metaRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    stopsBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
    },
    stopsText: {
      fontSize: 12,
      fontWeight: '700',
      ...TABULAR_NUMS,
    },
  });
