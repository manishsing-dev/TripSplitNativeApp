import type {
  IItineraryActivity,
  IItineraryDay,
} from '../types/travelPlan.types';
import { serverCurrencyExponent } from './bookingSnapshotMoney';
import { exactMinorV1 } from './money/exactExpenseV1';

const object = (v: unknown): Record<string, any> | null =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, any>)
    : null;
const id = (v: unknown): v is string =>
  typeof v === 'string' && !!v && v.trim() === v;
export function plannerCurrency(trip: unknown): string | undefined {
  const row = object(trip);
  if (!row) return undefined;
  const a = row.baseCurrency,
    b = row.currency;
  if (a != null && b != null && a !== b) return undefined;
  const code = a ?? b;
  return serverCurrencyExponent(code) !== null ? code : undefined;
}
export function parsePlannerCost(
  raw: string,
  currency: unknown,
): number | null {
  const exponent = serverCurrencyExponent(currency);
  if (exponent === null) return null;
  const match = /^(\d+)(?:\.(\d+))?$/.exec(raw.trim());
  if (!match || (match[2]?.length ?? 0) > exponent) return null;
  const major = Number(raw.trim());
  return exactMinorV1(major, exponent) === null ? null : major;
}
function minorCost(cost: unknown, currency: unknown): number | null {
  const exponent = serverCurrencyExponent(currency);
  return exponent === null || typeof cost !== 'number'
    ? null
    : exactMinorV1(cost, exponent);
}
function displayMinor(minor: number, currency: string): string {
  const exponent = serverCurrencyExponent(currency);
  if (exponent === null || !Number.isSafeInteger(minor))
    return 'Amount unavailable';
  return `${currency} ${(minor / 10 ** exponent).toLocaleString('en-IN', { minimumFractionDigits: exponent, maximumFractionDigits: exponent })}`;
}
export function formatItineraryCost(
  event: Pick<IItineraryActivity, 'cost' | 'currency'>,
): string | null {
  if (event.cost == null) return null;
  const minor = minorCost(event.cost, event.currency);
  return minor === null
    ? 'Amount unavailable'
    : displayMinor(minor, event.currency!);
}
export function groupItineraryCosts(
  events: readonly IItineraryActivity[],
): string | null {
  const grouped = new Map<string, number>();
  const invalid = new Set<string>();
  let unavailable = false;
  for (const ev of events) {
    if (ev.cost == null) continue;
    const code =
      serverCurrencyExponent(ev.currency) !== null ? ev.currency! : null;
    if (!code) {
      unavailable = true;
      continue;
    }
    if (invalid.has(code)) continue;
    const minor = minorCost(ev.cost, code),
      total = minor === null ? null : (grouped.get(code) ?? 0) + minor;
    if (total === null || !Number.isSafeInteger(total)) {
      invalid.add(code);
      grouped.delete(code);
      continue;
    }
    grouped.set(code, total);
  }
  const labels = [...grouped].map(([currency, minor]) =>
    displayMinor(minor, currency),
  );
  for (const code of invalid) labels.push(`${code} amount unavailable`);
  if (unavailable) labels.push('Amount unavailable');
  return labels.length ? labels.join(' · ') : null;
}
/** Header form does not own activities and never sends them. Unchanged
 * fields are omitted, including legacy JSON notes unless general changed. */
