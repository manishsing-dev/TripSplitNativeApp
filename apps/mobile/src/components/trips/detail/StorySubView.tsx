import AppIcon from '../../common/AppIcon';
import React from 'react';
import { View, Text, Platform, Pressable } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { type WebPressableState } from './TripControls';
import { type TripDetails } from './useTripDetails';

export const StorySubView = ({
  theme,
  cs,
  trip,
  onBack,
}: Pick<TripDetails, 'theme' | 'cs'> & {
  trip: any;
  onBack: () => void;
}) => (
  <View style={{ gap: 16 }}>
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 2,
      }}
    >
      <Pressable
        onPress={onBack}
        style={({ hovered }: WebPressableState) => [
          {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingVertical: 4,
          },
          Platform.OS === 'web' && hovered && { opacity: 0.8 },
        ]}
      >
        <AppIcon name="arrow-left" size={16} color={theme.colors.primary} />
        <Text
          style={{
            fontSize: 13,
            fontWeight: '700',
            color: theme.colors.primary,
          }}
        >
          Back to Overview
        </Text>
      </Pressable>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          backgroundColor: '#F3E8FF',
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderRadius: 999,
        }}
      >
        <AppIcon name="play-circle" size={12} color="#7C3AED" />
        <Text
          style={{
            fontSize: 11,
            fontWeight: '800',
            color: '#7C3AED',
            letterSpacing: 0.5,
          }}
        >
          TRIP WRAPPED
        </Text>
      </View>
    </View>

    <LinearGradient
      colors={['#1E1B4B', '#0F172A']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={
        {
          borderRadius: 24,
          padding: 24,

          ...Platform.select({
            web: {
              boxShadow: '0 8px 30px rgba(15,23,42,0.12)',
            } as any,

            default: {
              shadowColor: '#000',

              shadowOffset: {
                width: 0,
                height: 4,
              },

              shadowOpacity: 0.1,
              shadowRadius: 10,
              elevation: 4,
            },
          }),
        } as any
      }
    >
      <Text
        style={{
          fontSize: 11,
          fontWeight: '800',
          color: '#38BDF8',
          letterSpacing: 0.8,
        }}
      >
        TRIP HIGHLIGHTS
      </Text>
      <Text
        style={{
          fontSize: 28,
          fontWeight: '900',
          color: '#FFFFFF',
          marginTop: 4,
          letterSpacing: -0.8,
        }}
      >
        {trip?.title || 'Trip'} Story
      </Text>
      <Text
        style={{
          fontSize: 13,
          color: 'rgba(255,255,255,0.8)',
          marginTop: 6,
          lineHeight: 20,
        }}
      >
        {trip?.stops?.length || 0} Stops Visited • {trip?.members?.length || 0}{' '}
        Crew Members • {cs}
        {(trip?.totalSpentBase || 0).toLocaleString('en-IN')} Total Spend Logged
      </Text>
    </LinearGradient>
  </View>
);
