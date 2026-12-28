import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { ThemeProvider } from '@tripsplit/design-system';

jest.mock('react-native-reanimated', () => {
  const ReactMock = require('react');
  const { View, Pressable } = require('react-native');
  return {
    __esModule: true,
    default: {
      View: ({ children, style, ...rest }: any) =>
        ReactMock.createElement(View, { style, ...rest }, children),
      createAnimatedComponent:
        (Comp: any) =>
        ({ children, style, ...rest }: any) =>
          ReactMock.createElement(
            Comp || Pressable,
            { style, ...rest },
            children,
          ),
    },
    FadeIn: { duration: () => ({}) },
    FadeInDown: { delay: () => ({ duration: () => ({}) }) },
    useSharedValue: (v: number) => ({ value: v }),
    useAnimatedStyle: (fn: () => any) => fn(),
    useReducedMotion: () => false,
    withTiming: (v: number) => v,
  };
});

jest.mock('expo-linear-gradient', () => {
  const ReactMock = require('react');
  const { View } = require('react-native');
  return {
    LinearGradient: ({ children, style, ...rest }: any) =>
      ReactMock.createElement(View, { style, ...rest }, children),
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
  },
}));

jest.mock('../utils/haptics', () => ({
  haptics: {
    light: jest.fn(),
    medium: jest.fn(),
    selection: jest.fn(),
  },
}));

jest.mock('@react-native-vector-icons/lucide', () => {
  const ReactMock = require('react');
  const { Text } = require('react-native');
  return ({ name }: any) => ReactMock.createElement(Text, null, name);
});

import { ItineraryTimeline } from '../components/trips/planner/ItineraryTimeline';
import { ItineraryEventModal } from '../components/trips/planner/ItineraryEventModal';

describe('ItineraryTimeline Editorial Vertical Rail', () => {
  it('renders vertical rail with empty day compact add strip and overflow menu', () => {
    const onAddEvent = jest.fn();
    const onEdit = jest.fn();
    const onDelete = jest.fn();

    const { getByText, getByTestId } = render(
      <ThemeProvider mode="dark" cardStyle="glass" backgroundBlur={50}>
        <ItineraryTimeline
          days={[
            {
              _id: 'd1',
              day: 'Day 1',
              date: '2026-12-04',
              destination: 'Goa',
              accommodation: '',
              transport: '',
              notes: '',
              activities: [],
            },
          ]}
          onEdit={onEdit}
          onDelete={onDelete}
          onAddEvent={onAddEvent}
          onAddDay={jest.fn()}
        />
      </ThemeProvider>,
    );

    expect(getByText('Day 1')).toBeTruthy();
    expect(getByText('Plan Day 1 stops')).toBeTruthy();
    fireEvent.press(getByTestId('day-add-event-0'));
    expect(onAddEvent).toHaveBeenCalledWith(0);

    fireEvent.press(getByTestId('day-more-btn-0'));
    fireEvent.press(getByText('Edit Day Details'));
    expect(onEdit).toHaveBeenCalledWith(0);
  });

  it('renders multi-day jump pills, photo spotlight card, and partner Book Stay action', () => {
    const onBookPartnerStop = jest.fn();
    const { getByText, getAllByText } = render(
      <ThemeProvider mode="light" cardStyle="solid" backgroundBlur={50}>
        <ItineraryTimeline
          days={[
            {
              _id: 'd1',
              day: 'Day 1',
              date: '2026-12-04',
              destination: 'Kyoto',
              accommodation: 'Ryokan Kamo',
              transport: 'Shinkansen',
              notes: '',
              activities: [
                {
                  _id: 'ev1',
                  time: '09:00 AM',
                  activity: 'Fushimi Inari Shrine',
                  category: 'sightseeing',
                  location: 'Kyoto, Japan',
                  vendorRef: {
                    isWakeruPartner: true,
                    businessId: 'biz-1',
                  },
                },
              ],
            },
            {
              _id: 'd2',
              day: 'Day 2',
              date: '2026-12-05',
              destination: 'Arashiyama',
              accommodation: '',
              transport: '',
              notes: '',
              activities: [],
            },
          ]}
          onEdit={jest.fn()}
          onDelete={jest.fn()}
          onBookPartnerStop={onBookPartnerStop}
        />
      </ThemeProvider>,
    );

    expect(getByText('All Days')).toBeTruthy();
    expect(getAllByText('Fushimi Inari Shrine').length).toBeGreaterThanOrEqual(
      2,
    );
    expect(getByText('Ryokan Kamo')).toBeTruthy();

    fireEvent.press(getByText('Book Stay'));
    expect(onBookPartnerStop).toHaveBeenCalledTimes(1);
  });
});

