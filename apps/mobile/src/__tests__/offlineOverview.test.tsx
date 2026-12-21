import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import NetInfo from '@react-native-community/netinfo';
import { bindSyncAccount } from '../db/sessionEpoch';
import { networkStateService } from '../services/network/networkState';
import { SyncStatusIndicator } from '../components/ui/SyncStatusIndicator';
import { syncQueue } from '../sync/syncQueue';
import { syncEngine } from '../sync/syncEngine';
import { expensesApi } from '../services/api/expenses.api';

jest.mock('../services/api/expenses.api', () => ({
  expensesApi: { getExpense: jest.fn() },
}));

jest.mock('../sync/syncQueue', () => ({
  syncQueue: {
    subscribe: jest.fn(),
    overview: jest.fn(),
    getConflicts: jest.fn(async () => []),
    retryConflict: jest.fn(async () => true),
    discardConflict: jest.fn(async () => true),
  },
}));
jest.mock('../sync/syncEngine', () => ({
  syncEngine: { subscribe: jest.fn(), sync: jest.fn(async () => ({})) },
}));
jest.mock('@react-native-community/netinfo', () => ({
  fetch: async () => ({ isConnected: true }),
  addEventListener: jest.fn(),
}));
jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({ colors: {} }),
}));
jest.mock('../components/common/AppIcon', () => () => null);

const overview = jest.mocked(syncQueue.overview);
const getConflicts = jest.mocked(syncQueue.getConflicts);
const retryConflict = jest.mocked(syncQueue.retryConflict);
const discardConflict = jest.mocked(syncQueue.discardConflict);
const conflict = {
  groups: [
    { count: 2, status: 'CONFLICT' as const, entityType: 'expense' as const },
  ],
  lastPull: '2026-12-01T00:00:00Z',
};

beforeEach(async () => {
  overview.mockClear();
  getConflicts.mockClear();
  retryConflict.mockClear();
  discardConflict.mockClear();
  jest.mocked(syncEngine.sync).mockClear();
  overview.mockResolvedValue(conflict);
  getConflicts.mockResolvedValue([]);
  retryConflict.mockResolvedValue(true);
  discardConflict.mockResolvedValue(true);
  bindSyncAccount('customer-a', true);
  await Promise.resolve();
  await networkStateService.refreshPendingCount();
});

it('keeps conflicts visible and offers retry only for retryable work', async () => {
  const screen = render(<SyncStatusIndicator />);
  fireEvent.press(screen.getByLabelText(/2 changes need review/));
  expect(screen.getByText('2 · expense · Needs review')).toBeTruthy();
  expect(screen.queryByText('Retry sync')).toBeNull();
  overview.mockResolvedValue({
    ...conflict,
    groups: [
      ...conflict.groups,
      { count: 1, status: 'FAILED', entityType: 'trip' },
    ],
  });
  await act(async () => {
    await networkStateService.refreshPendingCount();
  });
  fireEvent.press(screen.getByText('Retry sync'));
  expect(syncEngine.sync).toHaveBeenCalledWith(undefined, true);
  await act(async () => {
    bindSyncAccount(null);
  });
  expect(screen.queryByText('Offline changes')).toBeNull();
  expect(networkStateService.getStatus().lastPull).toBeNull();
}, 30000);

it('reports unreadable storage and ignores late results across accounts', async () => {
  overview.mockRejectedValueOnce(new Error('unavailable'));
  await networkStateService.refreshPendingCount();
  expect(networkStateService.getStatus().queueUnavailable).toBe(true);
  let finish!: (value: typeof conflict) => void;
  overview.mockReturnValueOnce(
    new Promise(resolve => {
      finish = resolve;
    }),
  );
  const late = networkStateService.refreshPendingCount();
  overview.mockResolvedValue({ groups: [], lastPull: null });
  bindSyncAccount('customer-b');
  finish(conflict);
  await late;
  await networkStateService.refreshPendingCount();
  expect(networkStateService.getStatus()).toMatchObject({
    pendingCount: 0,
    groups: [],
    lastPull: null,
    queueUnavailable: false,
  });
});

it('retries on reconnect but ignores reconnect work from an old account', async () => {
  const change = jest.mocked(NetInfo.addEventListener).mock.calls[0][0];
  const event = (isConnected: boolean) =>
    change({ isConnected } as Parameters<typeof change>[0]);
  jest.mocked(syncEngine.sync).mockClear();
  await event(false);
  expect(networkStateService.getStatus().isOnline).toBe(false);
  await event(true);
  expect(syncEngine.sync).toHaveBeenCalledTimes(1);
  await event(false);
  const pending = event(true);
  bindSyncAccount('different-customer');
  await pending;
  expect(syncEngine.sync).toHaveBeenCalledTimes(1);
});

