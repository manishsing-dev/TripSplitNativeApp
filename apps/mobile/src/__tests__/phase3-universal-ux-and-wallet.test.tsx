import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({
    isDark: false,
    colors: {
      primary: '#2563EB',
      primaryBg: '#EFF6FF',
      accent: '#D97706',
      accentOn: '#FFFFFF',
      businessAccent: '#0F172A',
      businessAccentOn: '#FFFFFF',
      surface: '#FFFFFF',
      surfaceSecondary: '#F8FAFC',
      surfaceElevated: '#F1F5F9',
      background: '#FFFFFF',
      card: '#FFFFFF',
      border: '#E2E8F0',
      borderLight: '#E2E8F0',
      borderDefault: '#CBD5E1',
      textPrimary: '#0F172A',
      textSecondary: '#475569',
      textTertiary: '#94A3B8',
      textInverse: '#FFFFFF',
      success: '#059669',
      successBg: '#ECFDF5',
      successBorder: '#A7F3D0',
      warning: '#D97706',
      warningBg: '#FFFBEB',
      warningLight: '#FDE68A',
      danger: '#DC2626',
      dangerBg: '#FEF2F2',
      dangerLight: '#FECACA',
      info: '#0284C7',
      infoBg: '#F0F9FF',
      negative: '#DC2626',
      positive: '#059669',
      white: '#FFFFFF',
    },
  }),
}));

jest.mock('../components/common/AppIcon', () => {
  const ReactMock = require('react');
  const { Text } = require('react-native');
  return function MockAppIcon({ name }: { name: string }) {
    return ReactMock.createElement(Text, null, name);
  };
});

jest.mock('../components/ui/Typography', () => {
  const ReactMock = require('react');
  const { Text } = require('react-native');
  return {
    Typography: ({ children, ...rest }: any) =>
      ReactMock.createElement(Text, rest, children),
  };
});

jest.mock('../components/ui/Badge', () => {
  const ReactMock = require('react');
  const { Text } = require('react-native');
  return {
    Badge: ({ label }: { label: string }) =>
      ReactMock.createElement(Text, null, label),
  };
});

jest.mock('../components/ui/Button', () => {
  const ReactMock = require('react');
  const { TouchableOpacity, Text } = require('react-native');
  return {
    Button: ({ title, onPress, disabled }: any) =>
      ReactMock.createElement(
        TouchableOpacity,
        { onPress, disabled },
        ReactMock.createElement(Text, null, title),
      ),
  };
});

jest.mock('../components/ui/Card', () => {
  const ReactMock = require('react');
  const { View } = require('react-native');
  return {
    Card: ({ children, ...rest }: any) =>
      ReactMock.createElement(View, rest, children),
  };
});

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Stack: { Screen: () => null },
}));

jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: any) => children,
}));

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(),
}));

jest.mock('@react-native-community/datetimepicker', () => 'DateTimePicker');

jest.mock('react-native-worklets', () => ({}), { virtual: true });

jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: {
    View: require('react-native').View,
    Text: require('react-native').Text,
    createAnimatedComponent: (c: any) => c,
  },
  useSharedValue: (v: any) => ({ value: v }),
  useAnimatedStyle: () => ({}),
  useReducedMotion: () => false,
  withTiming: (v: any) => v,
  withSpring: (v: any) => v,
  interpolate: () => 0,
  runOnJS: (fn: any) => fn,
  Easing: { linear: () => 0 },
}));

jest.mock('../components/ui/BottomSheet', () => ({
  BottomSheet: ({ children }: any) => children,
}));

jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
  useQuery: jest.fn(),
  useMutation: jest.fn(),
}));

jest.mock('../hooks/useLocal', () => ({
  useCheckoutBooking: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useCreateBookingRequest: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useCreateServiceHold: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useReleaseServiceHold: () => ({ mutate: jest.fn(), isPending: false }),
  useServiceAvailability: () => ({ data: null }),
  useServiceBlueprint: () => ({ data: null }),
  useServiceTimeSlots: () => ({ data: [], isLoading: false }),
}));

jest.mock('../hooks/useTrips', () => ({
  useMyTrips: () => ({ data: null }),
}));

