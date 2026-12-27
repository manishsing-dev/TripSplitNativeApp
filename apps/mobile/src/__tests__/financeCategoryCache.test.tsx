import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { bindSyncAccount } from '../db/sessionEpoch';
import {
  financeKeys,
  useBudgetCategories,
  useCategories,
} from '../hooks/useFinance';
import {
  financeKeys as featureKeys,
  useBudgetCategories as featureBudget,
  useCategories as featureCategories,
} from '../features/finance/presentation/hooks/useFinance';

const mockBudget = jest.fn();
const mockCategories = jest.fn();
jest.mock('../services/api/finance.api', () => ({
  financeApi: {
    getBudgetCategories: (...args: any[]) => mockBudget(...args),
    getCategories: (...args: any[]) => mockCategories(...args),
  },
}));
jest.mock('../core/api/services/finance.api', () => ({
  financeApi: {
    getBudgetCategories: (...args: any[]) => mockBudget(...args),
    getCategories: (...args: any[]) => mockCategories(...args),
  },
}));
const budget = [{ name: 'Budget fixture', limit: 100 }];
const category = (type: string) => [
  { category: type, total: null, byCurrency: { JPY: 1500 } },
];
beforeEach(() => {
  bindSyncAccount('alice', true);
  mockBudget.mockReset();
  mockCategories.mockReset();
  mockBudget.mockResolvedValue({ success: true, data: budget });
  mockCategories.mockImplementation(async params => ({
    success: true,
    data: category(params?.type ?? 'all'),
  }));
});
afterEach(() => bindSyncAccount(null, true));

it.each([
  ['legacy', financeKeys, useBudgetCategories, useCategories],
  ['feature', featureKeys, featureBudget, featureCategories],
] as const)(
  '%s category cache distinguishes endpoints and filter, including correct prefix invalidation',
  async (_name, keys, budgetHook, catHook) => {
    const client = createTestQueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const Wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const result = renderHook(
      () => ({
        budget: budgetHook(),
        expense: catHook({ type: 'expense' }),
        income: catHook({ type: 'income' }),
        all: catHook(),
      }),
      { wrapper: Wrapper },
    );
    await waitFor(() =>
      expect(
        result.result.current.all.isSuccess &&
          result.result.current.budget.isSuccess &&
          result.result.current.expense.isSuccess &&
          result.result.current.income.isSuccess,
      ).toBe(true),
    );
    expect(result.result.current.budget.data).toEqual(budget);
    expect(result.result.current.expense.data).toEqual(category('expense'));
    expect(result.result.current.income.data).toEqual(category('income'));
    expect(result.result.current.all.data).toEqual(category('all'));
    expect(mockBudget).toHaveBeenCalledTimes(1);
    expect(mockCategories).toHaveBeenCalledTimes(3);
    result.unmount();
    await client.invalidateQueries({ queryKey: keys.categoriesRoot });
    expect(
      client.getQueryState(keys.categories({ type: 'expense' }))?.isInvalidated,
    ).toBe(true);
    expect(
      client.getQueryState(keys.categories({ type: 'income' }))?.isInvalidated,
    ).toBe(true);
    expect(client.getQueryState(keys.budgetCategories())?.isInvalidated).toBe(
      false,
    );
    await client.invalidateQueries({ queryKey: keys.budgetCategoriesRoot });
    expect(client.getQueryState(keys.budgetCategories())?.isInvalidated).toBe(
      true,
    );
    client.clear();
  },
);

it('parallel paths share only matching endpoint+type+epoch and never accept delayed previous-account categories', async () => {
  const client = createTestQueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  let release!: (value: any) => void;
  mockCategories.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        release = resolve;
      }),
  );
  const old = renderHook(
    () => ({
      a: useCategories({ type: 'expense' }),
      b: featureCategories({ type: 'expense' }),
    }),
    { wrapper: Wrapper },
  );
  await waitFor(() => expect(release).toBeDefined());
  expect(mockCategories).toHaveBeenCalledTimes(1);
  const oldKey = financeKeys.categories({ type: 'expense' });
  expect(oldKey).toEqual(featureKeys.categories({ type: 'expense' }));
  mockCategories.mockResolvedValue({ success: true, data: category('bob') });
  bindSyncAccount('bob', true);
  release({ success: true, data: category('alice') });
  await waitFor(() =>
    expect(client.getQueryState(oldKey)?.status).toBe('error'),
  );
  expect(client.getQueryData(oldKey)).toBeUndefined();
  expect(old.result.current.a.data).not.toEqual(category('alice'));
  expect(old.result.current.b.data).not.toEqual(category('alice'));
  old.unmount();
  const current = renderHook(() => featureCategories({ type: 'expense' }), {
    wrapper: Wrapper,
  });
  await waitFor(() =>
    expect(current.result.current.data).toEqual(category('bob')),
  );
  expect(financeKeys.categories({ type: 'expense' })).not.toEqual(oldKey);
  client.clear();
});
