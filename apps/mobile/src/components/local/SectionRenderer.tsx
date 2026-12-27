import React from 'react';
import {
  View,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { useTheme } from '../../providers/ThemeProvider';
import { Typography } from '../ui/Typography';
import { Badge } from '../ui/Badge';
import AppIcon from '../common/AppIcon';
import { DynamicSchemaForm } from './DynamicSchemaForm';
import {
  bookingSnapshotMoney,
  formatBookingSnapshotMoney,
} from '../../utils/bookingSnapshotMoney';
import type {
  BookingPriceBreakdown,
  ServiceBlueprint,
  ServiceTimeSlot,
} from '../../types/local.types';

export interface SectionRendererProps {
  schedulingMode?: ServiceBlueprint['schedulingMode'] | string;
  fulfillmentMode?: ServiceBlueprint['fulfillmentMode'] | string;
  blueprint?: ServiceBlueprint | null;
  // Time slot selector props (for TIME_SLOT schedulingMode)
  timeSlots?: ServiceTimeSlot[];
  timeSlotsLoading?: boolean;
  selectedSlotId?: string | null;
  onSelectSlot?: (slot: ServiceTimeSlot) => void;
  // Route dispatch props (for ROUTE_DISPATCH schedulingMode)
  pickupAddress?: string;
  dropAddress?: string;
  onChangePickupAddress?: (val: string) => void;
  onChangeDropAddress?: (val: string) => void;
  // Dynamic traveler form extras from ServiceBlueprint.travelerFormSchema
  travelerAttributes?: Record<string, any>;
  onChangeTravelerAttributes?: (next: Record<string, any>) => void;
  travelerFormErrors?: Record<string, string>;
  // FeeRuleEngine pricing receipt
  priceBreakdown?: BookingPriceBreakdown | null;
  priceIsEstimate?: boolean;
  readOnly?: boolean;
}

export function SectionRenderer({
  schedulingMode,
  fulfillmentMode,
  blueprint,
  timeSlots = [],
  timeSlotsLoading = false,
  selectedSlotId,
  onSelectSlot,
  pickupAddress = '',
  dropAddress = '',
  onChangePickupAddress,
  onChangeDropAddress,
  travelerAttributes = {},
  onChangeTravelerAttributes,
  travelerFormErrors,
  priceBreakdown,
  priceIsEstimate = false,
  readOnly = false,
}: SectionRendererProps) {
  const theme = useTheme();

  const effectiveScheduling =
    schedulingMode || blueprint?.schedulingMode || 'DATE_RANGE';
  const effectiveFulfillment =
    fulfillmentMode || blueprint?.fulfillmentMode || 'QR_CHECKIN';

  const renderFulfillmentNotice = () => {
    let iconName = 'qrcode';
    let title = 'QR Ticket Pass';
    let subtitle =
      'A verifiable WK pass and check-in reference unlocks upon confirmation.';

    if (effectiveFulfillment === 'VAULT_UNLOCK') {
      iconName = 'lock';
      title = 'Check-In Vault Protected';
      subtitle =
        'Lockbox PIN, Wi-Fi & exact check-in address unlock automatically once confirmed.';
    } else if (effectiveFulfillment === 'OTP_START_END') {
      iconName = 'shield-check';
      title = '4-Digit Ride Start OTP';
      subtitle =
        'Your driver will ask for your 4-digit start OTP at pickup to begin the trip.';
    } else if (effectiveFulfillment === 'DELIVERY_PROOF') {
      iconName = 'package';
      title = 'Verified Handoff Proof';
      subtitle =
        'Track pickup & completion verification directly inside your booking voucher.';
    }

    return (
      <View
        style={[
          styles.noticeBanner,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
          },
        ]}
      >
        <View
          style={[
            styles.noticeIconWrap,
            { backgroundColor: theme.colors.primaryBg },
          ]}
        >
          <AppIcon name={iconName} size={16} color={theme.colors.primary} />
        </View>
        <View style={styles.noticeBody}>
          <Typography variant="caption" weight="bold" color="textPrimary">
            {title}
          </Typography>
          <Typography variant="caption" color="textSecondary">
            {subtitle}
          </Typography>
        </View>
      </View>
    );
  };

  const renderTimeSlotsSection = () => {
    if (effectiveScheduling !== 'TIME_SLOT') return null;

    return (
      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeaderRow}>
          <Typography variant="bodySm" weight="bold" color="textPrimary">
            Select Departure / Appointment Slot
          </Typography>
          <Badge label="Live Seats" variant="info" />
        </View>

        {timeSlotsLoading ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color={theme.colors.primary} />
            <Typography variant="caption" color="textSecondary">
              Loading live slots...
            </Typography>
          </View>
        ) : timeSlots.length === 0 ? (
          <Typography variant="caption" color="textTertiary">
            No scheduled slots published for this date yet. You may still
            request your preferred time.
          </Typography>
        ) : (
          <View style={styles.slotGrid}>
            {timeSlots.map(slot => {
              const unavailable = slot.isBlocked || slot.availableSeats <= 0;
              const isSelected = selectedSlotId === slot.id;
              return (
                <TouchableOpacity
                  key={slot.id}
                  disabled={readOnly || unavailable}
                  onPress={() => onSelectSlot?.(slot)}
                  activeOpacity={0.75}
                  style={[
                    styles.slotCard,
                    {
                      backgroundColor: isSelected
                        ? theme.colors.primaryBg
                        : theme.colors.surface,
                      borderColor: isSelected
                        ? theme.colors.primary
                        : theme.colors.border,
                      opacity: unavailable ? 0.45 : 1,
                    },
                  ]}
                >
                  <Typography
                    variant="caption"
                    weight="bold"
                    color={isSelected ? 'primary' : 'textPrimary'}
                  >
                    {slot.startTime}
                    {slot.endTime ? ` - ${slot.endTime}` : ''}
                  </Typography>
                  <Typography
                    variant="caption"
                    color={unavailable ? 'danger' : 'textSecondary'}
                  >
                    {unavailable
                      ? 'Full'
                      : `${slot.availableSeats} ${slot.availableSeats === 1 ? 'seat' : 'seats'} left`}
                  </Typography>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>
    );
  };

  const renderRouteDispatchSection = () => {
    if (effectiveScheduling !== 'ROUTE_DISPATCH') return null;

    return (
      <View style={styles.sectionBlock}>
        <Typography variant="bodySm" weight="bold" color="textPrimary">
          Pickup & Drop Details
        </Typography>

        <View style={styles.routeInputGroup}>
          <Typography variant="caption" weight="semibold" color="textSecondary">
            Pickup Location *
          </Typography>
          <TextInput
            editable={!readOnly}
            value={pickupAddress}
            onChangeText={onChangePickupAddress}
            placeholder="Airport terminal, hotel lobby, landmark..."
            placeholderTextColor={theme.colors.textTertiary}
            style={[
              styles.textInput,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                color: theme.colors.textPrimary,
              },
            ]}
          />
        </View>

        <View style={styles.routeInputGroup}>
          <Typography variant="caption" weight="semibold" color="textSecondary">
            Drop Location *
          </Typography>
          <TextInput
            editable={!readOnly}
            value={dropAddress}
            onChangeText={onChangeDropAddress}
            placeholder="Destination address or drop point..."
            placeholderTextColor={theme.colors.textTertiary}
            style={[
              styles.textInput,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                color: theme.colors.textPrimary,
              },
            ]}
          />
        </View>
      </View>
    );
  };

  const renderPriceBreakdown = () => {
    if (!priceBreakdown) return null;

    const currency = priceBreakdown.currency;
    const platformFeeMinor = priceBreakdown.platformFeeMinor;
    const convenienceFeeMinor = priceBreakdown.convenienceFeeMinor;
    const feeMinor =
      typeof platformFeeMinor === 'number' &&
      typeof convenienceFeeMinor === 'number'
        ? platformFeeMinor + convenienceFeeMinor
        : undefined;
    const travelerPaysMinor =
      priceBreakdown.travelerPaysMinor ?? priceBreakdown.totalMinor;
    const isZeroFee =
      !priceIsEstimate &&
      feeMinor === 0 &&
      Boolean(bookingSnapshotMoney(0, currency));

    return (
      <View
        style={[
          styles.receiptCard,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
          },
        ]}
      >
        <View style={styles.sectionHeaderRow}>
          <Typography variant="bodySm" weight="bold" color="textPrimary">
            Fare & Fee Breakdown
          </Typography>
          {isZeroFee ? (
            <Badge
              label={`${formatBookingSnapshotMoney(0, currency)} Platform Fee`}
              variant="success"
            />
          ) : null}
        </View>

        <View style={styles.receiptRow}>
          <Typography variant="caption" color="textSecondary">
            {priceBreakdown.unitsCount} {priceBreakdown.unitLabel} ×{' '}
            {priceBreakdown.durationCount} {priceBreakdown.durationLabel}
          </Typography>
          <Typography variant="caption" weight="semibold" color="textPrimary">
            {formatBookingSnapshotMoney(priceBreakdown.subtotalMinor, currency)}
          </Typography>
        </View>

        {!priceIsEstimate && priceBreakdown.taxMinor > 0 ? (
          <View style={styles.receiptRow}>
            <Typography variant="caption" color="textSecondary">
              Taxes & GST
              {priceBreakdown.sacHsnCode
                ? ` (SAC ${priceBreakdown.sacHsnCode})`
                : ''}
            </Typography>
            <Typography variant="caption" weight="semibold" color="textPrimary">
              {formatBookingSnapshotMoney(priceBreakdown.taxMinor, currency)}
            </Typography>
          </View>
        ) : null}

        {!priceIsEstimate && priceBreakdown.discountMinor > 0 ? (
          <View style={styles.receiptRow}>
            <Typography variant="caption" color="success">
              Discount Applied
            </Typography>
            <Typography variant="caption" weight="semibold" color="success">
              -
              {formatBookingSnapshotMoney(
                priceBreakdown.discountMinor,
                currency,
              )}
            </Typography>
          </View>
        ) : null}

        {!priceIsEstimate && (
          <View style={styles.receiptRow}>
            <Typography variant="caption" color="textSecondary">
              Platform / Convenience Fee
            </Typography>
            <Typography
              variant="caption"
              weight="bold"
              color={isZeroFee ? 'success' : 'textPrimary'}
            >
              {formatBookingSnapshotMoney(feeMinor, currency)}
            </Typography>
          </View>
        )}

        <View
          style={[
            styles.receiptDivider,
            { backgroundColor: theme.colors.border },
          ]}
        />

        <View style={styles.receiptRow}>
          <Typography variant="bodySm" weight="bold" color="textPrimary">
            {priceIsEstimate ? 'Estimated price before fees' : 'Total Payable'}
          </Typography>
          <Typography variant="subtitle" weight="bold" color="primary">
            {formatBookingSnapshotMoney(travelerPaysMinor, currency)}
          </Typography>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {renderTimeSlotsSection()}
      {renderRouteDispatchSection()}

      {!readOnly &&
      blueprint?.travelerFormSchema?.fields?.length &&
      onChangeTravelerAttributes ? (
        <View style={styles.sectionBlock}>
          <DynamicSchemaForm
            title="Additional Service Details"
            schema={blueprint.travelerFormSchema}
            values={travelerAttributes}
            onChange={onChangeTravelerAttributes}
            errors={travelerFormErrors}
          />
        </View>
      ) : null}

      {renderFulfillmentNotice()}
      {renderPriceBreakdown()}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  sectionBlock: {
    gap: 8,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  slotGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  slotCard: {
    minWidth: 112,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    gap: 2,
  },
  routeInputGroup: {
    gap: 4,
  },
  textInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  noticeIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noticeBody: {
    flex: 1,
    gap: 2,
  },
  receiptCard: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 8,
  },
  receiptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  receiptDivider: {
    height: 1,
    marginVertical: 2,
  },
});
