/** Field-limited, private read model. Never includes photos, precise locations or money. */
export type PassportTrip = {
  id: string;
  title: string;
  dates?: string;
  completed: boolean;
  stops: string[];
  /** Inclusive planned calendar dates, never an assertion of days actually travelled. */
  plannedDays?: number;
  /** Named, non-General rows from an explicitly supplied itinerary. */
  recordedStopCount?: number;
  /** Distinct active membership records, not attendance or the planned group size. */
  activeMemberCount?: number;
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
  // Dates are canonical calendar days, not milliseconds between local timestamps.
  const plannedDays =
    dates && start && end
      ? (Date.parse(end + 'T00:00:00Z') - Date.parse(start + 'T00:00:00Z')) /
          86400000 +
        1
      : undefined;
  // Do not synthesize a group size from partial/malformed membership rows.
  const membershipComplete =
    Array.isArray(trip.members) &&
    members.length > 0 &&
    members.every(
      member =>
        member &&
        typeof member.isActive === 'boolean' &&
        (!member.isActive || Boolean(identity(member.userId ?? member._id))),
    );
  const activeMemberCount = membershipComplete
    ? new Set(
        members
          .filter(member => member.isActive)
          .map(member => identity(member.userId ?? member._id)),
      ).size
    : undefined;
  return {
    id: routeId,
    title:
      typeof trip.title === 'string' && trip.title.trim()
        ? trip.title.trim()
        : 'Your trip',
    dates,
    completed: trip.status === 'completed',
    stops,
    plannedDays,
    recordedStopCount: Array.isArray(trip.stops) ? stops.length : undefined,
    activeMemberCount: activeMemberCount || undefined,
  };
}

/** Local, contrast-safe art; no remote artwork, script or untrusted styling. */
export function resolvePassportPreset(
  isDark: boolean,
  edition: PassportEdition = 'explorer',
) {
  if (edition === 'christmas')
    return {
      stage: isDark ? '#302426' : '#E9DED6',
      stageInk: isDark ? '#FFF1D7' : '#48252C',
      cover: '#682C38',
      foil: '#F6D998',
      paper: isDark ? '#382B2B' : '#FFF8E9',
      ink: isDark ? '#FFF1D7' : '#48252C',
      accent: isDark ? '#F6D998' : '#862E3F',
      line: isDark ? '#896B69' : '#BEA39B',
    };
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

export const passportPages = [
  'Cover',
  'Arrival',
  'Journey',
  'By the numbers',
  'Postcard',
  'Back cover',
] as const;
export function passportPageAfter(page: number, delta: number): number {
  return Math.max(0, Math.min(passportPages.length - 1, page + delta));
}

/** Horizontal one-finger turns only; vertical scrolling and multi-touch remain native. */
export function passportSwipeDirection(
  dx: number,
  dy: number,
  touches: number,
  width: number,
  capture = false,
): -1 | 0 | 1 {
  if (touches !== 1 || !Number.isFinite(dx) || !Number.isFinite(dy)) return 0;
  const threshold = capture ? 16 : Math.max(48, Math.min(96, width * 0.12));
  if (
    !Number.isFinite(threshold) ||
    Math.abs(dx) < threshold ||
    Math.abs(dx) <= Math.abs(dy) * 1.5
  )
    return 0;
  return dx < 0 ? 1 : -1;
}

export type PassportEdition = 'explorer' | 'christmas';
type RecordValue = Record<string, unknown>;
const record = (value: unknown): RecordValue | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as RecordValue)
    : null;

/** The account setting and the user's selected wallpaper win over seasonal art. */
export function allowsSeasonalPassport(response: unknown): boolean {
  const body = record(response);
  const data = record(body?.data);
  if (body?.success !== true || !data) return false;
  const prefs = record(data.preferences) ?? data;
  const appearance = record(prefs.appearance);
  if (!appearance) return false;
  if (appearance.seasonalThemesEnabled === false) return false;
  const type = appearance.backgroundType;
  return !(
    (type === 'color' && Boolean(appearance.backgroundColor)) ||
    (type === 'image' && Boolean(appearance.backgroundImage)) ||
    (type === 'video' && Boolean(appearance.backgroundVideo))
  );
}
/** Only a recognized server-approved, currently eligible dashboard preset may decorate a passport. */
export function seasonalPassportEdition(
  response: unknown,
  now = Date.now(),
): PassportEdition {
  const body = record(response);
  const theme = record(record(body?.data)?.theme);
  if (
    body?.success !== true ||
    theme?.presetKey !== 'christmas' ||
    (theme.targetSurface !== 'dashboard' && theme.targetSurface !== 'both') ||
    (typeof theme.status === 'string' && theme.status !== 'active')
  )
    return 'explorer';
  const start = theme.startsAt;
  const end = theme.endsAt;
  if (
    (start !== null &&
      (typeof start !== 'string' ||
        !Number.isFinite(Date.parse(start)) ||
        Date.parse(start) > now)) ||
    (end !== null &&
      (typeof end !== 'string' ||
        !Number.isFinite(Date.parse(end)) ||
        Date.parse(end) <= now))
  )
    return 'explorer';
  return 'christmas';
}
