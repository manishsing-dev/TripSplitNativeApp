import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react-native';
import TransactionsScreen, {
  SummaryStrip,
} from '../app/(app)/finance/transactions';
import FinanceTimelineScreen from '../app/(app)/finance/timeline';
import {
  financeSummaryView,
  formatFinanceAmount,
  loadedFinanceSpending,
  type FinanceTotals,
} from '../utils/financeTransactionSummary';

let mockPage: any;
let mockError = false;
const mockUseInfinite = jest.fn();
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: { View },
    Easing: {
      linear: (x: unknown) => x,
      inOut: (x: unknown) => x,
      ease: (x: unknown) => x,
    },
    FadeIn: { duration: () => ({}) },
    cancelAnimation: jest.fn(),
    useAnimatedStyle: () => ({}),
    useSharedValue: (value: unknown) => ({ value }),
    withRepeat: (value: unknown) => value,
    withTiming: (value: unknown) => value,
  };
});
jest.mock('../hooks/useFinance', () => ({
  useInfiniteTransactions: (params: any) => {
    mockUseInfinite(params);
    return {
      data: mockPage ? { pages: [mockPage] } : undefined,
      isLoading: false,
      isError: mockError,
      refetch: jest.fn(),
    };
  },
}));
jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({
    colors: {
      textPrimary: '#111',
      textSecondary: '#555',
      textTertiary: '#777',
      accent: '#369',
      border: '#ddd',
      surface: '#fff',
      primary: '#369',
      danger: '#a33',
      success: '#3a3',
    },
    isDark: false,
    spacing: {},
  }),
}));
jest.mock('../utils/haptics', () => ({ haptics: { light: jest.fn() } }));
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn() },
  useRouter: () => ({ back: jest.fn(), push: jest.fn() }),
  Stack: { Screen: () => null },
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: any) => children,
}));
jest.mock('../components/common/AppIcon', () => () => null);
jest.mock('../components/common/GlobalLoader', () => () => null);
jest.mock('../components/common/CustomDatePickerModal', () => ({
  CustomDatePickerModal: () => null,
}));
jest.mock('../components/ui/GlobalBackground', () => ({
  GlobalBackground: ({ children }: any) => children,
}));
jest.mock('../components/ui/Card', () => ({
  Card: ({ children }: any) => children,
}));
jest.mock('../components/ui/GlassCard', () => ({
  GlassCard: ({ children }: any) => children,
}));
jest.mock('../components/ui/TransactionCard', () => ({
  TransactionCard: () => null,
}));
jest.mock('../components/ui/BottomSheet', () => ({
  BottomSheet: ({ visible, children, footer }: any) =>
    visible ? (
      <>
        {children}
        {footer}
      </>
    ) : null,
}));
jest.mock('../components/ui/TripTabs', () => ({
  TripTabs: ({ tabs, onChange }: any) => {
    const { Pressable, Text } = require('react-native');
    return tabs.map((tab: any) => (
      <Pressable key={tab.id} onPress={() => onChange(tab.id)}>
        <Text>{tab.label}</Text>
      </Pressable>
    ));
  },
}));
jest.mock('../components/ui/EmptyState', () => ({
  EmptyState: ({ title }: any) => {
    const { Text } = require('react-native');
    return <Text>{title}</Text>;
  },
}));
jest.mock('../components/common/EmptyState', () => ({
  EmptyState: ({ title }: any) => {
    const { Text } = require('react-native');
    return <Text>{title}</Text>;
  },
}));

