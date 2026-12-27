import React from 'react';
import { renderHook, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { bindSyncAccount } from '../db/sessionEpoch';
import { useMyTrips, useTrip, useTripSummary } from '../hooks/useTrips';
import { useUserAnalytics } from '../hooks/useAnalytics';
import {
  expenseReportMoney,
  recentExpensePanelState,
  selectedRangeSummary,
  selectCurrencyAnalytics,
  yearlyCurrencyAnalytics,
} from '../utils/reportMoney';
import { tripsApi } from '../services/api';
import apiClient from '../services/api/client';
import { tripRepository } from '../repositories/trip.repository';
import { expenseRepository } from '../repositories/expense.repository';

jest.mock('../services/api', () => ({
  tripsApi: {
    getTripSummary: jest.fn(),
    getTrip: jest.fn(),
    getMyTrips: jest.fn(),
  },
}));
jest.mock('../services/api/client', () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));
jest.mock('../repositories/trip.repository', () => ({
  tripRepository: {
    getCanonicalTripId: jest.fn(async () => null),
    getLocalTripById: jest.fn(),
    getLocalTripMembers: jest.fn(),
    getLocalTrips: jest.fn(),
  },
}));
jest.mock('../repositories/expense.repository', () => ({
  expenseRepository: {
    hasFinancialConflict: jest.fn(async () => false),
    getDashboardExpenses: jest.fn(),
  },
}));
jest.mock('../stores/auth.store', () => ({
  useAuthStore: {
    getState: () => ({ user: { _id: 'alice', firebaseUid: 'alice-fb' } }),
  },
}));
jest.mock('../utils/toast', () => ({}));
jest.mock('../sync/syncEngine', () => ({}));

const client = createTestQueryClient({
  defaultOptions: { queries: { retry: false } },
});
const wrapper = ({ children }: React.PropsWithChildren) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
beforeEach(() => {
  bindSyncAccount('alice', true);
  jest.clearAllMocks();
  jest.mocked(tripRepository.getLocalTripById).mockResolvedValue({
    id: 'trip-a',
    title: 'Synthetic trip',
    baseCurrency: 'KWD',
    status: 'active',
    totalSpentMinor: 1234,
    totalBudgetMinor: 5000,
  } as any);
  jest.mocked(tripRepository.getLocalTripMembers).mockResolvedValue([
    {
      userId: 'alice',
      isActive: true,
      totalPaidMinor: 1234,
      totalOwesMinor: 1234,
    },
  ] as any);
});
afterEach(() => {
  client.clear();
  bindSyncAccount(null);
});

it('WAK-14 labels IDR 20,000 as IDR and verified INR 100 separately; never substitutes an absent base or valid zero', () => {
  const exp = {
    amountLocal: 20000,
    localCurrency: 'IDR',
    amountBase: 100,
    baseCurrency: 'INR',
  };
  const formatted = expenseReportMoney(exp, 'INR');
  expect(formatted.primary).toMatch(/^IDR 20,000/);
  expect(formatted.secondary).toMatch(/^INR 100/);
  expect(
    expenseReportMoney({ ...exp, amountBase: undefined }, 'INR').secondary,
  ).toBeNull();
  expect(
    expenseReportMoney({ ...exp, amountBase: 0 }, 'INR').secondary,
  ).toMatch(/^INR 0/);
  expect(expenseReportMoney({ ...exp, amountLocal: 0 }, 'INR').primary).toMatch(
    /^IDR 0/,
  );
});

it('WAK-14 distinguishes pending, failed, malformed, authorized offline cache and successful empty expense pages', () => {
  expect(recentExpensePanelState({ isLoading: true })).toBe('loading');
  expect(
    recentExpensePanelState({
      isError: true,
      data: { pages: [{ expenses: [] }] },
    }),
  ).toBe('unavailable');
  expect(recentExpensePanelState({ data: { pages: [{}] } })).toBe(
    'unavailable',
  );
  expect(
    recentExpensePanelState({
      isFetching: true,
      data: { pages: [{ expenses: [] }] },
    }),
  ).toBe('loading');
  expect(
    recentExpensePanelState({
      data: { pages: [{ expenses: [], offlineSnapshot: true }] },
    }),
  ).toBe('offline');
  expect(recentExpensePanelState({ data: { pages: [{ expenses: [] }] } })).toBe(
    'empty',
  );
});

