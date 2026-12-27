import React from 'react';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import ReceiptConfirmScreen from '../app/(app)/receipts/confirm';

const tripId = '65f000000000000000000778';
const stopId = '65f000000000000000000777';
const mockSave = jest.fn(async () => ({}));
const mockAlert = jest.fn();
const mockReplace = jest.fn();
const mockTrip = {
  id: tripId,
  title: 'Synthetic Bali',
  baseCurrency: 'INR',
  status: 'active',
  rawJson: JSON.stringify({
    stops: [
      {
        _id: stopId,
        name: 'Bali',
        currency: 'IDR',
        currentExchangeRate: 0.005,
      },
    ],
  }),
};
jest.mock('expo-router', () => ({
  router: {
    replace: (...args: any[]) => (mockReplace as any)(...args),
    back: jest.fn(),
  },
  useLocalSearchParams: () => ({
    imageUri: 'synthetic-receipt',
    tripId,
    stopId,
  }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({
    colors: {},
    spacing: { '3': 12, '4': 16 },
    isDark: false,
  }),
}));
jest.mock('../stores/auth.store', () => ({
  useAuthStore: () => ({ user: { _id: 'alice', displayName: 'Alice' } }),
}));
jest.mock('../utils/dialog', () => ({
  appAlert: (...args: any[]) => (mockAlert as any)(...args),
  showConfirmDialog: jest.fn(),
}));
jest.mock('../utils/haptics', () => ({
  haptics: {
    light: jest.fn(),
    medium: jest.fn(),
    success: jest.fn(),
    error: jest.fn(),
  },
}));
jest.mock('../db', () => ({
  getLocalDatabase: () => ({
    getTrips: jest.fn(async () => [mockTrip]),
    getTripMembers: jest.fn(async () => [
      { userId: 'alice', displayName: 'Alice', isActive: true },
    ]),
  }),
}));
jest.mock('../repositories/expense.repository', () => ({
  expenseRepository: {
    createExpenseLocally: (...args: any[]) => (mockSave as any)(...args),
    findExpenseByReceiptHash: jest.fn(async () => null),
  },
}));
jest.mock('expo-location', () => ({}));
jest.mock('../services/ocr', () => ({
  getOcrService: () => ({
    recognizeText: jest.fn(async () => 'synthetic OCR'),
  }),
}));
jest.mock('../utils/receiptParser', () => ({
  receiptParser: {
    parse: () => ({
      merchantName: 'Synthetic merchant',
      totalMinor: 5000,
      taxMinor: 100,
      currency: 'INR',
      items: [],
      confidenceLevel: 'HIGH',
      parserVersion: '1',
    }),
  },
}));
jest.mock('../services/image/receiptImageService', () => ({
  receiptImageService: {},
}));
jest.mock('../components/common/GlobalLoader', () => () => null);
jest.mock('../components/common/AppIcon', () => () => null);
jest.mock('../components/ui/GlobalBackground', () => ({
  GlobalBackground: ({ children }: any) => children,
}));
jest.mock('../components/ui/GlassCard', () => ({
  GlassCard: ({ children }: any) => children,
}));
jest.mock('../components/ui/Badge', () => ({ Badge: () => null }));
jest.mock('../components/expense/TactileReceiptCard', () => ({
  TactileReceiptCard: () => null,
}));

it('does not relabel scanned INR nominal amount to IDR; manual actual receipt uses the selected stop review', async () => {
  render(<ReceiptConfirmScreen />);
  await screen.findByText(/Scanner supports INR receipts/);
  await waitFor(() =>
    expect(screen.getAllByPlaceholderText('0.00')[0].props.value).toBe(''),
  );
  fireEvent.changeText(screen.getAllByPlaceholderText('0.00')[0], '20000');
  fireEvent.press(screen.getByText('Add IDR 20000 & Split with Trip'));
  await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
  const body = (mockSave.mock.calls as any)[0][0];
  expect(body).toMatchObject({
    tripId,
    stopId,
    currency: 'IDR',
    amountLocal: 20000,
    expectedStopRate: {
      localCurrency: 'IDR',
      baseCurrency: 'INR',
      exchangeRate: 0.005,
    },
  });
  expect(body).not.toHaveProperty('baseCurrency');
  expect(body).not.toHaveProperty('exchangeRateUsed');
  expect(mockAlert).not.toHaveBeenCalled();
});
