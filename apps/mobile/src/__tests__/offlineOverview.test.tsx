import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import NetInfo from '@react-native-community/netinfo';
import { bindSyncAccount } from '../db/sessionEpoch';
import { networkStateService } from '../services/network/networkState';
import { SyncStatusIndicator } from '../components/ui/SyncStatusIndicator';
import { syncQueue } from '../sync/syncQueue';
import { syncEngine } from '../sync/syncEngine';

jest.mock('../sync/syncQueue', () => ({
  syncQueue: { subscribe: jest.fn(), overview: jest.fn() },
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
const conflict = {
  groups: [
    { count: 2, status: 'CONFLICT' as const, entityType: 'expense' as const },
  ],
  lastPull: '2026-12-01T00:00:00Z',
};

beforeEach(async () => {
  overview.mockResolvedValue(conflict);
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
