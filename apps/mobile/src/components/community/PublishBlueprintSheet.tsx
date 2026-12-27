import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useTheme } from '../../providers/ThemeProvider';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import AppIcon from '../common/AppIcon';
import { usePublishTripBlueprint } from '../../hooks/useCommunity';
import {
  useCommunityScope,
  assertCommunityScope,
  communityScopeCurrent,
  type CommunityReadScope,
} from '../../services/communityReadPrivacy';
import { showToast } from '../../utils/toast';
import { haptics } from '../../utils/haptics';
import { normalizeApiError } from '../../utils/error';
import { SITE_URL } from '../../config/branding';
import type {
  BlueprintVisibility,
  CommunityBlueprint,
} from '../../types/community.types';
import type { ITrip } from '../../types/trip.types';

const SUGGESTED_TAGS = [
  'weekend',
  'coastal',
  'foodie',
  'budget-friendly',
  'mountain',
  'verified-stays',
  'backpacking',
  'family',
];

export interface PublishBlueprintSheetProps {
  visible: boolean;
  onClose: () => void;
  trip: ITrip;
  itineraryStops?: Array<{ id: string; title: string; existingTip?: string }>;
}

export function PublishBlueprintSheet({
  visible,
  onClose,
  trip,
  itineraryStops = [],
}: PublishBlueprintSheetProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const publishMutation = usePublishTripBlueprint(trip._id);
  const scope = useCommunityScope();
  const modalScope = useRef<{
    scope: CommunityReadScope;
    tripId: string;
  } | null>(null);
  if (!visible) modalScope.current = null;
  else if (!modalScope.current)
    modalScope.current = { scope, tripId: trip._id };
  const canShow = Boolean(
    modalScope.current?.scope.owner &&
    modalScope.current.tripId === trip._id &&
    communityScopeCurrent(modalScope.current.scope),
  );

  const [title, setTitle] = useState(trip.title || '');
  const [summary, setSummary] = useState(
    trip.description || `Curated itinerary for ${trip.title}`,
  );
  const [visibility, setVisibility] =
    useState<BlueprintVisibility>('PRIVATE_LINK');
  const [selectedTags, setSelectedTags] = useState<string[]>(['weekend']);
  const [creatorTipsByStopId, setCreatorTipsByStopId] = useState<
    Record<string, string>
  >({});
  const [publishedBlueprint, setPublishedBlueprint] =
    useState<CommunityBlueprint | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setTitle(trip.title || '');
      setSummary(
        trip.description ||
          `Curated itinerary for ${trip.title || 'this trip'}`,
      );
      setPublishedBlueprint(null);
      setErrorMsg(null);
      setVisibility('PRIVATE_LINK');
      setSelectedTags(['weekend']);
      setCreatorTipsByStopId({});
    }
  }, [
    visible,
    scope.epoch,
    scope.region,
    trip._id,
    trip.title,
    trip.description,
  ]);

  const toggleTag = (tag: string) => {
    haptics.selection();
    setSelectedTags(prev => {
      if (prev.includes(tag)) return prev.filter(t => t !== tag);
      if (prev.length >= 8) return prev;
      return [...prev, tag];
    });
  };

  const handlePublish = async () => {
    const captured = modalScope.current;
    if (!captured || !canShow || !communityScopeCurrent(captured.scope)) return;
    haptics.medium();
    setErrorMsg(null);
    try {
      const cleanedTips: Record<string, string> = {};
      for (const [k, v] of Object.entries(creatorTipsByStopId)) {
        if (v && v.trim()) cleanedTips[k] = v.trim();
      }
      const bp = await publishMutation.mutateAsync({
        title: title.trim() || trip.title,
        summary: summary.trim() || trip.description || trip.title,
        visibility,
        tags: selectedTags,
        coverPhotoUrl: trip.coverImage || undefined,
        creatorTipsByStopId: cleanedTips,
      });
      assertCommunityScope(captured.scope);
      if (modalScope.current !== captured) return;
      if (bp) {
        setPublishedBlueprint(bp);
        haptics.success();
        showToast.success('Blueprint Published', 'Share link is ready!');
      }
    } catch (err) {
      if (
        !communityScopeCurrent(captured.scope) ||
        modalScope.current !== captured
      )
        return;
      const normalized = normalizeApiError(err);
      setErrorMsg(
        normalized.message ||
          'Could not publish blueprint. Check itinerary stops.',
      );
    }
  };

  const shareUrl = publishedBlueprint?.slug
    ? `${SITE_URL}/blueprint/${publishedBlueprint.slug}`
    : '';

  const handleCopyLink = async () => {
    const captured = modalScope.current;
    if (
      !shareUrl ||
      !captured ||
      !canShow ||
      !communityScopeCurrent(captured.scope)
    )
      return;
    await Clipboard.setStringAsync(shareUrl);
    if (
      !communityScopeCurrent(captured.scope) ||
      modalScope.current !== captured
    )
      return;
    haptics.light();
    showToast.success('Copied', 'Blueprint link copied to clipboard');
  };

  const handleNativeShare = async () => {
    const captured = modalScope.current;
    if (
      !shareUrl ||
      !publishedBlueprint ||
      !captured ||
      !canShow ||
      !communityScopeCurrent(captured.scope)
    )
      return;
    await Share.share({
      title: publishedBlueprint.title,
      message: `Check out my trip blueprint "${publishedBlueprint.title}" on Wakeru:\n${shareUrl}`,
      url: shareUrl,
    }).catch(() => {});
  };

  if (!canShow) return null;

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={
        publishedBlueprint ? 'Blueprint Ready to Share' : 'Share Trip Plan'
      }
      subtitle={
        publishedBlueprint
          ? 'Friends can preview & clone into their own Trip'
          : 'Turn this itinerary into a cloneable template'
      }
      snapPoints={['85%', '94%']}
      scrollable={true}
      testID="publish-blueprint-sheet"
    >
      <View style={styles.container}>
        {/* Privacy & Safety Shield Callout */}
        <View
          testID="privacy-safety-shield"
          style={[
            styles.shieldCard,
            {
              backgroundColor: colors.successBg,
              borderColor: colors.border,
            },
          ]}
        >
          <View style={styles.shieldHeader}>
            <AppIcon name="shield-check" size={18} color={colors.success} />
            <Text style={[styles.shieldTitle, { color: colors.textPrimary }]}>
              Privacy & Safety Shield
            </Text>
          </View>
          <Text style={[styles.shieldBody, { color: colors.textSecondary }]}>
            Friend names, IOUs, receipt photos, and check-in PINs/OTPs are
            automatically stripped.
          </Text>
        </View>

        {publishedBlueprint ? (
          <View style={styles.successBox}>
            <Text
              style={[styles.sectionLabel, { color: colors.textSecondary }]}
            >
              SHAREABLE BLUEPRINT LINK
            </Text>
            <View
              style={[
                styles.linkBox,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                },
              ]}
            >
              <AppIcon name="link" size={15} color={colors.primary} />
              <Text
                style={[styles.linkText, { color: colors.textPrimary }]}
                numberOfLines={1}
              >
                {shareUrl}
              </Text>
            </View>

            <View style={styles.shareBtnRow}>
              <Button
                title="Copy Link"
                variant="outline"
                onPress={handleCopyLink}
                style={styles.halfBtn}
              />
              <Button
                title="Share"
                variant="primary"
                onPress={handleNativeShare}
                style={styles.halfBtn}
              />
            </View>
          </View>
        ) : (
          <>
            {/* Visibility Toggle */}
            <Text
              style={[styles.sectionLabel, { color: colors.textSecondary }]}
            >
              VISIBILITY
            </Text>
            <View
              style={[
                styles.segmentedWrap,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                },
              ]}
            >
              <Pressable
                testID="visibility-private-link"
                onPress={() => {
                  haptics.selection();
                  setVisibility('PRIVATE_LINK');
                }}
                style={[
                  styles.segmentBtn,
                  visibility === 'PRIVATE_LINK' && {
                    backgroundColor: colors.surface,
                    borderColor: colors.primaryBorder,
                    borderWidth: 1,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    {
                      color:
                        visibility === 'PRIVATE_LINK'
                          ? colors.primary
                          : colors.textSecondary,
                    },
                  ]}
                >
                  Private Friend Link
                </Text>
              </Pressable>

              <Pressable
                testID="visibility-public-community"
                onPress={() => {
                  haptics.selection();
                  setVisibility('PUBLIC_COMMUNITY');
                }}
                style={[
                  styles.segmentBtn,
                  visibility === 'PUBLIC_COMMUNITY' && {
                    backgroundColor: colors.surface,
                    borderColor: colors.primaryBorder,
                    borderWidth: 1,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    {
                      color:
                        visibility === 'PUBLIC_COMMUNITY'
                          ? colors.primary
                          : colors.textSecondary,
                    },
                  ]}
                >
                  Publish to Community
                </Text>
              </Pressable>
            </View>

            {/* Title */}
            <View style={styles.fieldGroup}>
              <Text
                style={[styles.sectionLabel, { color: colors.textSecondary }]}
              >
                BLUEPRINT TITLE
              </Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                maxLength={100}
                placeholder="e.g. Goa 4D Coastal Escape"
                placeholderTextColor={colors.textTertiary}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                    color: colors.textPrimary,
                  },
                ]}
              />
            </View>

            {/* Summary */}
            <View style={styles.fieldGroup}>
              <Text
                style={[styles.sectionLabel, { color: colors.textSecondary }]}
              >
                SUMMARY
              </Text>
              <TextInput
                value={summary}
                onChangeText={setSummary}
                maxLength={500}
                multiline
                numberOfLines={3}
                placeholder="Describe pacing, vibe, and highlights..."
                placeholderTextColor={colors.textTertiary}
                style={[
                  styles.input,
                  styles.multilineInput,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                    color: colors.textPrimary,
                  },
                ]}
              />
            </View>

            {/* Tags Selector */}
            <View style={styles.fieldGroup}>
              <Text
                style={[styles.sectionLabel, { color: colors.textSecondary }]}
              >
                TAGS (MAX 8)
              </Text>
              <View style={styles.tagsWrap}>
                {SUGGESTED_TAGS.map(tag => {
                  const active = selectedTags.includes(tag);
                  return (
                    <Pressable
                      key={tag}
                      onPress={() => toggleTag(tag)}
                      style={[
                        styles.tagPill,
                        {
                          backgroundColor: active
                            ? colors.primaryBg
                            : colors.surfaceMuted,
                          borderColor: active
                            ? colors.primaryBorder
                            : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.tagPillText,
                          {
                            color: active
                              ? colors.primary
                              : colors.textSecondary,
                          },
                        ]}
                      >
                        #{tag}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Optional Per-Stop Creator Tips */}
            {itineraryStops.length > 0 ? (
              <View style={styles.fieldGroup}>
                <Text
                  style={[styles.sectionLabel, { color: colors.textSecondary }]}
                >
                  CREATOR TIPS BY STOP (OPTIONAL)
                </Text>
                {itineraryStops.slice(0, 5).map(stop => (
                  <View key={stop.id} style={styles.tipItem}>
                    <Text
                      style={[
                        styles.tipStopName,
                        { color: colors.textPrimary },
                      ]}
                      numberOfLines={1}
                    >
                      {stop.title}
                    </Text>
                    <TextInput
                      value={
                        creatorTipsByStopId[stop.id] ?? stop.existingTip ?? ''
                      }
                      onChangeText={text =>
                        setCreatorTipsByStopId(prev => ({
                          ...prev,
                          [stop.id]: text,
                        }))
                      }
                      maxLength={280}
                      placeholder="Add an insider tip for travelers..."
                      placeholderTextColor={colors.textTertiary}
                      style={[
                        styles.input,
                        {
                          backgroundColor: colors.surfaceMuted,
                          borderColor: colors.border,
                          color: colors.textPrimary,
                        },
                      ]}
                    />
                  </View>
                ))}
              </View>
            ) : null}

            {errorMsg ? (
              <View
                style={[
                  styles.errorBox,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.danger,
                  },
                ]}
              >
                <Text style={[styles.errorText, { color: colors.danger }]}>
                  {errorMsg}
                </Text>
              </View>
            ) : null}

            <Button
              title={
                publishMutation.isPending
                  ? 'Sanitizing & Publishing...'
                  : visibility === 'PUBLIC_COMMUNITY'
                    ? 'Publish to Community'
                    : 'Create Private Share Link'
              }
              variant="primary"
              loading={publishMutation.isPending}
              onPress={handlePublish}
            />
          </>
        )}
      </View>
    </BottomSheet>
  );
}

