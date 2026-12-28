import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { bindSyncAccount } from '../db/sessionEpoch';

const mockGetTravelPlan = jest.fn();
const mockPlanCache = new Map<string, string>();
const mockMMKV = new Map<string, string>();
const mockGetUrgentChecklistItems = jest.fn();
const mockGetUpcomingFlights = jest.fn();
const mockGetExpiringDocuments = jest.fn();
const mockGetBudgetAnalysis = jest.fn();
const mockUpdateItinerary = jest.fn();
const mockToastError = jest.fn();

jest.mock('../services/api/trips.api', () => ({
  tripsApi: {
    getTravelPlan: (...args: any[]) => mockGetTravelPlan(...args),
    updateItineraryDay: (...args: any[]) => mockUpdateItinerary(...args),
    getUrgentChecklistItems: (...args: any[]) =>
      mockGetUrgentChecklistItems(...args),
    getUpcomingFlights: (...args: any[]) => mockGetUpcomingFlights(...args),
    getExpiringDocuments: (...args: any[]) => mockGetExpiringDocuments(...args),
    getBudgetAnalysis: (...args: any[]) => mockGetBudgetAnalysis(...args),
  },
}));
jest.mock('../services/api', () => ({
  tripsApi: {
    getTravelPlan: (...args: any[]) => mockGetTravelPlan(...args),
    updateItineraryDay: (...args: any[]) => mockUpdateItinerary(...args),
    getBudgetAnalysis: (...args: any[]) => mockGetBudgetAnalysis(...args),
  },
}));
jest.mock('../hooks/useTrips', () => ({
  useTrip: () => ({
    data: {
      _id: 'trip-1',
      id: 'trip-1',
      status: 'planning',
      baseCurrency: 'INR',
      isArchived: false,
      members: [{ userId: 'planner-owner', role: 'owner', isActive: true }],
    },
  }),
}));
jest.mock('../hooks/useReminders', () => ({
  useTripReminders: () => ({ data: [], isLoading: false }),
  useCreateBudgetReminder: () => ({ mutate: jest.fn() }),
}));
jest.mock('../hooks/useResponsive', () => ({
  useResponsive: () => ({ isDesktop: false, isTablet: false }),
}));
jest.mock('../hooks/useLocal', () => ({
  useBusinessDetail: () => ({ data: undefined }),
  useBusinessServices: () => ({ data: undefined }),
  useTravelerBookings: () => ({ data: [] }),
}));
jest.mock('../hooks/useAds', () => ({
  useAds: () => ({ isAdFree: true }),
}));
jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({ colors: {} }),
}));
jest.mock('../utils/toast', () => ({
  showToast: {
    fromError: (...args: any[]) => mockToastError(...args),
    warning: jest.fn(),
  },
}));
jest.mock('../utils/haptics', () => ({
  haptics: { selection: jest.fn(), light: jest.fn() },
}));
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: {
    View: ({ children }: any) => children,
  },
  FadeInDown: { delay: () => ({ duration: () => ({}) }) },
  LinearTransition: {},
}));
jest.mock('../components/common/AppIcon', () => () => null);
jest.mock('../components/common/GlobalLoader', () => () => null);
jest.mock('../components/ui/EmptyState', () => ({ EmptyState: () => null }));
jest.mock('../core/storage/MMKVStorage', () => ({
  MMKVStorage: {
    getString: (k: string) => mockMMKV.get(k),
    setItem: (k: string, v: string) => mockMMKV.set(k, v),
  },
}));
jest.mock('../db', () => ({
  getLocalDatabase: () => ({
    getCanonicalTripId: async () => null,
    getSyncMetadata: async (k: string) => mockPlanCache.get(k) ?? null,
    setSyncMetadata: async (k: string, v: string) => {
      mockPlanCache.set(k, v);
    },
  }),
}));

import { usePlannerWorkspace } from '../components/trips/planner/sections/usePlannerWorkspace';

