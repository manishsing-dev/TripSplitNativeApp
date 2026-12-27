import React, { useMemo, useState, useRef } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  TextInput,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { useTheme } from '../../../../../providers/ThemeProvider';
import {
  useDeleteAvailabilityOverride,
  useUpsertAvailabilityOverride,
  useVendorAvailabilityOverrides,
} from '../../../../../hooks/useLocal';
import {
  Card,
  EmptyState,
  RetryErrorState,
  SectionHeader,
  Skeleton,
  StatusChip,
} from '../../../../../components/ui';
import AppIcon from '../../../../../components/common/AppIcon';
import { appAlert, showConfirmDialog } from '../../../../../utils/dialog';
import {
  availabilityOverrideInput,
  availabilityRulePrice,
  savedRulesOnDay,
  serviceAvailabilityCurrency,
  inclusiveRuleEnd,
} from '../../../../../utils/vendorAvailability';
import {
  getSessionEpoch,
  getSyncAccountId,
} from '../../../../../db/sessionEpoch';
import { useRegionStore } from '../../../../../stores/region.store';
import { TimeSlotManagerSection } from './TimeSlotManagerSection';
import { normalizeApiError } from '../../../../../utils/error';
import { haptics } from '../../../../../utils/haptics';
import { showToast } from '../../../../../utils/toast';
import type {
  BusinessService,
  ServiceAvailabilityOverride,
} from '../../../../../types/local.types';

