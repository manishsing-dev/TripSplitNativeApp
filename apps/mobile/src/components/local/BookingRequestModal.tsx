import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Platform,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { format } from 'date-fns';
import { router } from 'expo-router';
import { useTheme } from '../../providers/ThemeProvider';
import { BottomSheet } from '../ui/BottomSheet';
import { appAlert } from '../../utils/dialog';
import { Typography } from '../ui/Typography';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { Card } from '../ui/Card';
import AppIcon from '../common/AppIcon';
import {
  BookingPriceBreakdown,
  Business,
  BusinessService,
  InventoryHold,
  ServiceTimeSlot,
} from '../../types/local.types';
import {
  useCheckoutBooking,
  useCreateBookingRequest,
  useCreateServiceHold,
  useReleaseServiceHold,
  useServiceAvailability,
  useServiceBlueprint,
  useServiceTimeSlots,
} from '../../hooks/useLocal';
import { SectionRenderer } from './SectionRenderer';
import { PriceDetailsAccordion } from './PriceDetailsAccordion';
import { validateSchemaForm } from './DynamicSchemaForm';
import { useMyTrips } from '../../hooks/useTrips';
import { useQueryClient } from '@tanstack/react-query';
import {
  bookingSnapshotMoney,
  formatBookingSnapshotMoney,
} from '../../utils/bookingSnapshotMoney';
import { reviewBookingQuote } from '../../utils/bookingCheckoutReview';
import { getSessionEpoch, getSyncAccountId } from '../../db/sessionEpoch';
import { showToast } from '../../utils/toast';
import { normalizeApiError } from '../../utils/error';
import { appLogger } from '../../services/logger/appLogger';
import { localNotificationService } from '../../services/notifications/localNotificationService';

export function formatHoldCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface BookingRequestModalProps {
  visible: boolean;
  onClose: () => void;
  business: Business;
  services?: BusinessService[];
  initialTripId?: string;
  initialCheckIn?: string;
  initialCheckOut?: string;
  initialGuestCount?: string;
  initialServiceId?: string;
  isOwnListing?: boolean;
}

