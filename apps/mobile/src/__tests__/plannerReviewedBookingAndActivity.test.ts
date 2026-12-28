import {
  plannerBookingOnDate,
  plannerBookingReference,
  plannerBookingStatus,
  plannerGuestLabel,
  relatedStopBooking,
  reviewedTripBookings,
} from '../utils/plannerBookingReview';
import {
  applyReviewedItineraryArray,
  captureItineraryDayReview,
  formatItineraryCost,
  groupItineraryCosts,
  itineraryHeaderPatch,
  parsePlannerCost,
  plannerCurrency,
} from '../utils/plannerItineraryReview';
import type {
  IItineraryActivity,
  IItineraryDay,
} from '../types/travelPlan.types';
const a = {
  _id: 'event-a',
  id: 'event-a',
  activity: 'Morning',
  time: '09:00',
  category: 'activity',
  cost: 1234,
  currency: 'JPY',
} as IItineraryActivity;
const b = {
  _id: 'event-b',
  id: 'event-b',
  activity: 'Evening',
  time: '19:00',
  category: 'food',
  cost: 12.345,
  currency: 'KWD',
} as IItineraryActivity;
const linked = {
  _id: 'link-a',
  id: 'link-a',
  activity: 'Reserved stay',
  time: '12:00',
  category: 'stay',
  cost: 100,
  currency: 'JPY',
  bookingReference: 'REF-1',
  linkedBookingId: 'booking1',
  linkedBookingType: 'stay',
  linkedBookingStatus: 'confirmed',
  vendorRef: { isWakeruPartner: true, businessId: 'venue' },
} as IItineraryActivity;
const day: IItineraryDay = {
  _id: 'day1',
  date: '2026-12-27',
  day: 'Day 1',
  destination: 'Kyoto',
  transport: 'Train',
  accommodation: 'Stay',
  notes: '{"morning":"Legacy note","general":"old"}',
  activities: [b, a, linked],
};
const get = (d: IItineraryDay, tripId = 'trip1', version = 12) => ({
  status: 'success',
  data: {
    tripId,
    version,
    itineraryRevisionProtocol: 'reviewed-v1',
    itinerary: [d],
  },
});
const revision = { version: 12, accessRevision: 1, accessToken: 'fake-token' };
const review = (target?: IItineraryActivity) =>
  captureItineraryDayReview(day, 'trip1', 'owner1', 1, target, revision)!;
