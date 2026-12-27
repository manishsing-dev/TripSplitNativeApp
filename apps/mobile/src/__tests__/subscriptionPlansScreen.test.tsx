import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import PlansScreen from '../app/(app)/plans';

const mockCheckout = jest.fn();
const mockSimulation = jest.fn();
const mockCancel = jest.fn();

jest.mock('../services/api/subscription.api', () => ({
  subscriptionApi: {
    createCheckout: (...args: unknown[]) => mockCheckout(...args),
    simulatePurchase: (...args: unknown[]) => mockSimulation(...args),
    cancelSubscription: (...args: unknown[]) => mockCancel(...args),
  },
}));
jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({
    isDark: false,
    colors: new Proxy({}, { get: () => '#283D35' }),
  }),
}));
jest.mock('../components/common/AppIcon', () => () => null);
jest.mock('../components/ui/GlobalBackground', () => ({
  GlobalBackground: () => null,
}));
jest.mock('../components/ui/GlassCard', () => ({
  GlassCard: ({ children }: React.PropsWithChildren) => children,
}));
jest.mock('../utils/dialog', () => ({
  appAlert: jest.fn(),
  showConfirmDialog: jest.fn(),
}));
jest.mock('../utils/haptics', () => ({
  haptics: { selection: jest.fn(), warning: jest.fn() },
}));
jest.mock('../utils/toast', () => ({ showToast: {} }));
jest.mock('../hooks/useEntitlements', () => ({
  useEntitlements: () => ({
    entitlements: null,
    planKey: 'free',
    isPaid: false,
    refetchEntitlements: jest.fn(),
  }),
  usePublicPlans: () => ({
    isLoading: false,
    data: [
      {
        key: 'free',
        name: 'Free Traveler',
        pricing: { amount: 0, currency: 'INR', billingInterval: 'free' },
        limits: {},
        features: {},
      },
      {
        key: 'pro',
        name: 'Pro Explorer',
        pricing: { amount: 399, currency: 'INR', billingInterval: 'month' },
        limits: {},
        features: {},
      },
    ],
  }),
}));

it('shows comparison-only plans, never presents checkout or fabricated USD price', () => {
  const screen = render(<PlansScreen />);
  expect(
    screen.getByText(/Online purchases are unavailable in this release/),
  ).toBeTruthy();
  expect(screen.getByText('Current Plan')).toBeTruthy();
  expect(screen.getByText('Purchases unavailable')).toBeTruthy();
  expect(screen.getByText('₹399')).toBeTruthy();
  expect(screen.queryByText('Proceed to Secure Checkout')).toBeNull();
  expect(screen.queryByText('Upgrade to Pro Explorer')).toBeNull();

  fireEvent.press(screen.getByText('$ USD'));
  expect(screen.getByText('Price unavailable')).toBeTruthy();
  expect(screen.queryByText('$4.99')).toBeNull();
  expect(mockCheckout).not.toHaveBeenCalled();
  expect(mockSimulation).not.toHaveBeenCalled();
  expect(mockCancel).not.toHaveBeenCalled();
});