const createStyles = (colors: any) =>
  StyleSheet.create({
    container: {
      gap: 16,
      paddingBottom: 28,
    },
    shieldCard: {
      borderRadius: 20,
      borderWidth: 1,
      padding: 14,
      gap: 6,
    },
    shieldHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    shieldTitle: {
      fontSize: 14,
      fontWeight: '800',
      flexShrink: 1,
    },
    shieldBody: {
      fontSize: 13,
      lineHeight: 18,
    },
    sectionLabel: {
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 0.6,
    },
    segmentedWrap: {
      flexDirection: 'row',
      borderRadius: 16,
      borderWidth: 1,
      padding: 4,
      gap: 4,
    },
    segmentBtn: {
      flex: 1,
      paddingVertical: 10,
      paddingHorizontal: 8,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    segmentText: {
      fontSize: 12,
      fontWeight: '700',
      textAlign: 'center',
    },
    fieldGroup: {
      gap: 8,
    },
    input: {
      borderWidth: 1,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 11,
      fontSize: 14,
    },
    multilineInput: {
      minHeight: 76,
      textAlignVertical: 'top',
    },
    tagsWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    tagPill: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
    },
    tagPillText: {
      fontSize: 12,
      fontWeight: '700',
    },
    tipItem: {
      gap: 4,
    },
    tipStopName: {
      fontSize: 12,
      fontWeight: '700',
    },
    errorBox: {
      borderRadius: 14,
      borderWidth: 1,
      padding: 12,
    },
    errorText: {
      fontSize: 13,
      fontWeight: '600',
    },
    successBox: {
      gap: 12,
    },
    linkBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      borderWidth: 1,
      borderRadius: 14,
      padding: 12,
    },
    linkText: {
      flex: 1,
      fontSize: 13,
      fontWeight: '600',
    },
    shareBtnRow: {
      flexDirection: 'row',
      gap: 10,
    },
    halfBtn: {
      flex: 1,
    },
  });
