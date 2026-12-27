import React from 'react';
import { act, render, fireEvent, waitFor } from '@testing-library/react-native';

const mockMmkvMap = new Map<string, string>();
jest.mock('../core/storage/MMKVStorage', () => ({
  MMKVStorage: {
    getString: jest.fn((k: string) => mockMmkvMap.get(k) ?? null),
    setItem: jest.fn((k: string, v: string) => mockMmkvMap.set(k, v)),
    getObject: jest.fn((k: string) => {
      const raw = mockMmkvMap.get(k);
      return raw ? JSON.parse(raw) : null;
    }),
    setObject: jest.fn((k: string, v: unknown) =>
      mockMmkvMap.set(k, JSON.stringify(v)),
    ),
    deleteItem: jest.fn((k: string) => mockMmkvMap.delete(k)),
  },
}));

const mockStatus = jest.fn();
jest.mock('../hooks/useLocal', () => ({
  useTravelerBookingPaymentStatus: (...args: any[]) => mockStatus(...args),
}));

jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({
    invalidateQueries: jest.fn(),
  }),
}));

jest.mock('react-native-webview', () => {
  const ReactMock = require('react');
  const { View } = require('react-native');
  return {
    WebView: (props: any) => ReactMock.createElement(View, props),
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({
    isDark: false,
    colors: {
      primary: '#2563EB',
      surface: '#FFFFFF',
      background: '#FFFFFF',
      card: '#FFFFFF',
      border: '#E2E8F0',
      borderLight: '#E2E8F0',
      textPrimary: '#0F172A',
      textSecondary: '#475569',
      textTertiary: '#94A3B8',
      success: '#059669',
      warning: '#D97706',
      danger: '#DC2626',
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
    Card: ({ children }: any) => ReactMock.createElement(View, null, children),
  };
});

jest.mock('../utils/haptics', () => ({
  haptics: {
    light: jest.fn(),
    medium: jest.fn(),
    success: jest.fn(),
    selection: jest.fn(),
  },
}));

jest.mock('../utils/toast', () => ({
  showToast: {
    success: jest.fn(),
    info: jest.fn(),
    error: jest.fn(),
  },
}));

jest.mock('../utils/dialog', () => ({
  appAlert: jest.fn(),
}));

const mockNotifyWebhook = jest.fn().mockResolvedValue({ success: true });
const mockGetBookingDetail = jest.fn().mockResolvedValue({
  success: true,
  data: {
    id: 'bk_in_123',
    status: 'confirmed',
    reservation: {
      id: 'res_in_123',
      bookingRequestId: 'bk_in_123',
      bookingReference: 'WK-9001',
      businessId: 'biz_1',
      status: 'confirmed',
      bookingDate: '2026-12-20',
      priceSnapshotMinor: 450000,
      currency: 'INR',
      createdAt: '2026-12-03T00:00:00Z',
    },
  },
});

jest.mock('../services/api/local/discover.api', () => ({
  localDiscoverApi: {
    notifySandboxPaymentWebhook: (...args: any[]) => mockNotifyWebhook(...args),
    getTravelerBookingDetail: (...args: any[]) => mockGetBookingDetail(...args),
  },
}));

import { apiClient } from '../services/api/client';
import { bindSyncAccount } from '../db/sessionEpoch';
import { offlineVoucherVault } from '../services/local/offlineVoucherVault';
import { getRegionMeta, useRegionStore } from '../stores/region.store';
import { formatAmount, minorStringToMajor } from '../utils/formatters';
import { PaymentGatewaySheet } from '../components/local/PaymentGatewaySheet';

describe('Phase 4B Mobile Checkout, Region & Vendor UI Fixes', () => {
  beforeEach(() => {
    mockMmkvMap.clear();
    jest.clearAllMocks();
    bindSyncAccount('synthetic-traveler', true);
    mockStatus
      .mockReset()
      .mockReturnValue({
        data: undefined,
        isFetching: false,
        refetch: jest.fn(),
      });
  });
  afterEach(() => bindSyncAccount(null));

  it('persists marketplace region in MMKV and updates apiClient header regionCode', () => {
    useRegionStore.getState().setRegionCode('EU');
    expect(useRegionStore.getState().regionCode).toBe('EU');
    expect(apiClient.getRegionCode()).toBe('EU');
    expect(getRegionMeta('EU').currency).toBe('EUR');
    expect(mockMmkvMap.get('wakeru_active_region_code_v1')).toBe('EU');

    useRegionStore.getState().setRegionCode('US');
    expect(apiClient.getRegionCode()).toBe('US');
    expect(getRegionMeta('US').symbol).toBe('$');
  });

  it('formats international currencies and converts minor-unit BigInt strings accurately', () => {
    expect(formatAmount(4500, 'INR')).toBe('₹4.5K');
    expect(formatAmount(250, 'USD')).toBe('$250');
    expect(formatAmount(1200, 'EUR')).toBe('€1.2K');
    expect(formatAmount(95, 'SGD')).toBe('S$95');

    // Verifies minor paise/cents are converted to major units cleanly (100x fix)
    expect(minorStringToMajor('840000')).toBe(8400);
    expect(formatAmount(minorStringToMajor('840000'), 'INR')).toBe('₹8.4K');
  });

  it('synthetic or missing provider proof never opens or authorizes a gateway; verified pending intent shows exact denomination only', async () => {
    const onSuccess = jest.fn();
    const booking = {
      id: 'bk_in_123',
      currency: 'KWD',
      priceSnapshotMinor: 12345,
      priceBreakdown: { currency: 'KWD', travelerPaysMinor: 12345 },
    };
    const base = {
      bookingPayment: {
        id: 'pay_in_1',
        bookingRequestId: booking.id,
        travelerUserId: 'synthetic-traveler',
        paymentMode: 'ONLINE_ESCROW',
        provider: 'razorpay',
        providerOrderId: 'order_fixture123',
        grossAmountMinor: 12345,
        currency: 'KWD',
        status: 'CREATED',
      },
      provider: 'razorpay',
      orderId: 'order_fixture123',
      amountMinor: 12345,
      currency: 'KWD',
      paymentMode: 'ONLINE_ESCROW',
      requiresGatewayCheckout: true,
    } as any;
    const mockResult = {
      ...base,
      provider: 'mock',
      orderId: 'order_mock_abc',
      bookingPayment: {
        ...base.bookingPayment,
        provider: 'mock',
        providerOrderId: 'order_mock_abc',
      },
    };
    const { getByText, queryByText, unmount } = render(
      <PaymentGatewaySheet
        visible
        bookingId={booking.id}
        reviewedBooking={booking}
        businessName="Synthetic venue"
        checkoutResult={mockResult}
        onClose={jest.fn()}
        onSuccess={onSuccess}
      />,
    );
    expect(getByText('Amount unavailable')).toBeTruthy();
    expect(queryByText('Authorize Escrow Payment')).toBeNull();
    expect(queryByText('Verify Payment Settlement')).toBeNull();
    expect(mockNotifyWebhook).not.toHaveBeenCalled();
    expect(mockGetBookingDetail).not.toHaveBeenCalled();
    unmount();
    const pending = render(
      <PaymentGatewaySheet
        visible
        bookingId={booking.id}
        reviewedBooking={booking}
        businessName="Synthetic venue"
        checkoutResult={base}
        onClose={jest.fn()}
        onSuccess={onSuccess}
      />,
    );
    expect(pending.getByText('KWD 12.345')).toBeTruthy();
    expect(
      pending.getByText('Online payment verification unavailable'),
    ).toBeTruthy();
    expect(
      pending.getByText(/existing payment order requires review/),
    ).toBeTruthy();
    expect(pending.queryByText('Authorize Escrow Payment')).toBeNull();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(mockNotifyWebhook).not.toHaveBeenCalled();
    expect(mockGetBookingDetail).not.toHaveBeenCalled();
  });

  it('old account read-only checkout review disappears on switch, with no capture or vault callback', () => {
    const onSuccess = jest.fn();
    const booking = {
      id: 'bk_in_123',
      currency: 'INR',
      priceSnapshotMinor: 12345,
    };
    const { getByText, queryByText } = render(
      <PaymentGatewaySheet
        visible
        bookingId={booking.id}
        reviewedBooking={booking}
        businessName="Synthetic venue"
        checkoutResult={null}
        onSuccess={onSuccess}
        onClose={jest.fn()}
      />,
    );
    expect(getByText('INR 123.45')).toBeTruthy();
    act(() => bindSyncAccount('second-synthetic-traveler', true));
    expect(queryByText('Payment review')).toBeNull();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(mockNotifyWebhook).not.toHaveBeenCalled();
    expect(mockGetBookingDetail).not.toHaveBeenCalled();
    expect(offlineVoucherVault.getBookingDetail(booking.id)).toBeNull();
  });
  it('owned status panel shows pending/review only and never claims captured or launches a gateway', () => {
    const booking = {
      id: 'bk-status',
      currency: 'JPY',
      priceSnapshotMinor: 12345,
      paymentMode: 'ONLINE_ESCROW',
    };
    mockStatus.mockReturnValue({
      data: {
        quote: {
          bookingId: booking.id,
          currency: 'JPY',
          minor: 12345,
          major: 12345,
          exponent: 0,
        },
        captureStatus: 'review_required',
        paymentMode: 'ONLINE_ESCROW',
        captureVerified: false,
        launchAllowed: false,
        fundsCaptured: null,
      },
      isFetching: false,
      refetch: jest.fn(),
    });
    const onSuccess = jest.fn();
    const { getByText, queryByText } = render(
      <PaymentGatewaySheet
        visible
        bookingId={booking.id}
        reviewedBooking={booking}
        checkoutResult={null}
        businessName="Synthetic venue"
        onSuccess={onSuccess}
        onClose={jest.fn()}
      />,
    );
    expect(getByText('JPY 12,345')).toBeTruthy();
    expect(getByText('Payment review required')).toBeTruthy();
    expect(getByText(/No verified provider capture/)).toBeTruthy();
    expect(queryByText('Authorize Escrow Payment')).toBeNull();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(mockNotifyWebhook).not.toHaveBeenCalled();
  });
});