export function BookingRequestModal({
  visible,
  onClose,
  business,
  services = [],
  initialTripId,
  initialCheckIn,
  initialCheckOut,
  initialGuestCount,
  initialServiceId,
  isOwnListing = false,
}: BookingRequestModalProps) {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const createBookingMutation = useCreateBookingRequest();
  const createHoldMutation = useCreateServiceHold();
  const releaseHoldMutation = useReleaseServiceHold();
  const checkoutMutation = useCheckoutBooking();
  const { data: myTripsData } = useMyTrips();

  const userTrips = useMemo(() => {
    return (
      myTripsData?.pages?.flatMap((p: any) => p?.trips || []) ||
      (myTripsData as any)?.trips ||
      []
    );
  }, [myTripsData]);

  const [selectedTripId, setSelectedTripId] = useState<string | undefined>(
    initialTripId,
  );

  const isStayCategory = [
    'stay',
    'hotel',
    'resort',
    'homestay',
    'hostel',
  ].includes((business.category || '').toLowerCase());

  const [selectedServiceId, setSelectedServiceId] = useState<
    string | undefined
  >(initialServiceId || services[0]?.id);
  const [selectedDate, setSelectedDate] = useState<Date>(
    initialCheckIn ? new Date(initialCheckIn) : new Date(),
  );
  const [showDatePicker, setShowDatePicker] = useState<boolean>(false);
  const [selectedCheckOutDate, setSelectedCheckOutDate] = useState<Date>(
    initialCheckOut
      ? new Date(initialCheckOut)
      : new Date(Date.now() + 24 * 60 * 60 * 1000),
  );
  const [showCheckOutPicker, setShowCheckOutPicker] = useState<boolean>(false);
  const [guestCount, setGuestCount] = useState<string>(
    initialGuestCount || '2',
  );
  const [notes, setNotes] = useState<string>('');

  // Phase 3A Universal Engine state
  const [step, setStep] = useState<'details' | 'checkout'>('details');
  const [activeHold, setActiveHold] = useState<InventoryHold | null>(null);
  const [holdRemainingSec, setHoldRemainingSec] = useState<number>(0);
  const [paymentMode, setPaymentMode] = useState<
    'ONLINE_ESCROW' | 'PAY_AT_HOST'
  >('ONLINE_ESCROW');
  const [selectedSlot, setSelectedSlot] = useState<ServiceTimeSlot | null>(
    null,
  );
  const [pickupAddress, setPickupAddress] = useState<string>('');
  const [dropAddress, setDropAddress] = useState<string>('');
  const [travelerAttributes, setTravelerAttributes] = useState<
    Record<string, any>
  >({});
  const [travelerFormErrors, setTravelerFormErrors] = useState<
    Record<string, string>
  >({});
  const completedCheckoutRef = useRef<boolean>(false);
  const selectedService = services.find(s => s.id === selectedServiceId);
  const blueprintSlug =
    (selectedService?.serviceType && selectedService.serviceType !== 'room'
      ? selectedService.serviceType
      : business.category) || 'hotel';
  const { data: blueprint } = useServiceBlueprint(
    visible ? blueprintSlug.toLowerCase() : undefined,
  );
  const effectiveSchedulingMode =
    blueprint?.schedulingMode || (isStayCategory ? 'DATE_RANGE' : 'DATE_RANGE');

  useEffect(() => {
    if (!visible) return;
    completedCheckoutRef.current = false;
    if (initialTripId) setSelectedTripId(initialTripId);
    if (initialGuestCount) setGuestCount(initialGuestCount);
    if (initialCheckIn && !Number.isNaN(Date.parse(initialCheckIn))) {
      setSelectedDate(new Date(initialCheckIn));
    }
    if (initialCheckOut && !Number.isNaN(Date.parse(initialCheckOut))) {
      setSelectedCheckOutDate(new Date(initialCheckOut));
    }
  }, [
    visible,
    initialTripId,
    initialCheckIn,
    initialCheckOut,
    initialGuestCount,
  ]);

  useEffect(() => {
    if (!activeHold?.expiresAt) {
      setHoldRemainingSec(0);
      return;
    }
    const updateRemaining = () => {
      const rem = Math.max(
        0,
        Math.floor(
          (new Date(activeHold.expiresAt).getTime() - Date.now()) / 1000,
        ),
      );
      setHoldRemainingSec(rem);
    };
    updateRemaining();
    const timer = setInterval(updateRemaining, 1000);
    return () => clearInterval(timer);
  }, [activeHold?.expiresAt]);

  React.useEffect(() => {
    if (initialServiceId) {
      setSelectedServiceId(initialServiceId);
    } else if (services.length > 0 && !selectedServiceId) {
      setSelectedServiceId(services[0].id);
    }
  }, [initialServiceId, services, selectedServiceId]);

  const stayNights = useMemo(() => {
    if (!isStayCategory) return 1;
    const diff = Math.ceil(
      (selectedCheckOutDate.getTime() - selectedDate.getTime()) /
        (1000 * 60 * 60 * 24),
    );
    return Math.max(1, diff);
  }, [isStayCategory, selectedDate, selectedCheckOutDate]);

  const sourcePrice = bookingSnapshotMoney(
    selectedService
      ? (selectedService.priceMinor ?? (selectedService as any).basePriceMinor)
      : business.priceMinor,
    selectedService ? selectedService.currency : business.currency,
  );
  const basePriceMinor = sourcePrice?.minor;
  const estimatedPrice =
    sourcePrice &&
    bookingSnapshotMoney(
      sourcePrice.minor * (isStayCategory ? stayNights : 1),
      sourcePrice.currency,
    );
  const estimatedPriceMinor = estimatedPrice?.minor;

  const checkInStr = format(selectedDate, 'yyyy-MM-dd');
  const checkOutStr = isStayCategory
    ? format(selectedCheckOutDate, 'yyyy-MM-dd')
    : undefined;

  const { data: timeSlots = [], isLoading: timeSlotsLoading } =
    useServiceTimeSlots(
      visible && effectiveSchedulingMode === 'TIME_SLOT'
        ? selectedServiceId
        : undefined,
      { from: checkInStr, to: checkInStr },
    );

  const isHoldExpired = Boolean(activeHold && holdRemainingSec <= 0);

  const priceBreakdown: BookingPriceBreakdown | null = useMemo(
    () =>
      sourcePrice && estimatedPriceMinor !== undefined
        ? {
            unitPriceMinor: sourcePrice.minor,
            unitLabel: isStayCategory ? 'night' : 'unit',
            unitsCount: 1,
            durationCount: stayNights,
            durationLabel: isStayCategory
              ? stayNights === 1
                ? 'night'
                : 'nights'
              : 'booking',
            subtotalMinor: estimatedPriceMinor,
            taxMinor: 0,
            discountMinor: 0,
            platformFeeMinor: 0,
            convenienceFeeMinor: 0,
            totalMinor: estimatedPriceMinor,
            travelerPaysMinor: estimatedPriceMinor,
            currency: sourcePrice.currency,
          }
        : null,
    [
      basePriceMinor,
      sourcePrice?.currency,
      estimatedPriceMinor,
      isStayCategory,
      stayNights,
    ],
  );

  const idempotencyKeyRef = React.useRef<string>(
    'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    }),
  );

  React.useEffect(() => {
    idempotencyKeyRef.current = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(
      /[xy]/g,
      c => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      },
    );
  }, [visible, selectedServiceId, checkInStr, checkOutStr, guestCount]);

  const { data: availability } = useServiceAvailability(
    visible ? business.id : undefined,
    {
      serviceId: selectedServiceId,
      checkIn: checkInStr,
      checkOut: checkOutStr,
      unitsNeeded: 1,
    },
  );
  const isDatesUnavailable = Boolean(
    availability && availability.available === false,
  );

  const releaseActiveHoldIfAny = () => {
    if (activeHold?.id && !completedCheckoutRef.current) {
      releaseHoldMutation.mutate(activeHold.id);
    }
    setActiveHold(null);
    setHoldRemainingSec(0);
  };

  const handleCloseModal = () => {
    releaseActiveHoldIfAny();
    setStep('details');
    setTravelerFormErrors({});
    onClose();
  };

  const acquireInventoryHold = async () => {
    if (
      !selectedServiceId ||
      !selectedService ||
      selectedService.id !== selectedServiceId
    ) {
      appAlert(
        'Service required',
        'Select an available service from this listing before continuing.',
      );
      return;
    }

    if (isOwnListing || business.isOwnedByCurrentUser) {
      appAlert(
        'Self-Booking Not Allowed',
        'You cannot create a booking request on your own business.',
      );
      return;
    }

    if (isDatesUnavailable) {
      appAlert(
        'Dates Unavailable',
        'No units remain for the selected dates. Please pick different dates.',
      );
      return;
    }

    if (effectiveSchedulingMode === 'ROUTE_DISPATCH') {
      if (!pickupAddress.trim() || !dropAddress.trim()) {
        appAlert(
          'Route Required',
          'Please enter both Pickup Location and Drop Location before reviewing checkout.',
        );
        return;
      }
    }

    if (
      effectiveSchedulingMode === 'TIME_SLOT' &&
      timeSlots.length > 0 &&
      !selectedSlot
    ) {
      appAlert(
        'Select Time Slot',
        'Please choose an available departure/appointment time slot.',
      );
      return;
    }

    const schemaErrors = validateSchemaForm(
      blueprint?.travelerFormSchema,
      travelerAttributes,
    );
    setTravelerFormErrors(schemaErrors);
    if (Object.keys(schemaErrors).length > 0) {
      appAlert(
        'Details Required',
        'Please complete the highlighted category fields before continuing.',
      );
      return;
    }

    if (selectedServiceId) {
      try {
        const startAtIso = new Date(
          `${checkInStr}T00:00:00.000Z`,
        ).toISOString();
        const endAtIso = checkOutStr
          ? new Date(`${checkOutStr}T23:59:59.000Z`).toISOString()
          : new Date(`${checkInStr}T23:59:59.000Z`).toISOString();
        const holdRes = await createHoldMutation.mutateAsync({
          serviceId: selectedServiceId,
          payload: {
            businessId: business.id,
            schedulingMode: effectiveSchedulingMode,
            startAt: startAtIso,
            endAt: endAtIso,
            slotId: selectedSlot?.id,
            quantity: 1,
            ttlMinutes: 10,
            idempotencyKey: `hold_${idempotencyKeyRef.current}_${Date.now()}`,
          },
        });
        const hold: InventoryHold = (holdRes as any)?.data || (holdRes as any);
        setActiveHold(hold);
      } catch (err: any) {
        const normalized = normalizeApiError(err);
        appAlert(
          'Unable to Hold Inventory',
          normalized.message || 'This slot/date may no longer be available.',
        );
        return;
      }
    }

    setStep('checkout');
  };

  const handleBackToDetails = () => {
    releaseActiveHoldIfAny();
    setStep('details');
  };

  const handleSubmit = async () => {
    const epoch = getSessionEpoch();
    if (!getSyncAccountId()) return;
    if (
      !selectedServiceId ||
      !selectedService ||
      selectedService.id !== selectedServiceId
    ) {
      appAlert(
        'Service required',
        'Select an available service from this listing before continuing.',
      );
      return;
    }

    if (!priceBreakdown || !estimatedPrice || estimatedPrice.minor <= 0) {
      appAlert(
        'Price unavailable',
        'Review the service price and currency before submitting a booking.',
      );
      return;
    }
    if (isOwnListing || business.isOwnedByCurrentUser) {
      appLogger.warn(
        'BOOKING',
        `Blocked UI self-booking attempt on ${business.businessName}`,
        {
          businessId: business.id,
        },
      );
      appAlert(
        'Self-Booking Not Allowed',
        'You cannot create a booking request on your own business.',
      );
      return;
    }

    if (isDatesUnavailable) {
      appAlert(
        'Dates Unavailable',
        'No units remain for the selected dates. Please pick different dates.',
      );
      return;
    }

    if (isHoldExpired) {
      appAlert(
        'Hold Expired',
        'Your inventory hold has expired. Tap Refresh Availability to lock a new hold.',
      );
      return;
    }

    const stayNotes = isStayCategory
      ? `Stay: ${format(selectedDate, 'MMM d')} → ${format(selectedCheckOutDate, 'MMM d, yyyy')} (${stayNights} Night${stayNights > 1 ? 's' : ''}). ${notes.trim()}`
      : notes.trim();

    const mergedCustomInputs: Record<string, unknown> = {
      ...travelerAttributes,
      ...(selectedSlot
        ? {
            slotId: selectedSlot.id,
            slotTime: `${selectedSlot.startTime}${selectedSlot.endTime ? `-${selectedSlot.endTime}` : ''}`,
          }
        : {}),
      ...(pickupAddress.trim() ? { pickupAddress: pickupAddress.trim() } : {}),
      ...(dropAddress.trim() ? { dropAddress: dropAddress.trim() } : {}),
    };

    try {
      const res = await createBookingMutation.mutateAsync({
        businessId: business.id,
        payload: {
          serviceId: selectedServiceId,
          tripId: selectedTripId,
          bookingDate: checkInStr,
          checkInDate: checkInStr,
          checkOutDate: checkOutStr,
          guestCount: parseInt(guestCount, 10) || 1,
          unitsCount: 1,
          holdId: activeHold?.id,
          blueprintId: blueprint?.id,
          paymentMode,
          customInputs:
            Object.keys(mergedCustomInputs).length > 0
              ? mergedCustomInputs
              : undefined,
          idempotencyKey: idempotencyKeyRef.current,
          notes: stayNotes || undefined,
        },
      });

      if (epoch !== getSessionEpoch()) return;
      const booking = res?.success === true ? res.data : null;
      if (!booking || typeof booking.id !== 'string' || !booking.id)
        throw new Error(
          'Booking request not verified. Review your existing bookings before retrying.',
        );
      const bookingId = booking.id;
      const bookingRef = booking.bookingReference;
      const quote = reviewBookingQuote(booking, bookingId);
      // A booking request may exist independently of payment. Never create
      // online orders until verified online payment status is usable.
      let hostConfirmed = false;
      if (
        paymentMode === 'PAY_AT_HOST' &&
        quote &&
        quote.currency === estimatedPrice.currency &&
        quote.minor === estimatedPrice.minor &&
        booking.paymentMode === 'PAY_AT_HOST'
      ) {
        try {
          await checkoutMutation.mutateAsync({
            bookingRequestId: bookingId,
            paymentMode: 'PAY_AT_HOST',
            idempotencyKey: `chk_${idempotencyKeyRef.current}`,
            reviewedBooking: booking,
          });
          hostConfirmed = epoch === getSessionEpoch();
        } catch {
          // A failed or uncertain response is not a confirmed reservation.
        }
      }
      if (epoch !== getSessionEpoch()) return;
      if (selectedTripId)
        queryClient.invalidateQueries({
          queryKey: ['trips', selectedTripId, 'plan'],
        });
      completedCheckoutRef.current = true;
      if (!hostConfirmed && typeof bookingRef === 'string' && bookingRef)
        void localNotificationService.notifyBookingCreated(
          business.businessName,
          bookingRef,
          bookingId,
        );

      if (hostConfirmed)
        showToast.success('Booking confirmed! Pay host on arrival.');
      else if (paymentMode === 'ONLINE_ESCROW')
        showToast.info(
          'Booking request saved',
          'Online payment verification is unavailable. No new online payment was initiated here.',
        );
      else
        showToast.info(
          'Booking request saved',
          'Pay-at-host confirmation is not verified. Review the exact saved booking before continuing.',
        );

      setStep('details');
      setActiveHold(null);
      setHoldRemainingSec(0);
      onClose();
      router.push(`/(app)/bookings/${bookingId}` as any);
    } catch (err: any) {
      if (epoch !== getSessionEpoch()) return;
      const normalized = normalizeApiError(err);
      appLogger.error(
        'BOOKING',
        `Booking request failed [${normalized.code}]: ${normalized.message}`,
        {
          businessId: business.id,
        },
      );
      if (normalized.code === 'SELF_BOOKING_NOT_ALLOWED') {
        appAlert('Self-Booking Not Allowed', normalized.message);
        return;
      }
      if (normalized.code === 'DATES_UNAVAILABLE') {
        appAlert('Dates Unavailable', normalized.message);
        return;
      }
      const detailedErr = Array.isArray(err.details)
        ? err.details
            .map((d: any) => `${d.path?.join('.') || 'field'}: ${d.message}`)
            .join('\n')
        : err.response?.data?.details
          ? Array.isArray(err.response.data.details)
            ? err.response.data.details
                .map(
                  (d: any) => `${d.path?.join('.') || 'field'}: ${d.message}`,
                )
                .join('\n')
            : JSON.stringify(err.response.data.details)
          : normalized.message || 'Failed to submit booking request.';
      appAlert('Booking Error', detailedErr);
    }
  };

  return (
    <>
      <BottomSheet
        visible={visible}
        onClose={handleCloseModal}
        title={selectedService?.name || business.businessName}
        subtitle={`📍 ${business.address ? `${business.address}, ` : ''}${
          business.city || 'Local Area'
        }`}
        snapPoints={['82%', '95%']}
        scrollable={false}
        testID="booking-request-sheet"
        footer={
          step === 'details' ? (
            <View style={styles.footerRow}>
              <Button
                title={
                  isDatesUnavailable
                    ? 'Dates Unavailable'
                    : 'Review & Hold Inventory'
                }
                variant="primary"
                size="lg"
                disabled={isDatesUnavailable}
                loading={createHoldMutation.isPending}
                onPress={acquireInventoryHold}
                style={{ flex: 1 }}
              />
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setShowDatePicker(true)}
                style={[
                  styles.calendarIconBtn,
                  {
                    borderColor: theme.colors.border,
                    backgroundColor: theme.isDark
                      ? 'rgba(255,255,255,0.06)'
                      : '#FFFFFF',
                  },
                ]}
              >
                <AppIcon
                  name="calendar"
                  size={18}
                  color={theme.colors.textPrimary}
                />
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.footerRow}>
              <Button
                title="Back"
                variant="outline"
                size="lg"
                onPress={handleBackToDetails}
                style={{ minWidth: 96 }}
              />
              <Button
                title={
                  isHoldExpired
                    ? 'Hold Expired'
                    : paymentMode === 'PAY_AT_HOST'
                      ? 'Request pay at host'
                      : 'Save Booking Request'
                }
                variant="primary"
                size="lg"
                disabled={isHoldExpired || !priceBreakdown}
                loading={
                  createBookingMutation.isPending || checkoutMutation.isPending
                }
                onPress={handleSubmit}
                style={{ flex: 1 }}
              />
            </View>
          )
        }
      >
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'flex-end',
            marginBottom: 8,
          }}
        >
          {/* Price Pill */}
          <View
            style={[
              styles.modalPricePill,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                borderWidth: 1,
                marginRight: 0,
              },
            ]}
          >
            <Text
              style={[
                styles.modalPricePillText,
                { color: theme.colors.textPrimary },
              ]}
            >
              {formatBookingSnapshotMoney(
                basePriceMinor,
                sourcePrice?.currency,
              )}
            </Text>
          </View>
        </View>

        {/* 4-Column Facility Specs */}
        <View
          style={[
            styles.modalSpecsRow,
            {
              marginHorizontal: 0,
              backgroundColor: theme.isDark
                ? 'rgba(255,255,255,0.04)'
                : '#F8FAFC',
              borderColor: theme.isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0',
            },
          ]}
        >
          <View style={styles.modalSpecCol}>
            <Text
              style={[
                styles.modalSpecLabel,
                { color: theme.colors.textTertiary },
              ]}
            >
              Size
            </Text>
            <Text
              style={[
                styles.modalSpecValue,
                { color: theme.colors.textPrimary },
              ]}
            >
              {selectedService?.attributes?.floorArea ||
                selectedService?.attributes?.roomType ||
                (isStayCategory ? 'Suite' : 'Standard')}
            </Text>
          </View>
          <View style={styles.modalSpecDivider} />
          <View style={styles.modalSpecCol}>
            <Text
              style={[
                styles.modalSpecLabel,
                { color: theme.colors.textTertiary },
              ]}
            >
              Price
            </Text>
            <Text
              style={[
                styles.modalSpecValue,
                { color: theme.colors.textPrimary },
              ]}
            >
              {formatBookingSnapshotMoney(
                basePriceMinor,
                sourcePrice?.currency,
              )}
            </Text>
          </View>
          <View style={styles.modalSpecDivider} />
          <View style={styles.modalSpecCol}>
            <Text
              style={[
                styles.modalSpecLabel,
                { color: theme.colors.textTertiary },
              ]}
            >
              Capacity
            </Text>
            <Text
              style={[
                styles.modalSpecValue,
                { color: theme.colors.textPrimary },
              ]}
            >
              {guestCount} Guests
            </Text>
          </View>
          <View style={styles.modalSpecDivider} />
          <View style={styles.modalSpecCol}>
            <Text
              style={[
                styles.modalSpecLabel,
                { color: theme.colors.textTertiary },
              ]}
            >
              Design
            </Text>
            <Text
              style={[
                styles.modalSpecValue,
                { color: theme.colors.textPrimary },
              ]}
            >
              {selectedService?.attributes?.design || 'Luxury'}
            </Text>
          </View>
        </View>

        <ScrollView
          style={styles.body}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {step === 'checkout' ? (
            <View style={{ gap: 14, paddingBottom: 20 }}>
              {activeHold ? (
                <View
                  style={[
                    styles.holdBanner,
                    {
                      backgroundColor: isHoldExpired
                        ? theme.colors.dangerBg
                        : theme.colors.successBg,
                      borderColor: isHoldExpired
                        ? theme.colors.dangerLight
                        : theme.colors.successBorder,
                    },
                  ]}
                >
                  <View style={styles.holdBannerLeft}>
                    <AppIcon
                      name={isHoldExpired ? 'alert-triangle' : 'clock'}
                      size={16}
                      color={
                        isHoldExpired
                          ? theme.colors.danger
                          : theme.colors.success
                      }
                    />
                    <View style={{ flex: 1 }}>
                      <Typography
                        variant="caption"
                        weight="bold"
                        color={isHoldExpired ? 'danger' : 'success'}
                      >
                        {isHoldExpired
                          ? 'Inventory hold expired'
                          : `Inventory held for ${formatHoldCountdown(holdRemainingSec)}`}
                      </Typography>
                      <Typography variant="caption" color="textSecondary">
                        {isHoldExpired
                          ? 'Please refresh availability to lock another temporary hold.'
                          : 'Complete checkout before the timer reaches 00:00.'}
                      </Typography>
                    </View>
                  </View>

                  {isHoldExpired ? (
                    <Button
                      title="Refresh Availability"
                      size="sm"
                      variant="primary"
                      loading={createHoldMutation.isPending}
                      onPress={acquireInventoryHold}
                    />
                  ) : null}
                </View>
              ) : null}

              <View style={{ gap: 8 }}>
                <Typography variant="bodySm" weight="bold" color="textPrimary">
                  Payment Mode
                </Typography>
                <View style={styles.paymentModeRow}>
                  {(
                    [
                      {
                        mode: 'ONLINE_ESCROW' as const,
                        title: 'Online Escrow (unavailable)',
                        subtitle: 'Save request without starting payment',
                      },
                      {
                        mode: 'PAY_AT_HOST' as const,
                        title: 'Pay at Venue / Host',
                        subtitle: 'Confirm reservation & settle offline',
                      },
                    ] as const
                  ).map(opt => {
                    const selected = paymentMode === opt.mode;
                    return (
                      <TouchableOpacity
                        key={opt.mode}
                        onPress={() => setPaymentMode(opt.mode)}
                        style={[
                          styles.paymentModeCard,
                          {
                            backgroundColor: selected
                              ? theme.colors.primaryBg
                              : theme.colors.surface,
                            borderColor: selected
                              ? theme.colors.primary
                              : theme.colors.border,
                          },
                        ]}
                      >
                        <Typography
                          variant="caption"
                          weight="bold"
                          color={selected ? 'primary' : 'textPrimary'}
                        >
                          {opt.title}
                        </Typography>
                        <Typography variant="caption" color="textSecondary">
                          {opt.subtitle}
                        </Typography>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <SectionRenderer
                readOnly
                schedulingMode={effectiveSchedulingMode}
                fulfillmentMode={blueprint?.fulfillmentMode}
                blueprint={blueprint}
                timeSlots={timeSlots}
                selectedSlotId={selectedSlot?.id}
                pickupAddress={pickupAddress}
                dropAddress={dropAddress}
              />

              {priceBreakdown ? (
                <PriceDetailsAccordion
                  breakdown={priceBreakdown}
                  defaultExpanded
                  isEstimate
                  isLockedHold={Boolean(activeHold)}
                  holdCountdownText={
                    activeHold && !isHoldExpired
                      ? formatHoldCountdown(holdRemainingSec)
                      : null
                  }
                />
              ) : null}
            </View>
          ) : (
            <>
              {/* Service Selection */}
              {services.length > 0 && (
                <View style={styles.section}>
                  <Typography
                    variant="body"
                    weight="semibold"
                    style={{ color: theme.colors.textPrimary, marginBottom: 8 }}
                  >
                    Select Service
                  </Typography>
                  <View style={styles.serviceList}>
                    {services.map(svc => {
                      const isSelected = selectedServiceId === svc.id;
                      return (
                        <TouchableOpacity
                          key={svc.id}
                          onPress={() => setSelectedServiceId(svc.id)}
                          style={[
                            styles.serviceOption,
                            {
                              backgroundColor: isSelected
                                ? theme.colors.surfaceElevated
                                : theme.colors.surface,
                              borderColor: isSelected
                                ? theme.colors.accent
                                : theme.colors.border,
                            },
                          ]}
                        >
                          <View style={{ flex: 1 }}>
                            <Typography
                              variant="body"
                              weight={isSelected ? 'bold' : 'medium'}
                              style={{ color: theme.colors.textPrimary }}
                            >
                              {svc.name}
                            </Typography>
                            {svc.description && (
                              <Typography
                                variant="caption"
                                numberOfLines={1}
                                style={{ color: theme.colors.textSecondary }}
                              >
                                {svc.description}
                              </Typography>
                            )}
                          </View>
                          <Typography
                            variant="caption"
                            weight="bold"
                            style={{ color: theme.colors.accent }}
                          >
                            {formatBookingSnapshotMoney(
                              svc.priceMinor,
                              svc.currency,
                            )}
                          </Typography>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* Interactive Date Picker (Check-In & Check-Out for Stays) */}
              {isStayCategory ? (
                <View style={styles.section}>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    {/* Check-In */}
                    <View style={{ flex: 1 }}>
                      <Typography
                        variant="body"
                        weight="semibold"
                        style={{
                          color: theme.colors.textPrimary,
                          marginBottom: 6,
                        }}
                      >
                        Check-In Date
                      </Typography>
                      <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => setShowDatePicker(true)}
                        style={[
                          styles.input,
                          {
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            borderColor: theme.colors.border,
                            backgroundColor: theme.colors.surface,
                            paddingHorizontal: 10,
                          },
                        ]}
                      >
                        <View
                          style={{ flexDirection: 'row', alignItems: 'center' }}
                        >
                          <AppIcon
                            name="calendar"
                            size={14}
                            color={theme.colors.accent}
                          />
                          <Typography
                            variant="caption"
                            weight="medium"
                            style={{
                              color: theme.colors.textPrimary,
                              marginLeft: 6,
                            }}
                          >
                            {format(selectedDate, 'MMM d, yyyy')}
                          </Typography>
                        </View>
                      </TouchableOpacity>

                      {showDatePicker && (
                        <DateTimePicker
                          value={selectedDate}
                          mode="date"
                          display={
                            Platform.OS === 'ios' ? 'spinner' : 'default'
                          }
                          minimumDate={new Date()}
                          onChange={(_, date) => {
                            setShowDatePicker(Platform.OS === 'ios');
                            if (date) {
                              setSelectedDate(date);
                              if (date >= selectedCheckOutDate) {
                                setSelectedCheckOutDate(
                                  new Date(
                                    date.getTime() + 24 * 60 * 60 * 1000,
                                  ),
                                );
                              }
                            }
                          }}
                        />
                      )}
                    </View>

                    {/* Check-Out */}
                    <View style={{ flex: 1 }}>
                      <Typography
                        variant="body"
                        weight="semibold"
                        style={{
                          color: theme.colors.textPrimary,
                          marginBottom: 6,
                        }}
                      >
                        Check-Out Date
                      </Typography>
                      <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => setShowCheckOutPicker(true)}
                        style={[
                          styles.input,
                          {
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            borderColor: theme.colors.border,
                            backgroundColor: theme.colors.surface,
                            paddingHorizontal: 10,
                          },
                        ]}
                      >
                        <View
                          style={{ flexDirection: 'row', alignItems: 'center' }}
                        >
                          <AppIcon
                            name="calendar"
                            size={14}
                            color={theme.colors.accent}
                          />
                          <Typography
                            variant="caption"
                            weight="medium"
                            style={{
                              color: theme.colors.textPrimary,
                              marginLeft: 6,
                            }}
                          >
                            {format(selectedCheckOutDate, 'MMM d, yyyy')}
                          </Typography>
                        </View>
                      </TouchableOpacity>

                      {showCheckOutPicker && (
                        <DateTimePicker
                          value={selectedCheckOutDate}
                          mode="date"
                          display={
                            Platform.OS === 'ios' ? 'spinner' : 'default'
                          }
                          minimumDate={
                            new Date(
                              selectedDate.getTime() + 24 * 60 * 60 * 1000,
                            )
                          }
                          onChange={(_, date) => {
                            setShowCheckOutPicker(Platform.OS === 'ios');
                            if (date) {
                              setSelectedCheckOutDate(date);
                            }
                          }}
                        />
                      )}
                    </View>
                  </View>

                  {/* Stay Duration Pill */}
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: theme.colors.surfaceElevated,
                      borderWidth: 1,
                      borderColor: theme.colors.border,
                      paddingVertical: 7,
                      paddingHorizontal: 12,
                      borderRadius: 10,
                      marginTop: 8,
                    }}
                  >
                    <AppIcon
                      name="clock"
                      size={13}
                      color={theme.colors.accent}
                    />
                    <Typography
                      variant="caption"
                      weight="bold"
                      style={{ color: theme.colors.accent, marginLeft: 6 }}
                    >
                      {stayNights} Night{stayNights > 1 ? 's' : ''} Stay (
                      {format(selectedDate, 'MMM d')} →{' '}
                      {format(selectedCheckOutDate, 'MMM d')})
                    </Typography>
                  </View>
                </View>
              ) : (
                <View style={styles.section}>
                  <Typography
                    variant="body"
                    weight="semibold"
                    style={{
                      color: theme.colors.textPrimary,
                      marginBottom: 6,
                    }}
                  >
                    Booking Date
                  </Typography>
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => setShowDatePicker(true)}
                    style={[
                      styles.input,
                      {
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        borderColor: theme.colors.border,
                        backgroundColor: theme.colors.surface,
                      },
                    ]}
                  >
                    <View
                      style={{ flexDirection: 'row', alignItems: 'center' }}
                    >
                      <AppIcon
                        name="calendar"
                        size={16}
                        color={theme.colors.accent}
                      />
                      <Typography
                        variant="body"
                        weight="medium"
                        style={{
                          color: theme.colors.textPrimary,
                          marginLeft: 8,
                        }}
                      >
                        {format(selectedDate, 'EEEE, MMM d, yyyy')}
                      </Typography>
                    </View>
                    <AppIcon
                      name="chevron-down"
                      size={16}
                      color={theme.colors.textTertiary}
                    />
                  </TouchableOpacity>

                  {showDatePicker && (
                    <DateTimePicker
                      value={selectedDate}
                      mode="date"
                      display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                      minimumDate={new Date()}
                      onChange={(_, date) => {
                        setShowDatePicker(Platform.OS === 'ios');
                        if (date) {
                          setSelectedDate(date);
                        }
                      }}
                    />
                  )}
                </View>
              )}

              {/* Guests Stepper (Image 4 Style) */}
              <View style={styles.section}>
                <Typography
                  variant="body"
                  weight="semibold"
                  style={{ color: theme.colors.textPrimary, marginBottom: 8 }}
                >
                  Guests / Travelers
                </Typography>
                <View style={styles.stepperRow}>
                  <TouchableOpacity
                    onPress={() => {
                      const current = parseInt(guestCount, 10) || 1;
                      if (current > 1) setGuestCount(String(current - 1));
                    }}
                    style={[
                      styles.stepperBtn,
                      {
                        borderColor: theme.colors.border,
                        backgroundColor: theme.colors.surface,
                      },
                    ]}
                  >
                    <AppIcon
                      name="minus"
                      size={16}
                      color={theme.colors.textPrimary}
                    />
                  </TouchableOpacity>

                  <View style={styles.stepperValueContainer}>
                    <Typography
                      variant="body"
                      weight="bold"
                      style={{ color: theme.colors.textPrimary, fontSize: 16 }}
                    >
                      {guestCount}{' '}
                      {parseInt(guestCount, 10) === 1 ? 'Guest' : 'Guests'}
                    </Typography>
                  </View>

                  <TouchableOpacity
                    onPress={() => {
                      const current = parseInt(guestCount, 10) || 1;
                      setGuestCount(String(current + 1));
                    }}
                    style={[
                      styles.stepperBtn,
                      {
                        borderColor: theme.colors.border,
                        backgroundColor: theme.colors.surface,
                      },
                    ]}
                  >
                    <AppIcon
                      name="plus"
                      size={16}
                      color={theme.colors.textPrimary}
                    />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Notes */}
              <View style={styles.section}>
                <Typography
                  variant="body"
                  weight="semibold"
                  style={{ color: theme.colors.textPrimary, marginBottom: 6 }}
                >
                  Special Requests or Notes (Optional)
                </Typography>
                <TextInput
                  value={notes}
                  onChangeText={setNotes}
                  multiline
                  numberOfLines={3}
                  placeholder="E.g., early check-in, dietary preferences"
                  placeholderTextColor={theme.colors.textTertiary}
                  style={[
                    styles.textArea,
                    {
                      color: theme.colors.textPrimary,
                      borderColor: theme.colors.border,
                      backgroundColor: theme.colors.surface,
                    },
                  ]}
                />
              </View>

              {/* Link to Trip Itinerary */}
              {userTrips.length > 0 && (
                <View style={styles.section}>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 6,
                    }}
                  >
                    <Typography
                      variant="body"
                      weight="semibold"
                      style={{ color: theme.colors.textPrimary }}
                    >
                      📍 Link to Trip Itinerary
                    </Typography>
                    <Badge label="Auto-Sync Stop" variant="success" />
                  </View>
                  <Typography
                    variant="caption"
                    style={{
                      color: theme.colors.textSecondary,
                      marginBottom: 8,
                    }}
                  >
                    When the business confirms your booking, it will be
                    automatically pinned as a stop in your chosen trip!
                  </Typography>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8, paddingVertical: 4 }}
                  >
                    <TouchableOpacity
                      onPress={() => setSelectedTripId(undefined)}
                      style={[
                        styles.tripChip,
                        {
                          backgroundColor: !selectedTripId
                            ? theme.colors.accent
                            : theme.isDark
                              ? 'rgba(255,255,255,0.06)'
                              : '#F1F5F9',
                          borderColor: !selectedTripId
                            ? theme.colors.accent
                            : theme.colors.border,
                        },
                      ]}
                    >
                      <Typography
                        variant="caption"
                        weight={!selectedTripId ? 'bold' : 'normal'}
                        style={{
                          color: !selectedTripId
                            ? theme.colors.accentOn
                            : theme.colors.textSecondary,
                        }}
                      >
                        No Specific Trip
                      </Typography>
                    </TouchableOpacity>
                    {userTrips.map((t: any) => {
                      const tripId = t._id || t.id;
                      const isSelected = selectedTripId === tripId;
                      return (
                        <TouchableOpacity
                          key={tripId}
                          onPress={() => setSelectedTripId(tripId)}
                          style={[
                            styles.tripChip,
                            {
                              backgroundColor: isSelected
                                ? theme.colors.accent
                                : theme.isDark
                                  ? 'rgba(255,255,255,0.06)'
                                  : '#F1F5F9',
                              borderColor: isSelected
                                ? theme.colors.accent
                                : theme.colors.border,
                            },
                          ]}
                        >
                          <Typography
                            variant="caption"
                            weight={isSelected ? 'bold' : 'normal'}
                            style={{
                              color: isSelected
                                ? theme.colors.accentOn
                                : theme.colors.textSecondary,
                            }}
                          >
                            ✈️ {t.title || 'Trip'}
                          </Typography>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
              )}

              {/* Availability Status Banner */}
              {availability ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    padding: 12,
                    borderRadius: 12,
                    borderWidth: 1,
                    marginBottom: 12,
                    backgroundColor: isDatesUnavailable
                      ? theme.colors.dangerBg
                      : theme.colors.successBg,
                    borderColor: isDatesUnavailable
                      ? theme.colors.dangerLight
                      : theme.colors.successBorder,
                  }}
                >
                  <AppIcon
                    name={isDatesUnavailable ? 'alert-circle' : 'check-circle'}
                    size={16}
                    color={
                      isDatesUnavailable
                        ? theme.colors.danger
                        : theme.colors.success
                    }
                  />
                  <Typography
                    variant="caption"
                    weight="semibold"
                    style={{
                      marginLeft: 8,
                      flex: 1,
                      color: isDatesUnavailable
                        ? theme.colors.danger
                        : theme.colors.success,
                    }}
                  >
                    {isDatesUnavailable
                      ? 'Selected dates are unavailable for this option. Pick different dates.'
                      : `Available (${availability.availableUnits} spot${availability.availableUnits === 1 ? '' : 's'} left)`}
                  </Typography>
                </View>
              ) : null}

              {/* Category Universal Primitives + FeeRuleEngine Breakdown */}
              <View style={styles.section}>
                <SectionRenderer
                  schedulingMode={effectiveSchedulingMode}
                  fulfillmentMode={blueprint?.fulfillmentMode}
                  blueprint={blueprint}
                  timeSlots={timeSlots}
                  timeSlotsLoading={timeSlotsLoading}
                  selectedSlotId={selectedSlot?.id}
                  onSelectSlot={slot => setSelectedSlot(slot)}
                  pickupAddress={pickupAddress}
                  dropAddress={dropAddress}
                  onChangePickupAddress={setPickupAddress}
                  onChangeDropAddress={setDropAddress}
                  travelerAttributes={travelerAttributes}
                  onChangeTravelerAttributes={setTravelerAttributes}
                  travelerFormErrors={travelerFormErrors}
                  priceBreakdown={priceBreakdown}
                  priceIsEstimate
                />
              </View>
            </>
          )}
        </ScrollView>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  container: {
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderWidth: 1,
    maxHeight: '90%',
    paddingBottom: 24,
  },
  dragHandleWrapper: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 4,
  },
  dragHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  modalPricePill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 2,
    marginRight: 8,
  },
  modalPricePillText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '800',
  },
  modalSpecsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginHorizontal: 18,
    marginTop: 2,
    marginBottom: 8,
  },
  modalSpecCol: {
    flex: 1,
    alignItems: 'center',
  },
  modalSpecLabel: {
    fontSize: 9,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    fontWeight: '600',
    marginBottom: 2,
  },
  modalSpecValue: {
    fontSize: 12,
    fontWeight: '700',
  },
  modalSpecDivider: {
    width: 1,
    height: 20,
    backgroundColor: 'rgba(150,150,150,0.2)',
  },
  closeBtn: {
    padding: 6,
  },
  body: {
    padding: 18,
  },
  section: {
    marginBottom: 16,
  },
  serviceList: {
    gap: 8,
  },
  serviceOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(150,150,150,0.2)',
    padding: 6,
  },
  stepperBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValueContainer: {
    flex: 1,
    alignItems: 'center',
  },
  input: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  textArea: {
    height: 80,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    textAlignVertical: 'top',
  },
  disclaimerCard: {
    borderRadius: 14,
    marginBottom: 20,
  },
  priceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 8,
  },
  calendarIconBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tripChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  holdBanner: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 10,
  },
  holdBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  paymentModeRow: {
    flexDirection: 'row',
    gap: 10,
  },
  paymentModeCard: {
    flex: 1,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 3,
  },
});
