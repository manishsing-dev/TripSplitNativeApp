import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  assertSessionEpoch,
  getSessionEpoch,
  getSyncAccountId,
  onSyncAccountChange,
} from '../db/sessionEpoch';
import apiClient from '../services/api/client';
import { storage } from '../utils/storage';
import {
  allowsSeasonalPassport,
  seasonalPassportEdition,
  type PassportEdition,
} from '../components/trips/detail/passportModel';

/** Return only a theme response and never retain the raw account preferences. */
export async function loadPassportSeason(epoch: number) {
  const prefs = await apiClient.get('/users/preferences', { timeout: 4000 });
  assertSessionEpoch(epoch);
  if (!allowsSeasonalPassport(prefs)) return null;
  const config = await apiClient.get('/config/seasonal-theme/dashboard', {
    timeout: 4000,
  });
  assertSessionEpoch(epoch);
  return config as unknown;
}

export function useSeasonalPassport(): {
  edition: PassportEdition;
  optedOut: boolean;
  toggleOptOut: () => void;
  canToggle: boolean;
} {
  // Lazy load avoids the auth/DI initialization cycle used by the existing trip hooks.
  const { useAuthStore } =
    require('../stores/auth.store') as typeof import('../stores/auth.store');
  const user = useAuthStore(s => s.user);
  const authenticated = useAuthStore(s => s.isAuthenticated);
  const epoch = useSyncExternalStore(
    onSyncAccountChange,
    getSessionEpoch,
    getSessionEpoch,
  );
  const owner = getSyncAccountId();
  const active = Boolean(
    authenticated &&
    owner &&
    (user?._id || (user as { id?: string } | null)?.id) === owner,
  );
  const storageKey = active
    ? 'passport-seasonal-opt-out:' + encodeURIComponent(owner!)
    : '';
  const [, setRevision] = useState(0);
  const optedOut = !active || storage.getBoolean(storageKey) === true;
  const [clock, setClock] = useState(Date.now);
  const query = useQuery({
    queryKey: ['passport-season', owner, epoch],
    enabled: active && !optedOut,
    queryFn: () => loadPassportSeason(epoch),
    staleTime: 15000,
    gcTime: 0,
    retry: false,
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
    refetchOnMount: 'always',
  });
  // Re-evaluate a currently displayed edition across its schedule boundary.
  useEffect(() => {
    if (
      !active ||
      optedOut ||
      seasonalPassportEdition(query.data) !== 'christmas'
    )
      return;
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active, optedOut, query.data]);
  const edition =
    active && !optedOut && query.isSuccess && !query.isError && !query.isPaused
      ? seasonalPassportEdition(query.data, Math.max(clock, Date.now()))
      : 'explorer';
  return {
    edition,
    optedOut,
    canToggle: active,
    toggleOptOut: () => {
      if (
        !active ||
        getSessionEpoch() !== epoch ||
        getSyncAccountId() !== owner
      )
        return;
      storage.setBoolean(storageKey, !optedOut);
      setRevision(value => value + 1);
    },
  };
}
