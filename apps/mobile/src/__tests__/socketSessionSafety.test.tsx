const mockInvalidateSession = jest.fn();
import React from 'react';
import { Linking } from 'react-native';
import { storage } from '../utils/storage';
import { showConfirmDialog } from '../utils/dialog';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { useSocket } from '../hooks/useSocket';
import { bindSyncAccount, getSessionEpoch } from '../db/sessionEpoch';
import { notifyTripRevocation } from '../db/tripRevocation';
import type { ITrip } from '../types/trip.types';

const mockAuth: any = {
  isAuthenticated: true,
  user: { _id: 'alice', firebaseUid: 'alice-fb' },
  tokens: { accessToken: 'fixture-token-a', refreshToken: 'fixture-refresh' },
};
const mockRefresh = jest.fn(async (_token: string, _epoch: number) => true);
const mockCanonical = jest.fn(async (_tripId: string) => null as string | null);
const mockIo = jest.fn();

function createSocket() {
  const listeners = new Map<string, Set<(...args: any[]) => void>>();
  const socket: any = {
    connected: false,
    emit: jest.fn(),
    connect: jest.fn(),
    disconnect: jest.fn(() => {
      socket.connected = false;
    }),
    on: jest.fn((name: string, fn: (...args: any[]) => void) => {
      const list = listeners.get(name) || new Set();
      list.add(fn);
      listeners.set(name, list);
    }),
    removeAllListeners: jest.fn(() => listeners.clear()),
    trigger: (name: string, ...args: any[]) => {
      if (name === 'connect') socket.connected = true;
      if (name === 'disconnect') socket.connected = false;
      for (const fn of listeners.get(name) || []) fn(...args);
    },
    listeners,
  };
  return socket;
}
jest.mock('socket.io-client', () => ({
  io: (...args: any[]) => mockIo(...args),
}));
jest.mock('../stores/auth.store', () => ({
  useAuthStore: Object.assign(
    (selector: (state: any) => any) => selector(mockAuth),
    { getState: () => mockAuth },
  ),
}));
jest.mock('../stores/theme.store', () => ({
  useThemeStore: { getState: () => ({ hydrateFromBackend: jest.fn() }) },
}));
jest.mock('../config', () => ({
  __esModule: true,
  default: { API_URL: 'https://staging-fixture.example.test/api/v1' },
}));
jest.mock('../repositories/trip.repository', () => ({
  tripRepository: {
    getCanonicalTripId: (tripId: string) => mockCanonical(tripId),
  },
}));
jest.mock('../services/api/client', () => ({
  apiClient: {
    refreshSocketSession: (token: string, epoch: number) =>
      mockRefresh(token, epoch),
    invalidateSocketSession: (token: string, epoch: number) =>
      mockInvalidateSession(token, epoch),
  },
}));
jest.mock('../services/logger/appLogger', () => ({
  appLogger: { debug: jest.fn(), info: jest.fn(), warn: jest.fn() },
}));
jest.mock('../utils/storage', () => ({ storage: { setString: jest.fn() } }));
const mockAlert = jest.fn();
jest.mock('../utils/dialog', () => ({
  appAlert: (...args: any[]) => mockAlert(...args),
  showConfirmDialog: jest.fn(),
}));

const trip = {
  _id: 'trip-a',
  members: [{ userId: 'alice', isActive: true, joinedAt: '2026-12-25' }],
} as ITrip;
let sockets: any[];
beforeEach(() => {
  jest.clearAllMocks();
  mockRefresh.mockReset().mockResolvedValue(true);
  mockCanonical.mockReset().mockResolvedValue(null);
  mockAuth.isAuthenticated = true;
  mockAuth.user = { _id: 'alice', firebaseUid: 'alice-fb' };
  mockAuth.tokens = {
    accessToken: 'fixture-token-a',
    refreshToken: 'fixture-refresh',
  };
  sockets = [];
  mockIo.mockImplementation(() => {
    const socket = createSocket();
    sockets.push(socket);
    return socket;
  });
  bindSyncAccount('alice', true);
});
afterEach(() => bindSyncAccount(null));

function harness() {
  const client = createTestQueryClient();
  const invalidate = jest
    .spyOn(client, 'invalidateQueries')
    .mockResolvedValue();
  const reset = jest.spyOn(client, 'resetQueries').mockResolvedValue();
  const wrapper = ({ children }: React.PropsWithChildren) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { invalidate, reset, ...renderHook(() => useSocket(), { wrapper }) };
}
const subscriptions = (socket: any) =>
  socket.emit.mock.calls.filter((args: any[]) => args[0] === 'subscribe:trip');

