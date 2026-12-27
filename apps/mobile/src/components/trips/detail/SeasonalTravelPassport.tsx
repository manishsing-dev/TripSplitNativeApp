import React from 'react';
import { useSeasonalPassport } from '../../../hooks/useSeasonalPassport';
import { TravelPassport } from './TravelPassport';
import type { PassportTrip } from './passportModel';

export function SeasonalTravelPassport({
  trip,
  isDark,
}: {
  trip: PassportTrip;
  isDark: boolean;
}) {
  const season = useSeasonalPassport();
  return (
    <TravelPassport
      trip={trip}
      isDark={isDark}
      edition={season.edition}
      seasonalControl={
        season.canToggle
          ? { optedOut: season.optedOut, toggle: season.toggleOptOut }
          : undefined
      }
    />
  );
}