it('rejects server-denied trip summary rather than reading local financial rows', async () => {
  jest
    .mocked(tripsApi.getTripSummary)
    .mockRejectedValueOnce({ statusCode: 403 });
  const { result } = renderHook(() => useTripSummary('trip-a'), { wrapper });
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.data).toBeUndefined();
  expect(tripRepository.getLocalTripById).not.toHaveBeenCalled();
});

it('retains genuine same-account cached KWD total in the real summary shape during network outage', async () => {
  jest
    .mocked(tripsApi.getTripSummary)
    .mockRejectedValueOnce({ code: 'NETWORK_OFFLINE' });
  const { result } = renderHook(() => useTripSummary('trip-a'), { wrapper });
  await waitFor(() => expect(result.current.data?.totalSpentBase).toBe(1.234));
  expect(result.current.data).toMatchObject({
    baseCurrency: 'KWD',
    totalBudget: 5,
    offlineSnapshot: true,
  });
});

it('does not expose missing or other-account cached trip summaries as zero', async () => {
  jest
    .mocked(tripRepository.getLocalTripMembers)
    .mockResolvedValueOnce([{ userId: 'bob', isActive: true }] as any);
  jest
    .mocked(tripsApi.getTripSummary)
    .mockRejectedValueOnce({ code: 'NETWORK_OFFLINE' });
  const { result } = renderHook(() => useTripSummary('trip-a'), { wrapper });
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.data).toBeUndefined();
});

it('accepts genuine zero summary but rejects a delayed old-account response', async () => {
  const summary = {
    tripId: 'trip-a',
    baseCurrency: 'INR',
    totalSpentBase: 0,
    totalBudget: 100,
    stops: [],
    members: [],
  };
  jest
    .mocked(tripsApi.getTripSummary)
    .mockResolvedValueOnce({ success: true, data: { summary } } as any);
  const { result, unmount } = renderHook(() => useTripSummary('trip-a'), {
    wrapper,
  });
  await waitFor(() => expect(result.current.data?.totalSpentBase).toBe(0));
  unmount();
  client.clear();
  jest.mocked(tripsApi.getTripSummary).mockImplementationOnce(async () => {
    bindSyncAccount('bob');
    return {
      success: true,
      data: { summary: { ...summary, totalSpentBase: 100 } },
    } as any;
  });
  const delayed = renderHook(() => useTripSummary('trip-a'), { wrapper });
  await waitFor(() => expect(delayed.result.current.isError).toBe(true));
  expect(delayed.result.current.data).toBeUndefined();
});

it('selected-range zero remains zero and visible mixed currency or missing summary is unavailable', () => {
  expect(
    selectedRangeSummary({
      summary: {
        totalSpent: 0,
        totalExpenses: 0,
        baseCurrency: 'INR',
        averagePerDay: 0,
      },
      yearly: { totalSpent: 51800 },
    }),
  ).toEqual({
    totalSpent: 0,
    totalExpenses: 0,
    currency: 'INR',
    averagePerDay: 0,
  });
  expect(selectedRangeSummary({ yearly: { totalSpent: 51800 } })).toBeNull();
  expect(
    selectedRangeSummary({
      summary: { totalSpent: 100, totalExpenses: 2, baseCurrency: 'INR' },
      tripBreakdown: [{ baseCurrency: 'USD' }, { baseCurrency: 'INR' }],
    }),
  ).toBeNull();
});