export function itineraryHeaderPatch(
  item: Partial<IItineraryDay> | undefined,
  values: Record<string, string>,
  initialNotes: string,
  newDayNumber: number,
) {
  const next = {
    date: values.date || '',
    destination: values.destination || '',
    transport: values.transport || '',
    accommodation: values.accommodation || '',
    notes: values.notes?.trim() || '',
  };
  if (!item?._id) return { day: `Day ${newDayNumber}`, ...next };
  const patch: Record<string, string> = {};
  const initialDate =
    typeof item.date === 'string' ? item.date.split('T')[0] : '';
  if (next.date !== initialDate) patch.date = next.date;
  for (const field of ['destination', 'transport', 'accommodation'] as const)
    if (next[field] !== (item[field] || '')) patch[field] = next[field];
  if (
    next.notes !== (typeof initialNotes === 'string' ? initialNotes.trim() : '')
  ) {
    let merged: unknown;
    try {
      merged = JSON.parse(item.notes || '');
    } catch {}
    patch.notes = object(merged)
      ? JSON.stringify({
          ...(merged as Record<string, unknown>),
          general: next.notes,
        })
      : next.notes;
  }
  return patch;
}
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, canonical(v)]),
    );
  return value;
}
const fingerprint = (value: unknown) => JSON.stringify(canonical(value));
const dayId = (day: unknown) => {
  const row = object(day);
  return row && id(row._id) && (row.id == null || row.id === row._id)
    ? row._id
    : null;
};
const activityId = (event: unknown) => {
  const row = object(event);
  return row && id(row._id) && (row.id == null || row.id === row._id)
    ? row._id
    : null;
};
const activityCategories = new Set([
  'sightseeing',
  'food',
  'stay',
  'transit',
  'activity',
  'shopping',
  'other',
]);
const bookingTypes = new Set(['stay', 'flight', 'transport']);
const bookingStatuses = new Set([
  'pending',
  'confirmed',
  'cancelled',
  'delayed',
  'completed',
]);
function activityLinkKey(value: unknown): string | null {
  const row = object(value);
  if (
    !row ||
    !bookingTypes.has(row.linkedBookingType) ||
    !id(row.linkedBookingId)
  )
    return null;
  return `${row.linkedBookingType}:${row.linkedBookingId}`;
}
/** The backend sanitizes the entire array, so reject any unrelated saved
 * non-empty text/link/currency that would be modified by that sanitizer. */
function preservableActivity(value: unknown): boolean {
  const row = object(value);
  if (
    !row ||
    !id(row.activity) ||
    typeof row.time !== 'string' ||
    row.time.trim() !== row.time ||
    !activityCategories.has(row.category)
  )
    return false;
  for (const field of ['location', 'notes', 'bookingReference'])
    if (
      row[field] != null &&
      (typeof row[field] !== 'string' || row[field].trim() !== row[field])
    )
      return false;
  if (
    row.currency != null &&
    (typeof row.currency !== 'string' || !/^([A-Z]{3})$/.test(row.currency))
  )
    return false;
  if (row.vendorRef != null && !object(row.vendorRef)) return false;
  const embedded = object(row.vendorRef)?.bookingLink;
  if (embedded != null) {
    const link = object(embedded);
    if (
      !link ||
      link.type !== row.linkedBookingType ||
      link.id !== row.linkedBookingId ||
      (link.status ?? null) !== (row.linkedBookingStatus ?? null)
    )
      return false;
  }
  if (
    row.linkedBookingType != null ||
    row.linkedBookingId != null ||
    row.linkedBookingStatus != null
  ) {
    if (
      !bookingTypes.has(row.linkedBookingType) ||
      !id(row.linkedBookingId) ||
      (row.linkedBookingStatus != null &&
        !bookingStatuses.has(row.linkedBookingStatus))
    )
      return false;
  }
  return true;
}
function reviewedDay(day: unknown): IItineraryDay | null {
  const row = object(day);
  if (!row || !dayId(row) || !Array.isArray(row.activities)) return null;
  const ids = new Set<string>();
  const links = new Set<string>();
  for (const ev of row.activities) {
    const key = activityId(ev);
    if (
      !key ||
      !preservableActivity(ev) ||
      ids.has(key) ||
      (ev.cost != null &&
        ev.cost !== 0 &&
        minorCost(ev.cost, ev.currency) === null)
    )
      return null;
    ids.add(key);
    const link = activityLinkKey(ev);
    if (link && links.has(link)) return null;
    if (link) links.add(link);
  }
  // Do not hide legacy slots by silently converting an empty legacy array.
  if (row.activities.length === 0) {
    let notes: any;
    try {
      notes = JSON.parse(row.notes || '');
    } catch {}
    if (
      row.morningActivity ||
      row.afternoonActivity ||
      row.sunsetActivity ||
      row.eveningActivity ||
      row.meals?.dinner ||
      notes?.morning ||
      notes?.afternoon ||
      notes?.sunset ||
      notes?.evening
    )
      return null;
  }
  return row as IItineraryDay;
}
export const ITINERARY_REVISION_PROTOCOL = 'reviewed-v1';
export function reviewedItineraryVersion(plan: unknown): number | null {
  const payload = object(plan);
  return payload?.itineraryRevisionProtocol === ITINERARY_REVISION_PROTOCOL &&
    Number.isSafeInteger(payload.version) &&
    payload.version > 0
    ? payload.version
    : null;
}

