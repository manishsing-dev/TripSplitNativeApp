import { parsePlannerCost } from '../../../utils/plannerItineraryReview';
import { serverCurrencyExponent } from '../../../utils/bookingSnapshotMoney';
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Pressable,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../providers/ThemeProvider';
import AppIcon from '../../common/AppIcon';
import {
  IItineraryActivity,
  ItineraryActivityCategory,
} from '../../../types/travelPlan.types';
import { haptics } from '../../../utils/haptics';

interface ItineraryEventModalProps {
  visible: boolean;
  dayLabel: string;
  initialEvent?: IItineraryActivity | null;
  currency?: string;
  isSaving?: boolean;
  onClose: () => void;
  onSave: (event: IItineraryActivity) => void;
}

export const EVENT_CATEGORIES: Array<{
  key: ItineraryActivityCategory;
  label: string;
  icon: string;
  color: string;
}> = [
  {
    key: 'sightseeing',
    label: 'Sightseeing',
    icon: 'camera',
    color: '#3B82F6',
  },
  { key: 'food', label: 'Food', icon: 'utensils', color: '#F59E0B' },
  { key: 'transit', label: 'Transit', icon: 'navigation', color: '#10B981' },
  { key: 'stay', label: 'Stay', icon: 'home', color: '#8B5CF6' },
  { key: 'activity', label: 'Activity', icon: 'compass', color: '#EC4899' },
  {
    key: 'shopping',
    label: 'Shopping',
    icon: 'shopping-bag',
    color: '#06B6D4',
  },
  { key: 'other', label: 'Other', icon: 'bookmark', color: '#64748B' },
];

const TIME_PRESETS = [
  '08:00 AM',
  '10:30 AM',
  '01:00 PM',
  '04:30 PM',
  '07:30 PM',
  '09:00 PM',
];