const ownShare = (date: string, amount: number, currency = 'INR') => ({
  date,
  category: 'food',
  isArchived: false,
  baseCurrency: currency,
  reportCurrency: currency,
  amountBase: 9000,
  splits: [{ userId: 'alice', amountBase: amount }],
});
it('offline selected-range report uses own verified split, filters dates, and rejects mixed currencies instead of raw sum', async () => {
  jest.mocked(apiClient.get).mockRejectedValue({ code: 'NETWORK_OFFLINE' });
  jest
    .mocked(tripRepository.getLocalTrips)
    .mockResolvedValue([{ id: 'trip-a' }] as any);
  jest
    .mocked(expenseRepository.getDashboardExpenses)
    .mockResolvedValueOnce([
      ownShare('2026-12-01T12:00:00Z', 999),
      ownShare('2026-12-24T12:00:00Z', 270),
    ] as any);
  const { result, unmount } = renderHook(
    () =>
      useUserAnalytics({
        groupBy: 'month',
        startDate: '2026-12-21',
        endDate: '2026-12-24',
      }),
    { wrapper },
  );
  await waitFor(() =>
    expect(result.current.data?.summary?.totalSpent).toBe(270),
  );
  expect(result.current.data.summary.totalExpenses).toBe(1);
  expect(result.current.data.offlineSnapshot).toBe(true);
  unmount();
  client.clear();
  jest
    .mocked(expenseRepository.getDashboardExpenses)
    .mockResolvedValueOnce([
      ownShare('2026-12-24T12:00:00Z', 270),
      ownShare('2026-12-24T12:00:00Z', 10, 'USD'),
    ] as any);
  const mixed = renderHook(
    () => useUserAnalytics({ groupBy: 'month', startDate: '2026-12-21' }),
    { wrapper },
  );
  await waitFor(() => expect(mixed.result.current.isError).toBe(true));
  expect(mixed.result.current.data).toBeUndefined();
});

it('selects exactly one verified backend currency group and never uses the mixed legacy aggregate', () => {
  const usd = {
    currency: 'USD',
    summary: { totalSpent: 10, totalExpenses: 1, baseCurrency: 'USD' },
    categories: [{ currency: 'USD', totalAmount: 10 }],
  };
  const inr = {
    currency: 'INR',
    summary: { totalSpent: 270, totalExpenses: 2, baseCurrency: 'INR' },
    categories: [{ currency: 'INR', totalAmount: 270 }],
  };
  const mixed = {
    summary: { totalSpent: null, totalExpenses: 3, baseCurrency: null },
    byCurrency: [usd, inr],
  };
  expect(selectCurrencyAnalytics(mixed, 'INR')).toEqual({
    report: inr,
    currencies: ['USD', 'INR'],
    knownEmpty: false,
  });
  expect(selectCurrencyAnalytics(mixed, 'USD').report).toEqual(usd);
  expect(selectCurrencyAnalytics(mixed, 'JPY').report).toEqual(usd);
  expect(
    selectCurrencyAnalytics({
      ...mixed,
      summary: { totalSpent: 280, totalExpenses: 3, baseCurrency: 'USD' },
      byCurrency: [usd, usd],
    }).report,
  ).toBeNull();
  expect(
    selectCurrencyAnalytics({
      ...mixed,
      byCurrency: [usd, { ...inr, currency: 'JPY' }],
    }).report,
  ).toBeNull();
});

it('treats explicit empty grouped date report as known zero without inventing currency, never falls back to year', () => {
  expect(
    selectCurrencyAnalytics({
      byCurrency: [],
      summary: { totalSpent: 0, totalExpenses: 0, baseCurrency: null },
      yearly: { totalSpent: 51800 },
    }),
  ).toEqual({ report: null, currencies: [], knownEmpty: true });
  expect(
    selectCurrencyAnalytics({
      byCurrency: [],
      summary: { totalSpent: null, totalExpenses: 2 },
    }).knownEmpty,
  ).toBe(false);
  expect(
    selectCurrencyAnalytics({
      summary: { totalSpent: 0, totalExpenses: 0, baseCurrency: 'KWD' },
    }).currencies,
  ).toEqual(['KWD']);
});

it('shows year comparison only in the selected report currency', () => {
  const usd = { currency: 'USD', yearOverYear: { changePercent: 5 } };
  expect(yearlyCurrencyAnalytics({ byCurrency: [usd] }, 'USD')).toEqual(usd);
  expect(yearlyCurrencyAnalytics({ byCurrency: [usd] }, 'INR')).toBeNull();
  expect(
    yearlyCurrencyAnalytics({ yearOverYear: { changePercent: 20 } }, 'USD'),
  ).toBeNull();
});

