import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { TripHero } from '../components/trips/planner/TripHero';
import type { ITravelPlan } from '../types/travelPlan.types';

jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({ colors: { accent: '#000' } }),
}));
jest.mock('../components/common/AppIcon', () => () => null);
jest.mock('../utils/tripImage', () => ({
  getTripCoverImage: () => 'https://example.invalid/cover.jpg',
  GUARANTEED_FALLBACK_COVER: 'https://example.invalid/cover.jpg',
}));
jest.mock('expo-linear-gradient', () => ({
  LinearGradient: () => null,
}));

const plan = (overall?: number) =>
  ({
    tripId: 'synthetic-trip',
    tripStatus: 'planning',
    packingScopeVersion: 1,
    ...(overall === undefined ? {} : { planningProgress: { overall } }),
  }) as ITravelPlan;

it('shows verified zero and the actual supplied trip date range', () => {
  render(
    <TripHero
      plan={plan(0)}
      startDate="2027-01-10T12:00:00"
      endDate="2027-01-12T12:00:00"
    />,
  );
  expect(screen.getByText('0%')).toBeTruthy();
  expect(screen.getByText('Jan 10 – Jan 12, 2027')).toBeTruthy();
  expect(screen.queryByText('25%')).toBeNull();
});

it.each([undefined, NaN, Infinity, -1, 101])(
  'shows unavailable rather than invented progress or date range (%s)',
  overall => {
    render(<TripHero plan={plan(overall)} startDate="not a date" />);
    expect(screen.getByText('Unavailable')).toBeTruthy();
    expect(screen.getByText('Dates unavailable')).toBeTruthy();
    expect(screen.queryByText('25%')).toBeNull();
    expect(screen.queryByText(/Sep 4, 2026/)).toBeNull();
  },
);

it('retains a valid partial date without inventing the other date', () => {
  const view = render(
    <TripHero plan={plan(45)} endDate="2027-01-12T12:00:00" />,
  );
  expect(screen.getByText('45%')).toBeTruthy();
  expect(screen.getByText('Start unavailable · End Jan 12, 2027')).toBeTruthy();
  view.rerender(<TripHero plan={plan(45)} startDate="2027-01-10T12:00:00" />);
  expect(screen.getByText('Start Jan 10, 2027 · End unavailable')).toBeTruthy();
});

it('does not show legacy all-traveler readiness without requester-scope proof', () => {
  render(<TripHero plan={{ ...plan(75), packingScopeVersion: undefined }} />);
  expect(screen.getByText('Unavailable')).toBeTruthy();
  expect(screen.queryByText('75%')).toBeNull();
});
