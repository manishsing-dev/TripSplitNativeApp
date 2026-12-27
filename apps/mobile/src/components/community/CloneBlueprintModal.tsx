import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { format } from 'date-fns';
import { router } from 'expo-router';
import { tabularNumbersStyle } from '@tripsplit/design-system';
import { useTheme } from '../../providers/ThemeProvider';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import AppIcon from '../common/AppIcon';
import {
  useCloneBlueprint,
  usePreviewCloneBlueprint,
} from '../../hooks/useCommunity';
import {
  useCommunityScope,
  assertCommunityScope,
  communityScopeCurrent,
  type CommunityReadScope,
} from '../../services/communityReadPrivacy';
import { serverCurrencyExponent } from '../../utils/bookingSnapshotMoney';
import {
  computeCloneBudgetEstimate,
  formatCommunityMinor,
  roundedCommunityShare,
  validCloneSelection,
  validCloneOperationId,
  reviewedClonePreview,
} from '../../utils/communityMoney';
import { generateUUID } from '../../utils/uuid';
import { haptics } from '../../utils/haptics';
import { showToast } from '../../utils/toast';
import { normalizeApiError } from '../../utils/error';
import type {
  CloneBlueprintInput,
  CommunityBlueprint,
} from '../../types/community.types';

const TABULAR_NUMS = tabularNumbersStyle ?? {
  fontVariant: ['tabular-nums'] as const,
  fontWeight: '700' as const,
};

export { computeCloneBudgetEstimate } from '../../utils/communityMoney';
type Review = {
  fingerprint: string;
  input: CloneBlueprintInput;
  preview: NonNullable<ReturnType<typeof reviewedClonePreview>>;
  operationId: string;
};
// Retain an uncertain reviewed action for this app session even if its
// modal is closed/reopened. Different account epochs or regions cannot use it.
const uncertainCopies = new Map<string, Review>();
const copyKey = (scope: CommunityReadScope, slug: string) =>
  JSON.stringify([scope.owner, scope.epoch, scope.region, slug]);
const startingGroup = (value: number) =>
  Number.isSafeInteger(value) && value >= 1 && value <= 50 ? value : 1;

export interface CloneBlueprintModalProps {
  visible: boolean;
  onClose: () => void;
  blueprint: CommunityBlueprint;
}

