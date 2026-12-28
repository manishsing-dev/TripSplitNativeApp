import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  render,
  screen,
  within,
  waitFor,
  act,
  fireEvent,
} from '@testing-library/react-native';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { bindSyncAccount, getSessionEpoch } from '../db/sessionEpoch';
import { openUPIApp } from '../utils/upi';
import { showConfirmDialog } from '../utils/dialog';
import { queryKeys } from '../hooks/queryKeys';
import SettlementTab from '../components/trips/SettlementTab';
import SettlementScreen from '../app/(app)/settlements/[tripId]';
import { isVerifiedSettlementSnapshot } from '../utils/settlementState';

const tripId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const mockGetSettlement = jest.fn();
let mockUser: any;
let mockExpense: any;
let mockHistory: any[];
let mockCalculating = false;
const mockAction = jest.fn();
const mockReadPayerReceipt = jest.fn(async () => null as any);
const mockReadLiveLink = jest.fn();
let mockUpiPrimary: (() => void) | undefined;
const mockRefetch = jest.fn(async () => ({}));
const mockNoop = jest.fn();
const mockTrip = {
  _id: tripId,
  title: 'Synthetic trip',
  baseCurrency: 'INR',
  createdBy: 'admin',
  members: [
    {
      userId: 'owner',
      role: 'member',
      isActive: true,
      displayName: 'Same Name',
    },
    { userId: 'member', role: 'member', isActive: true, displayName: 'Member' },
    {
      userId: 'admin',
      role: 'admin',
      isActive: true,
      displayName: 'Same Name',
    },
  ],
  stops: [],
};
jest.mock('../services/api', () => ({
  settlementsApi: {
    getSettlement: (...args: any[]) => mockGetSettlement(...args),
  },
}));
jest.mock('../services/api/settlements.api', () => ({
  settlementsApi: {
    exportSettlement: jest.fn(),
    readSinglePaymentReview: (...args: any[]) =>
      (mockReadPayerReceipt as any)(...args),
  },
}));
jest.mock('../repositories/settlement.repository', () => ({
  settlementRepository: { reconcileServerSettlement: jest.fn(async () => {}) },
}));
jest.mock('../utils/notificationClaims', () => ({
  closeKnownNotificationClaim: jest.fn(),
}));
jest.mock('../hooks', () => {
  const { useSettlement } = require('../hooks/useSettlements');
  const mutation = () => ({ mutate: mockAction, isPending: false });
  return {
    useSettlement,
    useCalculateSettlement: () => ({
      mutate: mockAction,
      isPending: mockCalculating,
    }),
    usePaymentLink: mutation,
    useConfirmPayment: mutation,
    useConfirmTransaction: mutation,
    useDisputePayment: mutation,
    useSettleSingle: mutation,
    useRejectPayment: mutation,
    useRevertPayment: mutation,
    useRemindPayer: mutation,
    useSettleAll: mutation,
    useTrip: () => ({ data: mockTrip }),
    useTripSummary: () => ({ data: { members: [] }, refetch: mockRefetch }),
    useInfiniteTripExpenses: () => ({
      data: { pages: [{ expenses: mockExpense ? [mockExpense] : [] }] },
      refetch: mockRefetch,
      hasNextPage: false,
      fetchNextPage: mockNoop,
    }),
    useSettlementHistory: () => ({ data: mockHistory, refetch: mockRefetch }),
  };
});
jest.mock('../stores/region.store', () => {
  const state = { regionCode: 'IN', regionRevision: 0 };
  return {
    useRegionStore: Object.assign((selector: any) => selector(state), {
      getState: () => state,
    }),
  };
});
jest.mock('../hooks/useReminders', () => ({
  useCreateSettlementReminder: () => ({ mutate: mockAction, isPending: false }),
}));
jest.mock('../hooks/useSocket', () => ({
  useSocket: () => ({
    subscribeToTrip: mockNoop,
    unsubscribeFromTrip: mockNoop,
  }),
}));
jest.mock('../hooks/useGlobalStyles', () => ({ useGlobalStyles: () => ({}) }));
jest.mock('../stores/auth.store', () => ({
  useAuthStore: () => ({ user: mockUser }),
}));
jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({
    colors: new Proxy({}, { get: () => '#555555' }),
    spacing: {},
    isDark: false,
  }),
}));
jest.mock('../utils/dialog', () => ({
  appAlert: jest.fn(),
  showConfirmDialog: jest.fn(),
}));
jest.mock('../utils/haptics', () => ({
  haptics: { selection: jest.fn(), warning: jest.fn(), success: jest.fn() },
}));
jest.mock('../utils/upi', () => ({ openUPIApp: jest.fn() }));
jest.mock('../services/liveSettlementPaymentLink', () => ({
  isCurrentPaymentHandoff: (epoch: number) => {
    const session = require('../db/sessionEpoch');
    return session.hasSyncAccount() && session.getSessionEpoch() === epoch;
  },
  reviewPaymentLinkTransaction: jest.requireActual(
    '../services/liveSettlementPaymentLink',
  ).reviewPaymentLinkTransaction,
  readLiveSettlementPaymentLink: (...args: any[]) => mockReadLiveLink(...args),
}));
jest.mock('../utils/toast', () => ({
  showToast: { info: jest.fn(), success: jest.fn(), fromError: jest.fn() },
}));
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn() },
  useLocalSearchParams: () => ({ tripId: 'aaaaaaaaaaaaaaaaaaaaaaaa' }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('react-native-reanimated', () => {
  const { View, Pressable } = require('react-native');
  const animation: any = {};
  for (const name of ['duration', 'delay', 'springify', 'damping'])
    animation[name] = () => animation;
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: (_c: unknown) => Pressable },
    FadeIn: animation,
    FadeInDown: animation,
    Layout: animation,
    useSharedValue: (value: unknown) => ({ value }),
    withSpring: (value: unknown) => value,
  };
});
jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: any) => children,
}));
jest.mock('../components/common/GlobalLoader', () => () => null);
jest.mock('../components/common/AppIcon', () => () => null);
jest.mock('../components/ui/GlobalBackground', () => ({
  GlobalBackground: ({ children }: any) => children,
}));
jest.mock('../components/ui/Card', () => ({
  Card: ({ children }: any) => children,
}));
jest.mock('../components/ui/BottomSheet', () => ({
  BottomSheet: ({ visible, title, children }: any) => {
    const { View: V, Text } = require('react-native');
    return visible && title === 'Settlement Timeline' ? (
      <V>
        <Text>{title}</Text>
        {children}
      </V>
    ) : null;
  },
}));
jest.mock('../components/ui/CenterDialog', () => ({
  CenterDialog: ({
    visible,
    title,
    description,
    primaryAction,
    children,
    testID,
  }: any) => {
    const { View: V, Text, Pressable } = require('react-native');
    if (visible && title === 'Open UPI App')
      mockUpiPrimary = primaryAction?.onPress;
    return visible ? (
      <V testID={testID}>
        <Text>{title}</Text>
        {description && <Text>{description}</Text>}
        {children}
        {primaryAction && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={primaryAction.label}
            disabled={primaryAction.disabled}
            onPress={primaryAction.onPress}
          >
            <Text>{primaryAction.label}</Text>
          </Pressable>
        )}
      </V>
    ) : null;
  },
}));
jest.mock('../components/ui/Avatar', () => ({ Avatar: () => null }));
jest.mock('../components/ui/Badge', () => ({
  Badge: ({ label }: any) => {
    const { Text } = require('react-native');
    return <Text>{label}</Text>;
  },
}));
jest.mock('../components/ui/EmptyState', () => ({
  EmptyState: ({ title, description }: any) => {
    const { Text, View: V } = require('react-native');
    return (
      <V>
        <Text>{title}</Text>
        <Text>{description}</Text>
      </V>
    );
  },
}));