interface AvailabilityTabProps {
  businessId: string;
  services: BusinessService[];
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function toYmd(year: number, monthZeroIdx: number, day: number): string {
  const m = String(monthZeroIdx + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

export function AvailabilityTab({
  businessId,
  services,
}: AvailabilityTabProps) {
  const theme = useTheme();
  const today = useMemo(() => new Date(), []);
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedServiceId, setSelectedServiceId] = useState<
    string | undefined
  >(undefined);
  const [rangeStart, setRangeStart] = useState<string | null>(null);
  const [rangeEnd, setRangeEnd] = useState<string | null>(null);
  const [ruleMode, setRuleMode] = useState<'block' | 'price'>('block');
  const [customPrice, setCustomPrice] = useState('');
  const [customUnits, setCustomUnits] = useState('');
  const [note, setNote] = useState('');
  const writeInFlight = useRef(false);
  const activeRegion = useRegionStore(s => s.regionCode);
  const [scope] = useState(() => ({
    owner: getSyncAccountId(),
    epoch: getSessionEpoch(),
    region: useRegionStore.getState().regionCode,
  }));
  const currentScope = () =>
    Boolean(
      scope.owner &&
      scope.owner === getSyncAccountId() &&
      scope.epoch === getSessionEpoch() &&
      scope.region === activeRegion &&
      scope.region === useRegionStore.getState().regionCode,
    );

  const activeServices = useMemo(
    () =>
      Array.isArray(services)
        ? services.filter(
            s => s?.businessId === businessId && s?.status !== 'archived',
          )
        : [],
    [services, businessId],
  );

  const {
    data: rawOverrides = [],
    isLoading,
    isRefetching,
    error,
    refetch,
  } = useVendorAvailabilityOverrides(currentScope() ? businessId : undefined);

  const upsertMutation = useUpsertAvailabilityOverride();
  const deleteMutation = useDeleteAvailabilityOverride();

  const overrides: ServiceAvailabilityOverride[] = useMemo(
    () =>
      Array.isArray(rawOverrides)
        ? rawOverrides.filter(
            ov =>
              ov.businessId === businessId &&
              (!selectedServiceId ||
                !ov.serviceId ||
                ov.serviceId === selectedServiceId),
          )
        : [],
    [rawOverrides, businessId, selectedServiceId],
  );

  const monthLabel = useMemo(() => {
    const d = new Date(Date.UTC(viewYear, viewMonth, 1));
    return d.toLocaleDateString('en-IN', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }, [viewYear, viewMonth]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();
    const daysInMonth = new Date(
      Date.UTC(viewYear, viewMonth + 1, 0),
    ).getUTCDate();
    const cells: Array<{ key: string; day: number | null; ymd?: string }> = [];

    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push({ key: `pad-start-${i}`, day: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push({
        key: `day-${d}`,
        day: d,
        ymd: toYmd(viewYear, viewMonth, d),
      });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ key: `pad-end-${cells.length}`, day: null });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const selectedService = activeServices.find(s => s.id === selectedServiceId);
  const currency = serviceAvailabilityCurrency(selectedService);

  const handlePrevMonth = () => {
    haptics.light();
    if (viewMonth === 0) {
      setViewYear(y => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth(m => m - 1);
    }
  };

  const handleNextMonth = () => {
    haptics.light();
    if (viewMonth === 11) {
      setViewYear(y => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth(m => m + 1);
    }
  };

  const handleDayPress = (ymd: string) => {
    haptics.selection();
    if (!rangeStart || (rangeStart && rangeEnd)) {
      setRangeStart(ymd);
      setRangeEnd(null);
      return;
    }
    if (ymd < rangeStart) {
      setRangeEnd(rangeStart);
      setRangeStart(ymd);
    } else {
      setRangeEnd(ymd);
    }
  };

  const isInSelectedRange = (ymd?: string): boolean => {
    if (!ymd || !rangeStart) return false;
    if (!rangeEnd) return ymd === rangeStart;
    return ymd >= rangeStart && ymd <= rangeEnd;
  };

  const handleApplyRule = async () => {
    if (writeInFlight.current || !currentScope()) return;
    if (isLoading || isRefetching || error || !rangeStart) {
      appAlert(
        'Review availability',
        'Load current calendar rules and select dates first.',
      );
      return;
    }
    if (selectedServiceId && !selectedService) {
      appAlert(
        'Review service',
        'The selected service is no longer available. Choose another.',
      );
      return;
    }
    const override =
      ruleMode === 'price'
        ? availabilityOverrideInput(customPrice, customUnits, selectedService)
        : { priceOverrideMinor: null, unitsAvailableOverride: null };
    if (!override) {
      appAlert(
        'Invalid override',
        'Choose a service with its saved currency. Enter an exact rate or whole unit count within its configured inventory.',
      );
      return;
    }
    const { priceOverrideMinor, unitsAvailableOverride } = override;
    const matching = overrides.filter(
      row =>
        (row.serviceId ?? null) === (selectedServiceId ?? null) &&
        row.startDate.slice(0, 10) === rangeStart &&
        inclusiveRuleEnd(row.endDate) === (rangeEnd || rangeStart),
    );
    if (
      matching.length > 1 ||
      (matching.length === 1 && !matching[0].updatedAt)
    ) {
      appAlert(
        'Review saved rules',
        'The current exact date window is ambiguous or has no revision. Refresh before editing.',
      );
      return;
    }
    const commit = async () => {
      if (!currentScope() || writeInFlight.current) return;
      writeInFlight.current = true;
      haptics.medium();
      try {
        const response = await upsertMutation.mutateAsync({
          businessId,
          data: {
            serviceId: selectedServiceId ?? null,
            startDate: rangeStart,
            endDate: rangeEnd || rangeStart,
            inclusiveEnd: true,
            isBlocked: ruleMode === 'block',
            priceOverrideMinor,
            unitsAvailableOverride,
            note: note.trim() || undefined,
            ...(matching[0]?.updatedAt
              ? { expectedUpdatedAt: matching[0].updatedAt }
              : {}),
          },
        });
        if (!currentScope()) return;
        if (
          response?.success !== true ||
          !response.data?.id ||
          response.data.businessId !== businessId ||
          (response.data.serviceId ?? null) !== (selectedServiceId ?? null) ||
          response.data.startDate.slice(0, 10) !== rangeStart ||
          inclusiveRuleEnd(response.data.endDate) !==
            (rangeEnd || rangeStart) ||
          response.data.isBlocked !== (ruleMode === 'block') ||
          (response.data.priceOverrideMinor ?? null) !== priceOverrideMinor ||
          (response.data.unitsAvailableOverride ?? null) !==
            unitsAvailableOverride
        ) {
          await refetch();
          appAlert(
            'Review saved rules',
            'Update outcome could not be verified. Check current availability before resubmitting.',
          );
          return;
        }
        const latest = await refetch();
        if (!currentScope()) return;
        const row = latest.data?.find(item => item.id === response.data.id);
        if (
          latest.isError ||
          !row ||
          row.businessId !== businessId ||
          (row.serviceId ?? null) !== (selectedServiceId ?? null) ||
          row.isBlocked !== (ruleMode === 'block') ||
          (row.priceOverrideMinor ?? null) !== priceOverrideMinor ||
          (row.unitsAvailableOverride ?? null) !== unitsAvailableOverride
        ) {
          appAlert(
            'Review saved rules',
            'The current server read does not confirm this change. Refresh before editing.',
          );
          return;
        }
        haptics.success();
        showToast.success(
          ruleMode === 'block'
            ? 'Dates blocked on availability calendar'
            : 'Custom pricing/inventory rule saved',
        );
        setRangeStart(null);
        setRangeEnd(null);
        setCustomPrice('');
        setCustomUnits('');
        setNote('');
      } catch (err: any) {
        if (currentScope()) {
          await refetch();
          appAlert(
            'Review saved rules',
            normalizeApiError(err).message + ' Refresh before resubmitting.',
          );
        }
      } finally {
        writeInFlight.current = false;
      }
    };
    if (matching.length === 1)
      showConfirmDialog({
        title: 'Replace this saved date rule?',
        message: `Existing rule: ${matching[0].isBlocked ? 'Blocked' : availabilityRulePrice(matching[0], activeServices)}. Confirm the new values for this exact date range.`,
        cancelLabel: 'Cancel',
        confirmLabel: 'Replace rule',
        onConfirm: commit,
      });
    else await commit();
  };

  const handleDeleteRule = (ov: ServiceAvailabilityOverride) => {
    showConfirmDialog({
      title: 'Remove Date Rule',
      message: 'Remove this availability override?',
      cancelLabel: 'Cancel',
      confirmLabel: 'Remove',
      destructive: true,
      onConfirm: async () => {
        if (
          !currentScope() ||
          writeInFlight.current ||
          ov.businessId !== businessId ||
          !ov.updatedAt
        )
          return;
        writeInFlight.current = true;
        try {
          const response = await deleteMutation.mutateAsync({
            overrideId: ov.id,
            businessId,
            expectedUpdatedAt: ov.updatedAt,
          });
          if (!currentScope()) return;
          const latest = await refetch();
          if (!currentScope()) return;
          if (
            response?.success !== true ||
            latest.isError ||
            !Array.isArray(latest.data) ||
            latest.data.some(row => row.id === ov.id)
          )
            appAlert('Review saved rules', 'Removal could not be confirmed.');
          else showToast.info('Availability override removed');
        } catch (err: any) {
          if (currentScope()) {
            await refetch();
            appAlert('Review saved rules', normalizeApiError(err).message);
          }
        } finally {
          writeInFlight.current = false;
        }
      },
    });
  };

  const inputStyle = [
    styles.input,
    {
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.border,
      color: theme.colors.textPrimary,
    },
  ];

  if (!currentScope())
    return (
      <RetryErrorState
        title="Session changed"
        message="Reopen this listing in your current region and account."
        onRetry={() => refetch()}
        isRetrying={false}
      />
    );
  return (
    <View style={styles.container}>
      {/* Scope Picker: Whole Business vs Single Service */}
      {activeServices.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.serviceChipsRow}
        >
          <Pressable
            onPress={() => {
              haptics.selection();
              setSelectedServiceId(undefined);
              setRuleMode('block');
              setCustomPrice('');
              setCustomUnits('');
            }}
            style={[
              styles.serviceChip,
              {
                backgroundColor: !selectedServiceId
                  ? theme.colors.businessAccent
                  : theme.colors.surface,
                borderColor: !selectedServiceId
                  ? theme.colors.businessAccent
                  : theme.colors.border,
              },
            ]}
          >
            <Text
              style={[
                styles.serviceChipText,
                {
                  color: !selectedServiceId
                    ? theme.colors.businessAccentOn
                    : theme.colors.textSecondary,
                },
              ]}
            >
              All Services
            </Text>
          </Pressable>

          {activeServices.map(svc => {
            const active = selectedServiceId === svc.id;
            return (
              <Pressable
                key={svc.id}
                onPress={() => {
                  haptics.selection();
                  if (selectedServiceId !== svc.id) {
                    setSelectedServiceId(svc.id);
                    setCustomPrice('');
                    setCustomUnits('');
                  }
                }}
                style={[
                  styles.serviceChip,
                  {
                    backgroundColor: active
                      ? theme.colors.businessAccent
                      : theme.colors.surface,
                    borderColor: active
                      ? theme.colors.businessAccent
                      : theme.colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.serviceChipText,
                    {
                      color: active
                        ? theme.colors.businessAccentOn
                        : theme.colors.textSecondary,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {svc.serviceName}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {/* Interactive Month Calendar Card */}
      <Card variant="outlined" padding={16}>
        <View style={styles.monthHeader}>
          <Pressable
            onPress={handlePrevMonth}
            hitSlop={10}
            style={[
              styles.monthNavBtn,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <AppIcon
              name="chevron-left"
              size={18}
              color={theme.colors.textPrimary}
            />
          </Pressable>
          <Text
            style={[styles.monthTitle, { color: theme.colors.textPrimary }]}
          >
            {monthLabel}
          </Text>
          <Pressable
            onPress={handleNextMonth}
            hitSlop={10}
            style={[
              styles.monthNavBtn,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <AppIcon
              name="chevron-right"
              size={18}
              color={theme.colors.textPrimary}
            />
          </Pressable>
        </View>

        <View style={styles.weekRow}>
          {WEEKDAYS.map(day => (
            <Text
              key={day}
              style={[styles.weekdayText, { color: theme.colors.textTertiary }]}
            >
              {day}
            </Text>
          ))}
        </View>

        <View style={styles.grid}>
          {calendarCells.map(cell => {
            if (!cell.day || !cell.ymd) {
              return <View key={cell.key} style={styles.cell} />;
            }
            const matching = savedRulesOnDay(
              overrides,
              cell.ymd,
              businessId,
              selectedServiceId,
            );
            const ov = matching.length === 1 ? matching[0] : undefined;
            const selected = isInSelectedRange(cell.ymd);
            const isBlocked = Boolean(ov?.isBlocked);
            const hasPrice = ov?.priceOverrideMinor != null;

            return (
              <Pressable
                key={cell.key}
                onPress={() => handleDayPress(cell.ymd!)}
                style={[
                  styles.cell,
                  styles.dayCell,
                  {
                    borderColor: selected
                      ? theme.colors.businessAccent
                      : isBlocked
                        ? theme.colors.negative
                        : theme.colors.border,
                    backgroundColor: selected
                      ? theme.colors.businessAccent
                      : isBlocked
                        ? theme.colors.dangerBg
                        : hasPrice
                          ? theme.colors.surfaceElevated
                          : theme.colors.surface,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.dayNum,
                    {
                      color: selected
                        ? theme.colors.businessAccentOn
                        : isBlocked
                          ? theme.colors.negative
                          : theme.colors.textPrimary,
                      textDecorationLine:
                        isBlocked && !selected ? 'line-through' : 'none',
                    },
                  ]}
                >
                  {cell.day}
                </Text>
                {matching.length > 1 ? (
                  <Text
                    style={[
                      styles.priceTag,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    {matching.length} rules
                  </Text>
                ) : hasPrice && ov?.priceOverrideMinor != null && ov ? (
                  <Text
                    style={[
                      styles.priceTag,
                      {
                        color: selected
                          ? theme.colors.businessAccentOn
                          : theme.colors.businessAccent,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {availabilityRulePrice(ov, activeServices)}
                  </Text>
                ) : isBlocked ? (
                  <Text
                    style={[
                      styles.priceTag,
                      {
                        color: selected
                          ? theme.colors.businessAccentOn
                          : theme.colors.negative,
                      },
                    ]}
                  >
                    OFF
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        <View style={styles.legendRow}>
          <Text
            style={[styles.legendText, { color: theme.colors.textSecondary }]}
          >
            {rangeStart
              ? `Selected: ${rangeStart}${rangeEnd && rangeEnd !== rangeStart ? ` -> ${rangeEnd}` : ''}`
              : 'Tap start & end date on calendar to block or price-override'}
          </Text>
          {rangeStart ? (
            <Pressable
              onPress={() => {
                setRangeStart(null);
                setRangeEnd(null);
              }}
            >
              <Text
                style={[
                  styles.clearText,
                  { color: theme.colors.businessAccent },
                ]}
              >
                Clear
              </Text>
            </Pressable>
          ) : null}
        </View>
      </Card>

      {/* Date Rule Editor Card */}
      {rangeStart ? (
        <Card variant="outlined" padding={16}>
          <SectionHeader
            title="Configure Selected Dates"
            subtitle={`${rangeStart}${rangeEnd && rangeEnd !== rangeStart ? ` to ${rangeEnd}` : ''}`}
          />

          <View style={styles.modeRow}>
            <Pressable
              onPress={() => {
                haptics.selection();
                setRuleMode('block');
              }}
              style={[
                styles.modeBtn,
                {
                  backgroundColor:
                    ruleMode === 'block'
                      ? theme.colors.negative
                      : theme.colors.surface,
                  borderColor:
                    ruleMode === 'block'
                      ? theme.colors.negative
                      : theme.colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.modeBtnText,
                  {
                    color:
                      ruleMode === 'block'
                        ? theme.colors.white
                        : theme.colors.textSecondary,
                  },
                ]}
              >
                Block Dates
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                haptics.selection();
                if (!selectedService) {
                  appAlert(
                    'Choose a service',
                    'Price and inventory overrides require a specific service.',
                  );
                  return;
                }
                setRuleMode('price');
              }}
              style={[
                styles.modeBtn,
                {
                  backgroundColor:
                    ruleMode === 'price'
                      ? theme.colors.businessAccent
                      : theme.colors.surface,
                  borderColor:
                    ruleMode === 'price'
                      ? theme.colors.businessAccent
                      : theme.colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.modeBtnText,
                  {
                    color:
                      ruleMode === 'price'
                        ? theme.colors.businessAccentOn
                        : theme.colors.textSecondary,
                  },
                ]}
              >
                Price / Units Override
              </Text>
            </Pressable>
          </View>

          {ruleMode === 'price' && (
            <View style={styles.twoCol}>
              <View style={styles.fieldCol}>
                <Text
                  style={[styles.label, { color: theme.colors.textSecondary }]}
                >
                  CUSTOM RATE ({currency || 'select service'})
                </Text>
                <TextInput
                  style={inputStyle}
                  value={customPrice}
                  onChangeText={setCustomPrice}
                  editable={Boolean(currency)}
                  accessibilityLabel={`Custom rate in ${currency || 'unverified currency'}`}
                  keyboardType="decimal-pad"
                  placeholder="e.g. 4999"
                  placeholderTextColor={theme.colors.textTertiary}
                />
              </View>
              <View style={styles.fieldCol}>
                <Text
                  style={[styles.label, { color: theme.colors.textSecondary }]}
                >
                  AVAILABLE UNITS
                </Text>
                <TextInput
                  style={inputStyle}
                  value={customUnits}
                  onChangeText={setCustomUnits}
                  keyboardType="number-pad"
                  placeholder="Optional"
                  placeholderTextColor={theme.colors.textTertiary}
                />
              </View>
            </View>
          )}

          <View style={styles.fieldGroup}>
            <Text style={[styles.label, { color: theme.colors.textSecondary }]}>
              NOTE (OPTIONAL)
            </Text>
            <TextInput
              style={inputStyle}
              value={note}
              onChangeText={setNote}
              placeholder={
                ruleMode === 'block'
                  ? 'e.g. Private event / Maintenance'
                  : 'e.g. Weekend peak rate'
              }
              placeholderTextColor={theme.colors.textTertiary}
            />
          </View>

          <Pressable
            onPress={handleApplyRule}
            disabled={
              upsertMutation.isPending ||
              deleteMutation.isPending ||
              isLoading ||
              isRefetching ||
              Boolean(error)
            }
            style={[
              styles.applyBtn,
              {
                backgroundColor:
                  ruleMode === 'block'
                    ? theme.colors.negative
                    : theme.colors.businessAccent,
              },
            ]}
          >
            {upsertMutation.isPending ? (
              <ActivityIndicator size="small" color={theme.colors.white} />
            ) : (
              <Text
                style={[
                  styles.applyBtnText,
                  {
                    color:
                      ruleMode === 'block'
                        ? theme.colors.white
                        : theme.colors.businessAccentOn,
                  },
                ]}
              >
                {ruleMode === 'block'
                  ? 'Block Selected Dates'
                  : 'Save Price Override'}
              </Text>
            )}
          </Pressable>
        </Card>
      ) : null}

      {/* Active Overrides List */}
      <Card variant="outlined" padding={16}>
        <SectionHeader
          title={`Active Calendar Rules (${overrides.length})`}
          subtitle="Saved rules only. Overlap and effective rates are resolved by the server at booking time."
        />

        {isLoading && overrides.length === 0 ? (
          <View style={{ gap: 8 }}>
            <Skeleton height={54} borderRadius={12} />
            <Skeleton height={54} borderRadius={12} />
          </View>
        ) : error && overrides.length === 0 ? (
          <RetryErrorState
            title="Could not load availability rules"
            message={normalizeApiError(error).message}
            onRetry={() => refetch()}
            isRetrying={isRefetching}
          />
        ) : overrides.length === 0 ? (
          <EmptyState
            icon="calendar"
            title="No custom blocks or rate overrides"
            description="No saved overrides for this scope. Actual availability remains subject to inventory and reservations."
          />
        ) : (
          overrides.map((ov, idx) => (
            <View
              key={ov.id}
              style={[
                styles.ruleRow,
                idx < overrides.length - 1 && {
                  borderBottomWidth: 1,
                  borderBottomColor: theme.colors.border,
                },
              ]}
            >
              <View style={{ flex: 1, gap: 4 }}>
                <View style={styles.ruleTopRow}>
                  <StatusChip
                    variant={ov.isBlocked ? 'needs_updates' : 'verified'}
                    label={
                      ov.isBlocked
                        ? 'Blocked'
                        : ov.priceOverrideMinor != null
                          ? availabilityRulePrice(ov, activeServices)
                          : ov.unitsAvailableOverride == null
                            ? 'Review rule'
                            : `${ov.unitsAvailableOverride} units`
                    }
                  />
                  <Text
                    style={[
                      styles.ruleSvcName,
                      { color: theme.colors.textSecondary },
                    ]}
                    numberOfLines={1}
                  >
                    {ov.service?.serviceName ||
                      (ov.serviceId
                        ? activeServices.find(s => s.id === ov.serviceId)
                            ?.serviceName || 'Service unavailable'
                        : 'All Services')}
                  </Text>
                </View>

                <Text
                  style={[
                    styles.ruleDates,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  {ov.startDate.slice(0, 10)} —{' '}
                  {inclusiveRuleEnd(ov.endDate) || 'Unknown end'}
                </Text>
                {ov.note ? (
                  <Text
                    style={[
                      styles.ruleNote,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    {ov.note}
                  </Text>
                ) : null}
              </View>

              <Pressable
                onPress={() => handleDeleteRule(ov)}
                hitSlop={10}
                style={[
                  styles.deleteBtn,
                  {
                    backgroundColor: theme.colors.dangerBg,
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                <AppIcon
                  name="trash-2"
                  size={14}
                  color={theme.colors.negative}
                />
              </Pressable>
            </View>
          ))
        )}
      </Card>

      <TimeSlotManagerSection
        selectedService={activeServices.find(s => s.id === selectedServiceId)}
        selectedDateYmd={
          rangeStart ||
          toYmd(today.getFullYear(), today.getMonth(), today.getDate())
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  serviceChipsRow: {
    gap: 8,
    paddingBottom: 2,
  },
  serviceChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
    maxWidth: 170,
  },
  serviceChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  monthNavBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekdayText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  cell: {
    width: '14.285%',
    aspectRatio: 1,
    padding: 2,
  },
  dayCell: {
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNum: {
    fontSize: 12,
    fontWeight: '700',
  },
  priceTag: {
    fontSize: 9,
    fontWeight: '700',
    marginTop: 1,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    gap: 8,
  },
  legendText: {
    fontSize: 12,
    flex: 1,
  },
  clearText: {
    fontSize: 12,
    fontWeight: '700',
  },
  modeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  modeBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  fieldCol: {
    flex: 1,
    gap: 6,
    marginBottom: 10,
  },
  fieldGroup: {
    gap: 6,
    marginBottom: 12,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  applyBtn: {
    minHeight: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  ruleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
  },
  ruleTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ruleSvcName: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  ruleDates: {
    fontSize: 14,
    fontWeight: '700',
  },
  ruleNote: {
    fontSize: 12,
  },
  deleteBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