const after = (events: IItineraryActivity[]) => ({
  ...day,
  activities: events.map((ev, i) =>
    ev === linked || ev._id === 'link-a'
      ? ev
      : { ...ev, _id: 'new-' + i, id: 'new-' + i },
  ),
});
it('header update omits stale activities and unchanged fields, preserves concurrent appended IDs and legacy notes', () => {
  const patch = itineraryHeaderPatch(
    day,
    {
      date: '2026-12-27',
      destination: 'Osaka',
      transport: 'Train',
      accommodation: 'Stay',
      notes: 'new',
    },
    'old',
    1,
  );
  expect(patch).toEqual({
    destination: 'Osaka',
    notes: '{"morning":"Legacy note","general":"new"}',
  });
  const concurrent = {
    ...day,
    activities: [
      ...day.activities!,
      { ...a, _id: 'concurrent-id', activity: 'Concurrent activity' },
    ],
  };
  expect({ ...concurrent, ...patch }).toMatchObject({
    activities: concurrent.activities,
  });
  expect(
    itineraryHeaderPatch(
      day,
      {
        date: '2026-12-27',
        destination: 'Kyoto',
        transport: 'Train',
        accommodation: 'Stay',
        notes: 'old',
      },
      'old',
      1,
    ),
  ).toEqual({});
});
it('uses exact booking/trip/reservation identity, no notes heuristic or fabricated status/ref/date', () => {
  const booking = {
    id: 'booking1',
    tripId: 'trip1',
    status: 'ACCEPTED',
    bookingDate: '2026-12-27',
    reservation: { id: 'res1', bookingRequestId: 'booking1', tripId: 'trip1' },
  };
  const wrong = { ...booking, id: 'wrong', tripId: 'other' };
  const forged = { id: 'forged', reservation: { tripId: 'trip1' } };
  const conflict = {
    ...booking,
    id: 'conflict',
    reservation: { id: 'r2', bookingRequestId: 'conflict', tripId: 'other' },
  };
  expect(
    reviewedTripBookings(
      [booking, booking, wrong, forged, conflict],
      'trip1',
    ).map(r => r.id),
  ).toEqual(['booking1']);
  expect(
    reviewedTripBookings([{ ...booking, tripId: 'other' }, booking], 'trip1'),
  ).toEqual([]);
  expect(
    relatedStopBooking([booking], 'trip1', { notes: '#booking1' }),
  ).toBeNull();
  expect(
    relatedStopBooking([booking], 'trip1', {
      clientOperationId: 'booking_res1',
    })?.id,
  ).toBe('booking1');
  expect(
    relatedStopBooking([booking], 'other', {
      clientOperationId: 'booking_res1',
    }),
  ).toBeNull();
  expect(plannerBookingStatus(undefined)).toBe('STATUS UNAVAILABLE');
  expect(plannerBookingStatus('accepted')).toBe('ACCEPTED');
  expect(plannerBookingReference(undefined)).toBe('Reference unavailable');
  expect(plannerGuestLabel(undefined)).toBeNull();
  expect(
    plannerBookingOnDate(
      {
        ...booking,
        reservation: { ...booking.reservation, bookingDate: '2026-12-28' },
      } as any,
      '2026-12-27',
    ),
  ).toBe(false);
  expect(
    plannerBookingOnDate(
      { ...booking, bookingDate: undefined, createdAt: '2026-12-27' } as any,
      '2026-12-27',
    ),
  ).toBe(false);
});
it('fresh same-day stable ID edits unsorted target and preserves linked activity, currency and other rows; verifies regenerated ordinary IDs', async () => {
  const current = review(a),
    edited = { ...a, activity: 'Morning revised' };
  let requested: IItineraryActivity[] = [];
  const read = jest
    .fn()
    .mockResolvedValueOnce(get(day))
    .mockImplementationOnce(async () => get(after(requested), 'trip1', 13));
  const write = jest.fn(async (events: IItineraryActivity[]) => {
    requested = events;
    return get(after(events), 'trip1', 13);
  });
  await applyReviewedItineraryArray(
    current,
    { kind: 'edit', event: edited, baseCurrency: 'INR' },
    { isCurrent: () => true, read, write },
  );
  expect(requested[0]).toEqual(b);
  expect(requested[1]).toMatchObject({
    _id: 'event-a',
    activity: 'Morning revised',
    currency: 'JPY',
    cost: 1234,
  });
  expect(requested[2]).toEqual(linked);
  expect(read).toHaveBeenCalledTimes(2);
  expect(write).toHaveBeenCalledTimes(1);
  expect(
    captureItineraryDayReview(day, 'trip1', 'owner1', 1, linked, revision),
  ).toBeNull();
  expect(
    captureItineraryDayReview(
      {
        ...day,
        activities: [linked, { ...linked, _id: 'duplicate', id: 'duplicate' }],
      },
      'trip1',
      'owner1',
      1,
      undefined,
      revision,
    ),
  ).toBeNull();
});
it('fails before write on concurrent append, stale owner, wrong trip, missing ID or foreign redenomination', async () => {
  const write = jest.fn(async () => get(day));
  const current = review(a);
  const edit = {
    kind: 'edit' as const,
    event: { ...a, activity: 'Morning revised' },
    baseCurrency: 'INR',
  };
  await expect(
    applyReviewedItineraryArray(current, edit, {
      isCurrent: () => true,
      read: async () =>
        get({
          ...day,
          activities: [...day.activities!, { ...a, _id: 'concurrent' }],
        }),
      write,
    }),
  ).rejects.toThrow('changed');
  let active = true;
  await expect(
    applyReviewedItineraryArray(current, edit, {
      isCurrent: () => active,
      read: async () => {
        active = false;
        return get(day);
      },
      write,
    }),
  ).rejects.toThrow('account changed');
  await expect(
    applyReviewedItineraryArray(current, edit, {
      isCurrent: () => true,
      read: async () => get(day, 'wrong'),
      write,
    }),
  ).rejects.toThrow('unavailable');
  await expect(
    applyReviewedItineraryArray(
      current,
      { ...edit, event: { ...a, currency: 'INR' } },
      { isCurrent: () => true, read: async () => get(day), write },
    ),
  ).rejects.toThrow('currency');
  expect(
    captureItineraryDayReview(
      { ...day, activities: [{ ...a, _id: undefined }] },
      'trip1',
      'owner1',
      1,
      undefined,
      revision,
    ),
  ).toBeNull();
  expect(
    captureItineraryDayReview(
      { ...day, activities: [a, { ...b, notes: '  legacy padded note' }] },
      'trip1',
      'owner1',
      1,
      undefined,
      revision,
    ),
  ).toBeNull();
  expect(write).not.toHaveBeenCalled();
});
it('verified readback requires exact linked and unrelated rows, never claims success on dropped/changed rows or stale ACK', async () => {
  const current = review();
  const event = {
    activity: 'New visit',
    time: '13:00',
    category: 'activity',
    cost: 10,
    currency: 'JPY',
  } as IItineraryActivity;
  let requested: IItineraryActivity[] = [];
  const write = jest.fn(async (events: IItineraryActivity[]) => {
    requested = events;
    return get(after(events), 'trip1', 13);
  });
  const read = jest
    .fn()
    .mockResolvedValueOnce(get(day))
    .mockImplementationOnce(async () =>
      get(after(requested.filter(ev => ev._id !== 'link-a')), 'trip1', 13),
    );
  await expect(
    applyReviewedItineraryArray(
      current,
      { kind: 'add', event, baseCurrency: 'JPY' },
      { isCurrent: () => true, read, write },
    ),
  ).rejects.toThrow('could not be verified');
  const badAck = jest.fn(async () => ({ success: false }));
  await expect(
    applyReviewedItineraryArray(
      current,
      { kind: 'add', event, baseCurrency: 'JPY' },
      { isCurrent: () => true, read: async () => get(day), write: badAck },
    ),
  ).rejects.toThrow('not verified');
  const okRead = jest
    .fn()
    .mockResolvedValueOnce(get(day))
    .mockImplementationOnce(async () => get(after(requested), 'trip1', 13));
  await applyReviewedItineraryArray(
    current,
    { kind: 'add', event, baseCurrency: 'JPY' },
    { isCurrent: () => true, read: okRead, write },
  );
  expect(requested).toHaveLength(4);
});
it('known JPY/KWD groups stay separate, unknown/invalid costs unavailable, no default INR', () => {
  expect(groupItineraryCosts([a, b, linked])).toBe('JPY 1,334 · KWD 12.345');
  expect(
    groupItineraryCosts([a, b, { ...a, cost: 0, currency: undefined }]),
  ).toBe('JPY 1,234 · KWD 12.345 · Amount unavailable');
  expect(groupItineraryCosts([a, { ...a, cost: 1.5 }])).toBe(
    'JPY amount unavailable',
  );
  expect(formatItineraryCost({ ...a, currency: undefined })).toBe(
    'Amount unavailable',
  );
  expect(formatItineraryCost({ ...b, cost: 0 })).toBe('KWD 0.000');
  expect(parsePlannerCost('12.345', 'KWD')).toBe(12.345);
  expect(parsePlannerCost('12.345', 'INR')).toBeNull();
  expect(parsePlannerCost('1.2', 'JPY')).toBeNull();
  expect(plannerCurrency({})).toBeUndefined();
  expect(
    plannerCurrency({ currency: 'JPY', baseCurrency: 'INR' }),
  ).toBeUndefined();
});