const txn = (amount: number, status = 'pending') => ({
  _id: 'txn',
  id: 'txn',
  from: 'member',
  to: 'owner',
  fromName: 'Member',
  toName: 'Same Name',
  amountBase: amount,
  baseCurrency: 'INR',
  status,
  claimId: status === 'initiated' ? 'claim_fixture' : null,
  version: 1,
});
const snapshot = (transactions: any[], isStale = false) => ({
  tripId,
  baseCurrency: 'INR',
  isStale,
  transactions,
});
const response = (transactions: any[], isStale = false) => ({
  success: true,
  data: { settlement: snapshot(transactions, isStale), summary: { isStale } },
});
const pair = (client: ReturnType<typeof createTestQueryClient>) => (
  <QueryClientProvider client={client}>
    <View testID="embedded">
      <SettlementTab tripId={tripId} />
    </View>
    <View testID="standalone">
      <SettlementScreen />
    </View>
  </QueryClientProvider>
);
const pane = (id: string) => within(screen.getByTestId(id));
const client = () =>
  createTestQueryClient({ defaultOptions: { queries: { retry: false } } });
beforeEach(() => {
  bindSyncAccount('owner', true);
  mockUser = {
    _id: 'owner',
    firebaseUid: 'owner-fb',
    displayName: 'Same Name',
  };
  mockExpense = null;
  mockHistory = [];
  mockCalculating = false;
  mockGetSettlement.mockReset();
  mockAction.mockClear();
  jest.mocked(router.push).mockClear();
  mockReadPayerReceipt.mockReset();
  mockReadPayerReceipt.mockResolvedValue(null);
  mockReadLiveLink.mockReset();
  mockUpiPrimary = undefined;
  jest.mocked(openUPIApp).mockReset().mockResolvedValue(true);
  jest.mocked(showConfirmDialog).mockClear();
});
afterEach(() => bindSyncAccount(null, true));

