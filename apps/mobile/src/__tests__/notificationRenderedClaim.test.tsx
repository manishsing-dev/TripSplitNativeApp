import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, act } from '@testing-library/react-native';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { bindSyncAccount } from '../db/sessionEpoch';

import NotificationsScreen from '../app/(app)/(tabs)/notifications';

const mockFetch = jest.fn();
const mockAction = jest.fn();
const mockRef = jest.fn();
jest.mock('../stores/region.store', () => {
  const state = { regionCode: 'IN', regionRevision: 0 };
  return {
    useRegionStore: Object.assign((selector: any) => selector(state), {
      getState: () => state,
    }),
  };
});
jest.mock('../hooks', () => {
  const { useNotifications } = require('../hooks/useNotifications');
  const mutation = () => ({ mutate: mockAction, isPending: false });
  return {
    useNotifications,
    useMarkAsRead: mutation,
    useMarkAllAsRead: mutation,
    useDeleteNotification: mutation,
    useClearAllNotifications: mutation,
  };
});
jest.mock('../services/api', () => ({
  notificationsApi: {
    getNotifications: (...args: any[]) => mockFetch(...args),
  },
  settlementsApi: {},
}));
jest.mock('../services/api/settlements.api', () => ({
  settlementsApi: { confirmTransaction: mockAction, rejectPayment: mockAction },
}));
jest.mock('../services/api/joinRequests.api', () => ({ joinRequestsApi: {} }));
jest.mock('../services/api/friends.api', () => ({ friendsApi: {} }));
jest.mock('../repositories/settlement.repository', () => ({}));
jest.mock('../hooks/useInvitations', () => ({
  useAcceptInvitation: () => ({ mutate: mockAction }),
  useDeclineInvitation: () => ({ mutate: mockAction }),
}));
jest.mock('../hooks/useFriends', () => ({
  useAcceptFriendRequest: () => ({ mutate: mockAction }),
  useDeclineFriendRequest: () => ({ mutate: mockAction }),
}));
jest.mock('../hooks/useResponsive', () => ({
  useResponsive: () => ({ isDesktop: false }),
}));
jest.mock('../hooks/useAds', () => ({ useAds: () => ({ isAdFree: true }) }));
jest.mock('../utils/insertAdsIntoList', () => ({
  insertAdsIntoList: (rows: any[]) => rows,
  isAdItem: () => false,
}));
jest.mock('../components/ads/SponsoredTripCard', () => ({
  SponsoredTripCard: () => null,
}));
jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({
    colors: new Proxy({}, { get: () => '#555555' }),
    spacing: {},
    isDark: false,
  }),
}));
jest.mock('../utils/toast', () => ({
  showToast: { info: jest.fn(), success: jest.fn(), fromError: jest.fn() },
}));
jest.mock('../utils/dialog', () => ({ showConfirmDialog: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { back: mockRef, push: mockRef },
  Stack: { Screen: () => null },
  useFocusEffect: () => {},
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../components/common/AppIcon', () => () => null);
jest.mock('../components/common/GlobalLoader', () => () => null);
jest.mock('../components/ui/GlobalBackground', () => ({
  GlobalBackground: ({ children }: any) => children,
}));
jest.mock('../components/ui/Card', () => ({
  Card: ({ children }: any) => children,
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
jest.mock('../components/ui/Badge', () => ({ Badge: () => null }));
jest.mock('../components/ui/TripTabs', () => ({ TripTabs: () => null }));
jest.mock('../components/ui/EmptyState', () => ({ EmptyState: () => null }));

const active = (id: string, claimId: string, label: string) => ({
  _id: id,
  userId: 'recipient',
  type: 'SETTLEMENT_REQUEST',
  title: `Claim ${label}`,
  message: 'Synthetic claim',
  isRead: false,
  isActionable: true,
  createdAt: '2026-12-26T10:00:00.000Z',
  data: { tripId: 'aaaaaaaaaaaaaaaaaaaaaaaa', transactionId: 'txn', claimId },
  actionButtons: [
    {
      action: 'confirm_payment',
      value: 'confirm',
      label: `Confirm ${label}`,
      style: 'primary',
    },
    {
      action: 'reject_payment',
      value: 'reject',
      label: `Reject ${label}`,
      style: 'danger',
    },
  ],
});
const old = active('old', 'claim-old', 'Old');
const newer = active('new', 'claim-new', 'New');
const terminal = {
  ...old,
  title: 'Withdrawn · Payment Claim Reversed',
  isRead: true,
  isActionable: false,
  actionButtons: [],
  data: {
    ...old.data,
    claimStatus: 'withdrawn',
    resolvedAt: '2026-12-26T10:01:00.000Z',
  },
};
const response = (rows: any[]) => ({
  success: true,
  data: {
    notifications: rows,
    unreadCount: rows.filter(r => !r.isRead).length,
    pagination: {
      total: rows.length,
      page: 1,
      limit: 50,
      pages: rows.length ? 1 : 0,
      hasMore: false,
    },
  },
});

it('WAK-13 rendered notification original buttons disappear while authoritative refresh runs, withdrawn remains read-only across stale replay and replacement still offers actions', async () => {
  bindSyncAccount('recipient', true);
  mockFetch.mockReset();
  mockAction.mockClear();
  const client = createTestQueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  mockFetch.mockResolvedValueOnce(response([old]));
  render(
    <QueryClientProvider client={client}>
      <NotificationsScreen />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByText('Confirm Old')).toBeTruthy());
  let complete!: (value: any) => void;
  mockFetch.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        complete = resolve;
      }),
  );
  let pending!: Promise<unknown>;
  await act(async () => {
    pending = client.invalidateQueries({
      queryKey: ['notifications', 'list'],
    });
  });
  await waitFor(() => expect(complete).toBeDefined());
  await waitFor(() => {
    expect(screen.queryByText('Confirm Old')).toBeNull();
    expect(screen.queryByText('Reject Old')).toBeNull();
  });
  await act(async () => {
    complete(response([terminal, newer]));
    await pending;
  });
  await waitFor(() =>
    expect(screen.getByText('Withdrawn · Payment Claim Reversed')).toBeTruthy(),
  );
  expect(screen.getByText('Confirm New')).toBeTruthy();
  expect(screen.queryByText('Confirm Old')).toBeNull();
  mockFetch.mockResolvedValueOnce(response([old, newer]));
  await act(async () => {
    await client.invalidateQueries({ queryKey: ['notifications', 'list'] });
  });
  await waitFor(() =>
    expect(screen.getByText(/Withdrawn · Payment Claim Reversed/)).toBeTruthy(),
  );
  expect(screen.queryByText('Reject Old')).toBeNull();
  expect(screen.getByText('Reject New')).toBeTruthy();
  expect(mockAction).not.toHaveBeenCalled();
  client.clear();
  bindSyncAccount(null, true);
});
