import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { LeadsTab } from '../app/(app)/vendor/business/components/LeadsTab';
import type { VendorLeadsPage } from '../utils/vendorLeadsPage';
jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({ colors: {} }),
}));
jest.mock('../components/common/AppIcon', () => () => null);
jest.mock('../components/ui/BottomSheet', () => ({
  BottomSheet: ({ visible, children, footer }: any) =>
    visible ? (
      <>
        {children}
        {footer}
      </>
    ) : null,
}));
jest.mock('../utils/haptics', () => ({ haptics: { selection: jest.fn() } }));
jest.mock('../components/ui/Badge', () => ({
  Badge: ({ label }: any) => {
    const { Text } = require('react-native');
    return <Text>{label}</Text>;
  },
}));
jest.mock('../components/ui/EmptyState', () => ({
  EmptyState: ({ title, actionLabel, onAction }: any) => {
    const { Text, Pressable } = require('react-native');
    return (
      <>
        <Text>{title}</Text>
        {actionLabel && (
          <Pressable onPress={onAction}>
            <Text>{actionLabel}</Text>
          </Pressable>
        )}
      </>
    );
  },
}));
it('shows error/retry separately from empty, accurate total and page, channel filters and pagination', () => {
  const data: VendorLeadsPage = {
    leads: [
      { id: 'a', channel: 'enquiry', status: 'new', createdAt: null },
      { id: 'b', channel: 'other', status: 'unknown', createdAt: null },
    ],
    pagination: { page: 1, total: 22, limit: 20, totalPages: 2 },
  };
  const onPageChange = jest.fn(),
    onRetry = jest.fn();
  const props = {
    page: 1,
    data,
    loading: false,
    unavailable: false,
    onPageChange,
    onRetry,
  };
  const screen = render(<LeadsTab {...props} unavailable />);
  expect(screen.getByText('Activity unavailable')).toBeTruthy();
  expect(screen.queryByText('Traveler Activity (22)')).toBeNull();
  fireEvent.press(screen.getByText('Retry'));
  expect(onRetry).toHaveBeenCalledTimes(1);
  screen.rerender(<LeadsTab {...props} loading />);
  expect(screen.getByText('Loading activity')).toBeTruthy();
  screen.rerender(<LeadsTab {...props} />);
  expect(screen.getByText('Traveler Activity (22)')).toBeTruthy();
  expect(screen.getByText('Enquiry')).toBeTruthy();
  expect(screen.getByText('Other interaction')).toBeTruthy();
  expect(screen.queryByText('Directions tap')).toBeNull();
  expect(screen.queryByLabelText('Enquiries (1)')).toBeNull();
  fireEvent.press(screen.getByLabelText('Filters'));
  fireEvent.press(screen.getByLabelText('Enquiries (1)'));
  expect(screen.queryByText('Other interaction')).toBeNull();
  expect(onPageChange).not.toHaveBeenCalled();
  fireEvent.press(screen.getByLabelText('Reset filters'));
  expect(screen.getByText('Other interaction')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Enquiries (1)'));
  fireEvent.press(screen.getByLabelText('Done filtering'));
  expect(screen.queryByLabelText('Enquiries (1)')).toBeNull();
  fireEvent.press(screen.getByLabelText('Next activity page'));
  expect(onPageChange).toHaveBeenCalledWith(2);
  screen.rerender(<LeadsTab {...props} page={2} />);
  expect(screen.getByText('Loading activity')).toBeTruthy();
  screen.rerender(
    <LeadsTab
      {...props}
      data={{
        leads: [],
        pagination: { page: 1, total: 0, limit: 20, totalPages: 0 },
      }}
    />,
  );
  expect(screen.getByText('No recorded interactions')).toBeTruthy();
});
