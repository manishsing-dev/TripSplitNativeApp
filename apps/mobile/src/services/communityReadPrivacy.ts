import { useSyncExternalStore } from 'react';
import { storage } from '../core/storage';
import {
  assertSessionEpoch,
  getSessionEpoch,
  getSyncAccountId,
  onSyncAccountChange,
} from '../db/sessionEpoch';
import { useRegionStore, isValidRegionCode } from '../stores/region.store';
import { useAuthStore } from '../stores/auth.store';
import { generateUUID } from '../utils/uuid';
import type { CommunityBlueprint } from '../types/community.types';

const object = (value: unknown): Record<string, any> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, any>)
    : null;
const exactId = (value: unknown): value is string =>
  typeof value === 'string' && !!value && value.trim() === value;

export interface CommunityReadScope {
  owner: string | null;
  epoch: number;
  region: string;
  aliases: string[];
}

function ownerAliases(owner: string | null) {
  if (!owner) return [];
  const user = useAuthStore.getState?.().user as any;
  const known = [owner];
  if (user && (user._id === owner || user.id === owner)) {
    for (const alias of [user._id, user.id, user.firebaseUid])
      if (exactId(alias)) known.push(alias);
  }
  return [...new Set(known)];
}
export function currentCommunityScope(): CommunityReadScope {
  const owner = getSyncAccountId();
  const region = useRegionStore.getState().regionCode;
  return {
    owner,
    epoch: getSessionEpoch(),
    region,
    aliases: ownerAliases(owner),
  };
}
export function assertCommunityScope(scope: CommunityReadScope) {
  assertSessionEpoch(scope.epoch);
  if (
    scope.owner !== getSyncAccountId() ||
    !isValidRegionCode(scope.region) ||
    scope.region !== useRegionStore.getState().regionCode
  )
    throw new Error('Community account or region changed.');
}
export function communityScopeCurrent(scope: CommunityReadScope): boolean {
  try {
    assertCommunityScope(scope);
    return true;
  } catch {
    return false;
  }
}
export function useCommunityScope() {
  useSyncExternalStore(onSyncAccountChange, getSessionEpoch, getSessionEpoch);
  useRegionStore(s => s.regionCode);
  return currentCommunityScope();
}
export const communityScopeKey = (scope: CommunityReadScope) =>
  ['community-scope-v2', scope.owner, scope.epoch, scope.region] as const;
const keyPrefix = (scope: CommunityReadScope) =>
  `wakeru_community_v2:${encodeURIComponent(JSON.stringify([scope.owner, scope.region]))}`;