const totals = (expense: number, income = 0): FinanceTotals => ({
  totalExpense: expense,
  totalIncome: income,
  netAmount: income - expense,
  totalLent: 0,
  totalBorrowed: 0,
  totalRepaid: 0,
});
const missing = {
  totalExpense: null,
  totalIncome: null,
  netAmount: null,
  totalLent: null,
  totalBorrowed: null,
  totalRepaid: null,
};
const mixed = {
  ...missing,
  baseCurrency: 'INR',
  byCurrency: { JPY: totals(1500), KWD: totals(1.234) },
  normalization: {
    status: 'unavailable',
    baseCurrency: 'INR',
    reason: 'missing_or_stale_fx',
  },
};
const combined = {
  ...totals(133.21, 20),
  baseCurrency: 'INR',
  byCurrency: { JPY: totals(1500), KWD: totals(1.234, 0.5) },
  normalization: {
    status: 'converted',
    baseCurrency: 'INR',
    source: 'cache',
    rateDate: '2026-12-24',
    rates: { JPY: 0.56, KWD: 270, INR: 1 },
  },
};
beforeEach(() => {
  mockPage = undefined;
  mockError = false;
  mockUseInfinite.mockClear();
});

it('unavailable mixed totals never coerce null or nominal sum; validates exact currency groups', () => {
  const view = financeSummaryView(mixed);
  expect(view.groups.map(g => [g.currency, g.totalExpense])).toEqual([
    ['JPY', 1500],
    ['KWD', 1.234],
  ]);
  expect(view.note).toMatch(/Combined total unavailable/);
  const legacy = { ...mixed, ...totals(1501.234), normalization: undefined };
  expect(financeSummaryView(legacy)).toEqual(view);
  expect(
    financeSummaryView({
      ...mixed,
      byCurrency: { JPY: { ...totals(1500), totalIncome: null } },
    }).groups,
  ).toEqual([]);
});
it('known empty and homogeneous foreign are distinct from missing data and retain minor precision', () => {
  expect(financeSummaryView(undefined).groups).toEqual([]);
  expect(
    financeSummaryView({
      ...totals(0),
      baseCurrency: 'INR',
      byCurrency: {},
      normalization: { status: 'empty', baseCurrency: 'INR' },
    }).groups[0],
  ).toMatchObject({ currency: 'INR', totalExpense: 0 });
  expect(
    financeSummaryView({
      ...totals(1.234),
      baseCurrency: 'KWD',
      byCurrency: { KWD: totals(1.234) },
      normalization: { status: 'single_currency', baseCurrency: 'KWD' },
    }).groups[0],
  ).toMatchObject({ currency: 'KWD', totalExpense: 1.234 });
  expect(formatFinanceAmount(1.234, 'KWD')).toMatch(/KWD\s*1\.234/);
  expect(formatFinanceAmount(1500, 'JPY')).toMatch(/JPY\s*1,500/);
  expect(formatFinanceAmount(null, 'INR')).toBe('Unavailable');
});
it('converted summary accepts only explicit complete rate metadata, not incomplete mixed legacy scalar', () => {
  expect(financeSummaryView(combined).groups[0]).toMatchObject({
    currency: 'INR',
    totalExpense: 133.21,
  });
  expect(financeSummaryView(combined).note).toContain('2026-12-24');
  expect(
    financeSummaryView({
      ...combined,
      normalization: { ...combined.normalization, rates: { JPY: 1 } },
    }).groups,
  ).toHaveLength(2);
});
it('daily loaded rows group explicit original currency, including trip share, or mark the subtotal unavailable', () => {
  expect(
    loadedFinanceSpending([
      { type: 'expense', amount: 1500, currency: 'JPY' },
      { type: 'trip_expense', amount: 5, myShare: 1.234, currency: 'KWD' },
    ]),
  ).toMatch(/JPY\s*1,500.*KWD\s*1\.234/);
  expect(loadedFinanceSpending([{ type: 'expense', amount: 100 }])).toBeNull();
});
it('renders grouped originals rather than combined fake zero and lending never claims outstanding', () => {
  const r = render(<SummaryStrip summary={mixed} filterType="all" isDesktop />);
  expect(screen.getByText(/Combined total unavailable/)).toBeTruthy();
  expect(screen.getAllByText(/JPY\s*1,500/).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/KWD\s*1\.234/).length).toBeGreaterThan(0);
  expect(screen.queryByText(/INR\s*0/)).toBeNull();
  r.rerender(
    <SummaryStrip
      summary={{
        ...totals(0),
        totalLent: 5,
        baseCurrency: 'KWD',
        byCurrency: { KWD: { ...totals(0), totalLent: 5 } },
      }}
      filterType="lent"
      isDesktop
    />,
  );
  expect(screen.getByText('Total lent')).toBeTruthy();
  expect(screen.queryByText('Outstanding')).toBeNull();
});
it('filtered transaction UI uses full backend summary even when one visible row has smaller spend', () => {
  mockPage = {
    transactions: [
      {
        _id: 'x',
        type: 'trip_expense',
        amount: 1,
        myShare: 1,
        currency: 'KWD',
        title: 'Fixture',
        date: '2026-12-18',
      },
    ],
    summary: {
      ...totals(123.456),
      baseCurrency: 'KWD',
      byCurrency: { KWD: totals(123.456) },
      normalization: { status: 'single_currency', baseCurrency: 'KWD' },
    },
    pagination: { page: 1, hasMore: true, total: 100 },
  };
  render(<TransactionsScreen />);
  expect(screen.queryByText('Trips')).toBeNull();
  fireEvent.press(screen.getByLabelText('Filters'));
  fireEvent.press(screen.getByLabelText('Trips'));
  expect(mockUseInfinite).toHaveBeenLastCalledWith(
    expect.objectContaining({ type: 'trip_expense' }),
  );
  expect(screen.getAllByText(/KWD\s*123\.456/).length).toBeGreaterThan(0);
  expect(screen.getByText(/Loaded spending: KWD\s*1\.000/)).toBeTruthy();
});
it('timeline uses the same grouped full-filtered summary and explicit unavailable on failure', () => {
  mockPage = {
    transactions: [],
    summary: mixed,
    pagination: { page: 1, hasMore: false },
  };
  const r = render(<FinanceTimelineScreen />);
  expect(screen.getByText(/Combined total unavailable/)).toBeTruthy();
  expect(screen.getByText(/JPY\s*1,500/)).toBeTruthy();
  expect(screen.getByText(/KWD\s*1\.234/)).toBeTruthy();
  mockError = true;
  r.rerender(<FinanceTimelineScreen />);
  expect(screen.getByText('Transaction totals unavailable.')).toBeTruthy();
  expect(screen.queryByText(/JPY\s*1,500/)).toBeNull();
});

