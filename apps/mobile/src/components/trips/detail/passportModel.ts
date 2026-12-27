/** Field-limited, private read model. Never includes photos, precise locations or money. */
export type PassportTrip = {
  id: string;
  title: string;
  dates?: string;
  completed: boolean;
  stops: string[];
};

const identity = (value: unknown): string => {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    const ref = value as Record<string, unknown>;
    return identity(ref._id ?? ref.id ?? ref.userId);
  }
  return '';
};

function dateOnly(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value))
    return;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return;
  const day = value.slice(0, 10);
  const calendar = new Date(`${day}T00:00:00Z`);
  if (
    !Number.isFinite(calendar.getTime()) ||
    calendar.toISOString().slice(0, 10) !== day
  )
    return;
  return day;
}

/** Recheck the current route and identity before projecting any authorized trip data. */
export function getPassportTrip(
  routeId: unknown,
  trip: Record<string, unknown> | null | undefined,
  user: Record<string, unknown> | null | undefined,
  unavailable = false,
): PassportTrip | null {
  if (
    unavailable ||
    typeof routeId !== 'string' ||
    !routeId ||
    !trip ||
    !user ||
    user.isActive === false
  )
    return null;
  const tripId = identity(trip._id ?? trip.id);
  if (tripId !== routeId) return null;
  const aliases = new Set(
    [user._id, user.id, user.userId, user.firebaseUid]
      .map(identity)
      .filter(Boolean),
  );
  if (!aliases.size) return null;
  const members = Array.isArray(trip.members)
    ? (trip.members as Record<string, unknown>[])
    : [];
  const linked = members.find(member =>
    aliases.has(identity(member?.userId ?? member?._id)),
  );
  const activeMember = linked?.isActive === true;
  const owner =
    aliases.has(identity(trip.createdBy)) && linked?.isActive !== false;
  if (!activeMember && !owner) return null;
  const start = dateOnly(trip.startDate);
  const end = dateOnly(trip.endDate);
  const dates =
    start && end && start <= end
      ? start === end
        ? start
        : `${start} – ${end}`
      : undefined;
  const rawStops = Array.isArray(trip.stops)
    ? (trip.stops as Record<string, unknown>[])
    : [];
  const stops = rawStops
    .map((stop, index) => ({
      name: typeof stop?.name === 'string' ? stop.name.trim() : '',
      order:
        typeof stop?.order === 'number' && Number.isFinite(stop.order)
          ? stop.order
          : index,
      index,
    }))
    .filter(stop => stop.name && stop.name.toLowerCase() !== 'general')
    .sort((a, b) => a.order - b.order || a.index - b.index)
    .map(stop => stop.name);
  return {
    id: routeId,
    title:
      typeof trip.title === 'string' && trip.title.trim()
        ? trip.title.trim()
        : 'Your trip',
    dates,
    completed: trip.status === 'completed',
    stops,
  };
}

/** No native seasonal config resolver exists yet; always use safe evergreen palettes. */
export function resolvePassportPreset(isDark: boolean) {
  return {
    stage: isDark ? '#132D29' : '#E4EDE3',
    stageInk: isDark ? '#F5F2DB' : '#233E34',
    cover: '#143E31',
    foil: '#E4C87F',
    paper: isDark ? '#223B34' : '#FFF7E5',
    ink: isDark ? '#F8EED9' : '#203D32',
    accent: isDark ? '#D9BE7C' : '#62461A',
    line: isDark ? '#526B5A' : '#C8B98C',
  };
}

export function passportPageAfter(page: number, delta: number): number {
  return Math.max(0, Math.min(2, page + delta));
}
