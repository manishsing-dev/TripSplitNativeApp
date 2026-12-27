import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { VendorProfileCard } from '../app/(app)/vendor/components/VendorProfileCard';
jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({ colors: {} }),
}));
jest.mock('../components/common/AppIcon', () => () => null);
it('never labels an unverified or missing partner as active or suspended', () => {
  const retry = jest.fn();
  const screen = render(
    <VendorProfileCard onRefresh={retry} userEmail="fixture@example.test" />,
  );
  expect(screen.getByText('Business account unavailable')).toBeTruthy();
  expect(screen.queryByText('ACTIVE')).toBeNull();
  expect(screen.queryByText('SUSPENDED')).toBeNull();
  expect(screen.queryByText('fixture@example.test')).toBeNull();
  fireEvent.press(screen.getByRole('button', { name: 'Retry' }));
  expect(retry).toHaveBeenCalledTimes(1);
  screen.rerender(
    <VendorProfileCard
      profile={{
        id: 'fixture',
        name: 'Fixture',
        email: '',
        status: 'ACTIVE',
        createdAt: '',
      }}
    />,
  );
  expect(screen.getByText('ACTIVE')).toBeTruthy();
  expect(screen.getByText('Email unavailable')).toBeTruthy();
});
