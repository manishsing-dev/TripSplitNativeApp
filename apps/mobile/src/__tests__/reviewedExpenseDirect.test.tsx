import React from 'react';
import { renderHook, waitFor, act } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { bindSyncAccount } from '../db/sessionEpoch';
import { useCreateExpense } from '../hooks/useExpenses';

const operation = '833a9a65-8593-450a-8978-f8dcb33815f1';
const stopId = '65f000000000000000000777';
const local = {
  _id: 'local-draft',
  tripId: 'trip',
  stopId,
  title: 'Synthetic',
  localCurrency: 'IDR',
  baseCurrency: 'INR',
  exchangeRateUsed: 0.005,
  amountLocal: 20000,
  amountBase: 100,
  syncStatus: 'PENDING',
  clientOperationId: operation,
};
const mockCreate = jest.fn();
const mockLocal = jest.fn(async () => local);
const mockFlag = jest.fn(async () => {});
const mockRollback = jest.fn(async () => {});
const mockConfirm = jest.fn(async () => {});
const mockSync = jest.fn(async () => {});
jest.mock('../services/api', () => ({
  expensesApi: { create: (...args: any[]) => mockCreate(...args) },
}));
jest.mock('../repositories/expense.repository', () => ({
  expenseRepository: {
    createExpenseLocally: (...args: any[]) => (mockLocal as any)(...args),
    flagExpenseRateConflict: (...args: any[]) => (mockFlag as any)(...args),
    rollbackLocalCreate: (...args: any[]) => (mockRollback as any)(...args),
    confirmServerExpense: (...args: any[]) => (mockConfirm as any)(...args),
  },
}));
jest.mock('../repositories/trip.repository', () => ({
  tripRepository: { getLocalTripById: async () => ({ syncStatus: 'SYNCED' }) },
}));
jest.mock('../sync/syncEngine', () => ({
  syncEngine: { sync: (...args: any[]) => (mockSync as any)(...args) },
}));
jest.mock('../utils/toast', () => ({
  showToast: { info: jest.fn(), success: jest.fn() },
}));
const client = createTestQueryClient({
  defaultOptions: { mutations: { retry: false } },
});
const wrapper = ({ children }: React.PropsWithChildren) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const payload = {
  tripId: 'trip',
  stopId,
  title: 'Synthetic',
  amountLocal: 20000,
  currency: 'IDR',
  expectedStopRate: {
    localCurrency: 'IDR',
    baseCurrency: 'INR',
    exchangeRate: 0.005,
  },
};
beforeEach(() => {
  bindSyncAccount('alice', true);
  jest.clearAllMocks();
});
afterEach(() => {
  client.clear();
  bindSyncAccount(null);
});

it.each(['EXPENSE_RATE_REVIEW_REQUIRED', 'INVALID_STOP_EXCHANGE_RATE'])(
  'direct 409 %s preserves draft receipt and does not roll back or retry',
  async code => {
    mockCreate.mockRejectedValueOnce({ statusCode: 409, code });
    const hook = renderHook(() => useCreateExpense(), { wrapper });
    await act(async () => {
      await expect(
        hook.result.current.mutateAsync(payload),
      ).rejects.toMatchObject({ code });
    });
    expect(mockCreate).toHaveBeenCalledWith({
      ...payload,
      clientOperationId: operation,
    });
    expect(mockFlag).toHaveBeenCalledWith(local._id, operation);
    expect(mockRollback).not.toHaveBeenCalled();
    expect(mockConfirm).not.toHaveBeenCalled();
    expect(mockSync).not.toHaveBeenCalled();
  },
);

it('direct 503 review service unavailable retains same pending receipt without false committed ack', async () => {
  mockCreate.mockRejectedValueOnce({
    statusCode: 503,
    code: 'EXPENSE_RATE_REVIEW_REQUIRED',
  });
  const hook = renderHook(() => useCreateExpense(), { wrapper });
  await act(async () => {
    await expect(
      hook.result.current.mutateAsync(payload),
    ).resolves.toMatchObject({
      syncStatus: 'PENDING',
      clientOperationId: operation,
    });
  });
  await waitFor(() => expect(mockSync).toHaveBeenCalledWith('trip'));
  expect(mockCreate).toHaveBeenCalledWith({
    ...payload,
    clientOperationId: operation,
  });
  expect(mockFlag).not.toHaveBeenCalled();
  expect(mockRollback).not.toHaveBeenCalled();
  expect(mockConfirm).not.toHaveBeenCalled();
});