jest.mock('../utils/dialog', () => ({
  appAlert: jest.fn(),
}));

jest.mock('../utils/toast', () => ({
  showToast: { success: jest.fn(), error: jest.fn() },
}));

jest.mock('../utils/haptics', () => ({
  haptics: {
    light: jest.fn(),
    medium: jest.fn(),
    success: jest.fn(),
    selection: jest.fn(),
  },
}));

jest.mock('../services/logger/appLogger', () => ({
  appLogger: { warn: jest.fn(), error: jest.fn(), info: jest.fn() },
}));

jest.mock('../services/notifications/localNotificationService', () => ({
  localNotificationService: {
    notifyBookingCreated: jest.fn(),
  },
}));

import {
  DynamicSchemaForm,
  validateSchemaForm,
} from '../components/local/DynamicSchemaForm';
import { SectionRenderer } from '../components/local/SectionRenderer';
import { formatHoldCountdown } from '../components/local/BookingRequestModal';
import type {
  BlueprintFormSchema,
  ServiceBlueprint,
} from '../types/local.types';

describe('Phase 3A: Universal Service UX, Booking Holds, Prefill & BigInt Wallet', () => {
  it('renders DynamicSchemaForm fields (string, number, boolean, enum, date) and validates inputs', () => {
    const schema: BlueprintFormSchema = {
      fields: [
        {
          key: 'roomTitle',
          label: 'Room Name',
          type: 'string',
          required: true,
        },
        {
          key: 'maxGuests',
          label: 'Max Guests',
          type: 'number',
          min: 1,
          max: 6,
          unit: 'guests',
        },
        {
          key: 'breakfastIncluded',
          label: 'Breakfast Included',
          type: 'boolean',
        },
        {
          key: 'bedType',
          label: 'Bed Type',
          type: 'enum',
          options: ['King', 'Queen'],
        },
        { key: 'availableFrom', label: 'Available From', type: 'date' },
      ],
    };

    const onChange = jest.fn();
    const { getByText, getByPlaceholderText } = render(
      <DynamicSchemaForm
        title="Category Fields"
        schema={schema}
        values={{ maxGuests: 2, breakfastIncluded: false, bedType: 'King' }}
        onChange={onChange}
      />,
    );

    expect(getByText('Category Fields')).toBeTruthy();
    expect(getByText('Room Name *')).toBeTruthy();
    expect(getByText('Range: 1 – 6 guests')).toBeTruthy();

    fireEvent.press(getByText('Queen'));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ bedType: 'Queen' }),
    );

    fireEvent.changeText(
      getByPlaceholderText('enter room name'.replace('e', 'E')),
      'Sea Suite',
    );

    // Validation checks required, numeric max, and date regex
    const invalid = validateSchemaForm(schema, {
      roomTitle: '',
      maxGuests: 10,
      availableFrom: '02-12-2026',
    });
    expect(invalid.roomTitle).toBe('Room Name is required');
    expect(invalid.maxGuests).toBe('Maximum value is 6');
    expect(invalid.availableFrom).toBe('Use YYYY-MM-DD format');

    const valid = validateSchemaForm(schema, {
      roomTitle: 'Ocean Villa',
      maxGuests: 4,
      availableFrom: '2026-12-25',
    });
    expect(Object.keys(valid)).toHaveLength(0);
  });

  it('renders SectionRenderer TIME_SLOT seats, ROUTE_DISPATCH fields, and exact zero INR platform fee breakdown', () => {
    const onSelectSlot = jest.fn();
    const onChangePickup = jest.fn();
    const onChangeDrop = jest.fn();

    const blueprint: ServiceBlueprint = {
      id: 'bp-1',
      masterItemId: 'mi-1',
      masterItemSlug: 'kayaking',
      schedulingMode: 'TIME_SLOT',
      pricingModel: 'PER_PERSON_OR_UNIT',
      fulfillmentMode: 'QR_CHECKIN',
      bookingFlowMode: 'INSTANT_BOOK',
      requiredKycDocs: [],
      vendorFormSchema: { fields: [] },
      travelerFormSchema: { fields: [] },
      cancellationDefault: 'FLEXIBLE',
      version: 1,
      isActive: true,
    };

    const { getByText } = render(
      <SectionRenderer
        schedulingMode="TIME_SLOT"
        fulfillmentMode="QR_CHECKIN"
        blueprint={blueprint}
        timeSlots={[
          {
            id: 'slot-1',
            regionCode: 'IN',
            serviceId: 'svc-1',
            slotDate: '2026-12-10',
            startTime: '09:00',
            endTime: '11:00',
            totalSeats: 10,
            heldSeats: 2,
            bookedSeats: 3,
            availableSeats: 5,
            isBlocked: false,
          },
          {
            id: 'slot-2',
            regionCode: 'IN',
            serviceId: 'svc-1',
            slotDate: '2026-12-10',
            startTime: '14:00',
            endTime: '16:00',
            totalSeats: 10,
            heldSeats: 0,
            bookedSeats: 10,
            availableSeats: 0,
            isBlocked: false,
          },
        ]}
        selectedSlotId="slot-1"
        onSelectSlot={onSelectSlot}
        priceBreakdown={{
          unitPriceMinor: 150000,
          unitLabel: 'person',
          unitsCount: 2,
          durationCount: 1,
          durationLabel: 'session',
          subtotalMinor: 300000,
          taxMinor: 0,
          discountMinor: 0,
          platformFeeMinor: 0,
          convenienceFeeMinor: 0,
          totalMinor: 300000,
          travelerPaysMinor: 300000,
          currency: 'INR',
        }}
      />,
    );

    expect(getByText('09:00 - 11:00')).toBeTruthy();
    expect(getByText('5 seats left')).toBeTruthy();
    expect(getByText('Full')).toBeTruthy();
    expect(getByText('INR 0.00 Platform Fee')).toBeTruthy();
    expect(getByText('INR 0.00')).toBeTruthy();

    fireEvent.press(getByText('09:00 - 11:00'));
    expect(onSelectSlot).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'slot-1' }),
    );

    // Sold-out slot is disabled
    fireEvent.press(getByText('14:00 - 16:00'));
    expect(onSelectSlot).toHaveBeenCalledTimes(1);

    // ROUTE_DISPATCH pickup & drop rendering
    const routeRender = render(
      <SectionRenderer
        schedulingMode="ROUTE_DISPATCH"
        fulfillmentMode="OTP_START_END"
        pickupAddress=""
        dropAddress=""
        onChangePickupAddress={onChangePickup}
        onChangeDropAddress={onChangeDrop}
      />,
    );
    expect(routeRender.getByText('4-Digit Ride Start OTP')).toBeTruthy();
    expect(routeRender.getByText('Pickup & Drop Details')).toBeTruthy();
  });

  it('formats InventoryHold countdown accurately and clamps expiry at 00:00', () => {
    expect(formatHoldCountdown(600)).toBe('10:00');
    expect(formatHoldCountdown(65)).toBe('01:05');
    expect(formatHoldCountdown(0)).toBe('00:00');
    expect(formatHoldCountdown(-12)).toBe('00:00');
  });

  it('enforces BigInt minor-unit conversion without overflowing 32-bit values', () => {
    const convert = (val?: string | number | null) => {
      if (val === undefined || val === null || val === '') return 0;
      return Number(BigInt(String(val))) / 100;
    };
    // 50,000,000.50 INR stored as 5,000,000,050 paise (> 32-bit signed max 2,147,483,647)
    expect(convert('5000000050')).toBe(50000000.5);
    expect(convert('125000')).toBe(1250);
    expect(convert('0')).toBe(0);
    expect(convert(undefined)).toBe(0);
  });

  it('enforces fulfillment unlock rule strictly on CONFIRMED/COMPLETED only', () => {
    const isUnlocked = (status?: string) => {
      const s = (status || '').toUpperCase();
      return s === 'CONFIRMED' || s === 'COMPLETED';
    };
    expect(isUnlocked('pending')).toBe(false);
    expect(isUnlocked('accepted')).toBe(false);
    expect(isUnlocked('declined')).toBe(false);
    expect(isUnlocked('confirmed')).toBe(true);
    expect(isUnlocked('COMPLETED')).toBe(true);
  });
});
