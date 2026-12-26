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
