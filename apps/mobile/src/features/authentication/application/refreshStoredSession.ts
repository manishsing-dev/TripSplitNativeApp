import type {
  AuthRepository,
  SessionRepository,
  AuthSession,
} from '@tripsplit/domain';
import {
  AccountSessionChangedError,
  assertSessionEpoch,
  getSessionEpoch,
} from '../../../db/sessionEpoch';
import { readVerifiedTokenPair } from '../../../services/api/refreshTokenContract';

function sameSession(a: AuthSession | null, b: AuthSession) {
  return (
    a?.user.id === b.user.id &&
    a.tokens.accessToken === b.tokens.accessToken &&
    a.tokens.refreshToken === b.tokens.refreshToken
  );
}

export async function refreshStoredSession(
  auth: AuthRepository,
  repository: SessionRepository,
): Promise<string | null> {
  const epoch = getSessionEpoch();
  const initial = await repository.read();
  assertSessionEpoch(epoch);
  if (!initial) return null;

  try {
    const tokens = await auth.refreshSession(initial.tokens.refreshToken);
    assertSessionEpoch(epoch);
    if (!readVerifiedTokenPair(tokens))
      throw new Error('Invalid session refresh response');
    const latest = await repository.read();
    assertSessionEpoch(epoch);
    if (!sameSession(latest, initial)) throw new AccountSessionChangedError();
    await repository.write({ ...initial, tokens });
    assertSessionEpoch(epoch);
    return tokens.accessToken;
  } catch (error: any) {
    assertSessionEpoch(epoch);
    // Only a verified current-session denial clears credentials. Malformed,
    // transient, or superseded responses never write or erase the session.
    if (error?.status !== 401 && error?.status !== 403) throw error;
    const latest = await repository.read();
    assertSessionEpoch(epoch);
    if (!sameSession(latest, initial)) throw new AccountSessionChangedError();
    await repository.clear();
    assertSessionEpoch(epoch);
    return null;
  }
}