export function ItineraryEventModal({
  visible,
  dayLabel,
  initialEvent,
  currency,
  isSaving = false,
  onClose,
  onSave,
}: ItineraryEventModalProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const isEdit = Boolean(initialEvent);
  const costCurrency =
    initialEvent?.cost != null
      ? initialEvent.currency
      : (initialEvent?.currency ?? currency);
  const knownCurrency = serverCurrencyExponent(costCurrency) !== null;

  const [activity, setActivity] = useState('');
  const [time, setTime] = useState('09:00 AM');
  const [category, setCategory] =
    useState<ItineraryActivityCategory>('sightseeing');
  const [location, setLocation] = useState('');
  const [costText, setCostText] = useState('');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setActivity(initialEvent?.activity || '');
    setTime(initialEvent?.time || '09:00 AM');
    setCategory(initialEvent?.category || 'sightseeing');
    setLocation(initialEvent?.location || '');
    setCostText(
      typeof initialEvent?.cost === 'number' &&
        Number.isFinite(initialEvent.cost) &&
        initialEvent.cost >= 0
        ? String(initialEvent.cost)
        : '',
    );
    setNotes(initialEvent?.notes || '');
    setErrorMsg(null);
  }, [visible, initialEvent]);

  const handleSubmit = () => {
    const trimmedTitle = activity.trim();
    if (!trimmedTitle) {
      setErrorMsg('Please enter an event title.');
      return;
    }

    const parsedCost = costText.trim()
      ? parsePlannerCost(costText, costCurrency)
      : undefined;
    if (parsedCost === null) {
      setErrorMsg(
        'Enter an exact cost in the verified saved currency. No conversion is applied.',
      );
      return;
    }
    haptics.selection();
    onSave({
      ...(initialEvent?._id ? { _id: initialEvent._id } : {}),
      activity: trimmedTitle,
      time: time.trim() || 'Anytime',
      category,
      location: location.trim() || undefined,
      cost: parsedCost,
      currency: parsedCost !== undefined ? costCurrency : undefined,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
              paddingBottom: Math.max(insets.bottom, 16) + 8,
            },
          ]}
        >
          {/* Sheet Header */}
          <View
            style={[styles.header, { borderBottomColor: theme.colors.border }]}
          >
            <View>
              <Text style={[styles.title, { color: theme.colors.textPrimary }]}>
                {isEdit ? 'Edit Event' : 'Add Itinerary Event'}
              </Text>
              <Text
                style={[styles.subtitle, { color: theme.colors.textSecondary }]}
              >
                {dayLabel}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              style={[
                styles.closeBtn,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                },
              ]}
              hitSlop={8}
            >
              <AppIcon name="x" size={16} color={theme.colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.formBody}
          >
            {errorMsg ? (
              <View
                style={[
                  styles.errorBanner,
                  {
                    backgroundColor: theme.colors.dangerLight,
                    borderColor: theme.colors.danger,
                  },
                ]}
              >
                <AppIcon
                  name="alert-circle"
                  size={14}
                  color={theme.colors.danger}
                />
                <Text
                  style={[styles.errorText, { color: theme.colors.danger }]}
                >
                  {errorMsg}
                </Text>
              </View>
            ) : null}

            {/* Event Title */}
            <View style={styles.fieldGroup}>
              <Text
                style={[styles.fieldLabel, { color: theme.colors.textPrimary }]}
              >
                Event / Activity *
              </Text>
              <TextInput
                value={activity}
                onChangeText={t => {
                  setActivity(t);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="e.g. Visit Amber Fort, Lunch at Café..."
                placeholderTextColor={theme.colors.textTertiary}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    color: theme.colors.textPrimary,
                  },
                ]}
              />
            </View>

            {/* Category Selector */}
            <View style={styles.fieldGroup}>
              <Text
                style={[styles.fieldLabel, { color: theme.colors.textPrimary }]}
              >
                Category
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {EVENT_CATEGORIES.map(cat => {
                  const selected = category === cat.key;
                  return (
                    <Pressable
                      key={cat.key}
                      onPress={() => {
                        haptics.light();
                        setCategory(cat.key);
                      }}
                      style={[
                        styles.catChip,
                        {
                          backgroundColor: selected
                            ? `${cat.color}20`
                            : theme.colors.surface,
                          borderColor: selected
                            ? cat.color
                            : theme.colors.border,
                        },
                      ]}
                    >
                      <AppIcon
                        name={cat.icon as any}
                        size={13}
                        color={
                          selected ? cat.color : theme.colors.textSecondary
                        }
                      />
                      <Text
                        style={[
                          styles.catChipText,
                          {
                            color: selected
                              ? cat.color
                              : theme.colors.textSecondary,
                          },
                        ]}
                      >
                        {cat.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {/* Time + Quick Presets */}
            <View style={styles.fieldGroup}>
              <Text
                style={[styles.fieldLabel, { color: theme.colors.textPrimary }]}
              >
                Time
              </Text>
              <TextInput
                value={time}
                onChangeText={setTime}
                placeholder="e.g. 09:30 AM or Anytime"
                placeholderTextColor={theme.colors.textTertiary}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    color: theme.colors.textPrimary,
                  },
                ]}
              />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {TIME_PRESETS.map(preset => {
                  const active = time.trim().toUpperCase() === preset;
                  return (
                    <Pressable
                      key={preset}
                      onPress={() => {
                        haptics.light();
                        setTime(preset);
                      }}
                      style={[
                        styles.timePresetChip,
                        {
                          backgroundColor: active
                            ? theme.colors.accent
                            : theme.colors.surface,
                          borderColor: active
                            ? theme.colors.accent
                            : theme.colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.timePresetText,
                          {
                            color: active
                              ? theme.colors.accentOn
                              : theme.colors.textSecondary,
                          },
                        ]}
                      >
                        {preset}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {/* Location & Estimated Cost Row */}
            <View style={styles.twoColRow}>
              <View style={[styles.fieldGroup, { flex: 1.4 }]}>
                <Text
                  style={[
                    styles.fieldLabel,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  Location (optional)
                </Text>
                <TextInput
                  value={location}
                  onChangeText={setLocation}
                  placeholder="Address or spot"
                  placeholderTextColor={theme.colors.textTertiary}
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.border,
                      color: theme.colors.textPrimary,
                    },
                  ]}
                />
              </View>

              <View style={[styles.fieldGroup, { flex: 0.9 }]}>
                <Text
                  style={[
                    styles.fieldLabel,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  Est. Cost (
                  {knownCurrency ? costCurrency : 'currency unavailable'})
                </Text>
                <TextInput
                  value={costText}
                  onChangeText={setCostText}
                  editable={knownCurrency}
                  placeholder={knownCurrency ? 'Optional' : 'Unavailable'}
                  keyboardType="decimal-pad"
                  placeholderTextColor={theme.colors.textTertiary}
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.border,
                      color: theme.colors.textPrimary,
                    },
                  ]}
                />
              </View>
            </View>

            {/* Notes */}
            <View style={styles.fieldGroup}>
              <Text
                style={[styles.fieldLabel, { color: theme.colors.textPrimary }]}
              >
                Notes (optional)
              </Text>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder="Booking ref, tickets, reminders..."
                placeholderTextColor={theme.colors.textTertiary}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
                style={[
                  styles.input,
                  styles.textArea,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    color: theme.colors.textPrimary,
                  },
                ]}
              />
            </View>
          </ScrollView>

          {/* Footer CTA */}
          <View
            style={[styles.footer, { borderTopColor: theme.colors.border }]}
          >
            <Pressable
              onPress={onClose}
              style={[
                styles.cancelBtn,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.cancelBtnText,
                  { color: theme.colors.textPrimary },
                ]}
              >
                Cancel
              </Text>
            </Pressable>
            <Pressable
              onPress={handleSubmit}
              disabled={isSaving}
              style={[
                styles.saveBtn,
                {
                  backgroundColor: theme.colors.accent,
                  opacity: isSaving ? 0.6 : 1,
                },
              ]}
            >
              <AppIcon name="check" size={15} color={theme.colors.accentOn} />
              <Text
                style={[styles.saveBtnText, { color: theme.colors.accentOn }]}
              >
                {isSaving ? 'Saving...' : isEdit ? 'Save Event' : 'Add Event'}
              </Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    maxHeight: '88%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formBody: {
    padding: 18,
    gap: 14,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  textArea: {
    minHeight: 74,
  },
  chipRow: {
    gap: 8,
    paddingVertical: 2,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  catChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  timePresetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  timePresetText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 10,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  cancelBtn: {
    flex: 0.9,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  saveBtn: {
    flex: 1.4,
    height: 46,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  saveBtnText: {
    fontSize: 14,
    fontWeight: '800',
  },
});