it('WAK-SET-LOADING-001 exact ₹900 70/30 stale verified empty: both rendered panels show loading until ₹270, true empty only after successful fresh response', async () => {
  const qc = client();
  qc.setQueryData(queryKeys.settlements.detail(tripId), {
    ...response([]).data,
    canonicalTripId: tripId,
  });
  mockExpense = {
    _id: 'expense-900',
    title: 'Synthetic Transport',
    category: 'transport',
    amountBase: 900,
    paidBy: 'owner',
    date: '2026-12-26T10:00:00.000Z',
    splits: [
      { userId: 'owner', amountBase: 630, isPaid: true },
      { userId: 'member', amountBase: 270, isPaid: false },
    ],
  };
  let resolve!: (v: any) => void;
  mockGetSettlement.mockImplementationOnce(
    () =>
      new Promise(r => {
        resolve = r;
      }),
  );
  // Same invalidated query as an expense save triggers. No actual expense/payment is sent.
  await qc.invalidateQueries({
    queryKey: queryKeys.settlements.detail(tripId),
  });
  render(pair(qc));
  await waitFor(() => expect(resolve).toBeDefined());
  expect(
    pane('embedded').getByText('Calculating optimal settlements...'),
  ).toBeTruthy();
  expect(
    pane('standalone').getByText(
      'Computing debt-minimization settlement paths…',
    ),
  ).toBeTruthy();
  expect(screen.queryByText('Everyone is Settled!')).toBeNull();
  expect(screen.queryByText('All Balances Settled')).toBeNull();
  await act(async () => resolve(response([txn(270)])));
  await waitFor(() =>
    expect(pane('embedded').getAllByText(/₹\s*270/).length).toBeGreaterThan(0),
  );
  expect(pane('standalone').getAllByText(/₹\s*270/).length).toBeGreaterThan(0);
  expect(pane('embedded').getByText('1 settlements remain.')).toBeTruthy();
  expect(screen.queryByText('All Balances Settled')).toBeNull();
  mockGetSettlement.mockResolvedValueOnce(response([]));
  await act(async () => {
    await qc.invalidateQueries({
      queryKey: queryKeys.settlements.detail(tripId),
    });
  });
  await waitFor(() =>
    expect(pane('embedded').getByText('Everyone is Settled!')).toBeTruthy(),
  );
  expect(pane('standalone').getByText('All Balances Settled')).toBeTruthy();
  expect(mockAction).not.toHaveBeenCalled();
  qc.clear();
});

