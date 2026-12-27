import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import BookingDetailScreen from '../app/(app)/bookings/[id]';
import ReservationDetailScreen from '../app/(app)/reservations/[id]';
import { bindSyncAccount } from '../db/sessionEpoch';

const mockPush = jest.fn();
const mockConfirm = jest.fn();
const mockAlert = jest.fn();
const mockBack = jest.fn();
const mockAddStop = jest.fn();
const mockAddAccommodation = jest.fn();
const mockAddItinerary = jest.fn();
const mockQRCode = jest.fn();
const mockMutation = { mutateAsync: jest.fn(), isPending: false };
const mockBooking = {
  id: 'booking-synthetic',
  bookingReference: 'B-123',
  businessId: 'biz',
  businessName: 'Synthetic venue',
  status: 'ACCEPTED',
  businessCategory: 'stay',
  bookingDate: '2026-12-24',
  currency: 'JPY',
  priceSnapshotMinor: 20000,
};
let mockReservation: any;
let mockTrips: any;
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'synthetic' }),
  router: {
    push: (...args: any[]) => (mockPush as any)(...args),
    back: mockBack,
  },
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({
    colors: new Proxy({}, { get: () => '#223344' }),
    isDark: false,
  }),
}));
jest.mock('../hooks/useLocal', () => ({
  useTravelerBookingDetail: () => ({ data: mockBooking, isLoading: false }),
  useTravelerReservationDetail: () => ({
    data: mockReservation,
    isLoading: false,
  }),
  useVendorBookingDetail: () => ({ data: null, isLoading: false }),
  useCancelBookingRequest: () => mockMutation,
  useCheckoutBooking: () => mockMutation,
  useUpdateBookingRequestStatus: () => mockMutation,
  useBusinessDetail: () => ({ data: {} }),
}));
jest.mock('../hooks', () => ({ useMyTrips: () => ({ data: mockTrips }) }));
jest.mock('../stores/region.store', () => ({
  useRegionStore: { getState: () => ({ regionCode: 'IN' }) },
}));
jest.mock('../stores/auth.store', () => ({
  useAuthStore: (selector: any) => selector({ user: { _id: 'alice' } }),
}));
jest.mock('../services/network/networkState', () => ({
  networkStateService: {
    getStatus: () => ({ isOnline: true }),
    subscribe: () => () => {},
  },
}));
jest.mock('../services/notifications/localNotificationService', () => ({
  localNotificationService: {},
}));
jest.mock('../services/local/offlineVoucherVault', () => ({
  offlineVoucherVault: { isVoucherSaved: () => false, saveVoucher: jest.fn() },
}));
jest.mock('../services/api/trips.api', () => ({
  tripsApi: {
    addStop: (...args: any[]) => mockAddStop(...args),
    addAccommodation: (...args: any[]) => mockAddAccommodation(...args),
    addItineraryDay: (...args: any[]) => mockAddItinerary(...args),
  },
}));
jest.mock('../utils/dialog', () => ({
  appAlert: (...args: any[]) => mockAlert(...args),
  showConfirmDialog: (...args: any[]) => mockConfirm(...args),
}));
jest.mock('../utils/haptics', () => ({
  haptics: { light: jest.fn(), medium: jest.fn(), success: jest.fn() },
}));
jest.mock('../utils/toast', () => ({
  showToast: { info: jest.fn(), success: jest.fn() },
}));
jest.mock('../components/common/AppIcon', () => () => null);
jest.mock('../components/common/GlobalLoader', () => () => null);
jest.mock('../components/local/VoucherQRCode', () => ({
  VoucherQRCode: (props: any) => {
    mockQRCode(props);
    return null;
  },
}));
jest.mock('../components/local/VenueLocationMapCard', () => ({
  VenueLocationMapCard: () => null,
}));
jest.mock('../components/local/BookingStatusTimeline', () => ({
  BookingStatusTimeline: () => null,
}));
jest.mock('../components/local', () => ({
  PaymentGatewaySheet: () => null,
  RejectBookingModal: () => null,
}));
jest.mock('../components/ui/GlobalBackground', () => ({
  GlobalBackground: ({ children }: any) => children,
}));
jest.mock('../components/ui/GlassCard', () => ({
  GlassCard: ({ children }: any) => children,
}));
jest.mock('../components/ui/Badge', () => ({ Badge: () => null }));
jest.mock('../components/ui/Typography', () => ({
  Typography: ({ children, ...props }: any) => {
    const { Text } = require('react-native');
    return <Text {...props}>{children}</Text>;
  },
}));
jest.mock('../components/ui/Button', () => ({ Button: () => null }));
jest.mock('../components/ui/BottomSheet', () => ({
  BottomSheet: ({ visible, children }: any) => (visible ? children : null),
}));
jest.mock('../app/(app)/bookings/components/TripSplitPickerModal', () => ({
  TripSplitPickerModal: () => null,
}));
jest.mock('../app/(app)/bookings/components', () => ({
  BookingHeroHeader: () => null,
  BookingVoucherPass: () => null,
  BookingVenueCard: () => null,
  TripSplitPickerModal: () => null,
  BookingActionDock: ({ onSplitWithGroup, onCancelRequest }: any) => {
    const { Pressable, Text, View } = require('react-native');
    return (
      <View>
        <Pressable onPress={onSplitWithGroup}>
          <Text>Split booking cost</Text>
        </Pressable>
        <Pressable onPress={onCancelRequest}>
          <Text>Cancel booking</Text>
        </Pressable>
      </View>
    );
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockTrips = {
    pages: [
      { trips: [] },
      { trips: [{ _id: 'trip-a', title: 'Synthetic trip' }] },
    ],
  };
  mockReservation = {
    id: 'reservation-synthetic',
    bookingReference: 'R-123',
    businessName: 'Synthetic venue',
    bookingType: 'stay',
    status: 'CONFIRMED',
    serviceName: 'Room',
    bookingDate: '2026-12-24',
    priceSnapshotMinor: 1234,
    currency: 'KWD',
  };
});

it('booking split uses actual paginated trip selection and passes authoritative JPY source, never nominal amount', () => {
  render(<BookingDetailScreen />);
  fireEvent.press(screen.getByText('Split booking cost'));
  expect(mockPush).toHaveBeenCalledWith(
    expect.objectContaining({
      pathname: '/(app)/trips/trip-a/add-expense',
      params: expect.objectContaining({
        bookingDraft: 'true',
        bookingCurrency: 'JPY',
        bookingAmountMinor: '20000',
      }),
    }),
  );
  expect(mockPush.mock.calls[0][0].params).not.toHaveProperty('presetAmount');
});

it('reservation displays KWD snapshot exactly and opens only manual planner review, never partial writes', () => {
  render(<ReservationDetailScreen />);
  expect(screen.getByText('KWD 1.234')).toBeTruthy();
  fireEvent.press(screen.getByText('Open Planner'));
  expect(mockConfirm).toHaveBeenCalledWith(
    expect.objectContaining({
      title: 'Review reservation in trip planner',
      message: expect.stringContaining(
        'No stop, accommodation or expense has been added.',
      ),
    }),
  );
  expect(mockPush).not.toHaveBeenCalled();
  act(() => mockConfirm.mock.calls[0][0].onConfirm());
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/(app)/trips/trip-a',
    params: { tab: 'Planner' },
  });
  expect(mockAddStop).not.toHaveBeenCalled();
  expect(mockAddAccommodation).not.toHaveBeenCalled();
  expect(mockAddItinerary).not.toHaveBeenCalled();
});

