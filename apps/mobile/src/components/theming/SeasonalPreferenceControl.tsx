import React, { useRef, useState, useSyncExternalStore } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../../providers/ThemeProvider';
import {
  assertSessionEpoch,
  getSessionEpoch,
  getSyncAccountId,
  onSyncAccountChange,
} from '../../db/sessionEpoch';
import apiClient from '../../services/api/client';
import { readSeasonalPreference } from './seasonalExperienceModel';

export function SeasonalPreferenceControl() {
  const { useAuthStore } =
    require('../../stores/auth.store') as typeof import('../../stores/auth.store');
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
  if (!active || !owner) return null;
  return (
    <ScopedSeasonalPreference
      key={owner + ':' + epoch}
      owner={owner}
      epoch={epoch}
    />
  );
}

function ScopedSeasonalPreference({
  owner,
  epoch,
}: {
  owner: string;
  epoch: number;
}) {
  const theme = useTheme();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const inFlight = useRef(false);
  const preference = useQuery({
    queryKey: ['seasonal-appearance-preference', owner, epoch],
    enabled: true,
    queryFn: async () => {
      const response = await apiClient.get('/users/preferences', {
        timeout: 4000,
      });
      assertSessionEpoch(epoch);
      return readSeasonalPreference(response);
    },
    gcTime: 0,
    staleTime: 15000,
    retry: false,
  });
  const value =
    preference.isSuccess && !preference.isError ? preference.data : null;
  const save = async (next: boolean) => {
    if (
      value === null ||
      value === undefined ||
      next === value ||
      inFlight.current ||
      getSessionEpoch() !== epoch ||
      getSyncAccountId() !== owner
    )
      return;
    inFlight.current = true;
    setBusy(true);
    setError(false);
    try {
      const response = await apiClient.put('/users/preferences', {
        appearance: { seasonalThemesEnabled: next },
      });
      assertSessionEpoch(epoch);
      if (
        getSyncAccountId() !== owner ||
        (response as unknown as { success?: boolean })?.success !== true
      )
        throw new Error('Preference not confirmed');
      await client.invalidateQueries({
        queryKey: ['passport-season', owner, epoch],
      });
      // Verify the saved value. Never claim success using a locally guessed state.
      const confirmed = await preference.refetch();
      assertSessionEpoch(epoch);
      if (confirmed.data !== next || confirmed.isError)
        throw new Error('Preference not confirmed');
    } catch {
      if (getSessionEpoch() === epoch && getSyncAccountId() === owner)
        setError(true);
    } finally {
      inFlight.current = false;
      if (getSessionEpoch() === epoch && getSyncAccountId() === owner)
        setBusy(false);
    }
  };
  return (
    <View
      style={{
        gap: 8,
        marginTop: 14,
        paddingTop: 14,
        borderTopWidth: 1,
        borderTopColor: theme.colors.border,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.colors.textPrimary, fontWeight: '600' }}>
            Seasonal experiences
          </Text>
          <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>
            Allow optional travel scenes on your dashboard. Personal wallpapers
            still take priority.
          </Text>
        </View>
        <Switch
          accessibilityLabel="Allow seasonal experiences"
          value={value === true}
          disabled={busy || value === null || value === undefined}
          onValueChange={save}
          trackColor={{ false: theme.colors.border, true: theme.colors.accent }}
        />
      </View>
      {busy ? (
        <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>
          Saving preference…
        </Text>
      ) : error ||
        preference.isError ||
        (preference.isSuccess && value === null) ? (
        <Pressable
          accessibilityRole="button"
          onPress={async () => {
            setError(false);
            await preference.refetch();
          }}
        >
          <Text style={{ color: theme.colors.textPrimary }}>
            Preference unavailable. Retry
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