function makeWrapper() {
  const client = createTestQueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
  });
  const wrapper = ({ children }: React.PropsWithChildren) =>
    React.createElement(QueryClientProvider, { client }, children);
  return { client, wrapper };
}

describe('IMP-11: progressive planner section fetching', () => {
  beforeEach(() => {
    bindSyncAccount('progressive-fixture', true);
    jest.clearAllMocks();
    mockPlanCache.clear();
    mockGetTravelPlan.mockImplementation(
      async (_tripId: string, params?: { sections?: string }) => {
        const s = params?.sections ?? '';
        if (s === 'overview,budget') {
          return {
            status: 'success',
            data: {
              _id: 'plan-fixture',
              id: 'plan-fixture',
              tripId: 'trip-1',
              travelGoals: [],
              notes: 'Bring jacket',
              budgetOverview: { currency: 'INR', total: 1000, spent: 200 },
            },
          };
        }
        if (s === 'itinerary') {
          return {
            status: 'success',
            data: {
              _id: 'plan-fixture',
              id: 'plan-fixture',
              tripId: 'trip-1',
              itinerary: [{ id: 'day-1', day: 'Day 1' }],
            },
          };
        }
        if (s === 'flights,accommodations,transport') {
          return {
            status: 'success',
            data: {
              _id: 'plan-fixture',
              id: 'plan-fixture',
              tripId: 'trip-1',
              flightDetails: [{ id: 'fl-1' }],
              accommodationDetails: [],
              transportDetails: [],
              planningProgress: {
                overall: 99,
                packing: 99,
                checklist: 0,
                documents: 100,
                bookings: 50,
              },
            },
          };
        }
        if (s === 'packing') {
          return {
            status: 'success',
            data: {
              _id: 'plan-fixture',
              id: 'plan-fixture',
              tripId: 'trip-1',
              packingList: [
                {
                  _id: 'cat',
                  category: 'Gear',
                  items: [
                    {
                      _id: 'my-adapter',
                      name: 'My adapter',
                      scope: 'personal',
                      ownerUserId: 'progressive-fixture',
                      checked: true,
                    },
                    {
                      _id: 'other-private',
                      name: 'Foreign kit',
                      scope: 'personal',
                      ownerUserId: 'other-fixture',
                      checked: true,
                    },
                    {
                      _id: 'shared',
                      name: 'Shared kit',
                      scope: 'shared',
                      checked: false,
                    },
                  ],
                },
              ],
            },
          };
        }
        if (s === 'checklist') {
          return {
            status: 'success',
            data: {
              _id: 'plan-fixture',
              id: 'plan-fixture',
              tripId: 'trip-1',
              checklist: [{ id: 'chk-1', title: 'Visa' }],
            },
          };
        }
        if (s === 'documents') {
          return {
            status: 'success',
            data: {
              _id: 'plan-fixture',
              id: 'plan-fixture',
              tripId: 'trip-1',
              documents: [
                {
                  id: 'doc-1',
                  name: 'Passport',
                  type: 'passport',
                  ownerUserId: 'progressive-fixture',
                  isPrivate: true,
                  verified: true,
                },
              ],
            },
          };
        }
        return { data: {} };
      },
    );
    mockGetUrgentChecklistItems.mockResolvedValue({
      status: 'success',
      data: [{ id: 'u-1' }],
    });
    mockGetUpcomingFlights.mockResolvedValue({
      status: 'success',
      data: [{ id: 'f-1' }],
    });
    mockGetExpiringDocuments.mockResolvedValue({
      status: 'success',
      data: [
        {
          id: 'd-1',
          name: 'Passport',
          type: 'passport',
          ownerUserId: 'progressive-fixture',
          isPrivate: true,
        },
      ],
    });
    mockGetBudgetAnalysis.mockResolvedValue({ data: null });
  });

  afterEach(() => bindSyncAccount(null));
  it('fetches only overview,budget and active tab sections on mount and gates summary queries by tab', async () => {
    const { client, wrapper } = makeWrapper();
    const { result } = renderHook(
      () => usePlannerWorkspace({ tripId: 'trip-1', initialTab: 'Itinerary' }),
      { wrapper },
    );

    await waitFor(() => {
      expect(result.current.itinerary).toHaveLength(1);
    });

    expect(mockGetTravelPlan.mock.calls.map(c => c[1]?.sections)).toEqual([
      'overview,budget',
      'itinerary',
    ]);
    expect(mockGetUrgentChecklistItems).not.toHaveBeenCalled();
    expect(mockGetUpcomingFlights).not.toHaveBeenCalled();
    expect(mockGetExpiringDocuments).not.toHaveBeenCalled();

    // Switching to Bookings fetches only bookings sections
    act(() => {
      result.current.setActiveTab?.('Bookings');
    });
    await waitFor(() => {
      expect(result.current.flights).toHaveLength(1);
    });
    expect(mockGetTravelPlan.mock.calls.map(c => c[1]?.sections)).toEqual([
      'overview,budget',
      'itinerary',
      'flights,accommodations,transport',
    ]);
    expect(mockGetUrgentChecklistItems).not.toHaveBeenCalled();
    expect(mockGetExpiringDocuments).not.toHaveBeenCalled();

    // Switching to Overview loads only the remaining scoped readiness inputs + summary hooks without losing itinerary
    act(() => {
      result.current.setActiveTab?.('Overview');
    });
    await waitFor(() => {
      expect(result.current.checkItems).toHaveLength(1);
      expect(result.current.urgentChecklist).toHaveLength(1);
      expect(result.current.upcomingFlights).toHaveLength(1);
      expect(result.current.expiringDocs).toHaveLength(1);
      expect(result.current.readinessAvailable).toBe(true);
      expect(result.current.packTotal).toBe(2);
      expect(result.current.packProgress).toBe(50);
      expect(result.current.readinessProgress).toBe(50);
    });
    expect(result.current.itinerary).toHaveLength(1);

    // Switching back to Itinerary reuses cached section (no extra request)
    const callsBefore = mockGetTravelPlan.mock.calls.length;
    act(() => {
      result.current.setActiveTab?.('Itinerary');
    });
    expect(mockGetTravelPlan.mock.calls.length).toBe(callsBefore);

    client.clear();
  });
});