it('authoritative revision prevents a stale reviewed array even if this day did not change', async () => {
  const write = jest.fn();
  await expect(
    applyReviewedItineraryArray(
      review(a),
      { kind: 'edit', event: a },
      {
        isCurrent: () => true,
        read: async () => get(day, 'trip1', 13),
        write,
      },
    ),
  ).rejects.toThrow('changed');
  expect(write).not.toHaveBeenCalled();
  const oldServer = get(day);
  delete (oldServer.data as any).itineraryRevisionProtocol;
  await expect(
    applyReviewedItineraryArray(
      review(a),
      { kind: 'edit', event: a },
      {
        isCurrent: () => true,
        read: async () => oldServer,
        write,
      },
    ),
  ).rejects.toThrow('unavailable');
  expect(write).not.toHaveBeenCalled();
});

it('passes exactly the reviewed version into the atomic write and rejects an old response', async () => {
  const edit = { ...a, activity: 'Reviewed revised activity' };
  const write = jest.fn(async (_events, _expectedVersion) => get(day));
  const read = jest.fn(async () => get(day));
  await expect(
    applyReviewedItineraryArray(
      review(a),
      { kind: 'edit', event: edit },
      {
        isCurrent: () => true,
        read,
        write,
      },
    ),
  ).rejects.toThrow('not verified');
  expect(write).toHaveBeenCalledWith(expect.any(Array), 12);
  expect(read).toHaveBeenCalledTimes(1);
});