export type ItineraryDayReview = {
  tripId: string;
  owner: string;
  epoch: number;
  version: number;
  accessRevision: number;
  accessToken: string;
  dayId: string;
  fingerprint: string;
  day: IItineraryDay;
  targetId?: string;
};
export function captureItineraryDayReview(
  day: unknown,
  tripId: unknown,
  owner: unknown,
  epoch: number,
  target: IItineraryActivity | undefined,
  revision: { version: number; accessRevision: number; accessToken: string },
): ItineraryDayReview | null {
  const reviewed = reviewedDay(day);
  if (
    !reviewed ||
    !id(tripId) ||
    !id(owner) ||
    !Number.isSafeInteger(revision?.version) ||
    revision.version < 1 ||
    !Number.isSafeInteger(revision.accessRevision) ||
    !id(revision.accessToken)
  )
    return null;
  const targetId = target ? activityId(target) : undefined;
  if (
    target &&
    (hasLinkedBooking(target) ||
      (target.cost != null &&
        minorCost(target.cost, target.currency) === null) ||
      !targetId ||
      !reviewed.activities?.some(
        ev => ev._id === targetId && fingerprint(ev) === fingerprint(target),
      ))
  )
    return null;
  const copy = JSON.parse(JSON.stringify(reviewed));
  return {
    tripId,
    owner,
    epoch,
    version: revision.version,
    accessRevision: revision.accessRevision,
    accessToken: revision.accessToken,
    dayId: reviewed._id!,
    fingerprint: fingerprint(copy),
    day: copy,
    ...(targetId ? { targetId } : {}),
  };
}
/** Current travel-plan controller sends {status:"success",data:plan}; the
 * older generic success envelope is safe only without contradictory fields. */
export function successfulPlannerResponse(
  raw: unknown,
  tripId: string,
): boolean {
  const response = object(raw),
    plan = object(response?.data);
  return Boolean(
    response &&
    plan &&
    plan.tripId === tripId &&
    (response.status === 'success' || response.success === true) &&
    (response.status == null || response.status === 'success') &&
    (response.success == null || response.success === true),
  );
}
export function confirmedItineraryRevision(
  raw: unknown,
  tripId: string,
  expectedVersion: number,
  allowNoChange = false,
): boolean {
  if (
    !successfulPlannerResponse(raw, tripId) ||
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion < 1
  )
    return false;
  const version = reviewedItineraryVersion(object(raw)?.data);
  return (
    version === expectedVersion + 1 ||
    (allowNoChange && version === expectedVersion)
  );
}
function readDay(
  raw: unknown,
  review: ItineraryDayReview,
  expectedVersion: number,
): IItineraryDay | null {
  const response = object(raw),
    plan = object(response?.data);
  if (
    !successfulPlannerResponse(raw, review.tripId) ||
    !plan ||
    reviewedItineraryVersion(plan) !== expectedVersion ||
    !Array.isArray(plan.itinerary)
  )
    return null;
  const days = plan.itinerary.filter((d: unknown) => dayId(d) === review.dayId);
  if (days.length !== 1) return null;
  const day = reviewedDay(days[0]);
  if (!day) return null;
  const keys = new Set(
    (day.activities ?? [])
      .map(activityLinkKey)
      .filter((key): key is string => Boolean(key)),
  );
  if (
    plan.itinerary.some(
      (other: unknown) =>
        dayId(other) !== review.dayId &&
        Array.isArray(object(other)?.activities) &&
        object(other)!.activities.some((ev: unknown) => {
          const key = activityLinkKey(ev);
          return !!key && keys.has(key);
        }),
    )
  )
    return null;
  return day;
}
const hasLinkedBooking = (event: unknown) => {
  const row = object(event);
  return !!(
    row?.linkedBookingId ||
    row?.linkedBookingType ||
    row?.bookingId ||
    row?.reservationId ||
    row?.bookingReference ||
    row?.isWakeruPartner ||
    row?.vendorBusinessId ||
    row?.vendorServiceId ||
    row?.vendorRef?.isWakeruPartner ||
    row?.vendorRef?.businessId ||
    row?.vendorRef?.serviceId ||
    row?.vendorRef?.bookingLink
  );
};
function mergeManualEvent(
  original: IItineraryActivity | undefined,
  edit: IItineraryActivity,
  baseCurrency?: string,
): IItineraryActivity | null {
  if (!id(edit.activity)) return null;
  if (original && hasLinkedBooking(original)) return null;
  const allowedCurrency = original?.currency ?? baseCurrency;
  // Editing is denomination-preserving; a blank cost remains blank.
  if (
    edit.cost != null &&
    (edit.currency !== allowedCurrency ||
      minorCost(edit.cost, edit.currency) === null)
  )
    return null;
  const next = {
    ...original,
    activity: edit.activity,
    time: edit.time,
    category: edit.category ?? original?.category ?? 'activity',
    location: edit.location,
    notes: edit.notes,
    cost: edit.cost,
    currency: edit.cost == null ? original?.currency : edit.currency,
  };
  if (
    original?.cost != null &&
    edit.cost != null &&
    edit.currency !== original.currency
  )
    return null;
  return next;
}
/** Compare ordinary activity semantic values because backend recreates their
 * generated IDs. Stable linked booking IDs remain part of the proof. */
