import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

jest.mock('../components/common/AppIcon', () => {
  const ReactMock = require('react');
  const { Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ name }: { name: string }) =>
      ReactMock.createElement(Text, { testID: `icon-${name}` }, name),
  };
});

jest.mock('../utils/haptics', () => ({
  haptics: {
    light: jest.fn(),
  },
}));

jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({
    isDark: false,
    colors: {
      background: '#FFFFFF',
      surface: '#FFFFFF',
      surfaceElevated: '#F1F5F9',
      card: '#FFFFFF',
      border: '#E2E8F0',
      borderStrong: '#CBD5E1',
      textPrimary: '#0F172A',
      textSecondary: '#475569',
      textTertiary: '#94A3B8',
      accent: '#00B37E',
      accentOn: '#FFFFFF',
      positive: '#0E9F63',
      negative: '#E5384F',
      warning: '#D98A00',
    },
  }),
}));

import {
  TripsTableView,
  TripsViewToggle,
} from '../components/trips/TripsTableView';

describe('TripsTableView and TripsViewToggle', () => {
  it('switches between Cards and Table view modes', () => {
    const onChange = jest.fn();
    const { getByText } = render(
      <TripsViewToggle value="cards" onChange={onChange} />,
    );

    fireEvent.press(getByText('Table'));
    expect(onChange).toHaveBeenCalledWith('table');
  });

  it('renders trip rows in table view and handles row press', () => {
    const onPressTrip = jest.fn();
    const { getByText } = render(
      <TripsTableView
        trips={[
          {
            id: 'trip-1',
            title: 'Goa Winter Retreat',
            coverImage: '',
            status: 'active',
            statusLabel: 'Active',
            statusColorKey: 'success',
            dateRange: 'Dec 14 – Dec 19',
            duration: '5d',
            stopCountLabel: '2 Stops',
            memberAvatars: [],
            memberCount: 4,
            budgetDisplay: '₹50K',
            spentDisplay: '₹18K',
            progressValue: 36,
            isOverBudget: false,
          },
        ]}
        onPressTrip={onPressTrip}
      />,
    );

    expect(getByText('TRIP')).toBeTruthy();
    expect(getByText('STATUS')).toBeTruthy();
    expect(getByText('Goa Winter Retreat')).toBeTruthy();
    expect(getByText('Active')).toBeTruthy();
    expect(getByText('₹18K')).toBeTruthy();
    expect(getByText('₹50K')).toBeTruthy();

    fireEvent.press(getByText('Goa Winter Retreat'));
    expect(onPressTrip).toHaveBeenCalledWith('trip-1');
  });
});
