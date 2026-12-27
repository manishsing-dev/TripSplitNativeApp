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
import { useCloneBlueprint } from '../../hooks/useCommunity';
import {
  useCommunityScope,
  assertCommunityScope,
  communityScopeCurrent,
  type CommunityReadScope,
} from '../../services/communityReadPrivacy';
import { formatCurrency } from '../../utils/formatters';
import { haptics } from '../../utils/haptics';
import { showToast } from '../../utils/toast';
import { normalizeApiError } from '../../utils/error';
import type {
  BlueprintBudgetBenchmark,
  CommunityBlueprint,
} from '../../types/community.types';

const TABULAR_NUMS = tabularNumbersStyle ?? {
  fontVariant: ['tabular-nums'] as const,
  fontWeight: '700' as const,
};

export function computeCloneBudgetEstimate(
  benchmarks: BlueprintBudgetBenchmark[],
  groupSize: number,
  durationDays: number,
): { estimatedTotalMinor: number; estimatedPerPersonMinor: number } {
  const safeGroup = Math.max(1, Math.round(groupSize));
  const nights = Math.max(1, Math.round(durationDays) - 1);

  let estimatedTotalMinor = 0;
  for (const bm of benchmarks || []) {
    const unit = Math.max(0, Number(bm.estimatedMinor || 0));
    if (bm.costBasis === 'PER_PERSON') {
      estimatedTotalMinor += Math.round(unit * safeGroup);
    } else if (bm.costBasis === 'PER_NIGHT') {
      estimatedTotalMinor += Math.round(unit * nights);
    } else {
      estimatedTotalMinor += Math.round(unit);
    }
  }

  return {
    estimatedTotalMinor,
    estimatedPerPersonMinor: Math.round(estimatedTotalMinor / safeGroup),
  };
}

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

  const [startDate, setStartDate] = useState<Date>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d;
  });
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [groupSize, setGroupSize] = useState<number>(
    Math.max(1, blueprint.recommendedGroupSize || 2),
  );
  const [includeBudgetExpenses, setIncludeBudgetExpenses] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!visible || !canShow) return;
    const date = new Date();
    date.setDate(date.getDate() + 7);
    setStartDate(date);
    setGroupSize(Math.max(1, blueprint.recommendedGroupSize || 2));
    setIncludeBudgetExpenses(true);
    setShowDatePicker(false);
    setErrorMsg(null);
  }, [
    visible,
    canShow,
    scope.epoch,
    scope.region,
    blueprint.slug,
    blueprint.recommendedGroupSize,
  ]);

  const durationDays = Math.max(1, blueprint.durationDays || 1);
  const endDate = useMemo(() => {
    const d = new Date(startDate.getTime());
    d.setDate(d.getDate() + durationDays - 1);
    return d;
  }, [startDate, durationDays]);

  const budgetEstimate = useMemo(() => {
    if (!blueprint.budgetBenchmarks?.length) {
      const scaledTotal = Math.round(
        (blueprint.estimatedPerPersonMinor || 0) * groupSize,
      );
      return {
        estimatedTotalMinor: scaledTotal,
        estimatedPerPersonMinor: Math.round(
          scaledTotal / Math.max(1, groupSize),
        ),
      };
    }
    return computeCloneBudgetEstimate(
      blueprint.budgetBenchmarks,
      groupSize,
      durationDays,
    );
  }, [blueprint, groupSize, durationDays]);

  const handleConfirmClone = async () => {
    const captured = modalScope.current;
    if (!captured || !canShow || !communityScopeCurrent(captured.scope)) return;
    haptics.medium();
    setErrorMsg(null);
    try {
      const result = await cloneMutation.mutateAsync({
        startDate: startDate.toISOString(),
        groupSize,
        includeBudgetExpenses,
        targetCurrency: blueprint.currency || 'INR',
      });
      assertCommunityScope(captured.scope);
      if (modalScope.current !== captured) return;
      const clonedTripId = String(
        result?.trip?._id || (result?.trip as any)?.id || '',
      ).trim();
      if (!clonedTripId) {
        throw new Error('Cloned trip ID missing from server response.');
      }
      haptics.success();
      showToast.success(
        'Trip Created',
        `${result.trip.title} was created on the server.`,
      );
      onClose();
      router.replace(`/trips/${clonedTripId}` as any);
    } catch (err) {
      if (
        !communityScopeCurrent(captured.scope) ||
        modalScope.current !== captured
      )
        return;
      const normalized = normalizeApiError(err);
      const msg = normalized.message || 'Unable to clone blueprint right now.';
      setErrorMsg(msg);
      showToast.error('Clone Failed', msg);
    }
  };

  const currency = blueprint.currency || 'INR';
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
                END DATE ({durationDays}D)
              </Text>
              <Text
                testID="clone-end-date-text"
                style={[styles.dateText, { color: colors.textPrimary }]}
              >
                {format(endDate, 'MMM d, yyyy')}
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
              EST. TOTAL ({groupSize} PAX)
            </Text>
            <Text
              testID="clone-est-total"
              style={[styles.totalValue, { color: colors.textPrimary }]}
            >
              {formatCurrency(
                budgetEstimate.estimatedTotalMinor / 100,
                currency,
              )}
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
              {formatCurrency(
                budgetEstimate.estimatedPerPersonMinor / 100,
                currency,
              )}
            </Text>
          </View>
        </View>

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
                Creates editable planned expenses offline in SQLite
              </Text>
            </View>
            <Switch
              value={includeBudgetExpenses}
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
            cloneMutation.isPending
              ? 'Creating Your Trip...'
              : 'Clone & Open Trip'
          }
          variant="primary"
          loading={cloneMutation.isPending}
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
