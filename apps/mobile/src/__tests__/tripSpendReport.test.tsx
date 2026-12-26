import React from 'react';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { bindSyncAccount } from '../db/sessionEpoch';
import { notifyTripRevocation } from '../db/tripRevocation';
import { queryKeys } from '../hooks/queryKeys';
import { useTripAnalytics } from '../hooks/useExpenses';
import { AnalyticsSubView } from '../components/trips/detail/AnalyticsSubView';
import TripAnalyticsScreen from '../app/(app)/trips/[id]/analytics';
import {
  verifiedTripSpendReport,
  tripSpendAmount,
} from '../utils/tripSpendReport';
import { recentExpensePanelState } from '../utils/reportMoney';

const mockGet = jest.fn();
const mockCanonical = jest.fn(async () => 'server-a');
const theme = { colors: {}, isDark: false } as any;
jest.mock('../services/api', () => ({
  expensesApi: { getTripAnalytics: (...args: any[]) => mockGet(...args) },
}));
jest.mock('../repositories/trip.repository', () => ({
  tripRepository: { getCanonicalTripId: () => mockCanonical() },
}));
jest.mock('../repositories/expense.repository', () => ({}));
jest.mock('../sync/syncEngine', () => ({}));
jest.mock('../utils/toast', () => ({}));
jest.mock('../hooks', () => ({
  useTripAnalytics: require('../hooks/useExpenses').useTripAnalytics,
}));
jest.mock('../hooks/useAds', () => ({ useAds: () => ({ isAdFree: true }) }));
jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({ colors: {}, isDark: false }),
}));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'trip-a' }),
  router: { back: jest.fn() },
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../components/common/AppIcon', () => () => null);
jest.mock('../components/common/GlobalLoader', () => () => null);
jest.mock('../components/ads/AdMobBanner', () => ({ AdMobBanner: () => null }));
jest.mock('../components/ui/GlobalBackground', () => ({
  GlobalBackground: ({ children }: any) => children,
}));
jest.mock('../components/ui/GlassCard', () => ({
  GlassCard: ({ children }: any) => children,
}));

const client = createTestQueryClient({
  defaultOptions: { queries: { retry: false } },
});
const wrapper = ({ children }: React.PropsWithChildren) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const report = (currency = 'INR', exponent = 2, total = 1100): any => ({
  baseCurrency: currency,
  baseCurrencyExponent: exponent,
  overall: { totalSpent: total, totalExpenses: 3 },
  byCategory: [
    { _id: 'transport', totalBase: 900, count: 1 },
    { _id: 'food', totalBase: total - 900, count: 2 },
  ],
  dailyTrend: [{ _id: '2026-12-24', totalBase: total, count: 3 }],
});
const respond = (data: any) => ({ success: true, data });
beforeEach(() => {
  bindSyncAccount('alice', true);
  mockGet.mockReset();
  mockCanonical.mockResolvedValue('server-a');
});
afterEach(() => {
  client.clear();
  bindSyncAccount(null);
});

it('rejects missing proof, mixed/incomplete category/day totals, invalid count and fractional minor units', () => {
  expect(verifiedTripSpendReport(report())).toMatchObject({
    overall: { totalSpent: 1100, totalExpenses: 3 },
  });
  expect(
    verifiedTripSpendReport({ ...report(), baseCurrency: undefined }),
  ).toBeNull();
  expect(
    verifiedTripSpendReport({ ...report(), baseCurrencyExponent: undefined }),
  ).toBeNull();
  expect(
    verifiedTripSpendReport({
      ...report(),
      dailyTrend: [{ _id: '2026-12-24', totalBase: 900, count: 1 }],
    }),
  ).toBeNull();
  expect(verifiedTripSpendReport({ ...report(), byCategory: [] })).toBeNull();
  expect(
    verifiedTripSpendReport({
      ...report(),
      overall: { totalSpent: 1100, expenseCount: 3 },
    }),
  ).toBeNull();
  expect(verifiedTripSpendReport(report('JPY', 0, 1100.001))).toBeNull();
  expect(
    verifiedTripSpendReport({
      ...report(),
      overall: { totalSpent: 1100, totalExpenses: 0 },
    }),
  ).toBeNull();
});