it('renders mixed known currency groups without a fake booking pass and passes actual event identity after sorting', () => {
  const remove = jest.fn();
  const early = {
    _id: 'early',
    time: '09:00',
    activity: 'Early',
    category: 'activity' as const,
    cost: 100,
    currency: 'JPY',
  };
  const late = {
    _id: 'late',
    time: '19:00',
    activity: 'Late',
    category: 'food' as const,
    cost: 1.234,
    currency: 'KWD',
  };
  const { getByText, getByLabelText, queryByText } = render(
    <ThemeProvider mode="light" cardStyle="solid" backgroundBlur={50}>
      <ItineraryTimeline
        days={[
          {
            _id: 'd1',
            day: 'Day 1',
            date: '2026-12-27',
            destination: 'Kyoto',
            accommodation: '',
            transport: '',
            notes: '',
            activities: [late, early],
          },
        ]}
        vendorBookings={[
          {
            id: 'b1',
            tripId: 'trip-fixture',
            bookingDate: '2026-12-27',
            businessName: 'Actual booking',
          },
        ]}
        currency="INR"
        tripId="trip-fixture"
        onEdit={jest.fn()}
        onDelete={jest.fn()}
        onDeleteEvent={remove}
      />
    </ThemeProvider>,
  );
  expect(getByText('JPY 100 · KWD 1.234')).toBeTruthy();
  expect(getByText('STATUS UNAVAILABLE · View booking details')).toBeTruthy();
  expect(queryByText('CONFIRMED · Tap to open pass')).toBeNull();
  fireEvent.press(getByLabelText('Delete Early'));
  expect(remove).toHaveBeenCalledWith(0, 0, early);
});

it('event editor preserves explicit KWD cost when trip base is INR, and unknown denomination cannot silently relabel', () => {
  const save = jest.fn();
  const event = {
    _id: 'event1',
    time: '09:00',
    activity: 'Foreign planned cost',
    category: 'activity' as const,
    cost: 12.345,
    currency: 'KWD',
  };
  const tree = render(
    <ThemeProvider mode="light" cardStyle="solid" backgroundBlur={50}>
      <ItineraryEventModal
        visible
        dayLabel="Day 1"
        initialEvent={event}
        currency="INR"
        onClose={() => {}}
        onSave={save}
      />
    </ThemeProvider>,
  );
  expect(tree.getByText('Est. Cost (KWD)')).toBeTruthy();
  fireEvent.press(tree.getByText('Save Event'));
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({ cost: 12.345, currency: 'KWD' }),
  );
  tree.rerender(
    <ThemeProvider mode="light" cardStyle="solid" backgroundBlur={50}>
      <ItineraryEventModal
        visible
        dayLabel="Day 1"
        initialEvent={{ ...event, currency: undefined }}
        currency="INR"
        onClose={() => {}}
        onSave={save}
      />
    </ThemeProvider>,
  );
  expect(tree.getByText('Est. Cost (currency unavailable)')).toBeTruthy();
  fireEvent.press(tree.getByText('Save Event'));
  expect(save).toHaveBeenCalledTimes(1);
});

it('read-only timeline does not dispatch any add/edit/delete action', () => {
  const edit = jest.fn(),
    remove = jest.fn(),
    add = jest.fn(),
    addEvent = jest.fn(),
    removeEvent = jest.fn();
  const tree = render(
    <ThemeProvider mode="light" cardStyle="solid" backgroundBlur={50}>
      <ItineraryTimeline
        days={[
          {
            _id: 'read-only-day',
            day: 'Day 1',
            date: '2026-12-27',
            destination: 'Kyoto',
            accommodation: '',
            transport: '',
            notes: '',
            activities: [
              {
                _id: 'activity',
                time: '10:00',
                activity: 'Visit',
                category: 'activity',
              },
            ],
          },
        ]}
        canEdit={false}
        onEdit={edit}
        onDelete={remove}
        onAddDay={add}
        onAddEvent={addEvent}
        onDeleteEvent={removeEvent}
      />
    </ThemeProvider>,
  );
  const more = tree.getByLabelText('Day 1 actions');
  fireEvent.press(more);
  expect(tree.queryByText('Edit Day Details')).toBeNull();
  expect(tree.queryByLabelText('Delete Visit')).toBeNull();
  for (const handler of [edit, remove, add, addEvent, removeEvent])
    expect(handler).not.toHaveBeenCalled();
});