it('compact filters preserve search and apply dates, count, and reset independently', () => {
  jest.useFakeTimers();
  mockPage = { transactions: [], summary: combined };
  mockError = false;
  try {
    render(<TransactionsScreen />);
    const input = screen.getByLabelText('Search transactions');
    fireEvent.changeText(input, 'rail');
    act(() => jest.advanceTimersByTime(400));
    expect(mockUseInfinite).toHaveBeenLastCalledWith(
      expect.objectContaining({ search: 'rail' }),
    );
    const before = mockUseInfinite.mock.calls.at(-1)?.[0];
    fireEvent.press(screen.getByLabelText('Filters'));
    expect(mockUseInfinite.mock.calls.at(-1)?.[0]).toEqual(before);
    fireEvent.press(screen.getByLabelText('Lent'));
    fireEvent.press(screen.getByLabelText('Today'));
    expect(screen.getByLabelText('Filters, 2 active')).toBeTruthy();
    expect(mockUseInfinite).toHaveBeenLastCalledWith(
      expect.objectContaining({
        search: 'rail',
        type: 'lent',
        startDate: expect.any(String),
        endDate: expect.any(String),
      }),
    );
    fireEvent.press(screen.getByLabelText('Done filtering'));
    expect(screen.queryByLabelText('Today')).toBeNull();
    fireEvent.press(screen.getByLabelText('Filters, 2 active'));
    expect(
      screen.getByLabelText('Today').props.accessibilityState.checked,
    ).toBe(true);
    fireEvent.press(screen.getByLabelText('Reset filters'));
    expect(mockUseInfinite).toHaveBeenLastCalledWith(
      expect.objectContaining({
        search: 'rail',
        type: undefined,
        startDate: undefined,
        endDate: undefined,
      }),
    );
    expect(screen.getByLabelText('Filters')).toBeTruthy();
    expect(input.props.value).toBe('rail');
  } finally {
    jest.useRealTimers();
  }
});