it('authoritative zero is distinct from unavailable and formats exact Japanese/Kuwaiti precision', () => {
  const zero = verifiedTripSpendReport({
    ...report('JPY', 0),
    overall: { totalSpent: 0, totalExpenses: 0 },
    byCategory: [],
    dailyTrend: [],
  })!;
  expect(tripSpendAmount(zero, 0)).toBe('JPY 0');
  const kwd = verifiedTripSpendReport({
    ...report('KWD', 3),
    overall: { totalSpent: 1.234, totalExpenses: 1 },
    byCategory: [{ _id: 'food', totalBase: 1.234, count: 1 }],
    dailyTrend: [{ _id: '2026-12-24', totalBase: 1.234, count: 1 }],
  })!;
  expect(tripSpendAmount(kwd, 1.234)).toBe('KWD 1.234');
  expect(
    recentExpensePanelState({
      isFetching: true,
      data: { pages: [{ expenses: [{ _id: 'old' }] }] },
    }),
  ).toBe('refreshing');
});

it('active hook rejects old unproved report rather than returning false zero, uses canonical authorized trip ID', async () => {
  mockGet.mockResolvedValue(respond({ ...report(), baseCurrency: undefined }));
  const query = renderHook(() => useTripAnalytics('trip-a'), { wrapper });
  await waitFor(() => expect(query.result.current.isError).toBe(true));
  expect(query.result.current.data).toBeUndefined();
  expect(mockGet).toHaveBeenCalledWith('server-a');
});

it.each(['account', 'membership'])(
  'active hook discards response after %s changes',
  async mode => {
    mockGet.mockImplementationOnce(async () => {
      if (mode === 'account') bindSyncAccount('bob');
      else notifyTripRevocation();
      return respond(report());
    });
    const query = renderHook(() => useTripAnalytics('trip-a'), { wrapper });
    await waitFor(() => expect(query.result.current.isError).toBe(true));
    expect(query.result.current.data).toBeUndefined();
  },
);

it('overview displays actual count/currency and hides old report during refetch, then uses new snapshot', async () => {
  mockGet.mockResolvedValueOnce(respond(report('JPY', 0)));
  render(
    <AnalyticsSubView theme={theme} tripId="trip-a" onBack={jest.fn()} />,
    { wrapper },
  );
  await screen.findByText('JPY 1,100');
  expect(screen.getByText('3 transactions tracked')).toBeTruthy();
  let finish!: (value: any) => void;
  mockGet.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finish = resolve;
      }),
  );
  act(() => {
    void client.invalidateQueries({
      queryKey: queryKeys.expenses.byTrip('trip-a'),
    });
  });
  await screen.findByText('Loading analytics...');
  expect(screen.queryByText('JPY 1,100')).toBeNull();
  const newer = report('JPY', 0, 1200);
  newer.overall.totalExpenses = 4;
  newer.byCategory[1].count = 3;
  newer.dailyTrend[0].count = 4;
  act(() => finish(respond(newer)));
  await screen.findByText('JPY 1,200');
  expect(screen.getByText('4 transactions tracked')).toBeTruthy();
  expect(screen.queryByText('JPY 1,100')).toBeNull();
});

it('standalone route renders the verified same report currency for total, category and daily values', async () => {
  mockGet.mockResolvedValueOnce(respond(report('JPY', 0)));
  render(<TripAnalyticsScreen />, { wrapper });
  await waitFor(() => expect(screen.getAllByText('JPY 1,100')).toHaveLength(2));
  expect(screen.getByText('JPY 900')).toBeTruthy();
  expect(screen.getByText('JPY 200')).toBeTruthy();
  expect(screen.queryByText('No expenses recorded yet.')).toBeNull();
  expect(screen.queryByText(/₹/)).toBeNull();
});

it('route exposes unavailable report and explicit retry rather than a fake empty state', async () => {
  mockGet.mockResolvedValueOnce(
    respond({ ...report(), baseCurrency: undefined }),
  );
  mockGet.mockResolvedValueOnce(
    respond({
      baseCurrency: 'KWD',
      baseCurrencyExponent: 3,
      overall: { totalSpent: 0, totalExpenses: 0 },
      byCategory: [],
      dailyTrend: [],
    }),
  );
  render(<TripAnalyticsScreen />, { wrapper });
  await screen.findByText('Failed to load analytics.');
  expect(screen.queryByText('No expenses recorded yet.')).toBeNull();
  fireEvent.press(screen.getByText('Retry analytics'));
  await screen.findByText('KWD 0.000');
  expect(screen.getAllByText('No expenses recorded yet.')).toHaveLength(2);
});