export function CloneBlueprintModal({
  visible,
  onClose,
  blueprint,
}: CloneBlueprintModalProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const cloneMutation = useCloneBlueprint(blueprint.slug);
  const previewMutation = usePreviewCloneBlueprint(blueprint.slug);
  const scope = useCommunityScope();
  const modalScope = useRef<{ scope: CommunityReadScope; slug: string } | null>(
    null,
  );
  if (!visible) modalScope.current = null;
  else if (!modalScope.current)
    modalScope.current = { scope, slug: blueprint.slug };
  const canShow = Boolean(
    modalScope.current?.scope.owner &&
    modalScope.current.slug === blueprint.slug &&
    communityScopeCurrent(modalScope.current.scope),
  );

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const [startDate, setStartDate] = useState<Date>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d;
  });
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [groupSize, setGroupSize] = useState<number>(
    startingGroup(blueprint.recommendedGroupSize),
  );
  const [includeBudgetExpenses, setIncludeBudgetExpenses] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reviewed, setReviewed] = useState<Review | null>(null);
  const [attempted, setAttempted] = useState<string | null>(null);
  const pendingAction = useRef<object | null>(null);
  const selectionRef = useRef<string | null>(null);
  useEffect(() => {
    if (!visible || !canShow) return;
    const captured = modalScope.current;
    const prior = captured
      ? uncertainCopies.get(copyKey(captured.scope, captured.slug))
      : undefined;
    if (prior) {
      setStartDate(new Date(prior.input.startDate));
      setGroupSize(prior.input.groupSize);
      setIncludeBudgetExpenses(prior.input.includeBudgetExpenses === true);
      setReviewed(prior);
      setAttempted(prior.fingerprint);
      setErrorMsg(
        'Previous copy status uncertain. Retry the exact reviewed copy or check your trips.',
      );
    } else {
      const date = new Date();
      date.setDate(date.getDate() + 7);
      setStartDate(date);
      setGroupSize(startingGroup(blueprint.recommendedGroupSize));
      setIncludeBudgetExpenses(true);
      setErrorMsg(null);
      setReviewed(null);
      setAttempted(null);
    }
    setShowDatePicker(false);
    pendingAction.current = null;
  }, [
    visible,
    canShow,
    scope.epoch,
    scope.region,
    blueprint.slug,
    blueprint.recommendedGroupSize,
  ]);

  const currency =
    serverCurrencyExponent(blueprint.currency) !== null
      ? blueprint.currency
      : null;
  const durationDays =
    Number.isSafeInteger(blueprint.durationDays) && blueprint.durationDays > 0
      ? blueprint.durationDays
      : null;
  const endDate = useMemo(() => {
    if (durationDays === null || !Number.isFinite(startDate.getTime()))
      return null;
    const date = new Date(startDate.getTime());
    date.setDate(date.getDate() + durationDays - 1);
    return date;
  }, [startDate, durationDays]);
  const selection = useMemo<CloneBlueprintInput | null>(() => {
    if (!currency || !Number.isFinite(startDate.getTime())) return null;
    const input = {
      startDate: startDate.toISOString(),
      groupSize,
      includeBudgetExpenses,
      targetCurrency: currency,
    };
    return validCloneSelection(input) ? input : null;
  }, [currency, startDate, groupSize, includeBudgetExpenses]);
  const fingerprint = selection
    ? JSON.stringify([blueprint.slug, selection])
    : null;
  selectionRef.current = fingerprint;
  const currentReview =
    reviewed && reviewed.fingerprint === fingerprint ? reviewed : null;
  const changedAfterAttempt = attempted !== null && attempted !== fingerprint;
  const budgetEstimate = useMemo(
    () =>
      durationDays === null
        ? null
        : computeCloneBudgetEstimate(
            blueprint.budgetBenchmarks,
            groupSize,
            durationDays,
            currency,
          ),
    [blueprint.budgetBenchmarks, groupSize, durationDays, currency],
  );
  const displayedTotal = currentReview
    ? currentReview.preview.totalBudgetMinor
    : (budgetEstimate?.estimatedTotalMinor ?? null);
  const displayedShare =
    displayedTotal === null
      ? null
      : roundedCommunityShare(displayedTotal, groupSize);
  const shownEnd = currentReview
    ? new Date(currentReview.preview.endDate)
    : endDate;

  const handleConfirmClone = async () => {
    const captured = modalScope.current;
    const requestFingerprint = fingerprint;
    if (
      !mounted.current ||
      !captured ||
      !canShow ||
      !communityScopeCurrent(captured.scope) ||
      pendingAction.current
    )
      return;
    if (!selection || !requestFingerprint) {
      setErrorMsg(
        'Copy currency or selection unavailable. Refresh the template.',
      );
      return;
    }
    if (changedAfterAttempt) {
      setErrorMsg(
        'Previous copy status may be uncertain. Restore the previously reviewed selection to retry or check your trips.',
      );
      return;
    }
    const action = {};
    pendingAction.current = action;
    haptics.medium();
    setErrorMsg(null);
    try {
      if (!currentReview) {
        const preview = await previewMutation.mutateAsync(selection);
        assertCommunityScope(captured.scope);
        if (
          !mounted.current ||
          modalScope.current !== captured ||
          selectionRef.current !== requestFingerprint
        )
          return;
        const operationId = generateUUID();
        if (!validCloneOperationId(operationId))
          throw new Error('Copy review could not be saved.');
        setReviewed({
          fingerprint: requestFingerprint,
          input: selection,
          preview,
          operationId,
        });
        return;
      }
      // Same in-session reviewed body and UUID for every uncertain retry.
      setAttempted(requestFingerprint);
      const receiptKey = copyKey(captured.scope, captured.slug);
      const uncertain = uncertainCopies.get(receiptKey);
      if (uncertain && uncertain.operationId !== currentReview.operationId)
        throw new Error(
          'Previous copy status must be reviewed before another copy.',
        );
      uncertainCopies.set(receiptKey, currentReview);
      const result = await cloneMutation.mutateAsync({
        ...currentReview.input,
        previewId: currentReview.preview.previewId,
        operationId: currentReview.operationId,
      });
      assertCommunityScope(captured.scope);
      if (
        uncertainCopies.get(receiptKey)?.operationId ===
        currentReview.operationId
      )
        uncertainCopies.delete(receiptKey);
      if (
        !mounted.current ||
        modalScope.current !== captured ||
        selectionRef.current !== requestFingerprint
      )
        return;
      const clonedTripId = result.trip._id;
      if (!clonedTripId)
        throw new Error('Cloned trip ID missing from server response.');
      haptics.success();
      showToast.success(
        'Trip Created',
        `${result.trip.title} was created on the server.`,
      );
      onClose();
      router.replace(`/trips/${clonedTripId}` as any);
    } catch (err: any) {
      if (
        !mounted.current ||
        !communityScopeCurrent(captured.scope) ||
        modalScope.current !== captured ||
        selectionRef.current !== requestFingerprint
      )
        return;
      const normalized = normalizeApiError(err);
      const msg =
        normalized.message || 'Unable to verify or create the copy right now.';
      // This exact backend review-conflict is checked before any clone writes.
      // A changed preview requires another explicit user review, not a silent retry.
      if (
        currentReview &&
        (err?.statusCode ?? err?.response?.status) === 400 &&
        msg.includes(
          'The template or exchange rate changed. Review your copy again.',
        )
      ) {
        const receiptKey = copyKey(captured.scope, captured.slug);
        if (
          uncertainCopies.get(receiptKey)?.operationId ===
          currentReview.operationId
        )
          uncertainCopies.delete(receiptKey);
        setReviewed(null);
        setAttempted(null);
      }
      setErrorMsg(msg);
      if (currentReview) showToast.error('Copy status unavailable', msg);
    } finally {
      if (pendingAction.current === action) pendingAction.current = null;
    }
  };
  if (!canShow) return null;

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Use This Plan"
      subtitle="Shift dates and scale estimates to your group"
      snapPoints={['65%', '82%']}
      scrollable={true}
      testID="clone-blueprint-modal"
    >
      <View style={styles.container}>
        {/* Date Selector + Computed End Date */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surfaceMuted,
              borderColor: colors.border,
            },
          ]}
        >
          <View style={styles.datesRow}>
            <Pressable
              disabled={previewMutation.isPending || cloneMutation.isPending}
              onPress={() => {
                haptics.light();
                setShowDatePicker(true);
              }}
              style={styles.dateCol}
            >
              <Text style={[styles.label, { color: colors.textTertiary }]}>
                START DATE
              </Text>
              <View style={styles.dateValueRow}>
                <AppIcon name="calendar" size={15} color={colors.primary} />
                <Text
                  testID="clone-start-date-text"
                  style={[styles.dateText, { color: colors.textPrimary }]}
                >
                  {format(startDate, 'MMM d, yyyy')}
                </Text>
              </View>
            </Pressable>

            <AppIcon name="arrow-right" size={16} color={colors.textTertiary} />

            <View style={[styles.dateCol, { alignItems: 'flex-end' }]}>
              <Text style={[styles.label, { color: colors.textTertiary }]}>
                END DATE {durationDays !== null ? `(${durationDays}D)` : ''}
              </Text>
              <Text
                testID="clone-end-date-text"
                style={[styles.dateText, { color: colors.textPrimary }]}
              >
                {shownEnd ? format(shownEnd, 'MMM d, yyyy') : 'Unavailable'}
              </Text>
            </View>
          </View>

          {showDatePicker ? (
            <DateTimePicker
              value={startDate}
              mode="date"
              display={Platform.OS === 'ios' ? 'inline' : 'default'}
              minimumDate={new Date()}
              onChange={(_event, chosen) => {
                if (Platform.OS !== 'ios') setShowDatePicker(false);
                if (chosen) setStartDate(chosen);
              }}
            />
          ) : null}
        </View>

        {/* Group Size Stepper */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surfaceMuted,
              borderColor: colors.border,
            },
          ]}
        >
          <View style={styles.stepperRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                Group Size
              </Text>
              <Text style={[styles.cardSub, { color: colors.textSecondary }]}>
                Recalculates per-person & stay split budgets
              </Text>
            </View>

            <View style={styles.stepperControls}>
              <Pressable
                testID="group-size-minus"
                disabled={previewMutation.isPending || cloneMutation.isPending}
                onPress={() => {
                  haptics.selection();
                  setGroupSize(g => Math.max(1, g - 1));
                }}
                style={[
                  styles.stepBtn,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <AppIcon name="minus" size={16} color={colors.textPrimary} />
              </Pressable>

              <Text
                testID="group-size-value"
                style={[styles.stepValue, { color: colors.textPrimary }]}
              >
                {groupSize}
              </Text>

              <Pressable
                testID="group-size-plus"
                disabled={previewMutation.isPending || cloneMutation.isPending}
                onPress={() => {
                  haptics.selection();
                  setGroupSize(g => Math.min(50, g + 1));
                }}
                style={[
                  styles.stepBtn,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <AppIcon name="plus" size={16} color={colors.textPrimary} />
              </Pressable>
            </View>
          </View>
        </View>

        {/* Scaled Totals Preview */}
        <View
          style={[
            styles.totalsCard,
            {
              backgroundColor: colors.primaryBg,
              borderColor: colors.primaryBorder,
            },
          ]}
        >
          <View style={styles.totalItem}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>
              {currentReview ? 'REVIEWED TOTAL' : 'EST. TOTAL'} ({groupSize}{' '}
              PAX)
            </Text>
            <Text
              testID="clone-est-total"
              style={[styles.totalValue, { color: colors.textPrimary }]}
            >
              {displayedTotal === null
                ? 'Estimate unavailable'
                : formatCommunityMinor(displayedTotal, currency)}
            </Text>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <View style={[styles.totalItem, { alignItems: 'flex-end' }]}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>
              EST. PER PERSON
            </Text>
            <Text
              testID="clone-est-per-person"
              style={[styles.totalValue, { color: colors.primary }]}
            >
              {displayedShare === null
                ? 'Estimate unavailable'
                : formatCommunityMinor(displayedShare, currency)}
            </Text>
          </View>
        </View>

        <Text style={[styles.cardSub, { color: colors.textSecondary }]}>
          Copy currency: {currency ?? 'Unavailable'}
          {currency ? ' (original template)' : ''}
        </Text>
        {currentReview ? (
          <Text
            testID="copy-reviewed-summary"
            style={[styles.cardSub, { color: colors.textPrimary }]}
          >
            Reviewed server copy: {currentReview.preview.title} ·{' '}
            {currentReview.preview.expenseCount} planned expense items ·{' '}
            {currentReview.preview.dayCount} itinerary days
          </Text>
        ) : (
          <Text style={[styles.cardSub, { color: colors.textSecondary }]}>
            Local estimates are approximate. Review the current server copy
            before creating a trip.
          </Text>
        )}
        {changedAfterAttempt ? (
          <Text style={[styles.cardSub, { color: colors.danger }]}>
            Previous copy status uncertain. Restore the reviewed selection or
            check your trips.
          </Text>
        ) : null}

        {/* Include Estimated Expenses Toggle */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surfaceMuted,
              borderColor: colors.border,
            },
          ]}
        >
          <View style={styles.toggleRow}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                Include estimated expense budget items
              </Text>
              <Text style={[styles.cardSub, { color: colors.textSecondary }]}>
                Adds planned budget items to the server copy; verified details
                appear after refresh
              </Text>
            </View>
            <Switch
              value={includeBudgetExpenses}
              disabled={previewMutation.isPending || cloneMutation.isPending}
              onValueChange={val => {
                haptics.selection();
                setIncludeBudgetExpenses(val);
              }}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor={colors.surface}
            />
          </View>
        </View>

        {errorMsg ? (
          <View
            testID="clone-error-banner"
            style={[
              styles.errorBox,
              {
                backgroundColor: colors.surfaceMuted,
                borderColor: colors.danger,
              },
            ]}
          >
            <AppIcon name="alert-circle" size={16} color={colors.danger} />
            <Text style={[styles.errorText, { color: colors.danger }]}>
              {errorMsg}
            </Text>
          </View>
        ) : null}

        <Button
          testID="confirm-clone-btn"
          title={
            previewMutation.isPending
              ? 'Reviewing Copy...'
              : cloneMutation.isPending
                ? 'Creating Your Trip...'
                : currentReview
                  ? attempted
                    ? 'Retry Reviewed Copy'
                    : 'Create Reviewed Trip'
                  : 'Review Copy'
          }
          variant="primary"
          loading={previewMutation.isPending || cloneMutation.isPending}
          disabled={
            !selection ||
            changedAfterAttempt ||
            previewMutation.isPending ||
            cloneMutation.isPending
          }
          onPress={handleConfirmClone}
        />
      </View>
    </BottomSheet>
  );
}

const createStyles = (colors: any) =>
  StyleSheet.create({
    container: {
      gap: 14,
      paddingBottom: 24,
    },
    card: {
      borderRadius: 20,
      borderWidth: 1,
      padding: 14,
    },
    datesRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    dateCol: {
      flex: 1,
      gap: 4,
    },
    label: {
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 0.6,
    },
    dateValueRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    dateText: {
      fontSize: 14,
      fontWeight: '700',
      ...TABULAR_NUMS,
    },
    stepperRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    cardTitle: {
      fontSize: 14,
      fontWeight: '700',
      flexShrink: 1,
    },
    cardSub: {
      fontSize: 12,
      marginTop: 2,
      flexShrink: 1,
    },
    stepperControls: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    stepBtn: {
      width: 34,
      height: 34,
      borderRadius: 12,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepValue: {
      fontSize: 16,
      fontWeight: '800',
      minWidth: 24,
      textAlign: 'center',
      ...TABULAR_NUMS,
    },
    totalsCard: {
      borderRadius: 20,
      borderWidth: 1,
      padding: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    totalItem: {
      flex: 1,
      gap: 4,
    },
    divider: {
      width: 1,
      height: 32,
    },
    totalValue: {
      fontSize: 18,
      fontWeight: '800',
      ...TABULAR_NUMS,
    },
    toggleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    errorBox: {
      borderRadius: 14,
      borderWidth: 1,
      padding: 12,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    errorText: {
      flex: 1,
      fontSize: 13,
      fontWeight: '600',
    },
  });
