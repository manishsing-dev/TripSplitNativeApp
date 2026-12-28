import React, { useState, useMemo } from 'react';
import {
  View,
  StyleSheet,
  TextInput,
  Pressable,
  ScrollView,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';

import {
  useCreateReminder,
  useCreateSettlementReminder,
} from '../../hooks/useReminders';
import {
  currentCollaborationScope,
  useCollaborationScope,
} from '../../hooks/useCollaborationScope';
import {
  deviceReminderZone,
  parseReminderWallTime,
  reminderScopeMatches,
} from '../../utils/reminderReview';
import { useTheme } from '../../providers/ThemeProvider';
import { appAlert, showConfirmDialog } from '../../utils/dialog';
import { haptics } from '../../utils/haptics';

import GlobalLoader from '../../components/common/GlobalLoader';
import AppIcon from '../../components/common/AppIcon';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { Typography } from '../../components/ui/Typography';
import type { Theme } from '../../theme';

interface CreateReminderModalProps {
  visible: boolean;
  onClose: () => void;
  prefill?: {
    targetUserId?: string;
    targetUserName?: string;
    tripId?: string;
    tripName?: string;
    amount?: number;
    expenseTitle?: string;
  };
}

export function CreateReminderModal({
  visible,
  onClose,
  prefill,
}: CreateReminderModalProps) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const scope = useCollaborationScope(),
    timeZone = deviceReminderZone();
  const [scheduleTime, setScheduleTime] = useState('');

  // ── FORM STATE ────────────────────────────────────
  const [type, setType] = useState<
    'payment' | 'settlement' | 'budget' | 'custom'
  >(prefill?.targetUserId ? 'payment' : 'custom');
  const [title, setTitle] = useState(prefill?.expenseTitle || '');
  const [message, setMessage] = useState('');
  const [amount, setAmount] = useState(prefill?.amount?.toString() || '');
  const [frequency, setFrequency] = useState('daily');
  const [customDays, setCustomDays] = useState('3');

  const [targetUserId, setTargetUserId] = useState(prefill?.targetUserId || '');
  const [targetUserName, setTargetUserName] = useState(
    prefill?.targetUserName || '',
  );
  const [showUserPicker, setShowUserPicker] = useState(false);

  const [tripId, setTripId] = useState(prefill?.tripId || '');
  const [tripName, setTripName] = useState(prefill?.tripName || '');
  const [showTripPicker, setShowTripPicker] = useState(false);

  // ── DATA ──────────────────────────────────────────
  const { data: friendsData } = useQuery({
    queryKey: ['friends', 'reminder-picker', scope],
    queryFn: async () => {
      const { friendsApi } = await import('../../services/api/friends.api');
      const result = await friendsApi.getFriends();
      if (!reminderScopeMatches(scope, currentCollaborationScope()))
        throw new Error('Account or region changed');
      return result;
    },
    enabled: showUserPicker && scope.userId !== 'anon',
  });

  const { data: tripsData } = useQuery({
    queryKey: ['active-trips', 'reminder-picker', scope],
    queryFn: async () => {
      const { tripsApi } = await import('../../services/api/trips.api');
      const result = await tripsApi.getMyTrips({ status: 'active' });
      if (!reminderScopeMatches(scope, currentCollaborationScope()))
        throw new Error('Account or region changed');
      return result;
    },
    enabled: showTripPicker && scope.userId !== 'anon',
  });

  const friends =
    (Array.isArray(friendsData?.data)
      ? friendsData.data
      : friendsData?.data?.friends) || [];
  const trips =
    (Array.isArray(tripsData?.data)
      ? tripsData.data
      : tripsData?.data?.trips) || [];

  const createMutation = useCreateReminder(),
    settlementMutation = useCreateSettlementReminder();
  const shared = type === 'payment' || type === 'settlement';
  const selectedTrip = trips.find(
    (trip: any) => (trip._id || trip.id) === tripId,
  );
  const selectedCurrency = selectedTrip?.baseCurrency || selectedTrip?.currency;
  const saving = createMutation.isPending || settlementMutation.isPending;
  const closeAfterSave = () => {
    if (!reminderScopeMatches(scope, currentCollaborationScope())) return;
    haptics.success();
    resetForm();
    onClose();
  };
  const showError = (err: unknown) =>
    appAlert(
      'Could not confirm reminder',
      err instanceof Error ? err.message : 'Refresh before retrying.',
    );

  // ── HANDLERS ──────────────────────────────────────
  const resetForm = () => {
    setType('custom');
    setTitle('');
    setMessage('');
    setAmount('');
    setFrequency('daily');
    setCustomDays('3');
    setScheduleTime('');
    setTargetUserId('');
    setTargetUserName('');
    setTripId('');
    setTripName('');
  };

  const handleSelectUser = (userId: string, userName: string) => {
    haptics.light();
    setTargetUserId(userId);
    setTargetUserName(userName);
    setShowUserPicker(false);
    if (type === 'custom') setType('payment');
  };

  const handleSelectTrip = (id: string, name: string) => {
    haptics.light();
    setTripId(id);
    setTripName(name);
    setShowTripPicker(false);
  };

  const handleSubmit = () => {
    if (!reminderScopeMatches(scope, currentCollaborationScope())) return;
    if (shared) {
      const numeric = Number(amount);
      if (
        !targetUserId ||
        !tripId ||
        !selectedCurrency ||
        !selectedTrip ||
        !Number.isFinite(numeric) ||
        numeric <= 0
      ) {
        appAlert(
          'Review payment',
          'Choose a trip, payer and exact positive amount in that trip currency.',
        );
        return;
      }
      showConfirmDialog({
        title: 'Schedule settlement reminder?',
        message:
          'Request a daily follow-up of ' +
          selectedCurrency +
          ' ' +
          numeric +
          ' from ' +
          (targetUserName || 'the selected payer') +
          ' in ' +
          (tripName || 'the reviewed trip') +
          '? The server must verify a unique outstanding transfer. Delivery depends on their preferences.',
        confirmLabel: 'Schedule reminder',
        onConfirm: () => {
          if (reminderScopeMatches(scope, currentCollaborationScope()))
            settlementMutation.mutate(
              {
                toUserId: targetUserId,
                tripId,
                amount: numeric,
                currency: selectedCurrency,
              },
              { onSuccess: closeAfterSave, onError: showError },
            );
        },
      });
      return;
    }
    if (!title.trim()) {
      appAlert('Missing Title', 'Enter a reminder title');
      return;
    }
    const first = parseReminderWallTime(scheduleTime, timeZone),
      every = Number(customDays);
    if (!first) {
      appAlert(
        'Choose a future time',
        'Enter a valid YYYY-MM-DD HH:mm in ' + timeZone,
      );
      return;
    }
    if (
      frequency === 'custom_days' &&
      (!Number.isInteger(every) || every < 1 || every > 30)
    ) {
      appAlert('Custom days', 'Choose 1 to 30 days.');
      return;
    }
    createMutation.mutate(
      {
        type,
        title: title.trim(),
        message: message.trim() || title.trim(),
        tripId: tripId || undefined,
        frequency,
        customDays: frequency === 'custom_days' ? every : undefined,
        nextTriggerAt: first,
        timeZone,
      },
      { onSuccess: closeAfterSave, onError: showError },
    );
  };

  const handleTripSelectWithAutoTitle = (id: string, name: string) => {
    handleSelectTrip(id, name);
    if (!title.trim()) {
      setTitle(`Payment for ${name}`);
    }
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={prefill?.targetUserId ? 'Send Payment Reminder' : 'New Reminder'}
      snapPoints={['82%', '94%']}
      scrollable={false}
      footer={
        <View
          style={[styles.modalActions, { borderTopColor: theme.colors.border }]}
        >
          <Pressable
            style={[
              styles.modalBtn,
              styles.cancelBtn,
              { borderColor: theme.colors.border },
            ]}
            onPress={() => {
              haptics.light();
              onClose();
            }}
          >
            <Typography variant="bodySm" weight="bold" color="textSecondary">
              Cancel
            </Typography>
          </Pressable>
          <Pressable
            style={[styles.modalBtn, { backgroundColor: theme.colors.accent }]}
            onPress={handleSubmit}
            disabled={saving || (!shared && !title.trim())}
          >
            {saving ? (
              <GlobalLoader
                variant="inline"
                color={theme.colors.accentOn}
                size="small"
              />
            ) : (
              <>
                <AppIcon name="bell" size={16} color={theme.colors.accentOn} />
                <Typography
                  variant="bodySm"
                  weight="bold"
                  style={{ color: theme.colors.accentOn }}
                >
                  {shared ? 'Review & Schedule' : 'Create Reminder'}
                </Typography>
              </>
            )}
          </Pressable>
        </View>
      }
      testID="create-reminder-sheet"
    >
      <ScrollView
        style={styles.modalScroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* ── TYPE SELECTOR ──────────────────── */}
        <Typography
          variant="caption"
          weight="bold"
          color="textSecondary"
          style={styles.label}
        >
          REMINDER TYPE
        </Typography>
        <View style={styles.chipRow}>
          {(
            [
              { key: 'payment', icon: 'credit-card', label: 'Payment' },
              {
                key: 'settlement',
                icon: 'check-circle',
                label: 'Settlement',
              },
              { key: 'budget', icon: 'pie-chart', label: 'Budget' },
              { key: 'custom', icon: 'bell', label: 'Custom' },
            ] as const
          ).map(({ key, icon, label: lbl }) => (
            <Pressable
              key={key}
              style={[
                styles.chip,
                {
                  backgroundColor:
                    type === key
                      ? theme.colors.accent
                      : theme.colors.surfaceElevated,
                  borderColor:
                    type === key ? theme.colors.accent : theme.colors.border,
                },
              ]}
              onPress={() => {
                haptics.light();
                setType(key);
                if (key === 'custom' || key === 'budget') {
                  setTargetUserId('');
                  setTargetUserName('');
                }
              }}
            >
              <AppIcon
                name={icon}
                size={13}
                color={
                  type === key ? theme.colors.accentOn : theme.colors.accent
                }
              />
              <Typography
                variant="caption"
                weight="semibold"
                style={{
                  color:
                    type === key ? theme.colors.accentOn : theme.colors.accent,
                }}
              >
                {lbl}
              </Typography>
            </Pressable>
          ))}
        </View>

        {/* ── TARGET USER ────────────────────── */}
        <Typography
          variant="caption"
          weight="bold"
          color="textSecondary"
          style={styles.label}
        >
          WHO TO REMIND{' '}
          {!targetUserId && (
            <Typography variant="caption" weight="normal" color="textTertiary">
              {' '}
              (optional)
            </Typography>
          )}
        </Typography>
        {targetUserId ? (
          <View
            style={[
              styles.selectedPill,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.accent,
              },
            ]}
          >
            <View
              style={[
                styles.avatarSmall,
                { backgroundColor: theme.colors.accent },
              ]}
            >
              <Typography
                variant="caption"
                weight="black"
                style={{ color: theme.colors.accentOn }}
              >
                {targetUserName?.charAt(0)?.toUpperCase() || '?'}
              </Typography>
            </View>
            <Typography
              variant="bodySm"
              weight="semibold"
              style={{ flex: 1, color: theme.colors.accent }}
            >
              {targetUserName}
            </Typography>
            <Pressable
              onPress={() => {
                haptics.light();
                setTargetUserId('');
                setTargetUserName('');
              }}
            >
              <AppIcon name="x" size={16} color={theme.colors.accent} />
            </Pressable>
          </View>
        ) : (
          <Pressable
            style={[styles.selectBtn, { borderColor: theme.colors.border }]}
            onPress={() => {
              haptics.light();
              setShowUserPicker(!showUserPicker);
            }}
          >
            <AppIcon
              name="user-plus"
              size={16}
              color={theme.colors.textTertiary}
            />
            <Typography
              variant="bodySm"
              weight="medium"
              color="textTertiary"
              style={{ flex: 1 }}
            >
              Select a person to remind
            </Typography>
            <AppIcon
              name="chevron-down"
              size={16}
              color={theme.colors.textTertiary}
            />
          </Pressable>
        )}

        {showUserPicker && (
          <View
            style={[
              styles.pickerDropdown,
              { borderColor: theme.colors.border },
            ]}
          >
            <ScrollView style={{ maxHeight: 180 }} nestedScrollEnabled>
              {friends.length === 0 ? (
                <View style={styles.pickerEmpty}>
                  <Typography
                    variant="caption"
                    weight="medium"
                    color="textTertiary"
                    align="center"
                  >
                    No friends yet. Add friends to send reminders.
                  </Typography>
                </View>
              ) : (
                friends.map((friend: any) => (
                  <Pressable
                    key={friend.userId}
                    style={[
                      styles.pickerItem,
                      { borderBottomColor: theme.colors.borderLight },
                    ]}
                    onPress={() =>
                      handleSelectUser(friend.userId, friend.displayName)
                    }
                  >
                    <View
                      style={[
                        styles.avatarSmall,
                        {
                          backgroundColor: theme.colors.surfaceElevated,
                          borderWidth: 1,
                          borderColor: theme.colors.border,
                        },
                      ]}
                    >
                      <Typography
                        variant="caption"
                        weight="black"
                        style={{ color: theme.colors.accent }}
                      >
                        {friend.displayName?.charAt(0)?.toUpperCase() || '?'}
                      </Typography>
                    </View>
                    <Typography
                      variant="bodySm"
                      weight="semibold"
                      color="textPrimary"
                      style={{ flex: 1 }}
                    >
                      {friend.displayName}
                    </Typography>
                    {friend.email && (
                      <Typography
                        variant="caption"
                        weight="medium"
                        color="textTertiary"
                      >
                        {friend.email}
                      </Typography>
                    )}
                  </Pressable>
                ))
              )}
            </ScrollView>
          </View>
        )}

        {/* ── TRIP REFERENCE ──────────────────── */}
        <Typography
          variant="caption"
          weight="bold"
          color="textSecondary"
          style={styles.label}
        >
          TRIP REFERENCE{' '}
          {!tripId && (
            <Typography variant="caption" weight="normal" color="textTertiary">
              {' '}
              (optional)
            </Typography>
          )}
        </Typography>
        {tripId ? (
          <View
            style={[
              styles.selectedPill,
              {
                backgroundColor: theme.colors.successBg,
                borderColor: theme.colors.success,
              },
            ]}
          >
            <AppIcon name="map" size={14} color={theme.colors.success} />
            <Typography
              variant="bodySm"
              weight="semibold"
              color="success"
              style={{ flex: 1 }}
            >
              {tripName}
            </Typography>
            <Pressable
              onPress={() => {
                haptics.light();
                setTripId('');
                setTripName('');
              }}
            >
              <AppIcon name="x" size={16} color={theme.colors.success} />
            </Pressable>
          </View>
        ) : (
          <Pressable
            style={[styles.selectBtn, { borderColor: theme.colors.border }]}
            onPress={() => {
              haptics.light();
              setShowTripPicker(!showTripPicker);
            }}
          >
            <AppIcon name="map" size={16} color={theme.colors.textTertiary} />
            <Typography
              variant="bodySm"
              weight="medium"
              color="textTertiary"
              style={{ flex: 1 }}
            >
              Link to a trip
            </Typography>
            <AppIcon
              name="chevron-down"
              size={16}
              color={theme.colors.textTertiary}
            />
          </Pressable>
        )}

        {showTripPicker && (
          <View
            style={[
              styles.pickerDropdown,
              { borderColor: theme.colors.border },
            ]}
          >
            <ScrollView style={{ maxHeight: 150 }} nestedScrollEnabled>
              {trips.length === 0 ? (
                <View style={styles.pickerEmpty}>
                  <Typography
                    variant="caption"
                    weight="medium"
                    color="textTertiary"
                    align="center"
                  >
                    No active trips
                  </Typography>
                </View>
              ) : (
                trips.map((trip: any) => (
                  <Pressable
                    key={trip.tripId || trip._id}
                    style={[
                      styles.pickerItem,
                      { borderBottomColor: theme.colors.borderLight },
                    ]}
                    onPress={() =>
                      handleTripSelectWithAutoTitle(
                        trip.tripId || trip._id,
                        trip.title,
                      )
                    }
                  >
                    <Typography variant="body">🧳</Typography>
                    <View style={{ flex: 1 }}>
                      <Typography
                        variant="bodySm"
                        weight="semibold"
                        color="textPrimary"
                      >
                        {trip.title}
                      </Typography>
                      <Typography
                        variant="caption"
                        weight="medium"
                        color="textTertiary"
                      >
                        {trip.memberCount || trip.members?.length || 1} members
                      </Typography>
                    </View>
                  </Pressable>
                ))
              )}
            </ScrollView>
          </View>
        )}

        {/* ── AMOUNT ─────────────────────────── */}
        {(type === 'payment' || type === 'settlement') && (
          <>
            <Typography
              variant="caption"
              weight="bold"
              color="textSecondary"
              style={styles.label}
            >
              AMOUNT{' '}
              <Typography
                variant="caption"
                weight="normal"
                color="textTertiary"
              >
                (required exact amount)
              </Typography>
            </Typography>
            <View
              style={[
                styles.amountInputRow,
                { borderColor: theme.colors.border },
              ]}
            >
              <Typography
                variant="h3"
                weight="bold"
                color="textTertiary"
                style={styles.currencySymbol}
              >
                {selectedCurrency || 'Currency'}
              </Typography>
              <TextInput
                style={styles.amountInput}
                value={amount}
                onChangeText={setAmount}
                placeholder="0"
                placeholderTextColor={theme.colors.textTertiary}
                keyboardType="numeric"
              />
            </View>
          </>
        )}

        {shared ? (
          <Typography variant="bodySm" color="textSecondary">
            Daily follow-up for the verified outstanding transfer (up to 7
            triggers). No arbitrary message or automatic payment is sent.
          </Typography>
        ) : (
          <>
            {/* ── TITLE ──────────────────────────── */}
            <Typography
              variant="caption"
              weight="bold"
              color="textSecondary"
              style={styles.label}
            >
              TITLE *
            </Typography>
            <TextInput
              style={[
                styles.input,
                {
                  color: theme.colors.textPrimary,
                  borderColor: theme.colors.border,
                },
              ]}
              value={title}
              onChangeText={setTitle}
              placeholder={
                tripName
                  ? `Payment for ${tripName}`
                  : 'e.g., Settle Goa trip expenses'
              }
              placeholderTextColor={theme.colors.textTertiary}
            />

            {/* ── MESSAGE ────────────────────────── */}
            <Typography
              variant="caption"
              weight="bold"
              color="textSecondary"
              style={styles.label}
            >
              MESSAGE{' '}
              {!message && (
                <Typography
                  variant="caption"
                  weight="normal"
                  color="textTertiary"
                >
                  {' '}
                  (auto-generated if empty)
                </Typography>
              )}
            </Typography>
            <TextInput
              style={[
                styles.input,
                styles.textArea,
                {
                  color: theme.colors.textPrimary,
                  borderColor: theme.colors.border,
                },
              ]}
              value={message}
              onChangeText={setMessage}
              placeholder="Reminder message..."
              placeholderTextColor={theme.colors.textTertiary}
              multiline
            />

            {/* ── FREQUENCY ──────────────────────── */}
            <Typography
              variant="caption"
              weight="bold"
              color="textSecondary"
              style={styles.label}
            >
              FREQUENCY
            </Typography>
            <View style={styles.chipRow}>
              {[
                { key: 'once', label: 'Once' },
                { key: 'daily', label: 'Daily' },
                { key: 'weekly', label: 'Weekly' },
                { key: 'monthly', label: 'Monthly' },
                { key: 'custom_days', label: 'Custom' },
              ].map(({ key, label: lbl }) => (
                <Pressable
                  key={key}
                  style={[
                    styles.chip,
                    {
                      backgroundColor:
                        frequency === key
                          ? theme.colors.accent
                          : theme.colors.surfaceElevated,
                      borderColor:
                        frequency === key
                          ? theme.colors.accent
                          : theme.colors.border,
                    },
                  ]}
                  onPress={() => {
                    haptics.light();
                    setFrequency(key);
                  }}
                >
                  <Typography
                    variant="caption"
                    weight="semibold"
                    style={{
                      color:
                        frequency === key
                          ? theme.colors.accentOn
                          : theme.colors.accent,
                    }}
                  >
                    {lbl}
                  </Typography>
                </Pressable>
              ))}
            </View>

            {frequency === 'custom_days' && (
              <View style={styles.inlineRow}>
                <Typography
                  variant="caption"
                  weight="bold"
                  color="textSecondary"
                  style={styles.label}
                >
                  Every
                </Typography>
                <TextInput
                  style={[
                    styles.smallInput,
                    {
                      color: theme.colors.textPrimary,
                      borderColor: theme.colors.border,
                    },
                  ]}
                  value={customDays}
                  onChangeText={setCustomDays}
                  keyboardType="numeric"
                />
                <Typography
                  variant="caption"
                  weight="bold"
                  color="textSecondary"
                  style={styles.label}
                >
                  days
                </Typography>
              </View>
            )}

            <Typography
              variant="caption"
              weight="bold"
              color="textSecondary"
              style={styles.label}
            >
              {'FIRST REMINDER TIME (' + timeZone + ')'}
            </Typography>
            <TextInput
              style={[
                styles.input,
                {
                  color: theme.colors.textPrimary,
                  borderColor: theme.colors.border,
                },
              ]}
              value={scheduleTime}
              onChangeText={setScheduleTime}
              placeholder="YYYY-MM-DD HH:mm"
              placeholderTextColor={theme.colors.textTertiary}
            />
          </>
        )}
      </ScrollView>
    </BottomSheet>
  );
}

