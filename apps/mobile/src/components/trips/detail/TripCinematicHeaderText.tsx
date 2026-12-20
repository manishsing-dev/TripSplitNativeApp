import React from 'react';
import { View, Text } from 'react-native';
import { format } from 'date-fns';
import { Badge } from '../../ui/Badge';
import { type TripDetails } from './useTripDetails';

export const TripCinematicHeaderText = ({
  styles,
  trip,
  theme,
  s,
  e,
  dur,
}: Pick<TripDetails, 'styles' | 'trip' | 'theme' | 's' | 'e' | 'dur'>) => (
  <View style={styles.cinematicHeaderText}>
    <Badge
      label={trip.isArchived ? 'Archived' : 'Active'}
      variant={trip.isArchived ? 'neutral' : 'success'}
    />
    <Text
      style={[styles.tripTitle, { color: theme.colors.textPrimary }]}
      numberOfLines={2}
      adjustsFontSizeToFit
    >
      {trip.title}
    </Text>
    <Text style={[styles.tripSubtitle, { color: theme.colors.textSecondary }]}>
      {format(s, 'MMM d')} – {format(e, 'MMM d, yyyy')} • {dur} Days
    </Text>
  </View>
);
