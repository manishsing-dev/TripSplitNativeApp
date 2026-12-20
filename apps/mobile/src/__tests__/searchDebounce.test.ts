import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useSearchUsers as useUsersSearch } from '../hooks/useUsers';
import { useSearchUsers as useFriendsSearch } from '../hooks/useFriends';
import { useSearchUsers as useFeatureFriendsSearch } from '../features/friends/presentation/hooks/useFriends';
import { usersApi } from '../services/api/users.api';
import { friendsApi } from '../services/api/friends.api';
import { friendsApi as coreFriendsApi } from '../core/api/services/friends.api';

jest.mock('../services/api/users.api', () => ({
  usersApi: { searchUsers: jest.fn(async () => ({ data: { users: [] } })) },
}));
jest.mock('../services/api/friends.api', () => ({
  friendsApi: { searchUsers: jest.fn(async () => ({ data: { users: [] } })) },
}));
jest.mock('../core/api/services/friends.api', () => ({
  friendsApi: { searchUsers: jest.fn(async () => ({ data: { users: [] } })) },
}));
jest.mock('../stores/auth.store', () => ({
  useAuthStore: jest.fn(() => undefined),
}));
jest.mock('../utils/toast', () => ({ showToast: {} }));

const mockUsersSearch = jest.mocked(usersApi.searchUsers);
const mockFriendsSearch = jest.mocked(friendsApi.searchUsers);
const mockCoreFriendsSearch = jest.mocked(coreFriendsApi.searchUsers);

function makeWrapper() {
  const client = createTestQueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: React.PropsWithChildren) =>
    React.createElement(QueryClientProvider, { client }, children);
  return { client, wrapper };
}

describe('IMP-13: mobile shared user search debounce & AbortSignal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('useDebouncedValue returns immediately when delayMs <= 0 and debounces when positive', () => {
    const { result, rerender } = renderHook(
      ({ value, delay }: { value: string; delay: number }) =>
        useDebouncedValue(value, delay),
      { initialProps: { value: 'ab', delay: 0 } },
    );

    rerender({ value: 'abc', delay: 0 });
    expect(result.current).toBe('abc');

    act(() => {
      jest.advanceTimersByTime(0);
    });

    rerender({ value: 'abcd', delay: 300 });
    expect(result.current).toBe('abc');

    act(() => {
      jest.advanceTimersByTime(300);
    });
    expect(result.current).toBe('abcd');
  });

  it('debounces rapid typing and forwards AbortSignal in all three useSearchUsers hooks', async () => {
    // Use separate QueryClients because hooks/useFriends and features/friends/useFriends
    // share the ['friends', 'search', debouncedQuery] queryKey and deduplicate on one client.
    const usersCtx = makeWrapper();
    const friendsCtx = makeWrapper();
    const coreFriendsCtx = makeWrapper();

    const usersHook = renderHook(
      ({ q }: { q: string }) => useUsersSearch(q, 300),
      { initialProps: { q: 'a' }, wrapper: usersCtx.wrapper },
    );
    const friendsHook = renderHook(
      ({ q }: { q: string }) => useFriendsSearch(q, 300),
      { initialProps: { q: 'a' }, wrapper: friendsCtx.wrapper },
    );
    const coreFriendsHook = renderHook(
      ({ q }: { q: string }) => useFeatureFriendsSearch(q, 300),
      { initialProps: { q: 'a' }, wrapper: coreFriendsCtx.wrapper },
    );

    const rerenderAll = async (q: string) => {
      await act(async () => {
        usersHook.rerender({ q });
        friendsHook.rerender({ q });
        coreFriendsHook.rerender({ q });
      });
    };

    await rerenderAll('al');
    await rerenderAll('ali');
    await rerenderAll('alice');

    expect(mockUsersSearch).not.toHaveBeenCalled();
    expect(mockFriendsSearch).not.toHaveBeenCalled();
    expect(mockCoreFriendsSearch).not.toHaveBeenCalled();

    await act(async () => {
      jest.advanceTimersByTime(350);
    });
    await act(async () => {
      jest.runOnlyPendingTimers();
    });
    jest.useRealTimers();

    await waitFor(
      () => {
        expect(mockUsersSearch).toHaveBeenCalledTimes(1);
        expect(mockFriendsSearch).toHaveBeenCalledTimes(1);
        expect(mockCoreFriendsSearch).toHaveBeenCalledTimes(1);
      },
      { timeout: 2000 },
    );

    expect(mockUsersSearch.mock.calls[0][0]).toBe('alice');
    expect(mockUsersSearch.mock.calls[0][3]).toBeInstanceOf(AbortSignal);
    expect(mockFriendsSearch.mock.calls[0][0]).toBe('alice');
    expect(mockFriendsSearch.mock.calls[0][1]).toBeInstanceOf(AbortSignal);
    expect(mockCoreFriendsSearch.mock.calls[0][0]).toBe('alice');
    expect(mockCoreFriendsSearch.mock.calls[0][1]).toBeInstanceOf(AbortSignal);

    usersCtx.client.clear();
    friendsCtx.client.clear();
    coreFriendsCtx.client.clear();
  });
});
