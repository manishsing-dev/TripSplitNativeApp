import React from 'react';
import { fireEvent, render, within } from '@testing-library/react-native';
import { StorySubView } from '../components/trips/detail/StorySubView';
import { TravelPassport } from '../components/trips/detail/TravelPassport';
import {
  getPassportTrip,
  passportPageAfter,
  resolvePassportPreset,
} from '../components/trips/detail/passportModel';

jest.mock('../hooks/useSeasonalPassport', () => ({
  useSeasonalPassport: () => ({
    edition: 'explorer',
    optedOut: true,
    canToggle: false,
    toggleOptOut: jest.fn(),
  }),
}));
jest.mock('../components/common/AppIcon', () => () => null);
jest.mock('../components/trips/detail/TripControls', () => ({}));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'View' }));

const syntheticTrip = {
  _id: 'fixture-trip',
  title: 'Two days in Goa',
  createdBy: 'owner',
  status: 'completed',
  startDate: '2026-01-03',
  endDate: '2026-01-04',
  totalSpentBase: 9876,
  photo: 'private-image-url',
  inviteCode: 'private-invite',
  members: [
    { userId: 'owner', isActive: true },
    { userId: 'member', isActive: true },
    { userId: 'removed', isActive: false },
  ],
  stops: [
    {
      name: 'Second stop',
      order: 2,
      location: { lat: 12, lng: 34 },
      notes: 'private-note',
    },
    { name: 'General', order: 0 },
    { name: 'First stop', order: 1, coverImage: 'private-stop-photo' },
  ],
};
const model = getPassportTrip('fixture-trip', syntheticTrip, { _id: 'owner' })!;
const theme = {
  isDark: false,
  colors: { primary: '#0A6520', textPrimary: '#203D32' },
} as any;

describe('WAK-STORY-001 private native passport first slice', () => {
  it('projects only allowed trip metadata for matching active identities and fails closed on switch/refetch', () => {
    expect(model).toEqual({
      id: 'fixture-trip',
      title: 'Two days in Goa',
      dates: '2026-01-03 – 2026-01-04',
      completed: true,
      stops: ['First stop', 'Second stop'],
    });
    expect(
      getPassportTrip('fixture-trip', syntheticTrip, { firebaseUid: 'member' }),
    ).toEqual(model);
    expect(
      getPassportTrip('other-trip', syntheticTrip, { _id: 'owner' }),
    ).toBeNull();
    expect(
      getPassportTrip('fixture-trip', syntheticTrip, { _id: 'other' }),
    ).toBeNull();
    expect(
      getPassportTrip('fixture-trip', syntheticTrip, { _id: 'removed' }),
    ).toBeNull();
    expect(getPassportTrip('fixture-trip', syntheticTrip, null)).toBeNull();
    expect(
      getPassportTrip('fixture-trip', syntheticTrip, { _id: 'owner' }, true),
    ).toBeNull();
    expect(
      getPassportTrip(
        'fixture-trip',
        { ...syntheticTrip, status: 'active', stops: [], startDate: 'bad' },
        { _id: 'owner' },
      ),
    ).toEqual({
      id: 'fixture-trip',
      title: 'Two days in Goa',
      completed: false,
      dates: undefined,
      stops: [],
    });
  });
  it('navigates accessible static cover, journey and private postcard without sensitive fields or false visited claims', () => {
    const screen = render(<TravelPassport trip={model} isDark={false} />);
    const passport = within(screen.getByTestId('native-travel-passport'));
    expect(
      passport.getByRole('header', { name: 'Travel Passport' }),
    ).toBeTruthy();
    expect(passport.getByRole('button', { name: 'Previous' })).toBeDisabled();
    fireEvent.press(passport.getByRole('button', { name: 'Open passport' }));
    expect(passport.getByText('Journey · 2 / 3')).toBeTruthy();
    expect(passport.getByText('First stop')).toBeTruthy();
    expect(passport.getByText('Second stop')).toBeTruthy();
    expect(
      passport.getByText(
        'Recorded trip stops in itinerary order. This is your plan, not proof of places visited.',
      ),
    ).toBeTruthy();
    fireEvent.press(passport.getByRole('button', { name: 'Next' }));
    expect(passport.getByText('Postcard · 3 / 3')).toBeTruthy();
    expect(
      passport.getByText('Private preview · not a share or export'),
    ).toBeTruthy();
    expect(passport.queryByText('First stop')).toBeNull();
    expect(passport.queryByText('9876')).toBeNull();
    expect(passport.queryByText('private-invite')).toBeNull();
    fireEvent.press(passport.getByRole('button', { name: 'Previous' }));
    expect(passport.getByText('Journey · 2 / 3')).toBeTruthy();
    fireEvent.press(passport.getByRole('button', { name: 'Next' }));
    fireEvent.press(passport.getByRole('button', { name: 'Close' }));
    expect(passport.getByText('Cover · 1 / 3')).toBeTruthy();
    expect(passportPageAfter(2, 10)).toBe(2);
    expect(passportPageAfter(0, -10)).toBe(0);
  });
  it('shows classic highlights only on explicit selection and removes private content on unauthorized account/route change', () => {
    const onBack = jest.fn();
    const screen = render(
      <StorySubView
        theme={theme}
        cs="₹"
        trip={syntheticTrip}
        passportTrip={model}
        onBack={onBack}
      />,
    );
    expect(screen.getByText('Travel Passport')).toBeTruthy();
    expect(screen.queryByText(/Total Spend Logged/)).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Back to Overview' }));
    expect(onBack).toHaveBeenCalledTimes(1);
    fireEvent.press(
      screen.getByRole('button', { name: 'View classic highlights' }),
    );
    expect(screen.getByText(/Total Spend Logged/)).toBeTruthy();
    fireEvent.press(
      screen.getByRole('button', { name: 'Open Travel Passport' }),
    );
    expect(screen.getByText('Travel Passport')).toBeTruthy();
    screen.rerender(
      <StorySubView
        theme={theme}
        cs="₹"
        trip={syntheticTrip}
        passportTrip={null}
        onBack={onBack}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'This private trip story is unavailable.',
    );
    expect(screen.queryByText('Travel Passport')).toBeNull();
    expect(screen.queryByText(/Total Spend Logged/)).toBeNull();
  });
  it('preserves the same accessible evergreen content in light and dark mode with empty itinerary', () => {
    const preview = { ...model, completed: false, stops: [] };
    const screen = render(<TravelPassport trip={preview} isDark={true} />);
    expect(screen.getByText('Private trip preview')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Open passport' }));
    expect(screen.getByText('No stops have been recorded yet.')).toBeTruthy();
    const light = resolvePassportPreset(false),
      dark = resolvePassportPreset(true);
    expect(light.stage).not.toBe(dark.stage);
    expect(light.paper).not.toBe(dark.paper);
    screen.rerender(<TravelPassport trip={preview} isDark={false} />);
    expect(screen.getByText('Journey · 2 / 3')).toBeTruthy();
    expect(screen.getByText('No stops have been recorded yet.')).toBeTruthy();
  });
});
