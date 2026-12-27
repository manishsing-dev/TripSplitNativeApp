// Durable per-account metadata; deliberately never cleared by a normal pull.
export const tripRevocationKey = (tripId: string) =>
  `trip_revoked_v1:${tripId}`;

export function revokedTripError() {
  return Object.assign(new Error('Trip membership was revoked on the server'), {
    statusCode: 403,
  });
}

let revision = 0;
const listeners = new Set<() => void>();

export const getTripRevocationRevision = () => revision;

export function onTripRevocation(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Call only after the current account's marker is durably stored. */
export function notifyTripRevocation() {
  revision++;
  listeners.forEach(listener => listener());
}

// Serialize the local marker transition with sync revocation for the same
// account session and trip. Network membership checks are never done while
// holding this lock; they are revalidated after acquiring it.
const transitions = new Map<string, Promise<void>>();
export async function withTripAccessLock<T>(
  epoch: number,
  tripId: string,
  operation: () => Promise<T>,
): Promise<T> {
  const key = `${epoch}:${tripId}`;
  const previous = transitions.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>(resolve => {
    release = resolve;
  });
  const tail = previous.then(() => current);
  transitions.set(key, tail);
  await previous;
  try {
    return await operation();
  } finally {
    release();
    if (transitions.get(key) === tail) transitions.delete(key);
  }
}