it('retains initially disconnected requested room, explicitly rejoins and refreshes on ack, and cleans old token listeners', async () => {
  const { result, rerender, invalidate } = harness();
  const first = sockets[0];
  expect(mockIo).toHaveBeenCalledWith(
    'https://staging-fixture.example.test',
    expect.objectContaining({
      auth: { token: 'fixture-token-a' },
      autoConnect: false,
    }),
  );
  act(() => result.current.subscribeToTrip('trip-a', trip, 'route-alias'));
  expect(subscriptions(first)).toHaveLength(0);
  act(() => first.trigger('connect'));
  await waitFor(() =>
    expect(subscriptions(first)).toEqual([['subscribe:trip', 'trip-a']]),
  );
  act(() => first.trigger('trip:subscribed', { tripId: 'trip-a' }));
  await waitFor(() =>
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ['trips', 'detail', 'route-alias'],
    }),
  );
  act(() => {
    first.trigger('disconnect');
    first.trigger('connect');
  });
  await waitFor(() => expect(subscriptions(first)).toHaveLength(2));
  expect(first.listeners.get('expense:added').size).toBe(1);
  mockAuth.tokens = {
    accessToken: 'fixture-token-a-rotated',
    refreshToken: 'fixture-rotated-refresh',
  };
  rerender({});
  const second = sockets[1];
  expect(first.removeAllListeners).toHaveBeenCalledTimes(1);
  expect(first.listeners.size).toBe(0);
  act(() => second.trigger('connect'));
  await waitFor(() =>
    expect(subscriptions(second)).toEqual([['subscribe:trip', 'trip-a']]),
  );
  expect(second.listeners.get('expense:added').size).toBe(1);
});

it('denied rooms do not rejoin on reconnect or reuse stale proof, and inactive or revoked rooms never subscribe', async () => {
  const { result, reset } = harness();
  const socket = sockets[0];
  act(() => {
    result.current.subscribeToTrip('trip-other', trip);
    result.current.subscribeToTrip('trip-a', {
      ...trip,
      members: [{ ...trip.members[0], isActive: false }],
    });
    result.current.subscribeToTrip('trip-a', trip);
    socket.trigger('connect');
  });
  await waitFor(() => expect(subscriptions(socket)).toHaveLength(1));
  act(() => socket.trigger('trip:subscription_denied', { tripId: 'trip-a' }));
  expect(reset).toHaveBeenCalledWith({
    queryKey: ['trips', 'detail', 'trip-a'],
  });
  act(() => {
    result.current.subscribeToTrip('trip-a', trip);
    socket.trigger('disconnect');
    socket.trigger('connect');
  });
  await act(async () => {});
  expect(subscriptions(socket)).toHaveLength(1);
  mockCanonical.mockRejectedValueOnce(
    Object.assign(new Error('revoked'), { statusCode: 403 }),
  );
  act(() =>
    result.current.subscribeToTrip('trip-a', {
      ...trip,
      members: [{ ...trip.members[0], joinedAt: '2026-12-26' }],
    }),
  );
  await act(async () => {});
  expect(subscriptions(socket)).toHaveLength(1);
});

it('local revocation removes desired room and suppresses delayed private trip event', async () => {
  const { result } = harness();
  const socket = sockets[0];
  act(() => {
    result.current.subscribeToTrip('trip-a', trip);
    socket.trigger('connect');
  });
  await waitFor(() => expect(subscriptions(socket)).toHaveLength(1));
  mockCanonical.mockRejectedValue(
    Object.assign(new Error('revoked'), { statusCode: 403 }),
  );
  act(() => notifyTripRevocation());
  await waitFor(() =>
    expect(socket.emit).toHaveBeenCalledWith('unsubscribe:trip', 'trip-a'),
  );
  act(() =>
    socket.trigger('settlement:request', { tripId: 'trip-a', amount: 42 }),
  );
  await act(async () => {});
  expect(mockAlert).not.toHaveBeenCalled();
  act(() => {
    socket.trigger('disconnect');
    socket.trigger('connect');
  });
  await act(async () => {});
  expect(subscriptions(socket)).toHaveLength(1);
});