// ============================================================
// STYLES
// ============================================================

function createStyles(theme: Theme) {
  return StyleSheet.create({
    modalOverlay: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: theme.colors.overlay,
    },
    modalContent: {
      borderTopLeftRadius: theme.borderRadius['3xl'],
      borderTopRightRadius: theme.borderRadius['3xl'],
      paddingHorizontal: theme.spacing[6],
      paddingBottom: theme.spacing[6],
      maxHeight: '90%',
      backgroundColor: theme.colors.surface,
    },
    modalHandle: {
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: theme.colors.borderStrong,
      alignSelf: 'center',
      marginTop: theme.spacing[3],
      marginBottom: theme.spacing[4],
    },
    modalHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: theme.spacing[4],
    },
    closeBtn: {
      padding: theme.spacing[1],
    },
    modalScroll: {
      gap: theme.spacing[3.5],
    },

    // Labels
    label: {
      textTransform: 'uppercase',
      letterSpacing: 1,
      marginBottom: theme.spacing[1.5],
      marginTop: theme.spacing[1],
    },

    // Chips
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: theme.spacing[2],
      marginBottom: theme.spacing[1.5],
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing[1.5],
      paddingHorizontal: theme.spacing[3.5],
      paddingVertical: theme.spacing[2],
      borderRadius: theme.borderRadius.full,
      borderWidth: 1,
    },

    // Select Button
    selectBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing[2.5],
      borderWidth: 1,
      borderRadius: theme.borderRadius.lg,
      paddingHorizontal: theme.spacing[3.5],
      paddingVertical: theme.spacing[3],
    },

    // Selected Pill
    selectedPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing[2],
      paddingHorizontal: theme.spacing[3.5],
      paddingVertical: theme.spacing[2.5],
      borderRadius: theme.borderRadius.lg,
      borderWidth: 1,
    },

    // Avatar
    avatarSmall: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // Picker Dropdown
    pickerDropdown: {
      borderWidth: 1,
      borderRadius: theme.borderRadius.lg,
      overflow: 'hidden',
      marginTop: -4,
      marginBottom: theme.spacing[2],
    },
    pickerItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing[2.5],
      paddingHorizontal: theme.spacing[3.5],
      paddingVertical: theme.spacing[3],
      borderBottomWidth: StyleSheet.hairlineWidth,
    },
    pickerEmpty: {
      padding: theme.spacing[5],
      alignItems: 'center',
    },

    // Inputs
    input: {
      borderWidth: 1,
      borderRadius: theme.borderRadius.lg,
      paddingHorizontal: theme.spacing[3.5],
      paddingVertical: theme.spacing[3],
      fontSize: theme.typography.fontSize.sm,
      fontWeight: theme.typography.fontWeight.medium,
    },
    textArea: {
      height: 80,
      textAlignVertical: 'top',
    },
    amountInputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderRadius: theme.borderRadius.lg,
      paddingHorizontal: theme.spacing[3.5],
    },
    currencySymbol: {
      marginRight: theme.spacing[2],
    },
    amountInput: {
      flex: 1,
      fontSize: theme.typography.fontSize.lg,
      fontWeight: theme.typography.fontWeight.bold,
      paddingVertical: theme.spacing[3],
    },
    smallInput: {
      width: 50,
      borderWidth: 1,
      borderRadius: theme.borderRadius.md,
      textAlign: 'center',
      paddingVertical: theme.spacing[2],
      fontSize: theme.typography.fontSize.sm,
      fontWeight: theme.typography.fontWeight.semibold,
    },
    inlineRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing[2.5],
    },

    // Actions
    modalActions: {
      flexDirection: 'row',
      gap: theme.spacing[3],
      paddingTop: theme.spacing[4],
      marginTop: theme.spacing[4],
      borderTopWidth: StyleSheet.hairlineWidth,
    },
    modalBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: theme.spacing[2],
      paddingVertical: theme.spacing[3.5],
      borderRadius: theme.borderRadius.xl,
    },
    cancelBtn: {
      borderWidth: 1,
    },
  });
}

export default CreateReminderModal;
