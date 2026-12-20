import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { StackedStopsDeck } from '../StackedStopsDeck';
import { TravelAffiliateCard } from '../../ads/TravelAffiliateCard';
import { type TripDetails } from './useTripDetails';

export const TripStopsTab = ({
  styles,
  trip,
  id,
}: Pick<TripDetails, 'styles' | 'trip' | 'id'>) => (
  <View style={styles.tabContent}>
    <StackedStopsDeck
      stops={trip.stops || []}
      tripTitle={trip.title}
      tripId={id as string}
      baseCurrency={trip.baseCurrency || 'INR'}
      onSelectStop={stopId => router.push(`/(app)/trips/${id}/stops/${stopId}`)}
      onAddStop={() => router.push(`/(app)/trips/${id}/add-stop`)}
      onAddExpenseToStop={stopId =>
        router.push({
          pathname: `/(app)/trips/${id}/add-expense`,
          params: { stopId },
        } as any)
      }
      onReorderStops={
        trip.stops?.length > 1
          ? () => router.push(`/(app)/trips/${id}/stops/reorder`)
          : undefined
      }
    />
    <View style={{ marginTop: 20 }}>
      <TravelAffiliateCard destination={trip.title} type="activity" />
    </View>
  </View>
);