it('WAK-36 both native entry points show only explicit contribution links and never use current balance as old claim amount', async () => {
  const qc = client();
  mockExpense = {
    _id: 'expense-900',
    id: 'expense-900',
    tripId: tripId,
    title: 'Verified synthetic link',
    category: 'transport',
    amountBase: 900,
    baseCurrency: 'INR',
    paidBy: 'owner',
    date: '2026-12-26T10:00:00.000Z',
    splits: [{ userId: 'member', amountBase: 270, isPaid: false }],
  };
  mockHistory = [
    {
      _id: 'h-known',
      action: 'payment_reverted',
      actorName: 'Fixture',
      amount: 150,
      timestamp: '2026-12-26T10:00:00.000Z',
    },
    {
      _id: 'h-unknown',
      action: 'payment_reverted',
      actorName: 'Fixture',
      timestamp: '2026-12-26T10:00:00.000Z',
    },
  ];
  mockGetSettlement.mockResolvedValueOnce(response([txn(270)]));
  render(pair(qc));
  await waitFor(() =>
    expect(
      pane('standalone').getByTestId('settlement-breakdown-txn'),
    ).toBeTruthy(),
  );
  for (const id of ['embedded', 'standalone']) {
    fireEvent.press(pane(id).getByTestId('settlement-breakdown-txn'));
    expect(
      pane(id).getByText(
        'The server has not provided verified expense links for this transfer.',
      ),
    ).toBeTruthy();
    expect(pane(id).queryByText('Verified synthetic link')).toBeNull();
  }
  mockGetSettlement.mockResolvedValueOnce(
    response([
      { ...txn(270), settledExpenseIds: ['expense-900', 'missing-expense'] },
    ]),
  );
  await act(async () => {
    await qc.invalidateQueries({
      queryKey: queryKeys.settlements.detail(tripId),
    });
  });
  for (const id of ['embedded', 'standalone']) {
    await waitFor(() =>
      expect(pane(id).getByText('Verified synthetic link')).toBeTruthy(),
    );
    expect(
      pane(id).getByText(
        '1 of 2 linked expenses loaded. Some linked details are unavailable.',
      ),
    ).toBeTruthy();
    fireEvent.press(
      pane(id).getByRole('link', {
        name: 'Open linked expense Verified synthetic link',
      }),
    );
    expect(router.push).toHaveBeenCalledWith('/(app)/expenses/expense-900');

    fireEvent.press(
      pane(id).getByRole('button', { name: 'Settlement history' }),
    );
    expect(pane(id).getByText('Amount unavailable')).toBeTruthy();
    expect(pane(id).getByText(/₹\s*150/)).toBeTruthy();
  }
  expect(mockAction).not.toHaveBeenCalled();
  qc.clear();
});

it('WAK-02 ₹200 equal split renders ₹100 pending, then sent, then completed with no pending action for payer', async () => {
  mockUser = { _id: 'member', firebaseUid: 'member-fb', displayName: 'Member' };
  bindSyncAccount('member', true);
  const qc = client();
  mockGetSettlement.mockResolvedValueOnce(response([txn(100)]));
  render(pair(qc));
  await waitFor(() =>
    expect(pane('embedded').getByText('Pending')).toBeTruthy(),
  );
  expect(pane('embedded').getByText('1 settlements remain.')).toBeTruthy();
  expect(
    pane('standalone').getByText('YOUR OUTGOING PAYMENTS (1)'),
  ).toBeTruthy();
  mockGetSettlement.mockResolvedValueOnce(response([txn(100, 'initiated')]));
  await act(async () => {
    await qc.invalidateQueries({
      queryKey: queryKeys.settlements.detail(tripId),
    });
  });
  await waitFor(() => expect(pane('embedded').getByText('Sent')).toBeTruthy());
  expect(
    pane('standalone').getByText('Sent (Pending Confirmation)'),
  ).toBeTruthy();
  expect(pane('standalone').getByText('Undo')).toBeTruthy();
  mockGetSettlement.mockResolvedValueOnce(response([txn(100, 'confirmed')]));
  await act(async () => {
    await qc.invalidateQueries({
      queryKey: queryKeys.settlements.detail(tripId),
    });
  });
  await waitFor(() =>
    expect(
      pane('standalone').getByText('COMPLETED TRANSFERS (1)'),
    ).toBeTruthy(),
  );
  expect(pane('embedded').getAllByText('Completed').length).toBeGreaterThan(0);
  expect(screen.queryByText('Undo')).toBeNull();
  expect(screen.queryByText('Confirm Receipt')).toBeNull();
  expect(screen.queryByText('1 settlements remain.')).toBeNull();
  expect(mockAction).not.toHaveBeenCalled();
  qc.clear();
});

