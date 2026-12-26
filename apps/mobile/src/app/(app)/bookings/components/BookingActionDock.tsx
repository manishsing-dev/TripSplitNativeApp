import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme } from '../../../../providers/ThemeProvider';
import { Typography } from '../../../../components/ui/Typography';
import { Button } from '../../../../components/ui/Button';
import AppIcon from '../../../../components/common/AppIcon';
import { haptics } from '../../../../utils/haptics';

interface BookingActionDockProps {
  status: string;
  isCancelling: boolean;
  onViewVoucher: () => void;
  onSplitWithGroup: () => void;
  onViewStorefront: () => void;
  onCancelRequest: () => void;
  onDiscoverOther: () => void;
  isVendor?: boolean;
  canCompletePayment?: boolean;
  hasVerifiedReservation?: boolean;
  paymentMode?: string;
  isCheckingOut?: boolean;
  onCompletePayment?: () => void;
  onAcceptBooking?: () => void;
  onDeclineBooking?: () => void;
  onCompleteBooking?: () => void;
  isUpdatingStatus?: boolean;
}

export function BookingActionDock({
  status,
  isCancelling,
  onViewVoucher,
  onSplitWithGroup,
  onViewStorefront,
  onCancelRequest,
  onDiscoverOther,
  isVendor = false,
  canCompletePayment = false,
  hasVerifiedReservation = false,
  paymentMode,
  isCheckingOut = false,
  onCompletePayment,
  onAcceptBooking,
  onDeclineBooking,
  onCompleteBooking,
  isUpdatingStatus = false,
}: BookingActionDockProps) {
  const theme = useTheme();
  const normalizedStatus = (status || '').toUpperCase();

  const accepted =
    normalizedStatus === 'ACCEPTED' || normalizedStatus === 'CONFIRMED';
  const isConfirmed = accepted && (isVendor || hasVerifiedReservation);
  const isPending =
    normalizedStatus === 'REQUESTED' ||
    normalizedStatus === 'PENDING' ||
    (!isVendor && accepted && !hasVerifiedReservation);
  const isCompleted = normalizedStatus === 'COMPLETED';
  const isInactive =
    normalizedStatus === 'CANCELLED' ||
    normalizedStatus === 'DECLINED' ||
    normalizedStatus === 'REJECTED' ||
    normalizedStatus === 'EXPIRED';

  return (
    <View style={styles.dockContainer}>
      {/* ── Vendor State: Pending Approval ── */}
      {isVendor && isPending && (
        <View style={styles.buttonStack}>
          <View
            style={[
              styles.vendorActionNoticeBox,
              {
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.primary,
              },
            ]}
          >
            <AppIcon name="bell" size={16} color={theme.colors.primary} />
            <View style={{ flex: 1 }}>
              <Typography
                variant="caption"
                weight="bold"
                style={{ color: theme.colors.textPrimary }}
              >
                Customer Booking Request Received
              </Typography>
              <Typography
                variant="caption"
                style={{
                  color: theme.colors.textSecondary,
                  marginTop: 2,
                  fontSize: 11,
                }}
              >
                Accepting records your decision. The check-in voucher appears
                only after the reservation is verified.
              </Typography>
            </View>
          </View>

          {/* Accept Button */}
          {onAcceptBooking && (
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={isUpdatingStatus}
              onPress={() => {
                haptics.success();
                onAcceptBooking();
              }}
              style={[
                styles.vendorAcceptLargeBtn,
                { backgroundColor: theme.colors.success },
              ]}
            >
              <AppIcon
                name="check"
                size={18}
                color={theme.colors.textInverse}
              />
              <Typography
                variant="body"
                weight="bold"
                style={{ color: theme.colors.textInverse, fontSize: 15 }}
              >
                {isUpdatingStatus
                  ? 'Accepting request...'
                  : '✓ Accept Booking Request'}
              </Typography>
            </TouchableOpacity>
          )}

          {/* Decline Button */}
          {onDeclineBooking && (
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={isUpdatingStatus}
              onPress={() => {
                haptics.light();
                onDeclineBooking();
              }}
              style={[
                styles.vendorDeclineLargeBtn,
                {
                  borderColor: theme.colors.danger,
                  backgroundColor: theme.colors.dangerBg,
                },
              ]}
            >
              <AppIcon name="x" size={16} color={theme.colors.danger} />
              <Typography
                variant="body"
                weight="bold"
                style={{ color: theme.colors.danger, fontSize: 14 }}
              >
                Decline Request
              </Typography>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* ── State 1: Confirmed / Accepted ── */}
      {isConfirmed && (
        <View style={styles.buttonStack}>
          {isVendor && (
            <View
              style={[
                styles.vendorConfirmedBanner,
                {
                  backgroundColor: theme.colors.successBg,
                  borderColor: theme.colors.successLight,
                },
              ]}
            >
              <AppIcon
                name="check-circle"
                size={16}
                color={theme.colors.success}
              />
              <Typography
                variant="caption"
                weight="bold"
                style={{ color: theme.colors.success, fontSize: 12 }}
              >
                {hasVerifiedReservation
                  ? 'You have approved this reservation pass.'
                  : 'Request accepted; reservation voucher not yet verified.'}
              </Typography>
            </View>
          )}

          {/* Primary View Voucher Pass CTA */}
          {hasVerifiedReservation && (
            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() => {
                haptics.medium();
                onViewVoucher();
              }}
              style={[styles.primaryVoucherBtn, { backgroundColor: '#10B981' }]}
            >
              <AppIcon name="award" size={18} color="#FFFFFF" />
              <Typography
                variant="body"
                weight="bold"
                style={{ color: '#FFFFFF', fontSize: 15, letterSpacing: 0.2 }}
              >
                View Digital Check-in Voucher
              </Typography>
            </TouchableOpacity>
          )}

          {/* Vendor Mark Completed Action */}
          {isVendor && hasVerifiedReservation && onCompleteBooking && (
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={isUpdatingStatus}
              onPress={() => {
                haptics.medium();
                onCompleteBooking();
              }}
              style={[
                styles.splitBtn,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.primary,
                },
              ]}
            >
              <AppIcon
                name="check-circle"
                size={15}
                color={theme.colors.primary}
              />
              <Typography
                variant="caption"
                weight="bold"
                style={[styles.splitBtnText, { color: theme.colors.primary }]}
              >
                {isUpdatingStatus
                  ? 'Updating...'
                  : '✓ Complete Check-out & Conclude'}
              </Typography>
            </TouchableOpacity>
          )}

          {/* Secondary Split With Trip Group CTA (Traveler only) */}
          {!isVendor && (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => {
                haptics.light();
                onSplitWithGroup();
              }}
              style={[
                styles.splitBtn,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.primary,
                },
              ]}
            >
              <AppIcon name="users" size={15} color={theme.colors.primary} />
              <Typography
                variant="caption"
                weight="bold"
                style={[styles.splitBtnText, { color: theme.colors.primary }]}
              >
                Split Reservation Cost with Trip Group
              </Typography>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* ── State 2: Awaiting Host Confirmation (Traveler view) ── */}
      {!isVendor && isPending && (
        <View style={styles.buttonStack}>
          {/* Pending Host Status Pill Card */}
          <View
            style={[
              styles.pendingNoticeBox,
              {
                backgroundColor: theme.colors.warningBg,
                borderColor: theme.colors.warningLight,
              },
            ]}
          >
            <AppIcon name="clock" size={15} color={theme.colors.warning} />
            <View style={{ flex: 1 }}>
              <Typography
                variant="caption"
                weight="bold"
                style={{ color: theme.colors.textPrimary }}
              >
                Reservation confirmation pending
              </Typography>
              <Typography
                variant="caption"
                style={{
                  color: theme.colors.textSecondary,
                  marginTop: 1,
                  fontSize: 11,
                }}
              >
                Your booking request is saved. The reservation and payment
                status must be verified.
              </Typography>
            </View>
          </View>

          {/* Complete Online Escrow Payment CTA if awaiting checkout */}
          {canCompletePayment && onCompletePayment && (
            <Button
              title={
                paymentMode === 'PAY_AT_HOST'
                  ? 'Review pay at host'
                  : 'Review payment status'
              }
              variant="primary"
              size="lg"
              loading={isCheckingOut}
              onPress={() => {
                haptics.medium();
                onCompletePayment();
              }}
            />
          )}

          {/* Cancel Button */}
          <Button
            title="Cancel Booking Request"
            variant="danger"
            size="md"
            loading={isCancelling}
            onPress={() => {
              haptics.light();
              onCancelRequest();
            }}
          />
        </View>
      )}

      {/* ── State 3: Cancelled / Inactive ── */}
      {isInactive && (
        <View style={styles.buttonStack}>
          <TouchableOpacity
            activeOpacity={0.88}
            onPress={() => {
              haptics.light();
              onDiscoverOther();
            }}
            style={[
              styles.primaryVoucherBtn,
              {
                backgroundColor: theme.colors.card,
                borderWidth: 1,
                borderColor: theme.colors.borderLight,
              },
            ]}
          >
            <AppIcon
              name="compass"
              size={17}
              color={theme.colors.textPrimary}
            />
            <Typography
              variant="body"
              weight="bold"
              style={{ color: theme.colors.textPrimary, fontSize: 14 }}
            >
              Discover Other Curated Sanctuaries
            </Typography>
          </TouchableOpacity>
        </View>
      )}

      {/* ── State 4: Completed Itinerary ── */}
      {isCompleted && (
        <View style={styles.buttonStack}>
          <View
            style={[
              styles.completedBannerBox,
              {
                backgroundColor: theme.colors.successBg,
                borderColor: theme.colors.successLight,
              },
            ]}
          >
            <AppIcon name="award" size={18} color={theme.colors.success} />
            <View style={{ flex: 1 }}>
              <Typography
                variant="caption"
                weight="bold"
                style={{ color: theme.colors.success }}
              >
                Reservation Completed & Verified
              </Typography>
              <Typography
                variant="caption"
                style={{
                  color: theme.colors.textSecondary,
                  marginTop: 1,
                  fontSize: 11,
                }}
              >
                This itinerary concluded successfully. Guest voucher is
                archived.
              </Typography>
            </View>
          </View>

          {/* Primary View Past Voucher */}
          <TouchableOpacity
            activeOpacity={0.88}
            onPress={() => {
              haptics.medium();
              onViewVoucher();
            }}
            style={[
              styles.primaryVoucherBtn,
              { backgroundColor: theme.colors.primary },
            ]}
          >
            <AppIcon name="file-text" size={17} color="#FFFFFF" />
            <Typography
              variant="body"
              weight="bold"
              style={{ color: '#FFFFFF', fontSize: 15 }}
            >
              View Completed Voucher
            </Typography>
          </TouchableOpacity>

          {/* Secondary Split Expense (Traveler only) */}
          {!isVendor && (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => {
                haptics.light();
                onSplitWithGroup();
              }}
              style={[
                styles.splitBtn,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.primary,
                },
              ]}
            >
              <AppIcon name="users" size={15} color={theme.colors.primary} />
              <Typography
                variant="caption"
                weight="bold"
                style={[styles.splitBtnText, { color: theme.colors.primary }]}
              >
                Split Reservation Expense with Trip Group
              </Typography>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Storefront Navigation Link */}
      <TouchableOpacity
        activeOpacity={0.7}
        onPress={() => {
          haptics.light();
          onViewStorefront();
        }}
        style={styles.storefrontRow}
      >
        <Typography
          variant="caption"
          weight="semibold"
          style={[styles.storefrontText, { color: theme.colors.primary }]}
        >
          View Full Business Profile & Amenities →
        </Typography>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  dockContainer: {
    gap: 12,
    marginTop: 4,
    marginBottom: 24,
  },
  buttonStack: {
    gap: 10,
  },
  primaryVoucherBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 15,
    borderRadius: 14,
    backgroundColor: '#10B981',
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 4,
  },
  splitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  splitBtnText: {
    fontSize: 13,
    letterSpacing: 0.2,
  },
  pendingNoticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  vendorActionNoticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  vendorAcceptLargeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 15,
    borderRadius: 14,
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  vendorDeclineLargeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  vendorConfirmedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 4,
  },
  completedBannerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 4,
  },
  storefrontRow: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  storefrontText: {
    fontSize: 12,
    letterSpacing: 0.2,
  },
});
