import GlobalLoader from '../../common/GlobalLoader';
import AppIcon from '../../common/AppIcon';
import React from 'react';
import { View, Text, Platform, Pressable } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { achievementsApi } from '../../../services/api';
import { type WebPressableState } from './TripControls';
import { type TripDetails } from './useTripDetails';

export const LeaderboardSubView = ({
  theme,
  tripId,
  onBack,
}: Pick<TripDetails, 'theme'> & {
  tripId: string;
  onBack: () => void;
}) => {
  const {
    data: response,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['trip-leaderboard', tripId],
    queryFn: () => achievementsApi.getLeaderboard(tripId),
  });

  if (isLoading) {
    return (
      <View style={{ paddingVertical: 40, alignItems: 'center' }}>
        <GlobalLoader
          variant="inline"
          size="large"
          color={theme.colors.primary}
        />
        <Text
          style={{
            color: theme.colors.textSecondary,
            marginTop: 10,
            fontSize: 13,
          }}
        >
          Loading leaderboard...
        </Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={{ paddingVertical: 30, alignItems: 'center' }}>
        <AppIcon name="alert-triangle" size={32} color={theme.colors.danger} />
        <Text
          style={{
            color: theme.colors.danger,
            marginTop: 8,
            fontSize: 14,
            fontWeight: '600',
          }}
        >
          Could not load rankings
        </Text>
        <Pressable onPress={onBack} style={{ marginTop: 12 }}>
          <Text style={{ color: theme.colors.primary, fontWeight: '700' }}>
            Return to Overview
          </Text>
        </Pressable>
      </View>
    );
  }

  const rawLeaderboard =
    (response as any)?.data?.leaderboard ||
    (response as any)?.leaderboard ||
    [];

  return (
    <View style={{ gap: 16 }}>
      {/* Header Breadcrumb */}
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
            backgroundColor: '#FEF3C7',
            paddingHorizontal: 10,
            paddingVertical: 4,
            borderRadius: 999,
          }}
        >
          <AppIcon name="award" size={12} color="#D97706" />
          <Text
            style={{
              fontSize: 11,
              fontWeight: '800',
              color: '#D97706',
              letterSpacing: 0.5,
            }}
          >
            CREW RANKINGS
          </Text>
        </View>
      </View>

      {/* Leaderboard Card */}
      <View
        style={
          {
            backgroundColor: theme.colors.surface,
            borderRadius: 20,
            padding: 20,
            borderWidth: 1,
            borderColor: theme.colors.borderLight,

            ...Platform.select({
              web: {
                boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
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
            fontSize: 15,
            fontWeight: '800',
            color: theme.colors.textPrimary,
            marginBottom: 14,
            letterSpacing: -0.3,
          }}
        >
          Trip Contributors & Superlatives
        </Text>
        {rawLeaderboard.length > 0 ? (
          <View style={{ gap: 10 }}>
            {rawLeaderboard.map((player: any, idx: number) => {
              const rankColors = ['#F59E0B', '#94A3B8', '#D97706'];
              const rankColor = rankColors[idx] || theme.colors.textSecondary;
              return (
                <View
                  key={player.userId || idx}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingVertical: 10,
                    borderBottomWidth:
                      idx === rawLeaderboard.length - 1 ? 0 : 1,
                    borderBottomColor: theme.colors.borderLight,
                  }}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                    }}
                  >
                    <View
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 14,
                        backgroundColor: rankColor + '22',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: '900',
                          color: rankColor,
                        }}
                      >
                        #{idx + 1}
                      </Text>
                    </View>
                    <Text
                      style={{
                        fontSize: 14,
                        fontWeight: '700',
                        color: theme.colors.textPrimary,
                      }}
                    >
                      {player.displayName || 'Member'}
                    </Text>
                  </View>
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: '800',
                      color: theme.colors.primary,
                    }}
                  >
                    {player.points || player.totalSpent || 0} pts
                  </Text>
                </View>
              );
            })}
          </View>
        ) : (
          <Text style={{ color: theme.colors.textSecondary, fontSize: 13 }}>
            No ranking data logged yet.
          </Text>
        )}
      </View>
    </View>
  );
};