it.each([
  ['owner', true],
  ['admin', false],
])(
  'WAK-02/10 role %s exact canonical identity despite same display name, confirmed hides actions',
  async (id, canReceive) => {
    mockUser = { _id: id, firebaseUid: id + '-fb', displayName: 'Same Name' };
    bindSyncAccount(id, true);
    const qc = client();
    mockGetSettlement.mockResolvedValueOnce(response([txn(100, 'initiated')]));
    render(pair(qc));
    await waitFor(() =>
      expect(pane('embedded').getByText('Sent')).toBeTruthy(),
    );
    expect(!!pane('embedded').queryByText('Confirm Receipt')).toBe(canReceive);
    expect(pane('standalone').queryByText('Undo')).toBeNull();
    expect(pane('standalone').queryByText('Revert')).toBeNull();
    expect(
      !!pane('standalone').queryByText(/INCOMING PAYMENTS TO CONFIRM/),
    ).toBe(canReceive);
    mockGetSettlement.mockResolvedValueOnce(response([txn(100, 'confirmed')]));
    await act(async () => {
      await qc.invalidateQueries({
        queryKey: queryKeys.settlements.detail(tripId),
      });
    });
    await waitFor(() =>
      expect(
        pane('standalone').getByText('COMPLETED TRANSFERS (1)'),
      ).toBeTruthy(),
    );
    expect(screen.queryByText('Confirm Receipt')).toBeNull();
    expect(screen.queryByText('Undo')).toBeNull();
    expect(screen.queryByText('Revert')).toBeNull();
    expect(mockAction).not.toHaveBeenCalled();
    qc.clear();
  },
);
it('a stale successful empty or malformed row cannot be shown as verified zero, and populated trip identity is accepted', async () => {
  expect(
    isVerifiedSettlementSnapshot(
      { ...snapshot([]), tripId: { _id: tripId, title: 'fixture' } },
      tripId,
    ),
  ).toBe(true);
  expect(isVerifiedSettlementSnapshot(snapshot([], true), tripId)).toBe(false);
  expect(
    isVerifiedSettlementSnapshot(
      snapshot([{ ...txn(270), amountBase: NaN }]),
      tripId,
    ),
  ).toBe(false);
  expect(
    isVerifiedSettlementSnapshot(
      snapshot([{ ...txn(270), status: 'unknown' }]),
      tripId,
    ),
  ).toBe(false);
  expect(
    isVerifiedSettlementSnapshot(
      snapshot([{ ...txn(270), from: undefined }]),
      tripId,
    ),
  ).toBe(false);
  const qc = client();
  mockGetSettlement.mockResolvedValueOnce(response([], true));
  render(pair(qc));
  await waitFor(() =>
    expect(
      screen.getAllByText(
        'Settlement balances are unavailable. They are not confirmed as zero.',
      ),
    ).toHaveLength(2),
  );
  expect(screen.queryByText('Everyone is Settled!')).toBeNull();
  expect(screen.queryByText('All Balances Settled')).toBeNull();
  qc.clear();
});