it('manual itinerary model uses one reviewed UUID for exact uncertain retry, stable event identity and header-only patch', async () => {
  bindSyncAccount('planner-owner', true);
  const first = {
    _id: 'one',
    id: 'one',
    activity: 'Morning',
    time: '09:00',
    category: 'activity',
    cost: 100,
    currency: 'JPY',
  };
  const last = {
    _id: 'two',
    id: 'two',
    activity: 'Evening',
    time: '19:00',
    category: 'food',
    cost: 12.345,
    currency: 'KWD',
  };
  let currentDay = {
    _id: 'day-1',
    id: 'day-1',
    day: 'Day 1',
    date: '2026-12-27',
    destination: 'Kyoto',
    transport: 'Train',
    accommodation: 'Stay',
    notes: '',
    activities: [last, first],
  };
  let version = 12;
  const plan = () => ({
    status: 'success',
    data: {
      _id: 'plan-fixture',
      id: 'plan-fixture',
      tripId: 'trip-1',
      version,
      itineraryRevisionProtocol: 'reviewed-v1',
      itinerary: [currentDay],
    },
  });
  mockGetTravelPlan.mockImplementation(
    async (_id: string, opts?: { sections?: string }) =>
      opts?.sections === 'itinerary'
        ? plan()
        : {
            status: 'success',
            data: {
              _id: 'plan-fixture',
              id: 'plan-fixture',
              tripId: 'trip-1',
              notes: '',
              travelGoals: [],
              budgetOverview: { currency: 'INR', total: 1000 },
            },
          },
  );
  mockUpdateItinerary
    .mockReset()
    .mockRejectedValueOnce(new Error('Synthetic lost response'))
    .mockImplementation(async (_trip: string, _day: string, payload: any) => {
      const { expectedVersion, ...changes } = payload;
      if (expectedVersion !== version)
        throw new Error('The itinerary changed. Reload and review again.');
      currentDay = { ...currentDay, ...changes };
      version++;
      return plan();
    });
  const { client, wrapper } = makeWrapper();
  try {
    const { result } = renderHook(
      () => usePlannerWorkspace({ tripId: 'trip-1' }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.itinerary).toHaveLength(1));
    act(() => result.current.openReviewedEvent?.(0, first as any));
    const event = { ...first, activity: 'Morning revised' } as any;
    await act(async () => {
      await result.current.saveReviewedEvent?.(event);
    });
    expect(mockUpdateItinerary).toHaveBeenCalledTimes(1);
    expect(result.current.eventModalState?.visible).toBe(true);
    expect(mockToastError).toHaveBeenCalled();
    await act(async () => {
      await result.current.saveReviewedEvent?.(event);
    });
    expect(mockUpdateItinerary).toHaveBeenCalledTimes(2);
    const firstCall = mockUpdateItinerary.mock.calls[0];
    const secondCall = mockUpdateItinerary.mock.calls[1];
    expect(firstCall[3]).toMatch(/^[a-f0-9-]{36}$/);
    expect(firstCall).toEqual(secondCall);
    expect(secondCall[2].expectedVersion).toBe(12);
    expect(secondCall[2].activities[0]).toEqual(last);
    expect(secondCall[2].activities[1]).toMatchObject({
      _id: 'one',
      activity: 'Morning revised',
      currency: 'JPY',
    });
    expect(result.current.eventModalState?.visible).toBe(false);
    act(() => result.current.openWizard?.('day', currentDay));
    version++; // another editor appends after this header review opened
    currentDay = {
      ...currentDay,
      activities: [
        ...currentDay.activities,
        {
          ...first,
          _id: 'concurrent',
          id: 'concurrent',
          activity: 'Concurrent',
        },
      ],
    };
    await act(async () => {
      result.current.wizardConfig?.onSave({
        date: '2026-12-27',
        destination: 'Osaka',
        transport: 'Train',
        accommodation: 'Stay',
        notes: '',
      });
    });
    await waitFor(() => expect(mockUpdateItinerary).toHaveBeenCalledTimes(3));
    expect(mockUpdateItinerary.mock.calls[2][2]).toEqual({
      expectedVersion: 13,
      destination: 'Osaka',
    });
    expect(currentDay.destination).toBe('Kyoto');
    expect(currentDay.activities.some(a => a._id === 'concurrent')).toBe(true);
    await waitFor(() =>
      expect(
        result.current.itinerary?.[0]?.activities?.some(
          (activity: any) => activity._id === 'concurrent',
        ),
      ).toBe(true),
    );
    act(() => result.current.openWizard?.('day', result.current.itinerary[0]));
    await act(async () => {
      result.current.wizardConfig?.onSave({
        date: '2026-12-27',
        destination: 'Osaka',
        transport: 'Train',
        accommodation: 'Stay',
        notes: '',
      });
    });
    await waitFor(() => expect(mockUpdateItinerary).toHaveBeenCalledTimes(4));
    expect(mockUpdateItinerary.mock.calls[3][2]).toEqual({
      expectedVersion: 14,
      destination: 'Osaka',
    });
    await waitFor(() =>
      expect(result.current.itinerary?.[0]?.destination).toBe('Osaka'),
    );
    const activeEvent = result.current.itinerary?.[0]?.activities?.find(
      (activity: any) => activity._id === 'one',
    );
    act(() => result.current.openReviewedEvent?.(0, activeEvent));
    expect(result.current.eventModalState?.visible).toBe(true);
    const before = mockUpdateItinerary.mock.calls.length;
    const stale = result.current.saveReviewedEvent;
    act(() => bindSyncAccount('other-owner', true));
    await act(async () => {
      await stale?.(event);
    });
    expect(mockUpdateItinerary).toHaveBeenCalledTimes(before);
  } finally {
    client.clear();
    bindSyncAccount(null);
  }
});