it.each([
  ['JPY', 1234, 5000],
  ['KWD', 1.234, 5],
  ['INR', 12.34, 50],
  ['IDR', 12.34, 50],
])(
  'IMP-17 raw cached list and trip member values preserve the %s exponent',
  async (baseCurrency, spent, budget) => {
    const row = {
      id: 'trip-a',
      title: 'Synthetic trip',
      baseCurrency,
      status: 'active',
      totalSpentMinor: 1234,
      totalBudgetMinor: 5000,
    };
    jest.mocked(tripRepository.getLocalTripById).mockResolvedValue(row as any);
    jest.mocked(tripRepository.getLocalTrips).mockResolvedValue([row] as any);
    jest
      .mocked(tripsApi.getTrip)
      .mockRejectedValueOnce({ code: 'NETWORK_OFFLINE' });
    jest
      .mocked(tripsApi.getMyTrips)
      .mockRejectedValueOnce({ code: 'NETWORK_OFFLINE' });
    const detail = renderHook(() => useTrip('trip-a'), { wrapper });
    const list = renderHook(() => useMyTrips(), { wrapper });
    await waitFor(() => expect(detail.result.current.isSuccess).toBe(true));
    await waitFor(() => expect(list.result.current.isSuccess).toBe(true));
    expect(detail.result.current.data).toMatchObject({
      baseCurrency,
      totalBudget: budget,
      totalSpentBase: spent,
      members: [{ totalPaidBase: spent, totalOwesBase: spent }],
    });
    expect(list.result.current.data?.pages[0]?.trips[0]).toMatchObject({
      baseCurrency,
      totalBudget: budget,
      totalSpentBase: spent,
    });
  },
);

it('IMP-17 raw cached row of unknown historical exponent is unavailable, not INR or guessed cents', async () => {
  jest.mocked(tripRepository.getLocalTripById).mockResolvedValue({
    id: 'trip-a',
    title: 'Synthetic trip',
    baseCurrency: 'ZZZ',
    status: 'active',
    totalSpentMinor: 1234,
    totalBudgetMinor: 5000,
  } as any);
  jest
    .mocked(tripsApi.getTrip)
    .mockRejectedValueOnce({ code: 'NETWORK_OFFLINE' });
  jest
    .mocked(tripsApi.getTripSummary)
    .mockRejectedValueOnce({ code: 'NETWORK_OFFLINE' });
  const detail = renderHook(() => useTrip('trip-a'), { wrapper });
  const summary = renderHook(() => useTripSummary('trip-a'), { wrapper });
  await waitFor(() => expect(detail.result.current.isError).toBe(true));
  await waitFor(() => expect(summary.result.current.isError).toBe(true));
  expect(detail.result.current.data).toBeUndefined();
  expect(summary.result.current.data).toBeUndefined();
});

it('does not present tainted optimistic trip rollup when a financial conflict remains', async () => {
  jest.mocked(expenseRepository.hasFinancialConflict).mockResolvedValue(true);
  const row = {
    id: 'trip-a',
    title: 'Synthetic',
    baseCurrency: 'KWD',
    status: 'active',
    totalSpentMinor: 1234,
    totalBudgetMinor: 5000,
  };
  jest.mocked(tripRepository.getLocalTripById).mockResolvedValue(row as any);
  jest.mocked(tripRepository.getLocalTrips).mockResolvedValue([row] as any);
  jest
    .mocked(tripsApi.getTrip)
    .mockRejectedValueOnce({ code: 'NETWORK_OFFLINE' });
  jest
    .mocked(tripsApi.getTripSummary)
    .mockRejectedValueOnce({ code: 'NETWORK_OFFLINE' });
  jest
    .mocked(tripsApi.getMyTrips)
    .mockRejectedValueOnce({ code: 'NETWORK_OFFLINE' });
  const detail = renderHook(() => useTrip('trip-a'), { wrapper });
  const summary = renderHook(() => useTripSummary('trip-a'), { wrapper });
  const list = renderHook(() => useMyTrips(), { wrapper });
  await waitFor(() => expect(detail.result.current.isError).toBe(true));
  await waitFor(() => expect(summary.result.current.isError).toBe(true));
  await waitFor(() => expect(list.result.current.isSuccess).toBe(true));
  expect(list.result.current.data?.pages[0]?.trips[0]).toMatchObject({
    title: 'Synthetic',
    totalSpentBase: null,
    financialReviewRequired: true,
  });
});
