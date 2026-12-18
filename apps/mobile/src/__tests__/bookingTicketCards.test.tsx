import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

jest.mock('expo-linear-gradient', () => {
  const ReactMock = require('react');
  const { View } = require('react-native');
  return {
    LinearGradient: ({ children, style }: any) =>
      ReactMock.createElement(View, { style }, children),
  };
});

jest.mock('react-native-svg', () => {
  const ReactMock = require('react');
  const { View } = require('react-native');
  const MockSvg = ({ children, ...rest }: any) =>
    ReactMock.createElement(View, rest, children);
  return {
    __esModule: true,
    default: MockSvg,
    Svg: MockSvg,
    Rect: MockSvg,
    Path: MockSvg,
    Circle: MockSvg,
    G: MockSvg,
  };
});

jest.mock('../components/common/AppIcon', () => {
  const ReactMock = require('react');
  const { Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ name }: { name: string }) =>
      ReactMock.createElement(Text, { testID: `icon-${name}` }, name),
  };
});

jest.mock('../utils/haptics', () => ({
  haptics: {
    light: jest.fn(),
    medium: jest.fn(),
    selection: jest.fn(),
    success: jest.fn(),
    warning: jest.fn(),
  },
}));

jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({
    isDark: false,
    colors: {
      background: '#F8FAFC',
      surface: '#FFFFFF',
      surfaceElevated: '#F1F5F9',
      card: '#FFFFFF',
      border: '#E2E8F0',
      borderStrong: '#CBD5E1',
      textPrimary: '#0F172A',
      textSecondary: '#475569',
      textTertiary: '#94A3B8',
      accent: '#00B37E',
      accentOn: '#FFFFFF',
      positive: '#059669',
      negative: '#DC2626',
      warning: '#D97706',
    },
  }),
}));

import {
  FlightCard,
  HotelCard,
  TransportCard,
  getTransportMeta,
} from '../components/trips/planner/BookingCards';

describe('BookingCards ticket designs and per-type transport icons', () => {
  it('renders FlightCard as a boarding pass with codes, terminal/gate, and Show QR trigger', () => {
    const onShowQr = jest.fn();
    const { getByText, getByTestId } = render(
      <FlightCard
        flight={{
          _id: 'f1',
          type: 'departure',
          airline: 'Singapore Airlines',
          flightNo: 'SQ-923',
          from: 'Surabaya (SUB)',
          to: 'Singapore (SIN)',
          date: '2026-01-18',
          time: '20:45',
          duration: '3h 25m',
          terminal: '2E',
          gate: 'C21',
          bookingRef: 'SQ 923 00845291',
          cost: 12500,
          status: 'confirmed',
        }}
        onEdit={jest.fn()}
        onDelete={jest.fn()}
        onShowQr={onShowQr}
      />,
    );

    expect(getByText('Singapore Airlines')).toBeTruthy();
    expect(getByText('SUB')).toBeTruthy();
    expect(getByText('SIN')).toBeTruthy();
    expect(getByText('3h 25m')).toBeTruthy();
    expect(getByText('T2E · GC21')).toBeTruthy();
    expect(getByTestId('icon-plane-takeoff')).toBeTruthy();

    fireEvent.press(getByText('Show QR »'));
    expect(onShowQr).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'SQ 923 00845291',
      }),
    );
  });

  it('renders HotelCard with nights count, confirmation code, and Check-in Pass button', () => {
    const onShowQr = jest.fn();
    const { getByText, getByTestId } = render(
      <HotelCard
        hotel={{
          _id: 'h1',
          hotelName: 'The Kayon Resort',
          address: 'Ubud, Bali',
          checkIn: '2026-01-18',
          checkOut: '2026-01-21',
          confirmationNo: 'KY-8841',
          contact: '+62-361-000',
          notes: '',
          cost: 18000,
        }}
        onEdit={jest.fn()}
        onDelete={jest.fn()}
        onShowQr={onShowQr}
      />,
    );

    expect(getByText('The Kayon Resort')).toBeTruthy();
    expect(getByText('3 NIGHTS RESERVATION')).toBeTruthy();
    expect(getByText('3N')).toBeTruthy();
    expect(getByText('#KY-8841')).toBeTruthy();
    expect(getByTestId('icon-bed-double')).toBeTruthy();

    fireEvent.press(getByText('Pass'));
    expect(onShowQr).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'KY-8841',
      }),
    );
  });

  it('renders TransportCard with distinct headers and icons per travel mode', () => {
    const modes: Array<{
      type: 'train' | 'bus' | 'cab' | 'ferry' | 'car-rental' | 'other';
      expectedHeader: string;
      expectedIcon: string;
    }> = [
      {
        type: 'train',
        expectedHeader: 'TRAIN TICKET',
        expectedIcon: 'train-front',
      },
      { type: 'bus', expectedHeader: 'BUS PASS', expectedIcon: 'bus' },
      {
        type: 'cab',
        expectedHeader: 'CAB DISPATCH',
        expectedIcon: 'car-taxi-front',
      },
      { type: 'ferry', expectedHeader: 'FERRY BOARDING', expectedIcon: 'ship' },
      {
        type: 'car-rental',
        expectedHeader: 'RENTAL VOUCHER',
        expectedIcon: 'key-round',
      },
      { type: 'other', expectedHeader: 'TRAVEL PASS', expectedIcon: 'compass' },
    ];

    modes.forEach(({ type, expectedHeader, expectedIcon }) => {
      const meta = getTransportMeta(type);
      expect(meta.ticketHeader).toBe(expectedHeader);
      expect(meta.icon).toBe(expectedIcon);

      const { getByText, getAllByTestId } = render(
        <TransportCard
          transport={{
            _id: `t-${type}`,
            type,
            operator: 'Special Express',
            pnr: 'T1234567890',
            from: 'London',
            to: 'Paris',
            date: '2026-02-13',
            time: '22:30',
            notes: 'Seat 12B',
            cost: 3500,
          }}
          onEdit={jest.fn()}
          onDelete={jest.fn()}
          onShowQr={jest.fn()}
        />,
      );

      expect(getByText(expectedHeader)).toBeTruthy();
      expect(
        getAllByTestId(`icon-${expectedIcon}`).length,
      ).toBeGreaterThanOrEqual(1);
    });
  });
});
