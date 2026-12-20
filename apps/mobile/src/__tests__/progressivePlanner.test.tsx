import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from '../../test-utils/queryClient';

const mockGetTravelPlan = jest.fn();
const mockGetUrgentChecklistItems = jest.fn();
const mockGetUpcomingFlights = jest.fn();
const mockGetExpiringDocuments = jest.fn();
const mockGetBudgetAnalysis = jest.fn();

jest.mock('../services/api/trips.api', () => ({
  tripsApi: {
    getTravelPlan: (...args: any[]) => mockGetTravelPlan(...args),
    getUrgentChecklistItems: (...args: any[]) =>
      mockGetUrgentChecklistItems(...args),
    getUpcomingFlights: (...args: any[]) => mockGetUpcomingFlights(...args),
    getExpiringDocuments: (...args: any[]) => mockGetExpiringDocuments(...args),
    getBudgetAnalysis: (...args: any[]) => mockGetBudgetAnalysis(...args),
  },
}));
jest.mock('../services/api', () => ({
  tripsApi: {
    getBudgetAnalysis: (...args: any[]) => mockGetBudgetAnalysis(...args),
  },
}));
jest.mock('../hooks/useTrips', () => ({
  useTrip: () => ({
    data: { id: 'trip-1', status: 'planning', baseCurrency: 'INR' },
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
jest.mock('../utils/toast', () => ({ showToast: {} }));
jest.mock('../utils/haptics', () => ({ haptics: { selection: jest.fn() } }));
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
jest.mock('../db', () => ({
  getLocalDatabase: () => ({
    getSyncMetadata: jest.fn(async () => null),
    setSyncMetadata: jest.fn(async () => undefined),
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
    jest.clearAllMocks();
    mockGetTravelPlan.mockImplementation(
      async (_tripId: string, params?: { sections?: string }) => {
        const s = params?.sections ?? '';
        if (s === 'overview,budget') {
          return {
            data: {
              tripId: 'trip-1',
              notes: 'Bring jacket',
              budgetOverview: { currency: 'INR', total: 1000, spent: 200 },
            },
          };
        }
        if (s === 'itinerary') {
          return { data: { itinerary: [{ id: 'day-1', day: 'Day 1' }] } };
        }
        if (s === 'flights,accommodations,transport') {
          return {
            data: {
              flightDetails: [{ id: 'fl-1' }],
              accommodationDetails: [],
              transportDetails: [],
            },
          };
        }
        if (s === 'checklist') {
          return { data: { checklist: [{ id: 'chk-1', title: 'Visa' }] } };
        }
        if (s === 'documents') {
          return { data: { documents: [{ id: 'doc-1', name: 'Passport' }] } };
        }
        return { data: {} };
      },
    );
    mockGetUrgentChecklistItems.mockResolvedValue({ data: [{ id: 'u-1' }] });
    mockGetUpcomingFlights.mockResolvedValue({ data: [{ id: 'f-1' }] });
    mockGetExpiringDocuments.mockResolvedValue({ data: [{ id: 'd-1' }] });
    mockGetBudgetAnalysis.mockResolvedValue({ data: null });
  });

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

    // Switching to Overview loads checklist + summary hooks without losing itinerary
    act(() => {
      result.current.setActiveTab?.('Overview');
    });
    await waitFor(() => {
      expect(result.current.checkItems).toHaveLength(1);
      expect(result.current.urgentChecklist).toHaveLength(1);
      expect(result.current.upcomingFlights).toHaveLength(1);
      expect(result.current.expiringDocs).toHaveLength(1);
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
