import {
  getSessionEpoch,
  getSyncAccountId,
  assertSessionEpoch,
} from '../db/sessionEpoch';
import {
  getTripRevocationRevision,
  withTripAccessLock,
} from '../db/tripRevocation';
import { MMKVStorage } from '../core/storage/MMKVStorage';
import { generateUUID } from '../utils/uuid';
import { successfulPlannerResponse } from '../utils/plannerItineraryReview';
import {
  filterPlannerDocuments,
  plannerDocumentOwners,
} from '../utils/plannerDocumentPrivacy';
import { filterPackingPlan } from '../utils/plannerPackingScope';
import type { ITravelPlan } from '../types/travelPlan.types';

const object = (v: unknown): Record<string, any> | null =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, any>)
    : null;
const id = (v: unknown): v is string =>
  typeof v === 'string' && !!v && v.trim() === v;
export type PlannerReadScope = {
  owner: string;
  epoch: number;
  tripId: string;
  revision: number;
};
export type PlannerSectionScope = { key: string; sections: string[] };
const fields: Record<string, string[]> = {
  overview: [
    'budgetOverview',
    'estimatedTotalBudget',
    'budgetUtilization',
    'notes',
    'travelGoals',
  ],
  budget: ['budgetOverview', 'estimatedTotalBudget', 'budgetUtilization'],
  checklist: ['checklist'],
  flights: ['flightDetails', 'bookedFlights'],
  accommodations: ['accommodationDetails'],
  transport: ['transportDetails'],
  packing: ['packingList'],
  documents: ['documents', 'essentialDocumentsVerified'],
  contacts: ['importantContacts'],
  itinerary: ['itinerary', 'totalDays'],
};
const required: Record<string, string[]> = {
  overview: ['budgetOverview', 'notes', 'travelGoals'],
  budget: ['budgetOverview'],
  checklist: ['checklist'],
  flights: ['flightDetails'],
  accommodations: ['accommodationDetails'],
  transport: ['transportDetails'],
  packing: ['packingList'],
  documents: ['documents'],
  contacts: ['importantContacts'],
  itinerary: ['itinerary'],
};
const arrays = new Set([
  'travelGoals',
  'checklist',
  'flightDetails',
  'accommodationDetails',
  'transportDetails',
  'packingList',
  'documents',
  'importantContacts',
  'itinerary',
]);
const metadata = [
  '_id',
  'id',
  'tripId',
  'purpose',
  'travelStyle',
  'groupSize',
  'packingScopeVersion',
  'planningProgress',
  'version',
  'itineraryRevisionProtocol',
  'createdAt',
  'updatedAt',
  'tripStatus',
  'tripDaysUntil',
];
export function plannerSectionScope(raw?: string): PlannerSectionScope | null {
  if (raw === undefined)
    return { key: 'all', sections: Object.keys(fields).sort() };
  const names = raw.split(',').map(v => v.trim());
  if (
    !names.length ||
    names.some(v => !Object.prototype.hasOwnProperty.call(fields, v))
  )
    return null;
  const sections = [...new Set(names)].sort();
  return { key: sections.join(','), sections };
}
export function validatePlannerSnapshot(
  raw: unknown,
  tripId: string,
  selection: PlannerSectionScope,
): ITravelPlan | null {
  if (!successfulPlannerResponse(raw, tripId)) return null;
  const plan = object(object(raw)?.data);
  if (!plan || !id(plan._id) || (plan.id != null && plan.id !== plan._id))
    return null;
  const selected = new Set([
    ...metadata,
    ...selection.sections.flatMap(section => fields[section]),
  ]);
  for (const key of selection.sections.flatMap(section => required[section])) {
    const value = plan[key];
    if (
      arrays.has(key)
        ? !Array.isArray(value)
        : key === 'notes'
          ? typeof value !== 'string'
          : !object(value)
    )
      return null;
  }
  // Never cache unexpected private sections in a different section's envelope.
  const result: Record<string, unknown> = {};
  for (const key of selected)
    if (plan[key] !== undefined) result[key] = plan[key];
  return result as unknown as ITravelPlan;
}
function stripUnownedPlannerDocuments(plan: ITravelPlan): ITravelPlan {
  if (!Array.isArray(plan.documents)) return plan;
  const documents = filterPlannerDocuments(
    plan.documents,
    plannerDocumentOwners(),
  );
  const essential = documents.filter(doc =>
    ['passport', 'visa', 'insurance'].includes(doc.type),
  );
  const progress = plan.planningProgress;
  const documentProgress = documents.length
    ? Math.round(
        (documents.filter(doc => doc.verified === true).length * 100) /
          documents.length,
      )
    : 0;
  return {
    ...plan,
    documents,
    essentialDocumentsVerified:
      essential.length > 0 && essential.every(doc => doc.verified === true),
    ...(progress
      ? {
          planningProgress: {
            ...progress,
            documents: documentProgress,
            overall: Math.round(
              (progress.checklist +
                progress.packing +
                progress.bookings +
                documentProgress) /
                4,
            ),
          },
        }
      : {}),
  };
}