it('account switch removes desired old rooms and old scheduled callbacks even when URL/token are identical', async () => {
  const { result, rerender, invalidate } = harness();
  const first = sockets[0];
  act(() => {
    result.current.subscribeToTrip('trip-a', trip);
    first.trigger('connect');
  });
  await waitFor(() => expect(subscriptions(first)).toHaveLength(1));
  const oldCallback = [...first.listeners.get('expense:added')][0] as Function;
  bindSyncAccount('bob');
  mockAuth.user = { _id: 'bob', firebaseUid: 'bob-fb' };
  rerender({});
  const second = sockets[1];
  act(() => second.trigger('connect'));
  await act(async () => {});
  expect(subscriptions(second)).toHaveLength(0);
  invalidate.mockClear();
  act(() => oldCallback({ tripId: 'trip-a', title: 'private old fixture' }));
  await act(async () => {});
  expect(invalidate).not.toHaveBeenCalled();
});

it('revoked or generic invalid identity does not refresh, only explicit expiry invokes canonical refresh', async () => {
  const { rerender } = harness();
  const first = sockets[0];
  act(() => first.trigger('session:invalidated', { reason: 'revoked' }));
  expect(first.disconnect).toHaveBeenCalled();
  expect(mockInvalidateSession).toHaveBeenCalledWith(
    'fixture-token-a',
    getSessionEpoch(),
  );
  expect(mockRefresh).not.toHaveBeenCalled();
  rerender({});
  expect(sockets).toHaveLength(1);
  mockAuth.tokens = {
    accessToken: 'fixture-new-auth',
    refreshToken: 'fixture-new-refresh',
  };
  rerender({});
  const second = sockets[1];
  act(() =>
    second.trigger(
      'connect_error',
      new Error('Session has expired. Please sign in again.'),
    ),
  );
  expect(mockRefresh).not.toHaveBeenCalled();
  mockAuth.tokens = {
    accessToken: 'fixture-expiring',
    refreshToken: 'fixture-expiry-refresh',
  };
  rerender({});
  const third = sockets[2];
  act(() => third.trigger('session:invalidated', { reason: 'expired' }));
  expect(mockRefresh).toHaveBeenCalledTimes(1);
  expect(mockRefresh).toHaveBeenCalledWith(
    'fixture-expiring',
    getSessionEpoch(),
  );
  act(() => third.trigger('session:invalidated', { reason: 'expired' }));
  expect(mockRefresh).toHaveBeenCalledTimes(1);
});

it('drops a deferred trip-event check from an earlier connection cycle even if the account and token stay the same', async () => {
  const { result } = harness();
  const socket = sockets[0];
  act(() => {
    result.current.subscribeToTrip('trip-a', trip);
    socket.trigger('connect');
  });
  await waitFor(() => expect(subscriptions(socket)).toHaveLength(1));
  let finish!: (value: string | null) => void;
  mockCanonical.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finish = resolve;
      }),
  );
  act(() =>
    socket.trigger('settlement:request', { tripId: 'trip-a', amount: 42 }),
  );
  await waitFor(() => expect(finish).toBeDefined());
  act(() => {
    socket.trigger('disconnect');
    socket.trigger('connect');
  });
  await act(async () => {
    finish(null);
  });
  expect(mockAlert).not.toHaveBeenCalled();
});

it('rejects unsafe update broadcasts and invalidates an old download prompt after reconnect', async () => {
  harness();
  const socket = sockets[0];
  const dialog = showConfirmDialog as jest.Mock;
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  try {
    act(() => socket.trigger('connect'));
    act(() =>
      socket.trigger('app:update_broadcast', { link: 'intent://evil' }),
    );
    expect(storage.setString).not.toHaveBeenCalled();
    expect(dialog).not.toHaveBeenCalled();
    act(() =>
      socket.trigger('app:update_broadcast', {
        link: 'https://wakeru.net/download',
      }),
    );
    expect(storage.setString).toHaveBeenCalledWith(
      'latest_app_update_link',
      'https://wakeru.net/download',
    );
    expect(dialog).toHaveBeenCalledTimes(1);
    const confirm = dialog.mock.calls[0][0].onConfirm;
    act(() => {
      socket.trigger('disconnect');
      socket.trigger('connect');
    });
    act(() => confirm());
    expect(open).not.toHaveBeenCalled();
    act(() =>
      socket.trigger('app:update_broadcast', {
        link: 'https://wakeru.net/download',
      }),
    );
    act(() => dialog.mock.calls[1][0].onConfirm());
    expect(open).toHaveBeenCalledWith('https://wakeru.net/download');
  } finally {
    open.mockRestore();
  }
});