it('displays conflict summary safely and requires confirmation before discarding financial drafts', async () => {
  getConflicts.mockResolvedValue([
    {
      id: 'q-1',
      clientOperationId: 'op-1',
      entityType: 'expense',
      entityId: 'exp-1',
      operationType: 'UPDATE',
      payloadJson: JSON.stringify({
        title: 'Airport Taxi',
        amount: 450,
        currency: 'inr',
        secretToken: 'should-not-render',
      }),
      retryCount: 2,
      lastError: 'Trip was updated on another device',
      status: 'CONFLICT',
      createdAt: '2026-12-20T09:00:00Z',
    },
  ]);

  const screen = render(<SyncStatusIndicator tripId="trip-1" />);
  fireEvent.press(screen.getByLabelText(/2 changes need review/));

  await waitFor(() => {
    expect(screen.getByText('expense · UPDATE')).toBeTruthy();
  });
  expect(screen.getByText('Airport Taxi · INR 450')).toBeTruthy();
  expect(screen.queryByText(/should-not-render/)).toBeNull();
  expect(
    screen.getByText(/Financial item — verify live trip balances/),
  ).toBeTruthy();

  const getExpense = jest.mocked(expensesApi.getExpense);
  getExpense.mockRejectedValueOnce(new Error('Forbidden'));
  fireEvent.press(screen.getByText('Compare server copy'));
  await waitFor(() =>
    expect(screen.getByText(/Server copy unavailable/)).toBeTruthy(),
  );
  getExpense.mockResolvedValueOnce({
    data: { expense: { _id: 'exp-1', title: 'Taxi from station' } },
  } as Awaited<ReturnType<typeof expensesApi.getExpense>>);
  fireEvent.press(screen.getByText('Compare server copy'));
  await waitFor(() =>
    expect(
      screen.getByText('Title: Local Airport Taxi · Server Taxi from station'),
    ).toBeTruthy(),
  );
  expect(getExpense).toHaveBeenCalledWith('exp-1', expect.anything());
  expect(retryConflict).not.toHaveBeenCalled();

  fireEvent.press(screen.getByText('Discard local draft'));
  expect(discardConflict).not.toHaveBeenCalled();
  expect(
    screen.getByText(
      'Keep server copy and permanently remove this local draft?',
    ),
  ).toBeTruthy();

  fireEvent.press(screen.getByText('Cancel'));
  expect(discardConflict).not.toHaveBeenCalled();

  fireEvent.press(screen.getByText('Discard local draft'));
  await act(async () => {
    fireEvent.press(screen.getByText('Confirm discard'));
  });
  expect(discardConflict).toHaveBeenCalledWith('q-1');
  expect(syncEngine.sync).toHaveBeenCalledWith('trip-1', false);
});

it('aborts an expense comparison and hides late server data after account switch', async () => {
  getConflicts.mockResolvedValue([
    {
      id: 'q-private',
      clientOperationId: 'op-private',
      entityType: 'expense',
      entityId: 'exp-private',
      operationType: 'UPDATE',
      payloadJson: '{"title":"Private local draft"}',
      retryCount: 0,
      status: 'CONFLICT',
      createdAt: '2026-12-20T09:00:00Z',
    },
  ]);
  type ExpenseReply = Awaited<ReturnType<typeof expensesApi.getExpense>>;
  let finish!: (value: ExpenseReply) => void;
  const getExpense = jest.mocked(expensesApi.getExpense);
  getExpense.mockReturnValueOnce(
    new Promise(resolve => {
      finish = resolve;
    }),
  );
  const screen = render(<SyncStatusIndicator />);
  fireEvent.press(screen.getByLabelText(/2 changes need review/));
  fireEvent.press(await screen.findByText('Compare server copy'));
  const signal = getExpense.mock.calls.at(-1)?.[1];
  await act(async () => {
    bindSyncAccount('comparison-other-account');
    finish({
      data: { expense: { _id: 'exp-private', title: 'Private server title' } },
    } as ExpenseReply);
  });
  expect(signal?.aborted).toBe(true);
  expect(
    screen.queryByText(/Private server title|Private local draft/),
  ).toBeNull();
});

it('retries a single conflict item explicitly when online', async () => {
  getConflicts.mockResolvedValue([
    {
      id: 'q-2',
      clientOperationId: 'op-2',
      entityType: 'expense',
      entityId: 'exp-2',
      operationType: 'CREATE',
      payloadJson: JSON.stringify({
        title: 'Lunch',
        amount: 300,
        currency: 'INR',
      }),
      retryCount: 1,
      lastError: 'Conflict detected',
      status: 'CONFLICT',
      createdAt: '2026-12-20T09:10:00Z',
    },
  ]);

  const screen = render(<SyncStatusIndicator tripId="trip-2" />);
  fireEvent.press(screen.getByLabelText(/2 changes need review/));

  await waitFor(() => {
    expect(screen.getByText('Retry local change')).toBeTruthy();
  });
  await act(async () => {
    fireEvent.press(screen.getByText('Retry local change'));
  });
  expect(retryConflict).toHaveBeenCalledWith('q-2');
  expect(syncEngine.sync).toHaveBeenCalledWith('trip-2', true);
});