let revision = 0;
const listeners = new Set<() => void>();
const memoryTokens = new Map<string, string>();
export const getPlannerAccessRevision = () => revision;
export function onPlannerAccessChange(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function publish() {
  revision++;
  listeners.forEach(listener => listener());
}
const keyFor = (scope: Pick<PlannerReadScope, 'owner' | 'tripId'>) =>
  `travel_plan_access_v2:${encodeURIComponent(scope.owner)}:${encodeURIComponent(scope.tripId)}`;
const cacheKey = (
  scope: PlannerReadScope,
  section: PlannerSectionScope,
  token: string,
) =>
  `travel_plan_cache_v2:${encodeURIComponent(scope.tripId)}:${section.key}:${token}`;
function durableToken(scope: Pick<PlannerReadScope, 'owner' | 'tripId'>) {
  try {
    const token = MMKVStorage.getString(keyFor(scope));
    return id(token) ? token : null;
  } catch {
    return null;
  }
}
export function plannerAccessToken(
  scope: Pick<PlannerReadScope, 'owner' | 'tripId'>,
): string | null {
  return memoryTokens.get(keyFor(scope)) ?? durableToken(scope);
}
function setToken(scope: PlannerReadScope, token: string) {
  assertOwnerScope(scope);
  memoryTokens.set(keyFor(scope), token);
  try {
    MMKVStorage.setItem(keyFor(scope), token);
  } catch {}
  publish();
}
function ensureToken(scope: PlannerReadScope): string {
  const token = plannerAccessToken(scope);
  if (token) return token;
  const fresh = generateUUID();
  setToken(scope, fresh);
  return fresh;
}
function assertOwnerScope(scope: PlannerReadScope) {
  assertSessionEpoch(scope.epoch);
  if (
    scope.owner !== getSyncAccountId() ||
    scope.revision !== getTripRevocationRevision()
  )
    throw new Error('Planner account or trip access changed.');
}
export function assertPlannerReadScope(scope: PlannerReadScope, token: string) {
  assertOwnerScope(scope);
  if (plannerAccessToken(scope) !== token)
    throw new Error('Planner access changed; refresh the trip.');
}
function statusOf(error: any) {
  return error?.statusCode ?? error?.response?.status ?? error?.status;
}
function denied(error: unknown) {
  return [401, 403, 404, 410].includes(statusOf(error));
}
function connectivity(error: any) {
  const status = statusOf(error);
  return (
    (status == null || status === 0 || status === 408) &&
    [
      'NETWORK_OFFLINE',
      'NETWORK_ERROR',
      'TIMEOUT',
      'ECONNABORTED',
      'ERR_NETWORK',
    ].includes(error?.code)
  );
}
function db() {
  return (require('../db') as typeof import('../db')).getLocalDatabase();
}
async function authorizedTrip(scope: PlannerReadScope, token: string) {
  assertPlannerReadScope(scope, token);
  const canonical = await db().getCanonicalTripId(scope.tripId);
  assertPlannerReadScope(scope, token);
  return canonical || scope.tripId;
}
export type VerifiedPlanRead = {
  data: ITravelPlan;
  token: string;
  offline: boolean;
};
/** Owner-scoped server response and cache. No legacy raw cache adoption. A
 * denial rotates the access token, invalidating previously authorized sections
 * without deleting them. In-flight old-account/old-token responses fail. */
export async function readScopedPlanner(
  scope: PlannerReadScope,
  selection: PlannerSectionScope,
  read: () => Promise<unknown>,
): Promise<VerifiedPlanRead> {
  assertOwnerScope(scope);
  const token = ensureToken(scope);
  let canonical: string;
  try {
    canonical = await authorizedTrip(scope, token);
  } catch (error) {
    assertOwnerScope(scope);
    if (denied(error) && plannerAccessToken(scope) === token)
      setToken(scope, generateUUID());
    throw error;
  }
  try {
    const raw = await read();
    assertPlannerReadScope(scope, token);
    const validated = validatePlannerSnapshot(raw, scope.tripId, selection);
    if (!validated) throw new Error('Planner information unavailable.');
    const data = filterPackingPlan(
      stripUnownedPlannerDocuments(validated),
      plannerDocumentOwners(),
    );
    await withTripAccessLock(scope.epoch, canonical, async () => {
      await authorizedTrip(scope, token);
      assertPlannerReadScope(scope, token);
      // A failed persistent access token may still permit this fresh authorized
      // response, but never an offline cache lookup.
      if (durableToken(scope) === token) {
        try {
          await db().setSyncMetadata(
            cacheKey(scope, selection, token),
            JSON.stringify({
              version: 2,
              owner: scope.owner,
              tripId: scope.tripId,
              scope: selection.key,
              token,
              data,
            }),
          );
        } catch (error) {
          assertPlannerReadScope(scope, token);
          if (denied(error)) throw error;
        }
        assertPlannerReadScope(scope, token);
      }
    });
    assertPlannerReadScope(scope, token);
    return { data, token, offline: false };
  } catch (error) {
    assertPlannerReadScope(scope, token);
    if (denied(error)) {
      setToken(scope, generateUUID());
      throw error;
    }
    if (!connectivity(error) || durableToken(scope) !== token) throw error;
    return withTripAccessLock(scope.epoch, canonical, async () => {
      await authorizedTrip(scope, token);
      const raw = await db().getSyncMetadata(cacheKey(scope, selection, token));
      assertPlannerReadScope(scope, token);
      let envelope: Record<string, any> | null = null;
      try {
        envelope = object(JSON.parse(raw || ''));
      } catch {}
      if (
        !envelope ||
        envelope.version !== 2 ||
        envelope.owner !== scope.owner ||
        envelope.tripId !== scope.tripId ||
        envelope.scope !== selection.key ||
        envelope.token !== token
      )
        throw new Error('Planner information unavailable offline.');
      const data = validatePlannerSnapshot(
        { status: 'success', data: envelope.data },
        scope.tripId,
        selection,
      );
      if (!data) throw new Error('Planner information unavailable offline.');
      assertPlannerReadScope(scope, token);
      return {
        data: filterPackingPlan(
          stripUnownedPlannerDocuments(data),
          plannerDocumentOwners(),
        ),
        token,
        offline: true,
      };
    });
  }
}

/** Read-only planner auxiliary responses are network-authorized and never
 * hydrate from an older account, denied token or unrelated offline data. */
export function plannerReplyData(raw: unknown): unknown {
  const row = object(raw);
  if (
    !row ||
    !(row.status === 'success' || row.success === true) ||
    (row.status != null && row.status !== 'success') ||
    (row.success != null && row.success !== true) ||
    row.data == null
  )
    throw new Error('Planner information unavailable.');
  return row.data;
}
export async function readScopedPlannerAux<T>(
  scope: PlannerReadScope,
  read: () => Promise<unknown>,
  parse: (raw: unknown) => T,
): Promise<{ data: T; token: string }> {
  assertOwnerScope(scope);
  const token = ensureToken(scope);
  try {
    await authorizedTrip(scope, token);
    const response = await read();
    assertPlannerReadScope(scope, token);
    const data = parse(plannerReplyData(response));
    await authorizedTrip(scope, token);
    assertPlannerReadScope(scope, token);
    return { data, token };
  } catch (error) {
    assertPlannerReadScope(scope, token);
    if (denied(error)) setToken(scope, generateUUID());
    throw error;
  }
}
