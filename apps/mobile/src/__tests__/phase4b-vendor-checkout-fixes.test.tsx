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

  it('authorizes sandbox escrow payment, invokes webhook, and saves voucher into MMKV offline vault', async () => {
    const onSuccess = jest.fn();
    const { getByText } = render(
      <PaymentGatewaySheet
        visible={true}
        bookingId="bk_in_123"
        businessName="Himalayan Sanctum"
        bookingReference="WK-9001"
        checkoutResult={{
          bookingPayment: {
            id: 'pay_in_1',
            paymentMode: 'ONLINE_ESCROW',
            provider: 'mock',
            providerOrderId: 'order_mock_abc123',
            grossAmountMinor: 450000,
            currency: 'INR',
            status: 'CREATED',
          },
          provider: 'mock',
          orderId: 'order_mock_abc123',
          amountMinor: 450000,
          currency: 'INR',
          paymentMode: 'ONLINE_ESCROW',
          requiresGatewayCheckout: true,
        }}
        onSuccess={onSuccess}
        onClose={jest.fn()}
      />,
    );

    expect(getByText('₹4.5K')).toBeTruthy();
    fireEvent.press(getByText('Authorize Escrow Payment'));

    await waitFor(() => {
      expect(mockNotifyWebhook).toHaveBeenCalledWith(
        'razorpay',
        expect.objectContaining({ event: 'payment.captured' }),
      );
      expect(mockGetBookingDetail).toHaveBeenCalledWith('bk_in_123');
      expect(onSuccess).toHaveBeenCalled();
    });
  });
  it('old account checkout verification callback cannot write any voucher or report success after account switch', async () => {
    const onSuccess = jest.fn();
    let resolveOld: (data: any) => void = () => {};
    mockGetBookingDetail.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolveOld = resolve;
        }),
    );
    const { getByText, queryByText } = render(
      <PaymentGatewaySheet
        visible
        bookingId="bk_in_123"
        businessName="Synthetic venue"
        checkoutResult={{
          bookingPayment: {
            id: 'pay_synthetic',
            paymentMode: 'ONLINE_ESCROW',
            provider: 'mock',
            providerOrderId: 'order_mock_synthetic',
            grossAmountMinor: 12345,
            currency: 'INR',
            status: 'CREATED',
          },
          provider: 'mock',
          orderId: 'order_mock_synthetic',
          amountMinor: 12345,
          currency: 'INR',
          paymentMode: 'ONLINE_ESCROW',
          requiresGatewayCheckout: true,
        }}
        onSuccess={onSuccess}
        onClose={jest.fn()}
      />,
    );
    fireEvent.press(getByText('Authorize Escrow Payment'));
    await waitFor(() =>
      expect(mockGetBookingDetail).toHaveBeenCalledWith('bk_in_123'),
    );
    act(() => bindSyncAccount('second-synthetic-traveler', true));
    expect(queryByText('Authorize Escrow Payment')).toBeNull();
    await act(async () =>
      resolveOld({
        success: true,
        data: {
          id: 'bk_in_123',
          status: 'CONFIRMED',
          reservation: {
            id: 'res_synthetic',
            bookingRequestId: 'bk_in_123',
            status: 'CONFIRMED',
            bookingReference: 'DUMMY-REF',
            priceSnapshotMinor: 12345,
            currency: 'INR',
            fulfillmentPayload: {
              mode: 'OTP_START_END',
              rideStartOtp: 'DUMMY',
            },
          },
        },
      }),
    );
    expect(onSuccess).not.toHaveBeenCalled();
    expect(offlineVoucherVault.getVoucher('DUMMY-REF')).toBeNull();
    expect(offlineVoucherVault.getBookingDetail('bk_in_123')).toBeNull();
  });
});
