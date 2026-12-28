import React from 'react';
import {
  act,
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
let mockMemberRows = [
  { userId: 'alice', displayName: 'Alice', isActive: true },
];
let mockParsedItems: Array<{
  name: string;
  lineTotalMinor: number;
  quantity: number;
}> = [];
let mockParsedTotal = 5000;
let mockParsedTax = 100;
let mockTactileProps:
  | {
      onSplitAllEvenly: () => void;
      onToggleItemMember: (itemId: string, memberId: string) => void;
    }
  | undefined;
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
    getTripMembers: jest.fn(async () => mockMemberRows),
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
      totalMinor: mockParsedTotal,
      taxMinor: mockParsedTax,
      currency: 'INR',
      items: mockParsedItems,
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
  TactileReceiptCard: (props: typeof mockTactileProps) => {
    mockTactileProps = props;
    return null;
  },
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

it('saves the exact displayed item shares rather than silently defaulting to equal split', async () => {
  mockSave.mockClear();
  mockAlert.mockClear();
  mockTrip.rawJson = JSON.stringify({
    stops: [
      {
        _id: stopId,
        name: 'Synthetic Goa',
        currency: 'INR',
        currentExchangeRate: 1,
      },
    ],
  });
  mockMemberRows = [
    { userId: 'alice', displayName: 'Alice', isActive: true },
    { userId: 'bob', displayName: 'Bob', isActive: true },
  ];
  mockParsedItems = [
    { name: 'Meal', lineTotalMinor: 10001, quantity: 2 },
    { name: 'Drink', lineTotalMinor: 4999, quantity: 1 },
  ];
  mockParsedTotal = 16500;
  mockParsedTax = 1500;
  render(<ReceiptConfirmScreen />);
  await screen.findByText('By Item');
  await waitFor(() =>
    expect(screen.getAllByPlaceholderText('0.00')[0].props.value).toBe(
      '165.00',
    ),
  );
  act(() => {
    mockTactileProps!.onSplitAllEvenly();
  });
  act(() => {
    mockTactileProps!.onToggleItemMember('item_1', 'alice');
  });
  fireEvent.press(screen.getByText('Add INR 165.00 & Split with Trip'));
  expect(mockSave).not.toHaveBeenCalled();
  expect(mockAlert).toHaveBeenCalled();
  mockAlert.mockClear();
  fireEvent.press(
    screen.getByRole('checkbox', { name: /Confirm reviewed line totals/ }),
  );
  fireEvent.press(screen.getByText('Add INR 165.00 & Split with Trip'));
  await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
  const body = (mockSave.mock.calls as any)[0][0];
  expect(body.split).toEqual({
    method: 'exact',
    members: expect.arrayContaining([
      { userId: 'alice', amountLocal: 55.01 },
      { userId: 'bob', amountLocal: 109.99 },
    ]),
  });
  expect(mockAlert).not.toHaveBeenCalled();
});

it('requires review of explicitly entered tip and saves only exact expense total and split', async () => {
  mockSave.mockClear();
  mockAlert.mockClear();
  mockTrip.rawJson = JSON.stringify({
    stops: [
      {
        _id: stopId,
        name: 'Synthetic Goa',
        currency: 'INR',
        currentExchangeRate: 1,
      },
    ],
  });
  mockMemberRows = [
    { userId: 'alice', displayName: 'Alice', isActive: true },
    { userId: 'bob', displayName: 'Bob', isActive: true },
  ];
  mockParsedItems = [
    { name: 'Meal', lineTotalMinor: 10001, quantity: 2 },
    { name: 'Drink', lineTotalMinor: 4999, quantity: 1 },
  ];
  mockParsedTotal = 16500;
  mockParsedTax = 1500;
  render(<ReceiptConfirmScreen />);
  await screen.findByText('By Item');
  const tip = screen.getByLabelText('Optional tip included in total');
  expect(tip.props.value).toBe('');
  await waitFor(() =>
    expect(screen.getAllByPlaceholderText('0.00')[0].props.value).toBe(
      '165.00',
    ),
  );
  fireEvent.changeText(screen.getAllByPlaceholderText('0.00')[0], '170.01');
  fireEvent.changeText(tip, '5.01');
  act(() => mockTactileProps!.onSplitAllEvenly());
  act(() => mockTactileProps!.onToggleItemMember('item_1', 'alice'));
  fireEvent.press(
    screen.getByRole('checkbox', { name: /Confirm reviewed line totals/ }),
  );
  fireEvent.changeText(
    screen.getByLabelText('Optional tip included in total'),
    '5.00',
  );
  fireEvent.press(screen.getByText('Add INR 170.01 & Split with Trip'));
  expect(mockSave).not.toHaveBeenCalled();
  fireEvent.changeText(
    screen.getByLabelText('Optional tip included in total'),
    '5.01',
  );
  // Changing to a previously reviewed string does not silently submit: the
  // caller must still press Save and the exact current allocation is verified.
  if (!screen.getByRole('checkbox').props.accessibilityState.checked)
    fireEvent.press(
      screen.getByRole('checkbox', { name: /Confirm reviewed line totals/ }),
    );
  fireEvent.press(screen.getByText('Add INR 170.01 & Split with Trip'));
  await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
  const body = (mockSave.mock.calls as any)[0][0];
  expect(body.amountLocal).toBe(170.01);
  expect(body.split).toEqual({
    method: 'exact',
    members: expect.arrayContaining([
      { userId: 'alice', amountLocal: 56.68 },
      { userId: 'bob', amountLocal: 113.33 },
    ]),
  });
  expect(body).not.toHaveProperty('tipAmount');
  expect(body).not.toHaveProperty('taxAmount');
});