it('explicit calculate pending with a cached verified empty cannot render settled claims', () => {
  const qc = client();
  qc.setQueryData(queryKeys.settlements.detail(tripId), {
    ...response([]).data,
    canonicalTripId: tripId,
  });
  mockCalculating = true;
  const rendered = render(pair(qc));
  expect(
    pane('embedded').getByText('Calculating optimal settlements...'),
  ).toBeTruthy();
  expect(
    pane('standalone').getByText(
      'Computing debt-minimization settlement paths…',
    ),
  ).toBeTruthy();
  expect(screen.queryByText('Everyone is Settled!')).toBeNull();
  mockCalculating = false;
  rendered.rerender(pair(qc));
  expect(pane('embedded').getByText('Everyone is Settled!')).toBeTruthy();
  expect(pane('standalone').getByText('All Balances Settled')).toBeTruthy();
  expect(mockAction).not.toHaveBeenCalled();
  qc.clear();
});

it('stale reviewed Revert modal refuses replacement claim/version, current exact review dispatches only mocked exact body', async () => {
  mockUser = { _id: 'member', firebaseUid: 'member-fb', displayName: 'Member' };
  bindSyncAccount('member', true);
  const qc = client();
  const reviewed = txn(100, 'initiated');
  mockGetSettlement.mockResolvedValueOnce(response([reviewed]));
  render(pair(qc));
  await waitFor(() =>
    expect(pane('standalone').getByText('Undo')).toBeTruthy(),
  );
  fireEvent.press(pane('standalone').getByText('Undo'));
  expect(screen.getByText('Undo Payment Claim?')).toBeTruthy();
  mockGetSettlement.mockResolvedValueOnce(
    response([{ ...reviewed, claimId: 'claim_replacement', version: 2 }]),
  );
  fireEvent.press(screen.getByText('Revert'));
  await waitFor(() => expect(mockGetSettlement).toHaveBeenCalledTimes(2));
  await waitFor(() =>
    expect(pane('standalone').getByText('Undo')).toBeTruthy(),
  );
  expect(mockAction).not.toHaveBeenCalled();
  fireEvent.press(pane('standalone').getByText('Undo'));
  mockGetSettlement.mockResolvedValueOnce(
    response([{ ...reviewed, claimId: 'claim_replacement', version: 2 }]),
  );
  fireEvent.press(screen.getByText('Revert'));
  await waitFor(() =>
    expect(mockAction).toHaveBeenCalledWith(
      {
        tripId,
        transactionId: 'txn',
        claimId: 'claim_replacement',
        version: 2,
      },
      expect.any(Object),
    ),
  );
  qc.clear();
});

it('reviewed partial payer modal dispatches only fresh exact version and locks amount on same uncertain retry', async () => {
  mockUser = { _id: 'member', firebaseUid: 'member-fb', displayName: 'Member' };
  bindSyncAccount('member', true);
  const qc = client();
  const current = txn(100);
  mockGetSettlement.mockResolvedValueOnce(response([current]));
  render(pair(qc));
  await waitFor(() =>
    expect(pane('standalone').getByText('Report Payment')).toBeTruthy(),
  );
  fireEvent.press(pane('standalone').getByText('Report Payment'));
  const input = await screen.findByLabelText('Payment amount (INR)');
  fireEvent.changeText(input, '12.34');
  mockGetSettlement.mockResolvedValueOnce(response([current]));
  fireEvent.press(screen.getByRole('button', { name: 'Send payment claim' }));
  await waitFor(() => expect(mockAction).toHaveBeenCalledTimes(1));
  const first = mockAction.mock.calls[0];
  expect(first[0]).toEqual({
    tripId,
    transactionId: 'txn',
    review: { version: 1, claimId: null, currency: 'INR', balance: 100 },
    partialAmount: 12.34,
  });
  act(() => first[1].onSettled());
  await waitFor(() =>
    expect(screen.getByLabelText('Payment amount (INR)').props.editable).toBe(
      false,
    ),
  );
  fireEvent.changeText(screen.getByLabelText('Payment amount (INR)'), '50');
  expect(screen.getByLabelText('Payment amount (INR)').props.value).toBe(
    '12.34',
  );
  fireEvent.press(screen.getByRole('button', { name: 'Retry exact claim' }));
  await waitFor(() => expect(mockAction).toHaveBeenCalledTimes(2));
  expect(mockAction.mock.calls[1][0]).toEqual(first[0]);
  expect(mockGetSettlement).toHaveBeenCalledTimes(2);
  qc.clear();
});

