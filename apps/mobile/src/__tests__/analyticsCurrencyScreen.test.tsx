import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import AnalyticsScreen from '../app/(app)/analytics';

let mockAnalytics: any;
let mockYearly: any;
const mockRefetch = jest.fn();
jest.mock('../hooks/useAnalytics', () => ({
  useUserAnalytics: () => ({ data: mockAnalytics, refetch: mockRefetch }),
  useYearlySummary: () => ({ data: mockYearly, refetch: mockRefetch }),
}));
jest.mock('../hooks/useDashboard', () => ({
  useDashboard: () => ({ refetch: mockRefetch }),
}));
jest.mock('../hooks/useAds', () => ({ useAds: () => ({ isAdFree: true }) }));
jest.mock('../hooks/useAdPlacement', () => ({ useAdPlacement: jest.fn() }));
jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({ colors: {}, isDark: false }),
}));
jest.mock('../utils/haptics', () => ({ haptics: { light: jest.fn() } }));
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn() },
  Stack: { Screen: () => null },
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../components/common/AppIcon', () => () => null);
jest.mock('../components/common/GlobalLoader', () => () => null);
jest.mock('../components/ads/AdMobBanner', () => ({ AdMobBanner: () => null }));
jest.mock('../components/ads/TravelAffiliateCard', () => ({
  TravelAffiliateCard: () => null,
}));
jest.mock('../components/ui/TripTabs', () => ({ TripTabs: () => null }));
jest.mock('../components/ui/Card', () => ({
  Card: ({ children }: any) => children,
}));
jest.mock('../components/ui/GlobalBackground', () => ({
  GlobalBackground: ({ children }: any) => children,
}));
jest.mock('../components/ui/EmptyState', () => ({
  EmptyState: ({ title, description }: any) => {
    const { Text, View } = require('react-native');
    return (
      <View>
        <Text>{title}</Text>
        <Text>{description}</Text>
      </View>
    );
  },
}));

const group = (currency: string, totalSpent: number) => ({
  currency,
  summary: {
    baseCurrency: currency,
    totalSpent,
    totalExpenses: 1,
    averagePerDay: totalSpent / 2,
  },
  categories: [],
  tripBreakdown: [],
  monthlySpending: [],
  dailySpending: [],
});

it('renders a selectable separate currency total, including an explicitly matched annual comparison', () => {
  mockAnalytics = {
    summary: { baseCurrency: null, totalSpent: null, totalExpenses: 2 },
    byCurrency: [group('USD', 10), group('INR', 270)],
  };
  mockYearly = {
    byCurrency: [
      { currency: 'INR', yearOverYear: { changePercent: 15, trend: 'up' } },
    ],
  };
  render(<AnalyticsScreen />);
  expect(screen.getAllByText('USD 10.00').length).toBeGreaterThan(0);
  expect(screen.queryByText('INR 270.00')).toBeNull();
  expect(screen.queryByText('Year-over-Year Velocity')).toBeNull();
  fireEvent.press(screen.getByRole('button', { name: 'INR' }));
  expect(screen.getAllByText('INR 270.00').length).toBeGreaterThan(0);
  expect(screen.queryByText('USD 10.00')).toBeNull();
  expect(screen.getByText('Year-over-Year Velocity')).toBeTruthy();
});

it('distinguishes a known empty selected date range from an unverified response even with nonzero annual data', () => {
  mockAnalytics = {
    summary: { baseCurrency: null, totalSpent: 0, totalExpenses: 0 },
    byCurrency: [],
  };
  mockYearly = { totalSpent: 51800, baseCurrency: 'INR' };
  const view = render(<AnalyticsScreen />);
  expect(screen.getByText('No expenses in selected dates')).toBeTruthy();
  expect(screen.queryByText(/51,800/)).toBeNull();
  mockAnalytics = {
    summary: { baseCurrency: null, totalSpent: null, totalExpenses: 3 },
    byCurrency: [],
  };
  view.rerender(<AnalyticsScreen />);
  expect(screen.getByText(/Selected date totals unavailable/)).toBeTruthy();
  expect(screen.queryByText('No expenses in selected dates')).toBeNull();
});
