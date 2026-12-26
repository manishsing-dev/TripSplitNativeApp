import React, { useRef, useSyncExternalStore } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../providers/ThemeProvider';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import AppIcon from '../common/AppIcon';
import { BookingCheckoutResult } from '../../types/local.types';
import { formatBookingSnapshotMoney } from '../../utils/bookingSnapshotMoney';
import {
  reviewBookingQuote,
  reviewExistingCheckoutIntent,
} from '../../utils/bookingCheckoutReview';
import {
  getSessionEpoch,
  getSyncAccountId,
  onSyncAccountChange,
} from '../../db/sessionEpoch';

interface PaymentGatewaySheetProps {
  visible: boolean;
  checkoutResult: BookingCheckoutResult | null;
  bookingId: string;
  /** Exact current authorized booking only; never use an estimated quote. */
  reviewedBooking?: unknown;
  businessName: string;
  bookingReference?: string;
  travelerName?: string;
  travelerEmail?: string;
  travelerPhone?: string;
  onSuccess: (updatedBooking?: any) => void;
  onClose: () => void;
}

/** Interim fail-closed review surface. No provider launch, callback, synthetic
 * webhook, order creation, or capture confirmation exists here until the
 * owned backend payment-status/mode proof contract is available. */
export function PaymentGatewaySheet({
  visible,
  checkoutResult,
  bookingId,
  reviewedBooking,
  businessName,
  bookingReference,
  onClose,
}: PaymentGatewaySheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const epoch = useSyncExternalStore(
    onSyncAccountChange,
    getSessionEpoch,
    getSessionEpoch,
  );
  const owner = getSyncAccountId();
  const ref = useRef<{
    bookingId: string;
    epoch: number;
    intent: BookingCheckoutResult | null;
  } | null>(null);
  if (!visible) ref.current = null;
  else if (!ref.current)
    ref.current = { bookingId, epoch, intent: checkoutResult };
  if (
    !visible ||
    !owner ||
    ref.current?.epoch !== epoch ||
    ref.current?.bookingId !== bookingId ||
    ref.current.intent !== checkoutResult
  )
    return null;
  const close = () => {
    if (
      getSyncAccountId() === owner &&
      epoch === getSessionEpoch() &&
      ref.current?.bookingId === bookingId
    )
      onClose();
  };
  const quote = reviewBookingQuote(reviewedBooking, bookingId);
  const intent = quote
    ? reviewExistingCheckoutIntent(checkoutResult, quote, owner)
    : null;
  const amount = intent ?? (!checkoutResult ? quote : null);
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={close}
    >
      <View
        style={[
          styles.screen,
          {
            backgroundColor: theme.colors.background,
            paddingTop: Math.max(insets.top, 12),
            paddingBottom: Math.max(insets.bottom, 16),
          },
        ]}
      >
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.colors.textPrimary }]}>
              Payment review
            </Text>
            <Text style={{ color: theme.colors.textSecondary }}>
              {businessName}
            </Text>
          </View>
          <Pressable
            accessibilityLabel="Close payment review"
            onPress={close}
            style={{ padding: 8 }}
          >
            <AppIcon name="x" size={20} color={theme.colors.textPrimary} />
          </Pressable>
        </View>
        <Card variant="outlined" padding={18}>
          <Text style={{ color: theme.colors.textSecondary }}>
            Saved booking amount
          </Text>
          <Text style={[styles.amount, { color: theme.colors.textPrimary }]}>
            {amount
              ? formatBookingSnapshotMoney(amount.minor, amount.currency)
              : 'Amount unavailable'}
          </Text>
          {bookingReference ? (
            <Text style={{ color: theme.colors.textSecondary }}>
              Reference {bookingReference}
            </Text>
          ) : null}
          <Text style={[styles.status, { color: theme.colors.textPrimary }]}>
            Online payment verification unavailable
          </Text>
          <Text style={{ color: theme.colors.textSecondary }}>
            {intent
              ? 'An existing payment order requires review. Do not pay again until its status is verified.'
              : 'Online checkout is currently unavailable. No new payment was initiated here. If you have already paid, wait until its status is verified.'}
          </Text>
        </Card>
        <Button
          title="Review booking later"
          variant="outline"
          size="lg"
          onPress={close}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, gap: 16, paddingHorizontal: 16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 22, fontWeight: '700' },
  amount: { fontSize: 30, fontWeight: '800', marginVertical: 8 },
  status: { fontSize: 16, fontWeight: '700', marginTop: 14, marginBottom: 6 },
});
