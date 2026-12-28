import { act, renderHook } from '@testing-library/react-native';
import { bindSyncAccount } from '../db/sessionEpoch';
import { useTripDetails } from '../components/trips/detail/useTripDetails';
import { usePlannerWorkspace } from '../components/trips/planner/sections/usePlannerWorkspace';

const mockTrip = {
  _id: 'trip-one',
  title: 'Weekend',
  createdBy: 'owner',
  startDate: '2026-04-01',
  endDate: '2026-04-03',
  members: [
    { userId: 'owner', role: 'owner', isActive: true, joinedAt: '2026-04-01' },
    {
      userId: 'member',
      role: 'member',
      isActive: true,
      joinedAt: '2026-04-02',
    },
  ],
  totalBudget: 1000,
  totalSpentBase: 250,
};
const mockArchive = jest.fn();
const mockSubscribe = jest.fn();
const mockUnsubscribe = jest.fn();
const mockConfirm = jest.fn();
const mockRequests = jest.fn(() => ({}));
let mockUser = 'owner';
let mockTab = 'Members';
let mockLoading = false;

jest.mock('../core/storage/MMKVStorage', () => ({
  MMKVStorage: { getString: jest.fn(), setItem: jest.fn() },
}));
jest.mock('../components/common/GlobalLoader', () => () => null);
jest.mock('../components/common/AppIcon', () => () => null);
jest.mock('../components/ui/GlassCard', () => ({}));
jest.mock('../components/ui/Badge', () => ({}));
jest.mock('../components/ui/EmptyState', () => ({}));
jest.mock('../components/ui', () => ({}));
jest.mock('../utils/tripImage', () => ({}));
jest.mock('../components/trips/detail/tripStyles', () => ({
  useStyles: () => ({}),
}));
jest.mock('../components/trips/planner/BookingCards', () => ({}));
jest.mock('../components/trips/planner/sections/plannerStyles', () => ({
  layoutStyles: () => ({}),
}));
jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({ colors: {} }),
}));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'trip-one', tab: mockTab }),
  useFocusEffect: jest.fn(),
}));
jest.mock('expo-clipboard', () => ({}));
jest.mock('expo-print', () => ({}));
jest.mock('expo-sharing', () => ({}));
jest.mock('expo-linear-gradient', () => ({}));
jest.mock('react-native-view-shot', () => ({}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({}),
}));
jest.mock('react-native-reanimated', () => ({}));
jest.mock('../hooks/useSocket', () => ({
  useSocket: () => ({
    subscribeToTrip: mockSubscribe,
    unsubscribeFromTrip: mockUnsubscribe,
  }),
}));
jest.mock('../stores/auth.store', () => ({
  useAuthStore: (selector?: (state: any) => any) => {
    const state = { user: { _id: mockUser } };
    return selector ? selector(state) : state;
  },
}));
jest.mock('../hooks', () => ({
  useTrip: () => ({ data: mockTrip }),
  useSettlement: () => ({}),
  useArrivalConcierge: () => ({}),
  useArchiveTrip: () => ({ mutate: mockArchive }),
  useUnarchiveTrip: () => ({}),
  useGenerateInvite: () => ({}),
  useAddTripMember: () => ({}),
  useSearchUsers: () => ({}),
  useInfiniteTripExpenses: () => ({}),
}));
jest.mock('../hooks/useJoinRequests', () => ({
  usePendingJoinRequests: (...args: []) => mockRequests(...args),
  useApproveJoinRequest: () => ({}),
  useRejectJoinRequest: () => ({}),
}));
jest.mock('../utils/dialog', () => ({
  showConfirmDialog: (params: unknown) => mockConfirm(params),
}));
jest.mock('../utils/haptics', () => ({
  haptics: { success: jest.fn(), medium: jest.fn() },
}));
jest.mock('../utils/toast', () => ({}));
jest.mock('../services/api', () => ({}));
jest.mock('@tanstack/react-query', () => ({ useQuery: () => ({}) }));
jest.mock('../hooks/useResponsive', () => ({ useResponsive: () => ({}) }));
jest.mock('../hooks/useAds', () => ({ useAds: () => ({}) }));
jest.mock('../hooks/useTrips', () => ({ useTrip: () => ({ data: mockTrip }) }));
jest.mock('../hooks/useReminders', () => ({
  useTripReminders: () => ({}),
  useCreateBudgetReminder: () => ({}),
}));
jest.mock('../hooks/useLocal', () => ({
  useBusinessDetail: () => ({}),
  useBusinessServices: () => ({}),
  useTravelerBookings: () => ({
    data: [
      { id: 'other-booking', tripId: 'other', notes: 'Weekend' },
      {
        id: 'actual-booking',
        reservation: {
          id: 'actual-reservation',
          bookingRequestId: 'actual-booking',
          tripId: 'trip-one',
        },
      },
      { id: 'forged', reservation: { tripId: 'trip-one' } },
    ],
  }),
}));
jest.mock('../hooks/useTravelPlan', () => ({
  usePlannerReadScope: () => ({ scope: null, token: null }),
  usePlannerAuxQuery: () => ({ data: undefined, isError: false }),
  useTravelPlan: () => ({
    isLoading: mockLoading,
    data: mockLoading
      ? null
      : {
          itinerary: [{}],
          checklist: [{ checked: true }],
          packingScopeVersion: 1,
          packingList: [
            {
              category: 'Essentials',
              items: [
                { name: 'Shared gear', scope: 'shared', checked: false },
                {
                  name: 'Personal gear',
                  scope: 'personal',
                  ownerUserId: 'member',
                  checked: true,
                },
                {
                  name: 'Other private gear',
                  scope: 'personal',
                  ownerUserId: 'owner',
                  checked: false,
                },
                {},
              ],
            },
          ],
          documents: [{}],
          importantContacts: [{}],
          notes: 'Saved',
        },
  }),
  usePlanMutations: () => ({}),
  useUrgentChecklistItems: () => ({}),
  useUpcomingFlights: () => ({}),
  useExpiringDocuments: () => ({}),
  useValidateTripActivation: () => ({}),
}));

