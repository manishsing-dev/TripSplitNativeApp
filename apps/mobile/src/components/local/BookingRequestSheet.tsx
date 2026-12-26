import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { useTheme } from '../../providers/ThemeProvider';
import { Typography } from '../ui/Typography';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import AppIcon from '../common/AppIcon';
import { BottomSheet } from '../ui/BottomSheet';
import { BookingRequest } from '../../types/local.types';
import { formatBookingSnapshotMoney } from '../../utils/bookingSnapshotMoney';
import { haptics } from '../../utils/haptics';
import { BOOKING_REJECTION_PRESETS } from './RejectBookingModal';
import {
  BookingStatusTimeline,
  normalizeBookingStatusKey,
} from './BookingStatusTimeline';

export type VendorSheetAction =
  'ACCEPTED' | 'CONFIRMED' | 'DECLINED' | 'COMPLETED' | 'CANCELLED';

interface BookingRequestSheetProps {
  booking: BookingRequest | null;
  visible: boolean;
  onClose: () => void;
  isSubmitting?: boolean;
  onAction: (
    bookingId: string,
    status: VendorSheetAction,
    reason?: string,
  ) => Promise<void> | void;
}

export function BookingRequestSheet({
  booking,
  visible,
  onClose,
  isSubmitting = false,
  onAction,
}: BookingRequestSheetProps) {
  const theme = useTheme();
  const [reasonMode, setReasonMode] = useState<'none' | 'decline' | 'cancel'>(
    'none',
  );
  const [reasonText, setReasonText] = useState('');

  useEffect(() => {
    if (visible && booking) {
      setReasonMode('none');
      setReasonText('');
    }
  }, [visible, booking]);

  const statusKey = normalizeBookingStatusKey(booking?.status);
  const snapPoints = useMemo(() => ['68%', '90%'], []);

  const checkInDate =
    booking?.checkInDate ||
    booking?.startAt ||
    booking?.requestedDates?.checkIn ||
    booking?.bookingDate ||
    booking?.createdAt;
  const checkOutDate =
    booking?.checkOutDate ||
    booking?.endAt ||
    booking?.requestedDates?.checkOut;

  const formatDisplayDate = (raw?: string | null) => {
    if (!raw) return 'Flexible';
    const d = new Date(raw);
    if (isNaN(d.getTime())) return String(raw);
    return d.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  };

  const guestCount =
    booking?.guestCount ??
    booking?.requestedDates?.partySize ??
    booking?.requestedDates?.quantity ??
    1;
  const notes =
    booking?.notes ||
    booking?.travelerNote ||
    booking?.requestedDates?.notes ||
    null;
  const currency = booking?.currency;
  const totalMinor = booking?.priceSnapshotMinor;
  const breakdown = booking?.priceBreakdown;

  const bookingId = booking?.id || (booking as any)?._id || '';

  const handleConfirmReasonAction = async () => {
    if (!bookingId) return;
    if (reasonMode === 'cancel' && reasonText.trim().length < 3) {
      return;
    }
    haptics.medium();
    const targetStatus: VendorSheetAction =
      reasonMode === 'cancel' ? 'CANCELLED' : 'DECLINED';
    await onAction(bookingId, targetStatus, reasonText.trim() || undefined);
    setReasonMode('none');
  };

  return (
    <BottomSheet
      visible={visible && Boolean(booking)}
      onClose={onClose}
      snapPoints={snapPoints}
      scrollable
      enablePanDownToClose={!isSubmitting}
      testID="booking-request-sheet"
    >
      {booking ? (
        <View style={styles.scrollContent}>
          {/* Header */}
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Typography
                variant="caption"
                weight="bold"
                style={{ color: theme.colors.accent, letterSpacing: 0.6 }}
              >
                #{booking.bookingReference || bookingId.slice(-6).toUpperCase()}{' '}
                • {statusKey.toUpperCase()}
              </Typography>
              <Typography
                variant="h3"
                weight="bold"
                style={{ color: theme.colors.textPrimary, marginTop: 2 }}
              >
                {booking.businessName ||
                  booking.business?.businessName ||
                  booking.business?.name ||
                  'Reservation Request'}
              </Typography>
              <Typography
                variant="caption"
                style={{ color: theme.colors.textSecondary, marginTop: 2 }}
              >
                {booking.serviceName ||
                  booking.service?.serviceName ||
                  'Standard Booking Option'}
              </Typography>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[
                styles.closeBtn,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.borderLight,
                },
              ]}
            >
              <AppIcon name="x" size={16} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Summary Matrix */}
          <Card variant="outlined" padding={14} style={styles.sectionCard}>
            <View style={styles.gridRow}>
              <View style={styles.gridCell}>
                <Typography
                  variant="caption"
                  style={{ color: theme.colors.textTertiary }}
                >
                  CHECK-IN
                </Typography>
                <Typography
                  variant="body"
                  weight="semibold"
                  style={{ color: theme.colors.textPrimary, marginTop: 2 }}
                >
                  {formatDisplayDate(checkInDate)}
                </Typography>
              </View>
              {checkOutDate ? (
                <View style={styles.gridCell}>
                  <Typography
                    variant="caption"
                    style={{ color: theme.colors.textTertiary }}
                  >
                    CHECK-OUT
                  </Typography>
                  <Typography
                    variant="body"
                    weight="semibold"
                    style={{ color: theme.colors.textPrimary, marginTop: 2 }}
                  >
                    {formatDisplayDate(checkOutDate)}
                  </Typography>
                </View>
              ) : null}
              <View style={styles.gridCell}>
                <Typography
                  variant="caption"
                  style={{ color: theme.colors.textTertiary }}
                >
                  PARTY
                </Typography>
                <Typography
                  variant="body"
                  weight="semibold"
                  style={{ color: theme.colors.textPrimary, marginTop: 2 }}
                >
                  {guestCount} {guestCount === 1 ? 'Guest' : 'Guests'}
                </Typography>
              </View>
            </View>

            {notes ? (
              <View
                style={[
                  styles.noteBox,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.borderLight,
                  },
                ]}
              >
                <AppIcon
                  name="file-text"
                  size={14}
                  color={theme.colors.textSecondary}
                />
                <Typography
                  variant="caption"
                  style={{
                    color: theme.colors.textSecondary,
                    flex: 1,
                    marginLeft: 8,
                  }}
                >
                  {notes}
                </Typography>
              </View>
            ) : null}
          </Card>

          {/* Itemized Price Breakdown */}
          <Card variant="outlined" padding={14} style={styles.sectionCard}>
            <Typography
              variant="body"
              weight="bold"
              style={{ color: theme.colors.textPrimary, marginBottom: 8 }}
            >
              Price Snapshot
            </Typography>
            {breakdown ? (
              <View style={styles.priceLine}>
                <Typography
                  variant="caption"
                  style={{ color: theme.colors.textSecondary }}
                >
                  {formatBookingSnapshotMoney(
                    breakdown.unitPriceMinor,
                    currency,
                  )}{' '}
                  × {breakdown.durationCount} {breakdown.durationLabel} ×{' '}
                  {breakdown.unitsCount} {breakdown.unitLabel}
                </Typography>
                <Typography
                  variant="caption"
                  weight="semibold"
                  style={{ color: theme.colors.textPrimary }}
                >
                  {formatBookingSnapshotMoney(
                    breakdown.subtotalMinor,
                    currency,
                  )}
                </Typography>
              </View>
            ) : null}
            <View style={styles.priceLine}>
              <Typography
                variant="body"
                weight="bold"
                style={{ color: theme.colors.textPrimary }}
              >
                Total Value
              </Typography>
              <Typography
                variant="h3"
                weight="bold"
                style={{ color: theme.colors.accent }}
              >
                {formatBookingSnapshotMoney(totalMinor, currency)}
              </Typography>
            </View>
          </Card>

          {/* Lifecycle Timeline */}
          <BookingStatusTimeline
            status={booking.status}
            statusHistory={booking.statusHistory}
            createdAt={booking.createdAt}
            expiresAt={booking.expiresAt}
            reason={
              booking.rejectionReason ||
              booking.cancellationReason ||
              booking.vendorNote
            }
          />

          {/* Inline Decline / Cancel Reason Form */}
          {reasonMode !== 'none' ? (
            <Card variant="outlined" padding={14} style={styles.sectionCard}>
              <Typography
                variant="body"
                weight="bold"
                style={{ color: theme.colors.danger, marginBottom: 8 }}
              >
                {reasonMode === 'cancel'
                  ? 'Cancel Confirmed Booking (Reason Required)'
                  : 'Decline Request (Optional Reason)'}
              </Typography>

              {reasonMode === 'decline' ? (
                <View style={styles.presetWrap}>
                  {BOOKING_REJECTION_PRESETS.slice(0, 3).map(preset => {
                    const selected = reasonText === preset;
                    return (
                      <TouchableOpacity
                        key={preset}
                        onPress={() => {
                          haptics.selection();
                          setReasonText(preset);
                        }}
                        style={[
                          styles.presetChip,
                          {
                            backgroundColor: selected
                              ? theme.colors.dangerBg
                              : theme.colors.surfaceElevated,
                            borderColor: selected
                              ? theme.colors.danger
                              : theme.colors.border,
                          },
                        ]}
                      >
                        <Typography
                          variant="caption"
                          style={{
                            color: selected
                              ? theme.colors.danger
                              : theme.colors.textSecondary,
                          }}
                        >
                          {preset}
                        </Typography>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ) : null}

              <TextInput
                value={reasonText}
                onChangeText={setReasonText}
                placeholder={
                  reasonMode === 'cancel'
                    ? 'Enter brief reason for guest (min 3 chars)...'
                    : 'Optional note to traveler...'
                }
                placeholderTextColor={theme.colors.textTertiary}
                multiline
                style={[
                  styles.reasonInput,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    color: theme.colors.textPrimary,
                  },
                ]}
              />

              <View style={styles.actionRow}>
                <Button
                  title="Back"
                  variant="outline"
                  onPress={() => setReasonMode('none')}
                  disabled={isSubmitting}
                  style={{ flex: 1 }}
                />
                <Button
                  title={
                    reasonMode === 'cancel'
                      ? 'Confirm Cancellation'
                      : 'Confirm Decline'
                  }
                  variant="danger"
                  loading={isSubmitting}
                  disabled={
                    isSubmitting ||
                    (reasonMode === 'cancel' && reasonText.trim().length < 3)
                  }
                  onPress={handleConfirmReasonAction}
                  style={{ flex: 1.4 }}
                />
              </View>
            </Card>
          ) : (
            <View style={styles.actionsContainer}>
              {statusKey === 'pending' ? (
                <View style={styles.actionRow}>
                  <Button
                    title="Decline"
                    variant="outline"
                    disabled={isSubmitting}
                    onPress={() => setReasonMode('decline')}
                    style={{ flex: 1, borderColor: theme.colors.danger }}
                  />
                  <Button
                    title={isSubmitting ? 'Accepting...' : 'Accept Request'}
                    variant="primary"
                    loading={isSubmitting}
                    onPress={() => {
                      haptics.medium();
                      onAction(bookingId, 'ACCEPTED');
                    }}
                    style={{ flex: 1.5 }}
                  />
                </View>
              ) : null}

              {statusKey === 'accepted' ? (
                <View style={styles.actionRow}>
                  <Button
                    title="Cancel"
                    variant="outline"
                    disabled={isSubmitting}
                    onPress={() => setReasonMode('cancel')}
                    style={{ flex: 0.9, borderColor: theme.colors.danger }}
                  />
                  <Button
                    title="Confirm Booking"
                    variant="primary"
                    loading={isSubmitting}
                    onPress={() => {
                      haptics.medium();
                      onAction(bookingId, 'CONFIRMED');
                    }}
                    style={{ flex: 1.3 }}
                  />
                  <Button
                    title="Complete"
                    variant="secondary"
                    disabled={isSubmitting}
                    onPress={() => {
                      haptics.medium();
                      onAction(bookingId, 'COMPLETED');
                    }}
                    style={{ flex: 1.1 }}
                  />
                </View>
              ) : null}

              {statusKey === 'confirmed' ? (
                <View style={styles.actionRow}>
                  <Button
                    title="Cancel"
                    variant="outline"
                    disabled={isSubmitting}
                    onPress={() => setReasonMode('cancel')}
                    style={{ flex: 1, borderColor: theme.colors.danger }}
                  />
                  <Button
                    title="Mark Completed"
                    variant="primary"
                    loading={isSubmitting}
                    onPress={() => {
                      haptics.medium();
                      onAction(bookingId, 'COMPLETED');
                    }}
                    style={{ flex: 1.6 }}
                  />
                </View>
              ) : null}
            </View>
          )}

          {isSubmitting ? (
            <View style={styles.loadingStrip}>
              <ActivityIndicator size="small" color={theme.colors.accent} />
            </View>
          ) : null}
        </View>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 18,
    paddingBottom: 36,
    paddingTop: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 10,
  },
  sectionCard: {
    marginBottom: 14,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 12,
  },
  gridCell: {
    flex: 1,
  },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginTop: 12,
  },
  priceLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  presetWrap: {
    gap: 6,
    marginBottom: 10,
  },
  presetChip: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  reasonInput: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    minHeight: 74,
    textAlignVertical: 'top',
    marginBottom: 12,
    fontSize: 13,
  },
  actionsContainer: {
    marginTop: 4,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  loadingStrip: {
    marginTop: 10,
    alignItems: 'center',
  },
});
