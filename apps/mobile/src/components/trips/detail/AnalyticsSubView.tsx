import GlobalLoader from '../../common/GlobalLoader';
import AppIcon from '../../common/AppIcon';
import React from 'react';
import { View, Text, Platform, Pressable } from 'react-native';
import { useTripAnalytics } from '../../../hooks';
import { type WebPressableState } from './TripControls';
import { type TripDetails } from './useTripDetails';
import { tripSpendAmount } from '../../../utils/tripSpendReport';

export const AnalyticsSubView = ({
  theme,
  tripId,
  onBack,
}: Pick<TripDetails, 'theme'> & {
  tripId: string;
  onBack: () => void;
}) => {
  const {
    data: analytics,
    isLoading,
    isFetching,
    isPlaceholderData,
    error,
    refetch,
  } = useTripAnalytics(tripId);

  if (isLoading || isFetching) {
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
          Loading analytics...
        </Text>
      </View>
    );
  }

  if (error || isPlaceholderData || !analytics) {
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
          Could not load analytics
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => refetch()}
          style={{ marginTop: 12 }}
        >
          <Text style={{ color: theme.colors.primary, fontWeight: '700' }}>
            Retry analytics
          </Text>
        </Pressable>
        <Pressable onPress={onBack} style={{ marginTop: 12 }}>
          <Text style={{ color: theme.colors.primary, fontWeight: '700' }}>
            Return to Overview
          </Text>
        </Pressable>
      </View>
    );
  }

  const categories = analytics.byCategory;
  const totalSpent = analytics.overall.totalSpent;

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
            backgroundColor: '#F0FDF4',
            paddingHorizontal: 10,
            paddingVertical: 4,
            borderRadius: 999,
          }}
        >
          <AppIcon name="bar-chart-2" size={12} color="#16A34A" />
          <Text
            style={{
              fontSize: 11,
              fontWeight: '800',
              color: '#16A34A',
              letterSpacing: 0.5,
            }}
          >
            SPEND ANALYTICS
          </Text>
        </View>
      </View>

      {/* Total Stats Banner */}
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
            fontSize: 11,
            fontWeight: '800',
            color: theme.colors.textSecondary,
            textTransform: 'uppercase',
            letterSpacing: 0.8,
          }}
        >
          TOTAL LOGGED EXPENSES
        </Text>
        <Text
          style={{
            fontSize: 32,
            fontWeight: '900',
            color: theme.colors.textPrimary,
            marginTop: 4,
            letterSpacing: -0.8,
          }}
        >
          {tripSpendAmount(analytics, totalSpent)}
        </Text>
        <Text
          style={{
            fontSize: 12,
            color: theme.colors.textSecondary,
            marginTop: 4,
          }}
        >
          {analytics.overall.totalExpenses} transactions tracked
        </Text>
      </View>

      {/* Category Breakdown */}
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
          Spending by Category
        </Text>
        {categories.length > 0 ? (
          <View style={{ gap: 12 }}>
            {categories.map((item: any, idx: number) => {
              const amount = item.totalBase;
              const percent =
                totalSpent > 0 ? Math.round((amount / totalSpent) * 100) : 0;
              return (
                <View key={item._id || idx}>
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 6,
                    }}
                  >
                    <Text
                      style={{
                        color: theme.colors.textPrimary,
                        textTransform: 'capitalize',
                        fontSize: 13,
                        fontWeight: '700',
                      }}
                    >
                      {item._id || 'General'}
                    </Text>
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'baseline',
                        gap: 6,
                      }}
                    >
                      <Text
                        style={{
                          color: theme.colors.textPrimary,
                          fontWeight: '800',
                          fontSize: 14,
                        }}
                      >
                        {tripSpendAmount(analytics, amount)}
                      </Text>
                      <Text
                        style={{
                          color: theme.colors.textSecondary,
                          fontSize: 11,
                          fontWeight: '600',
                        }}
                      >
                        {percent}%
                      </Text>
                    </View>
                  </View>
                  <View
                    style={{
                      height: 6,
                      backgroundColor: theme.isDark
                        ? 'rgba(255,255,255,0.06)'
                        : '#F1F5F9',
                      borderRadius: 3,
                      overflow: 'hidden',
                    }}
                  >
                    <View
                      style={{
                        width: `${percent}%`,
                        height: '100%',
                        backgroundColor: '#06B6D4',
                        borderRadius: 3,
                      }}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        ) : (
          <Text style={{ color: theme.colors.textSecondary, fontSize: 13 }}>
            No categorized expenses recorded yet.
          </Text>
        )}
      </View>
    </View>
  );
};
