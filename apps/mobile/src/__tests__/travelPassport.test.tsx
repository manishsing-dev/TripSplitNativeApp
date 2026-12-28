import React from 'react';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import {
  AccessibilityInfo,
  Animated,
  PanResponder,
  StyleSheet,
} from 'react-native';
import { StorySubView } from '../components/trips/detail/StorySubView';
import { TravelPassport } from '../components/trips/detail/TravelPassport';
import {
  getPassportTrip,
  classicStorySlides,
  passportPageAfter,
  passportSwipeDirection,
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
      plannedDays: 2,
      recordedStopCount: 2,
      activeMemberCount: 2,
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
    expect(
      getPassportTrip(
        'fixture-trip',
        { ...syntheticTrip, members: [] },
        { _id: 'owner' },
      ),
    ).toBeNull();
    expect(
      getPassportTrip(
        'fixture-trip',
        {
          ...syntheticTrip,
          members: [
            ...syntheticTrip.members,
            { userId: 'owner', isActive: false },
          ],
        },
        { _id: 'owner' },
      ),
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
      plannedDays: undefined,
      recordedStopCount: 0,
      activeMemberCount: 2,
    });
  });
  it('keeps missing or malformed aggregates unknown, treats same-day and DST-spanning dates as inclusive calendar days', () => {
    const invalid = getPassportTrip(
      'fixture-trip',
      {
        ...syntheticTrip,
        startDate: '2026-02-30',
        endDate: '2026-03-02',
        members: [
          { userId: 'owner', isActive: true },
          { userId: 'incomplete' },
        ],
        stops: undefined,
      },
      { _id: 'owner' },
    )!;
    expect(invalid.plannedDays).toBeUndefined();
    expect(invalid.recordedStopCount).toBeUndefined();
    expect(invalid.activeMemberCount).toBeUndefined();
    const solo = getPassportTrip(
      'fixture-trip',
      {
        ...syntheticTrip,
        startDate: '2026-03-08T00:00:00-05:00',
        endDate: '2026-03-09T00:00:00-04:00',
        members: [
          { userId: 'owner', isActive: true, displayName: 'private name' },
          { userId: 'owner', isActive: true },
          { userId: 'removed', isActive: false },
        ],
        stops: [],
      },
      { _id: 'owner' },
    )!;
    expect(solo.plannedDays).toBe(2);
    expect(solo.activeMemberCount).toBe(1);
    expect(solo.recordedStopCount).toBe(0);
    expect(JSON.stringify(solo)).not.toContain('private name');
    const same = getPassportTrip(
      'fixture-trip',
      { ...syntheticTrip, startDate: '2026-03-08', endDate: '2026-03-08' },
      { _id: 'owner' },
    )!;
    expect(same.plannedDays).toBe(1);
    const reversed = getPassportTrip(
      'fixture-trip',
      { ...syntheticTrip, startDate: '2026-03-09', endDate: '2026-03-08' },
      { _id: 'owner' },
    )!;
    expect(reversed.plannedDays).toBeUndefined();
    const screen = render(<TravelPassport trip={invalid} isDark={false} />);
    fireEvent.press(screen.getByRole('button', { name: 'Open passport' }));
    expect(screen.getByText('Dates not available')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getAllByText('Not available')).toHaveLength(3);
  });
  it('navigates accessible static cover, journey and private postcard without sensitive fields or false visited claims', () => {
    const screen = render(<TravelPassport trip={model} isDark={false} />);
    const passport = within(screen.getByTestId('native-travel-passport'));
    expect(
      passport.getByRole('header', { name: 'Travel Passport' }),
    ).toBeTruthy();
    expect(passport.getByRole('button', { name: 'Previous' })).toBeDisabled();
    fireEvent.press(passport.getByRole('button', { name: 'Open passport' }));
    expect(passport.getByText('Arrival · 2 / 6')).toBeTruthy();
    expect(passport.getByText('FIRST RECORDED STOP')).toBeTruthy();
    expect(passport.getByText('LAST RECORDED STOP')).toBeTruthy();
    fireEvent.press(passport.getByRole('button', { name: 'Next' }));
    expect(passport.getByText('Journey · 3 / 6')).toBeTruthy();
    expect(passport.getByText('First stop')).toBeTruthy();
    expect(passport.getByText('Second stop')).toBeTruthy();
    expect(
      passport.getByText(
        'Recorded trip stops in itinerary order. This is your plan, not proof of places visited.',
      ),
    ).toBeTruthy();
    fireEvent.press(passport.getByRole('button', { name: 'Next' }));
    expect(passport.getByText('By the numbers · 4 / 6')).toBeTruthy();
    expect(passport.getByText('Planned calendar days')).toBeTruthy();
    expect(passport.getByText('Active trip membership records')).toBeTruthy();
    expect(passport.getAllByText('2')).toHaveLength(3);
    fireEvent.press(passport.getByRole('button', { name: 'Next' }));
    expect(passport.getByText('Postcard · 5 / 6')).toBeTruthy();
    expect(
      passport.getByText('Private preview · not a share or export'),
    ).toBeTruthy();
    expect(passport.queryByText('First stop')).toBeNull();
    expect(passport.queryByText('9876')).toBeNull();
    expect(passport.queryByText('private-invite')).toBeNull();
    fireEvent.press(passport.getByRole('button', { name: 'Previous' }));
    expect(passport.getByText('By the numbers · 4 / 6')).toBeTruthy();
    fireEvent.press(passport.getByRole('button', { name: 'Next' }));
    fireEvent.press(passport.getByRole('button', { name: 'Next' }));
    expect(passport.getByText('Back cover · 6 / 6')).toBeTruthy();
    expect(passport.getByText('Every trip has a story')).toBeTruthy();
    fireEvent.press(passport.getByRole('button', { name: 'Close' }));
    expect(passport.getByText('Cover · 1 / 6')).toBeTruthy();
    expect(passportPageAfter(2, 10)).toBe(5);
    expect(passportPageAfter(0, -10)).toBe(0);
  });
  it('recognizes deliberate horizontal page turns without stealing vertical scroll, multi-touch or short drags', () => {
    expect(passportSwipeDirection(-85, 8, 1, 390)).toBe(1);
    expect(passportSwipeDirection(120, -10, 1, 820)).toBe(-1);
    expect(passportSwipeDirection(-85, 70, 1, 390)).toBe(0);
    expect(passportSwipeDirection(-85, 8, 2, 390)).toBe(0);
    expect(passportSwipeDirection(-20, 2, 1, 390)).toBe(0);
    expect(passportSwipeDirection(-20, 2, 1, 390, true)).toBe(1);
    expect(passportSwipeDirection(NaN, 0, 1, 390)).toBe(0);
    expect(passportPageAfter(5, passportSwipeDirection(-85, 8, 1, 390))).toBe(
      5,
    );
    expect(passportPageAfter(0, passportSwipeDirection(85, 8, 1, 390))).toBe(0);
  });
  it('turns the rendered book from a valid swipe and does not animate with reduced motion enabled', async () => {
    const preference = jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockResolvedValue(true);
    const create = jest.spyOn(PanResponder, 'create');
    const timing = jest.spyOn(Animated, 'timing');
    try {
      const screen = render(<TravelPassport trip={model} isDark={false} />);
      await act(async () => {});
      const config = create.mock.calls[create.mock.calls.length - 1][0];
      const event = {} as any;
      const gesture = { dx: -90, dy: 5, numberActiveTouches: 1 } as any;
      expect(config.onMoveShouldSetPanResponder?.(event, gesture)).toBe(true);
      act(() => {
        config.onPanResponderGrant?.(event, gesture);
        config.onPanResponderRelease?.(event, {
          ...gesture,
          numberActiveTouches: 0,
        });
      });
      expect(screen.getByText('Arrival · 2 / 6')).toBeTruthy();
      expect(timing).not.toHaveBeenCalled();
      act(() => {
        config.onPanResponderGrant?.(event, gesture);
        config.onPanResponderMove?.(event, {
          ...gesture,
          numberActiveTouches: 2,
        });
        config.onPanResponderRelease?.(event, gesture);
      });
      expect(screen.getByText('Arrival · 2 / 6')).toBeTruthy();
      fireEvent.press(screen.getByRole('button', { name: 'Next' }));
      expect(screen.getByText('Journey · 3 / 6')).toBeTruthy();
    } finally {
      preference.mockRestore();
      create.mockRestore();
      timing.mockRestore();
    }
  });
  it('uses a single-column book on compact screens and two connected pages in a wider parent, without changing the active page', () => {
    const screen = render(<TravelPassport trip={model} isDark={false} />);
    const stage = screen.getByTestId('native-travel-passport');
    fireEvent(stage, 'layout', {
      nativeEvent: { layout: { width: 390, height: 600, x: 0, y: 0 } },
    });
    fireEvent.press(screen.getByRole('button', { name: 'Open passport' }));
    expect(
      StyleSheet.flatten(screen.getByTestId('passport-book-spread').props.style)
        .flexDirection,
    ).toBe('column');
    expect(screen.getByText('Arrival · 2 / 6')).toBeTruthy();
    fireEvent(stage, 'layout', {
      nativeEvent: { layout: { width: 800, height: 600, x: 0, y: 0 } },
    });
    expect(
      StyleSheet.flatten(screen.getByTestId('passport-book-spread').props.style)
        .flexDirection,
    ).toBe('row');
    expect(screen.getByText('Arrival · 2 / 6')).toBeTruthy();
    fireEvent(stage, 'layout', {
      nativeEvent: { layout: { width: 360, height: 600, x: 0, y: 0 } },
    });
    expect(
      StyleSheet.flatten(screen.getByTestId('passport-book-spread').props.style)
        .flexDirection,
    ).toBe('column');
    expect(screen.getByText('First stop')).toBeTruthy();
  });
  it('shows classic highlights only on explicit selection and removes private content on unauthorized account/route change', () => {
    const onBack = jest.fn();
    const screen = render(
      <StorySubView theme={theme} passportTrip={model} onBack={onBack} />,
    );
    expect(screen.getByText('Travel Passport')).toBeTruthy();
    expect(screen.queryByText(/Total Spend Logged/)).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Back to Overview' }));
    expect(onBack).toHaveBeenCalledTimes(1);
    fireEvent.press(
      screen.getByRole('button', { name: 'View classic highlights' }),
    );
    expect(screen.getByText(/named itinerary stops/)).toBeTruthy();
    expect(screen.queryByText(/Total Spend Logged/)).toBeNull();
    fireEvent.press(
      screen.getByRole('button', { name: 'Open Travel Passport' }),
    );
    expect(screen.getByText('Travel Passport')).toBeTruthy();
    screen.rerender(
      <StorySubView theme={theme} passportTrip={null} onBack={onBack} />,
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
    expect(screen.getByText('No route stops available.')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('No stops have been recorded yet.')).toBeTruthy();
    const light = resolvePassportPreset(false),
      dark = resolvePassportPreset(true);
    expect(light.stage).not.toBe(dark.stage);
    expect(light.paper).not.toBe(dark.paper);
    screen.rerender(<TravelPassport trip={preview} isDark={false} />);
    expect(screen.getByText('Journey · 3 / 6')).toBeTruthy();
    expect(screen.getByText('No stops have been recorded yet.')).toBeTruthy();
  });
});