it('reservation split unknown price/currency never passes guessed INR or nominal preset', () => {
  mockReservation.currency = undefined;
  render(<ReservationDetailScreen />);
  expect(screen.getByText('Amount unavailable')).toBeTruthy();
  fireEvent.press(screen.getByText('Split Cost'));
  const params = mockPush.mock.calls[0][0].params;
  expect(params.bookingDraft).toBe('true');
  expect(params).not.toHaveProperty('bookingCurrency');
  expect(params).not.toHaveProperty('bookingAmountMinor');
  expect(params).not.toHaveProperty('presetAmount');
});

it('actual confirmed reservation reference is informational, never rendered as a QR or unprovisioned access credential', () => {
  mockReservation.fulfillmentPayload = {
    mode: 'VAULT_UNLOCK',
    vaultPin: 'DUMMY-SECRET-PIN',
    wifiPassword: 'DUMMY-WIFI-PASSWORD',
    qrReference: 'DUMMY-QR',
  };
  render(<ReservationDetailScreen />);
  expect(screen.getByText('Check-in credential unavailable')).toBeTruthy();
  expect(
    screen.getByText('Booking reference: R-123. Not an access code.'),
  ).toBeTruthy();
  expect(screen.queryByText('DUMMY-SECRET-PIN')).toBeNull();
  expect(screen.queryByText('DUMMY-WIFI-PASSWORD')).toBeNull();
  expect(screen.queryByText('DUMMY-QR')).toBeNull();
  expect(mockQRCode).not.toHaveBeenCalled();
});

it('booking cancellation dialog makes no refund promise, cancels only current scope, shows unknown result without navigating', async () => {
  bindSyncAccount('fixture-a', true);
  try {
    mockMutation.mutateAsync.mockResolvedValue({ refundStatus: 'unknown' });
    render(<BookingDetailScreen />);
    fireEvent.press(screen.getByText('Cancel booking'));
    expect(mockConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining('no amount or refund is promised'),
      }),
    );
    await act(async () => {
      await mockConfirm.mock.calls[0][0].onConfirm();
    });
    expect(mockMutation.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        bookingId: mockBooking.id,
        owner: 'fixture-a',
        region: 'IN',
      }),
    );
    expect(mockAlert).toHaveBeenCalledWith(
      'Booking cancelled',
      expect.stringContaining('Refund status is unavailable'),
    );
    expect(mockBack).not.toHaveBeenCalled();
    fireEvent.press(screen.getByText('Cancel booking'));
    bindSyncAccount('fixture-b', true);
    await act(async () => {
      await mockConfirm.mock.calls[1][0].onConfirm();
    });
    expect(mockMutation.mutateAsync).toHaveBeenCalledTimes(1);
    expect(mockBack).not.toHaveBeenCalled();
  } finally {
    bindSyncAccount(null);
  }
});