function semanticActivity(event: IItineraryActivity): string {
  const row = { ...event } as Record<string, any>;
  if (!hasLinkedBooking(event)) {
    delete row._id;
    delete row.id;
  }
  // Server serializes nullable optional scalar fields; equivalent omitted fields
  // must not be treated as a new amount/currency.
  for (const key of [
    'location',
    'notes',
    'cost',
    'currency',
    'category',
    'vendorRef',
    'bookingReference',
  ])
    if (
      row[key] == null ||
      ((key === 'location' || key === 'notes' || key === 'bookingReference') &&
        row[key] === '')
    )
      delete row[key];
  return fingerprint(row);
}
export type ItineraryArrayAction =
  | { kind: 'add' | 'edit'; event: IItineraryActivity; baseCurrency?: string }
  | { kind: 'delete' };
export async function applyReviewedItineraryArray(
  review: ItineraryDayReview,
  action: ItineraryArrayAction,
  dependencies: {
    isCurrent: () => boolean;
    read: () => Promise<unknown>;
    write: (
      activities: IItineraryActivity[],
      expectedVersion: number,
    ) => Promise<unknown>;
  },
): Promise<void> {
  const current = () => {
    if (!dependencies.isCurrent())
      throw new Error('Trip account changed. Reopen the itinerary to review.');
  };
  current();
  const fresh = readDay(await dependencies.read(), review, review.version);
  current();
  if (!fresh || fingerprint(fresh) !== review.fingerprint)
    throw new Error(
      'Itinerary changed or is unavailable. Refresh and review before saving.',
    );
  const currentEvents = [...(fresh.activities ?? [])];
  let next: IItineraryActivity[];
  if (action.kind === 'add') {
    if (review.targetId) throw new Error('Review the intended activity.');
    const event = mergeManualEvent(
      undefined,
      action.event,
      action.baseCurrency,
    );
    if (!event) throw new Error('Review the activity and its exact currency.');
    next = [...currentEvents, event];
  } else {
    if (!review.targetId) throw new Error('Activity identity unavailable.');
    const index = currentEvents.findIndex(ev => ev._id === review.targetId);
    if (index < 0 || hasLinkedBooking(currentEvents[index]))
      throw new Error(
        'A linked booking cannot be changed through the itinerary editor.',
      );
    if (action.kind === 'delete')
      next = currentEvents.filter(ev => ev._id !== review.targetId);
    else {
      const event = mergeManualEvent(
        currentEvents[index],
        action.event,
        action.baseCurrency,
      );
      if (!event)
        throw new Error('Review the activity and its exact currency.');
      next = currentEvents.map((ev, i) => (i === index ? event : ev));
    }
  }
  current();
  const ack = await dependencies.write(next, review.version);
  current();
  if (!confirmedItineraryRevision(ack, review.tripId, review.version))
    throw new Error(
      'Itinerary write not verified. Refresh before further changes.',
    );
  const after = readDay(await dependencies.read(), review, review.version + 1);
  current();
  if (
    !after ||
    fingerprint((after.activities ?? []).map(semanticActivity)) !==
      fingerprint(next.map(semanticActivity))
  )
    throw new Error(
      'Saved itinerary could not be verified. Refresh before retrying.',
    );
}
