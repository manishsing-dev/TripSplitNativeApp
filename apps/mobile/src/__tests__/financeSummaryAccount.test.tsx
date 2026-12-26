import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { bindSyncAccount } from '../db/sessionEpoch';
import { useInfiniteTransactions, useTransactions } from '../hooks/useFinance';
import {
  useInfiniteTransactions as useFeatureInfinite,
  useTransactions as useFeatureTransactions,
} from '../features/finance/presentation/hooks/useFinance';

const mockLegacy = jest.fn();
const mockFeature = jest.fn();
jest.mock('../services/api/finance.api', () => ({
  financeApi: { getTransactions: (...args: any[]) => mockLegacy(...args) },
}));
jest.mock('../core/api/services/finance.api', () => ({
  financeApi: { getTransactions: (...args: any[]) => mockFeature(...args) },
}));

const fixture = (id: string) => ({
  success: true,
  data: {
    transactions: [{ _id: id }],
    pagination: { page: 1, hasMore: false },
    summary: {
      baseCurrency: 'JPY',
      byCurrency: {
        JPY: {
          totalExpense: 1500,
          totalIncome: 0,
          netAmount: -1500,
          totalLent: 0,
          totalBorrowed: 0,
          totalRepaid: 0,
        },
      },
      totalExpense: 1500,
      totalIncome: 0,
      netAmount: -1500,
      totalLent: 0,
      totalBorrowed: 0,
      totalRepaid: 0,
      normalization: { status: 'single_currency', baseCurrency: 'JPY' },
    },
  },
});
beforeEach(() => {
  bindSyncAccount('alice', true);
  mockLegacy.mockReset();
  mockFeature.mockReset();
});
afterEach(() => bindSyncAccount(null, true));

it.each([
  ['legacy infinite', useInfiniteTransactions, mockLegacy, true],
  ['legacy single', useTransactions, mockLegacy, false],
  ['feature infinite', useFeatureInfinite, mockFeature, true],
  ['feature single', useFeatureTransactions, mockFeature, false],
] as const)(
  '%s rejects old-account delayed result and keeps complete filtered current summary',
  async (_label, hook, call, infinite) => {
    const client = createTestQueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const Wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    let release!: (val: any) => void;
    call.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          release = resolve;
        }),
    );
    const params = {
      type: 'expense' as const,
      startDate: '2026-12-01',
      endDate: '2026-12-26',
    };
    const first = renderHook(() => hook(params), { wrapper: Wrapper });
    await waitFor(() => expect(release).toBeDefined());
    bindSyncAccount('bob', true);
    release(fixture('alice'));
    await waitFor(() => expect(first.result.current.isError).toBe(true));
    expect(first.result.current.data).toBeUndefined();
    first.unmount();
    call.mockResolvedValueOnce(fixture('bob'));
    const second = renderHook(() => hook(params), { wrapper: Wrapper });
    await waitFor(() => expect(second.result.current.isSuccess).toBe(true));
    const data: any = second.result.current.data;
    const page = infinite ? data.pages[0] : data;
    expect(page.transactions).toEqual([{ _id: 'bob' }]);
    expect(page.summary.byCurrency.JPY.totalExpense).toBe(1500);
    expect(call).toHaveBeenLastCalledWith(expect.objectContaining(params));
    client.clear();
  },
);