it('stale payer review detects new current balance/version before any mutation', async () => {
  mockUser = { _id: 'member', firebaseUid: 'member-fb', displayName: 'Member' };
  bindSyncAccount('member', true);
  const qc = client();
  mockGetSettlement.mockResolvedValueOnce(response([txn(100)]));
  render(pair(qc));
  await waitFor(() =>
    expect(pane('standalone').getByText('Report Payment')).toBeTruthy(),
  );
  fireEvent.press(pane('standalone').getByText('Report Payment'));
  await screen.findByLabelText('Payment amount (INR)');
  mockGetSettlement.mockResolvedValueOnce(
    response([{ ...txn(50), version: 2 }]),
  );
  fireEvent.press(screen.getByRole('button', { name: 'Send payment claim' }));
  await waitFor(() => expect(mockGetSettlement).toHaveBeenCalledTimes(2));
  await waitFor(() =>
    expect(screen.queryByLabelText('Payment amount (INR)')).toBeNull(),
  );
  expect(mockAction).not.toHaveBeenCalled();
  qc.clear();
});

it('payer modal restores exact saved reviewed amount from durable receipt after reopen', async () => {
  mockUser = { _id: 'member', firebaseUid: 'member-fb', displayName: 'Member' };
  bindSyncAccount('member', true);
  const qc = client();
  mockReadPayerReceipt.mockResolvedValueOnce({ partialAmount: 33.33 });
  mockGetSettlement.mockResolvedValueOnce(response([txn(100)]));
  render(pair(qc));
  await waitFor(() =>
    expect(pane('standalone').getByText('Report Payment')).toBeTruthy(),
  );
  fireEvent.press(pane('standalone').getByText('Report Payment'));
  const input = await screen.findByLabelText('Payment amount (INR)');
  expect(input.props.value).toBe('33.33');
  expect(input.props.editable).toBe(false);
  fireEvent.press(screen.getByRole('button', { name: 'Retry exact claim' }));
  expect(mockAction).toHaveBeenCalledWith(
    {
      tripId,
      transactionId: 'txn',
      review: { version: 1, claimId: null, currency: 'INR', balance: 100 },
      partialAmount: 33.33,
    },
    expect.any(Object),
  );
  expect(mockGetSettlement).toHaveBeenCalledTimes(1);
  qc.clear();
});

it('standalone and embedded UPI modal callbacks cannot reauthorize or open a prior account link', async () => {
  mockUser = { _id: 'member', firebaseUid: 'member-fb', displayName: 'Member' };
  bindSyncAccount('member', true);
  const qc = client();
  mockGetSettlement.mockResolvedValueOnce(response([txn(100)]));
  render(pair(qc));
  await waitFor(() =>
    expect(pane('standalone').getByText('Pay via UPI')).toBeTruthy(),
  );
  const data = { upiDeepLink: 'upi://pay?pa=fixture%40upi&am=100.00&cu=INR' };
  fireEvent.press(pane('standalone').getByText('Pay via UPI'));
  const stand = mockAction.mock.calls[0];
  act(() => stand[1].onSuccess(data));
  expect(screen.getByText('Open UPI App')).toBeTruthy();
  const primary = mockUpiPrimary!;
  expect(typeof primary).toBe('function');
  fireEvent.press(pane('embedded').getByText('Pay via UPI'));
  const embedded = mockAction.mock.calls[1];
  act(() => embedded[1].onSuccess(data));
  const confirm = jest.mocked(showConfirmDialog).mock.calls.at(-1)![0]
    .onConfirm!;
  act(() => bindSyncAccount('different-account', true));
  act(() => {
    primary();
    confirm();
  });
  expect(screen.queryByText('Open UPI App')).toBeNull();
  expect(mockReadLiveLink).not.toHaveBeenCalled();
  expect(openUPIApp).not.toHaveBeenCalled();
  qc.clear();
});