it('classic story only projects available values and never emits arbitrary image URLs', () => {
  const slides = classicStorySlides({
    title: 'Fictional trip',
    coverImage: 'https://unsafe.test',
    stats: { totalSpent: 500 },
    memberHighlights: [
      { displayName: 'Person', photoURL: 'https://unsafe.test' },
    ],
  });
  expect(slides).toHaveLength(2);
  expect(JSON.stringify(slides)).not.toMatch(/unsafe|undefined|500|Food/);
});

it('only a confirmed non-reduced-motion preference allows a native-driver perspective turn', async () => {
  const preference = jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(false);
  const timing = jest.spyOn(Animated, 'timing').mockReturnValue({
    start: jest.fn(),
    stop: jest.fn(),
    reset: jest.fn(),
  } as any);
  try {
    const screen = render(<TravelPassport trip={model} isDark={false} />);
    await act(async () => {});
    fireEvent.press(screen.getByRole('button', { name: 'Open passport' }));
    expect(screen.getByText('Arrival · 2 / 6')).toBeTruthy();
    expect(
      screen.getByTestId('passport-forward-leaf', {
        includeHiddenElements: true,
      }).props.accessibilityElementsHidden,
    ).toBe(true);
    expect(
      screen.getByTestId('passport-backward-leaf', {
        includeHiddenElements: true,
      }).props.pointerEvents,
    ).toBe('none');
    expect(timing).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        toValue: 0,
        duration: 520,
        isInteraction: false,
      }),
    );
  } finally {
    preference.mockRestore();
    timing.mockRestore();
  }
});