it('retains named and numeric links, gates pending requests and confirms archive', () => {
  const view = renderHook(() => useTripDetails());
  expect(view.result.current.activeTab).toBe(4);
  expect(view.result.current.isTripAdmin).toBe(true);
  expect(mockSubscribe).toHaveBeenCalledWith('trip-one', mockTrip, 'trip-one');
  act(() => view.result.current.handleArchive?.());
  expect(mockArchive).not.toHaveBeenCalled();
  act(() => mockConfirm.mock.calls[0][0].onConfirm());
  expect(mockArchive).toHaveBeenCalledWith('trip-one', expect.any(Object));
  act(() => mockArchive.mock.calls[0][1].onSuccess());
  expect(view.result.current.showCompletionSheet).toBe(true);
  mockUser = 'member';
  mockTab = '1';
  view.rerender({});
  expect(view.result.current.activeTab).toBe(1);
  expect(mockRequests).toHaveBeenLastCalledWith('trip-one', false);
  view.unmount();
  expect(mockUnsubscribe).toHaveBeenCalledWith('trip-one');
}, 30000);

it('keeps six planner sections through loading and excludes title-only booking matches', () => {
  bindSyncAccount('member');
  mockLoading = true;
  const view = renderHook(() =>
    usePlannerWorkspace({ tripId: 'trip-one', initialTab: 'Documents' }),
  );
  expect(view.result.current.fallback).toBeTruthy();
  mockLoading = false;
  view.rerender({});
  expect(view.result.current.activeTab).toBe('Documents');
  expect(
    view.result.current.tabsWithBadges?.map(tab => [tab.id, tab.badge]),
  ).toEqual([
    ['Overview', 0],
    ['Itinerary', 1],
    ['Bookings', 1],
    ['Packing', 3],
    ['Documents', 1],
    ['Contacts', 1],
  ]);
  expect(view.result.current.notesText).toBe('Saved');
  act(() => view.result.current.setActiveTab?.('Packing'));
  expect(view.result.current.activeTab).toBe('Packing');
  view.unmount();
  bindSyncAccount(null);
}, 30000);
