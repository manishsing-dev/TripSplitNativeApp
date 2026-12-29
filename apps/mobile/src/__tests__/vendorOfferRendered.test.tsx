import React, { useState } from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { CreateOfferModal } from '../app/(app)/vendor/business/components/CreateOfferModal';
import { OffersTab } from '../app/(app)/vendor/business/components/OffersTab';
import type { BusinessOffer } from '../types/local.types';

jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({ colors: {} }),
}));
jest.mock('../components/common/AppIcon', () => () => null);
jest.mock('../utils/haptics', () => ({
  haptics: { light: jest.fn(), selection: jest.fn() },
}));
jest.mock('../components/ui/BottomSheet', () => ({
  BottomSheet: ({ visible = true, children, footer }: any) =>
    visible ? (
      <>
        {children}
        {footer}
      </>
    ) : null,
}));
jest.mock('../components/ui/Typography', () => ({
  Typography: ({ children }: any) => {
    const { Text } = require('react-native');
    return <Text>{children}</Text>;
  },
}));
jest.mock('../components/ui/Button', () => ({
  Button: ({ title, disabled, onPress }: any) => {
    const { Pressable, Text } = require('react-native');
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        disabled={disabled}
        accessibilityState={{ disabled }}
        onPress={onPress}
      >
        <Text>{title}</Text>
      </Pressable>
    );
  },
}));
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

it('shows inline errors, prevents invalid submission and permits a special perk', () => {
  const submit = jest.fn();
  function Form() {
    const [value, setValue] = useState('150');
    const [type, setType] =
      useState<BusinessOffer['discountType']>('PERCENTAGE');
    return (
      <CreateOfferModal
        visible
        onClose={jest.fn()}
        title="Weekend deal"
        setTitle={jest.fn()}
        discountType={type}
        setDiscountType={setType}
        discountValue={value}
        setDiscountValue={setValue}
        validityDays={30}
        setValidityDays={jest.fn()}
        terms=""
        setTerms={jest.fn()}
        onSubmit={submit}
        loading={false}
      />
    );
  }
  const screen = render(<Form />);
  expect(
    screen.getByText('Discount percentage cannot exceed 100%.'),
  ).toBeTruthy();
  expect(
    screen.getByLabelText('Save Offer').props.accessibilityState.disabled,
  ).toBe(true);
  fireEvent.changeText(screen.getByLabelText('Discount value'), '12.5');
  expect(
    screen.queryByText('Discount percentage cannot exceed 100%.'),
  ).toBeNull();
  fireEvent.press(screen.getByLabelText('Save Offer'));
  expect(submit).toHaveBeenCalledTimes(1);
  fireEvent.press(screen.getByText('🎁 Special Perk / Freebie'));
  expect(screen.queryByLabelText('Discount value')).toBeNull();
  expect(
    screen.getByLabelText('Save Offer').props.accessibilityState.disabled,
  ).toBe(false);
});

it('does not confuse unavailable with a verified empty list or permit expired reactivation', () => {
  const retry = jest.fn(),
    toggle = jest.fn();
  const offer = {
    id: 'synthetic',
    businessId: 'b',
    title: 'Expired deal',
    discountType: 'SPECIAL',
    status: 'active',
    endAt: '2000-01-01T00:00:00Z',
    createdAt: '1999-01-01T00:00:00Z',
  } as BusinessOffer;
  const props = {
    offers: [offer],
    onRetry: retry,
    onAddOffer: jest.fn(),
    onToggleStatus: toggle,
    onDeleteOffer: jest.fn(),
  };
  const screen = render(<OffersTab {...props} unavailable />);
  expect(screen.getByText('Offers unavailable')).toBeTruthy();
  expect(screen.queryByText('No promotional deals yet')).toBeNull();
  fireEvent.press(screen.getByText('Retry'));
  expect(retry).toHaveBeenCalledTimes(1);
  screen.rerender(<OffersTab {...props} />);
  expect(screen.getByText('EXPIRED')).toBeTruthy();
  expect(screen.queryByLabelText(/Activate offer/)).toBeNull();
  expect(screen.queryByLabelText(/Pause offer/)).toBeNull();
  fireEvent.press(screen.getByLabelText('Filters'));
  fireEvent.press(screen.getByLabelText('Active (0)'));
  expect(screen.queryByText('Expired deal')).toBeNull();
  expect(screen.getByText('No active offers')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Reset filters'));
  expect(screen.getByText('Expired deal')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Done filtering'));
  expect(screen.queryByLabelText('Active (0)')).toBeNull();
  expect(toggle).not.toHaveBeenCalled();
  expect(props.onDeleteOffer).not.toHaveBeenCalled();
  expect(props.onAddOffer).not.toHaveBeenCalled();
  screen.rerender(<OffersTab {...props} offers={[]} />);
  expect(screen.getByText('No promotional deals yet')).toBeTruthy();
});