const tokenKey = (scope: CommunityReadScope) => `${keyPrefix(scope)}:access`;
const readToken = (scope: CommunityReadScope) => {
  try {
    const token = storage.getString(tokenKey(scope));
    return exactId(token) ? token : null;
  } catch {
    return null;
  }
};
const tokens = new Map<string, string>();
let revision = 0;
const listeners = new Set<() => void>();
function onChange(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
const getRevision = () => revision;
const accessToken = (scope: CommunityReadScope) =>
  tokens.get(tokenKey(scope)) ?? readToken(scope);
function rotate(scope: CommunityReadScope) {
  assertCommunityScope(scope);
  const next = generateUUID();
  tokens.set(tokenKey(scope), next);
  try {
    storage.setString(tokenKey(scope), next);
  } catch {}
  revision++;
  listeners.forEach(listener => listener());
  return next;
}
export function invalidateCommunityAccess(scope: CommunityReadScope) {
  return rotate(scope);
}
export function useCommunityReadProof(scope: CommunityReadScope) {
  useSyncExternalStore(onChange, getRevision, getRevision);
  return accessToken(scope);
}
function assertProof(scope: CommunityReadScope, token: string) {
  assertCommunityScope(scope);
  if (accessToken(scope) !== token)
    throw new Error('Community access changed; refresh.');
}
const dataKey = (scope: CommunityReadScope, query: string, token: string) =>
  `${keyPrefix(scope)}:snapshot:${encodeURIComponent(query)}:${token}`;
const status = (error: any) =>
  error?.statusCode ?? error?.response?.status ?? error?.status;
const denied = (error: unknown) => [401, 403, 404, 410].includes(status(error));
const offline = (error: any) =>
  (status(error) == null || status(error) === 0 || status(error) === 408) &&
  [
    'NETWORK_OFFLINE',
    'NETWORK_ERROR',
    'TIMEOUT',
    'ECONNABORTED',
    'ERR_NETWORK',
  ].includes(error?.code);
export function communityReply(raw: unknown) {
  const envelope = object(raw);
  if (
    !envelope ||
    envelope.success !== true ||
    (envelope.status != null && envelope.status !== 'success') ||
    !object(envelope.data)
  )
    throw new Error('Community information unavailable.');
  return envelope.data as Record<string, any>;
}
export function validBlueprint(
  raw: unknown,
  slug?: string,
): CommunityBlueprint | null {
  const row = object(raw);
  if (
    !row ||
    !exactId(row.slug) ||
    (slug != null && row.slug !== slug) ||
    !exactId(row.creatorUserId) ||
    !isValidRegionCode(row.regionCode) ||
    !['PUBLIC_COMMUNITY', 'PRIVATE_LINK'].includes(row.visibility) ||
    !['ACTIVE', 'UNLISTED'].includes(row.status)
  )
    return null;
  return row as unknown as CommunityBlueprint;
}
export function isOwnedBlueprint(
  scope: CommunityReadScope,
  bp: CommunityBlueprint,
) {
  return Boolean(scope.owner && scope.aliases.includes(bp.creatorUserId));
}
export function publicBlueprint(bp: CommunityBlueprint) {
  return bp.status === 'ACTIVE' && bp.visibility === 'PUBLIC_COMMUNITY';
}
export function blueprintDetail(
  raw: unknown,
  scope: CommunityReadScope,
  slug: string,
) {
  const bp = validBlueprint(raw, slug);
  if (!bp || (bp.status !== 'ACTIVE' && !isOwnedBlueprint(scope, bp)))
    throw new Error('Blueprint unavailable.');
  return bp;
}
export const cacheableDetail = (
  scope: CommunityReadScope,
  bp: CommunityBlueprint,
) => isOwnedBlueprint(scope, bp) || publicBlueprint(bp);
export function publicBlueprintFeed(raw: unknown, scope: CommunityReadScope) {
  const row = object(raw);
  if (!row || !Array.isArray(row.blueprints) || !object(row.pagination))
    throw new Error('Community feed unavailable.');
  const list = row.blueprints.map((entry: unknown) => {
    const bp = validBlueprint(entry);
    if (!bp || !publicBlueprint(bp) || bp.regionCode !== scope.region)
      throw new Error('Community feed unavailable.');
    return bp;
  });
  return { blueprints: list, pagination: row.pagination };
}

export async function scopedCommunityRead<T>(
  scope: CommunityReadScope,
  query: string,
  fetch: () => Promise<unknown>,
  parse: (raw: unknown) => T,
  allowCache: (value: T) => boolean,
  unwrap: (raw: unknown) => unknown = communityReply,
): Promise<{ data: T; token: string }> {
  assertCommunityScope(scope);
  const token = accessToken(scope) ?? rotate(scope);
  try {
    const reply = await fetch();
    assertProof(scope, token);
    const data = parse(unwrap(reply));
    if (allowCache(data)) {
      assertProof(scope, token);
      try {
        // A fresh authorized response can reestablish our current token after
        // a local persistence failure; offline reads cannot do this.
        if (readToken(scope) !== token)
          storage.setString(tokenKey(scope), token);
        if (readToken(scope) !== token) return { data, token };
        storage.setString(
          dataKey(scope, query, token),
          JSON.stringify({
            owner: scope.owner,
            region: scope.region,
            query,
            token,
            data,
          }),
        );
      } catch {}
    }
    assertProof(scope, token);
    return { data, token };
  } catch (error) {
    assertProof(scope, token);
    if (denied(error)) {
      rotate(scope);
      throw error;
    }
    if (!offline(error) || readToken(scope) !== token) throw error;
    let envelope: Record<string, any> | null = null;
    try {
      envelope = object(
        JSON.parse(storage.getString(dataKey(scope, query, token)) || ''),
      );
    } catch {}
    if (
      !envelope ||
      envelope.owner !== scope.owner ||
      envelope.region !== scope.region ||
      envelope.query !== query ||
      envelope.token !== token
    )
      throw error;
    const data = parse(envelope.data);
    if (!allowCache(data)) throw error;
    assertProof(scope, token);
    return { data, token };
  }
}