it('current payer confirms one freshly reverified matching link only, then cannot duplicate handoff', async () => {
  mockUser = { _id: 'member', firebaseUid: 'member-fb', displayName: 'Member' };
  bindSyncAccount('member', true);
  const epoch = getSessionEpoch();
  const qc = client();
  mockGetSettlement.mockResolvedValueOnce(response([txn(100)]));
  render(pair(qc));
  await waitFor(() =>
    expect(pane('standalone').getByText('Pay via UPI')).toBeTruthy(),
  );
  const data = { upiDeepLink: 'upi://pay?pa=fixture%40upi&am=100.00&cu=INR' };
  mockReadLiveLink.mockResolvedValue(data);
  fireEvent.press(pane('standalone').getByText('Pay via UPI'));
  act(() => mockAction.mock.calls[0][1].onSuccess(data));
  const primary = mockUpiPrimary!;
  expect(typeof primary).toBe('function');
  act(() => {
    primary();
    primary();
  });
  await waitFor(() => expect(openUPIApp).toHaveBeenCalledTimes(1));
  expect(mockReadLiveLink).toHaveBeenCalledWith(
    tripId,
    'txn',
    { currency: 'INR', amountMinor: 10000 },
    epoch,
    data.upiDeepLink,
  );
  expect(openUPIApp).toHaveBeenCalledWith(data.upiDeepLink);
  qc.clear();
});

it('PROD-03 both settlement entry points explain a partial reported claim without recording payment', async () => {
  const qc = client();
  mockGetSettlement.mockResolvedValueOnce(
    response([{ ...txn(300, 'initiated'), claimedAmountBase: 150 }]),
  );
  render(pair(qc));
  await waitFor(() =>
    expect(
      pane('standalone').getByTestId('settlement-breakdown-txn'),
    ).toBeTruthy(),
  );
  for (const id of ['embedded', 'standalone']) {
    fireEvent.press(pane(id).getByTestId('settlement-breakdown-txn'));
    expect(pane(id).getByText('Outstanding balance')).toBeTruthy();
    expect(pane(id).getByText('Reported, not confirmed')).toBeTruthy();
    expect(pane(id).getByText('Balance outside this claim')).toBeTruthy();
    expect(pane(id).getByText('INR 300.00')).toBeTruthy();
    expect(pane(id).getAllByText('INR 150.00')).toHaveLength(2);
  }
  expect(mockAction).not.toHaveBeenCalled();
  qc.clear();
});

it('embedded reminder requires explicit confirmation for the exact outstanding transfer', async () => {
  const qc = client();
  mockGetSettlement.mockResolvedValueOnce(response([txn(100)]));
  render(pair(qc));
  await waitFor(() =>
    expect(pane('embedded').getByText('Remind')).toBeTruthy(),
  );
  fireEvent.press(pane('embedded').getByText('Remind'));
  expect(mockAction).not.toHaveBeenCalled();
  const review = jest.mocked(showConfirmDialog).mock.calls.at(-1)![0];
  expect(review.message).toContain('INR 100');
  act(() => review.onConfirm!());
  expect(mockAction).toHaveBeenCalledWith(
    {
      toUserId: 'member',
      amount: 100,
      currency: 'INR',
      tripId,
      transactionId: 'txn',
    },
    expect.any(Object),
  );
  mockAction.mockClear();
  fireEvent.press(pane('embedded').getByText('Remind'));
  const stale = jest.mocked(showConfirmDialog).mock.calls.at(-1)![0].onConfirm!;
  act(() => bindSyncAccount('another-account', true));
  act(() => stale());
  expect(mockAction).not.toHaveBeenCalled();
  qc.clear();
});
