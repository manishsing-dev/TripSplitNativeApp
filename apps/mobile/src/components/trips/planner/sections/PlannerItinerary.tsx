import React from 'react';
import { View, Text, Pressable } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { ItineraryTimeline } from '../ItineraryTimeline';
import { IItineraryActivity } from '../../../../types/travelPlan.types';
import { haptics } from '../../../../utils/haptics';
import AppIcon from '../../../common/AppIcon';
import { Card } from '../../../ui';
import { TravelAffiliateCard } from '../../../ads/TravelAffiliateCard';
import { layoutStyles } from './plannerStyles';
import { type PlannerWorkspace } from './usePlannerWorkspace';

export const PlannerItinerary = ({
  theme,
  itinerary,
  generateItinerary,
  openWizard,
  tripVendorBookings,
  trip,
  plan,
  deleteItineraryDay,
  setEventModalState,
  updateItineraryDay,
  setPartnerBookingTarget,
  isAdFree,
}: Pick<
  PlannerWorkspace,
  | 'theme'
  | 'itinerary'
  | 'generateItinerary'
  | 'openWizard'
  | 'tripVendorBookings'
  | 'trip'
  | 'plan'
  | 'deleteItineraryDay'
  | 'setEventModalState'
  | 'updateItineraryDay'
  | 'setPartnerBookingTarget'
  | 'isAdFree'
>) => (
  <Animated.View entering={FadeIn} style={{ gap: 14 }}>
    {/* Top Header Bar */}
    <View style={layoutStyles(theme).itineraryHeaderBar}>
      <View style={layoutStyles(theme).itineraryTitleRow}>
        <AppIcon name="calendar" size={16} color={theme.colors.accent} />
        <Text
          style={[
            layoutStyles(theme).itineraryTitle,
            { color: theme.colors.textPrimary },
          ]}
        >
          Trip Timeline
        </Text>
        {itinerary.length > 0 && (
          <View
            style={[
              layoutStyles(theme).dayCountPill,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderWidth: 1,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <Text
              style={[
                layoutStyles(theme).dayCountText,
                { color: theme.colors.accent },
              ]}
            >
              {itinerary.length} {itinerary.length === 1 ? 'DAY' : 'DAYS'}
            </Text>
          </View>
        )}
      </View>

      {/* Action Buttons */}
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
        <Pressable
          onPress={() => {
            haptics.light();
            generateItinerary();
          }}
          style={({ pressed }) => [
            layoutStyles(theme).aiPlanBtn,
            {
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surfaceElevated,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <AppIcon name="sparkles" size={11} color={theme.colors.accent} />
          <Text
            style={[
              layoutStyles(theme).aiPlanText,
              { color: theme.colors.accent },
            ]}
          >
            AI Plan
          </Text>
        </Pressable>

        <Pressable
          onPress={() => openWizard('day')}
          style={({ pressed }) => [
            layoutStyles(theme).addDayBtn,
            {
              backgroundColor: theme.colors.accent,
              opacity: pressed ? 0.9 : 1,
            },
          ]}
        >
          <AppIcon name="plus" size={12} color={theme.colors.accentOn} />
          <Text
            style={[
              layoutStyles(theme).addDayBtnText,
              { color: theme.colors.accentOn },
            ]}
          >
            Add Day
          </Text>
        </Pressable>
      </View>
    </View>

    {/* Feed Timeline */}
    <ItineraryTimeline
      days={itinerary}
      vendorBookings={tripVendorBookings}
      currency={trip?.currency || plan?.budgetOverview?.currency || 'INR'}
      onEdit={(index: number) => {
        const day = itinerary[index];
        if (day) openWizard('day', day);
      }}
      onDelete={(index: number) => {
        const day = itinerary[index];
        if (day?._id) deleteItineraryDay(day._id);
      }}
      onAddDay={() => openWizard('day')}
      onAddEvent={(dayIndex: number) => {
        setEventModalState({
          visible: true,
          dayIndex,
          initialEvent: null,
        });
      }}
      onEditEvent={(
        dayIndex: number,
        eventIndex: number,
        event: IItineraryActivity,
      ) => {
        setEventModalState({
          visible: true,
          dayIndex,
          eventIndex,
          initialEvent: event,
        });
      }}
      onDeleteEvent={(dayIndex: number, eventIndex: number) => {
        const day = itinerary[dayIndex];
        if (!day?._id) return;
        const current = Array.isArray(day.activities) ? day.activities : [];
        const next = current.filter((_, i) => i !== eventIndex);
        updateItineraryDay({
          dayId: day._id,
          data: { activities: next },
        });
      }}
      onBookPartnerStop={(event, day) => {
        const bId = event.vendorRef?.businessId;
        if (!bId) return;
        const dayDate = day?.date ? new Date(day.date) : new Date();
        const checkInIso = Number.isNaN(dayDate.getTime())
          ? new Date().toISOString()
          : dayDate.toISOString();
        const nextDayDate = new Date(
          new Date(checkInIso).getTime() + 24 * 60 * 60 * 1000,
        );
        setPartnerBookingTarget({
          businessId: bId,
          serviceId: event.vendorRef?.serviceId,
          businessName: event.vendorRef?.businessNameSnapshot || event.activity,
          category:
            event.category === 'stay'
              ? 'stay'
              : event.category === 'transit'
                ? 'transport'
                : 'activity',
          checkIn: checkInIso,
          checkOut: nextDayDate.toISOString(),
        });
      }}
    />

    {/* Contextual Tours & Activities Card for Free Users */}
    {!isAdFree && (
      <View style={{ marginTop: 16, width: '100%' }}>
        <TravelAffiliateCard
          destination={trip?.title || trip?.destination}
          type="activity"
          customTitle={`Top Experiences & Day Tours in ${trip?.title || 'Destination'}`}
          customSubtitle="Skip ticket queues with top-rated guided tours and activities"
        />
      </View>
    )}
  </Animated.View>
);
