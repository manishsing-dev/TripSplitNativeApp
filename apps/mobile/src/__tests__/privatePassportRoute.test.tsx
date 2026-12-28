import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import TripStoryScreen from '../app/(app)/trips/[id]/story';
import { FreshStorySubView } from '../components/trips/detail/StorySubView';

const mockBack = jest.fn();
const mockRefetch = jest.fn();
const mockStory = jest.fn();
const model = {
  id: 'trip-qa',
  title: 'Synthetic coastal trip',
  completed: true,
  dates: '2026-12-01 – 2026-12-03',
  stops: ['Recorded stop'],
};
let mockRead: any = {
  passport: model,
  identityKey: 'owner:1:trip-qa',
  isChecking: false,
  isUnavailable: false,
  refetch: mockRefetch,
};

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'trip-qa' }),
  router: { back: () => mockBack() },
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({
    isDark: false,
    colors: { primary: '#075C37', textPrimary: '#222', background: '#fff' },
  }),
}));
jest.mock('../components/ui/GlobalBackground', () => ({
  GlobalBackground: ({ children }: any) => children,
}));
jest.mock('../hooks/useSeasonalPassport', () => ({
  useSeasonalPassport: () => ({
    edition: 'explorer',
    optedOut: true,
    canToggle: false,
    toggleOptOut: jest.fn(),
  }),
}));
jest.mock('../components/common/AppIcon', () => () => null);
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'View' }));
jest.mock('../hooks/useTrips', () => ({
  usePrivateTripPassport: () => mockRead,
  useTripStory: () => mockStory(),
}));
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: 'View' },
  useSharedValue: (value: number) => ({ value }),
  useAnimatedStyle: () => ({}),
  withTiming: (value: number) => value,
  Easing: { linear: () => 0 },
  runOnJS: (fn: any) => fn,
  cancelAnimation: jest.fn(),
}));

describe('WAK-STORY-001 direct mobile story entry', () => {
  beforeEach(() => {
    mockBack.mockClear();
    mockStory.mockReset();
    mockRead = {
      passport: model,
      identityKey: 'owner:1:trip-qa',
      isChecking: false,
      isUnavailable: false,
      refetch: mockRefetch,
    };
  });
  it('opens the private passport first and keeps classic slides opt-in', async () => {
    const screen = render(<TripStoryScreen />);
    expect(screen.getByText('Synthetic coastal trip')).toBeTruthy();
    expect(mockStory).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole('button', { name: 'Open passport' }));
    expect(screen.getByText('Arrival · 2 / 6')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Recorded stop')).toBeTruthy();
    mockStory.mockReturnValue({
      data: { title: 'Authorized old story', stats: { totalSpent: 100 } },
      isLoading: false,
      isFetching: false,
    });
    fireEvent.press(
      screen.getByRole('button', { name: 'View classic slides' }),
    );
    expect(mockStory).toHaveBeenCalled();
    expect(screen.getByText('Authorized old story')).toBeTruthy();
    await act(async () => {});
  });
  it('hides content while checking authorization and after account/route denial', () => {
    const screen = render(<TripStoryScreen />);
    fireEvent.press(screen.getByRole('button', { name: 'Open passport' }));
    fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('By the numbers · 4 / 6')).toBeTruthy();
    mockRead = { ...mockRead, isChecking: true, passport: null };
    screen.rerender(<TripStoryScreen />);
    expect(screen.queryByText('Synthetic coastal trip')).toBeNull();
    expect(screen.queryByText('Planned calendar days')).toBeNull();
    expect(screen.getByText('Checking private trip story…')).toBeTruthy();
    mockRead = {
      ...mockRead,
      isChecking: false,
      isUnavailable: true,
      identityKey: 'other:2:trip-qa',
    };
    screen.rerender(<TripStoryScreen />);
    expect(
      screen.getByText('This private trip story is unavailable.'),
    ).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Retry' }));
    expect(mockRefetch).toHaveBeenCalled();
    expect(mockStory).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});

it('embedded story uses fresh proof and never displays stale overview data while rechecking', () => {
  const theme = {
    isDark: false,
    colors: { primary: '#075C37', textPrimary: '#222' },
  } as any;
  mockRead = {
    passport: model,
    identityKey: 'owner:IN:1:trip-qa',
    isChecking: false,
    isUnavailable: false,
    refetch: mockRefetch,
  };
  const screen = render(
    <FreshStorySubView tripId="trip-qa" theme={theme} onBack={mockBack} />,
  );
  expect(screen.getByText('Synthetic coastal trip')).toBeTruthy();
  fireEvent.press(
    screen.getByRole('button', { name: 'View classic highlights' }),
  );
  expect(screen.getByText(/named itinerary stops/)).toBeTruthy();
  mockRead = { ...mockRead, isChecking: true, isUnavailable: false };
  screen.rerender(
    <FreshStorySubView tripId="trip-qa" theme={theme} onBack={mockBack} />,
  );
  expect(screen.queryByText(/Synthetic coastal trip/)).toBeNull();
  expect(screen.queryByText(/named itinerary stops/)).toBeNull();
  expect(screen.getByText('Checking private trip story…')).toBeTruthy();
});
