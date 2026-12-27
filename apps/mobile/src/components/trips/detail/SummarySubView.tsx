import { formatVerifiedReportMoney } from '../../../utils/reportMoney';
import GlobalLoader from '../../common/GlobalLoader';
import AppIcon from '../../common/AppIcon';
import React from 'react';
import { View, Text, Platform, Pressable, Image } from 'react-native';
import { differenceInCalendarDays } from 'date-fns';
import { LinearGradient } from 'expo-linear-gradient';
import { useTripSummary } from '../../../hooks';
import { type WebPressableState } from './TripControls';
import { type TripDetails } from './useTripDetails';

export const SummarySubView = ({
  theme,
  dur,
  cs,
  tripId,
  onBack,
}: Pick<TripDetails, 'theme' | 'dur' | 'cs'> & {
  tripId: string;
  onBack: () => void;
}) => {
  const { data: summaryRes, isLoading, isError } = useTripSummary(tripId);
  const summaryData = (summaryRes as any)?.data || summaryRes;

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
          Loading trip summary...
        </Text>
      </View>
    );
  }

  if (isError || !summaryData) {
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
          Could not load summary
        </Text>
        <Pressable onPress={onBack} style={{ marginTop: 12 }}>
          <Text style={{ color: theme.colors.primary, fontWeight: '700' }}>
            Return to Overview
          </Text>
        </Pressable>
      </View>
    );
  }

  const summary = summaryData.summary || summaryData;
  const totalSpent = summary.totalSpentBase || 0;
  const stopsList = summary.stops || [];
  const membersList = summary.members || [];
  const durDays =
    summary.startDate && summary.endDate
      ? Math.max(
          differenceInCalendarDays(
            new Date(summary.endDate),
            new Date(summary.startDate),
          ),
          1,
        )
      : dur || 1;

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
            backgroundColor: '#EFF6FF',
            paddingHorizontal: 10,
            paddingVertical: 4,
            borderRadius: 999,
          }}
        >
          <AppIcon name="activity" size={12} color="#2563EB" />
          <Text
            style={{
              fontSize: 11,
              fontWeight: '800',
              color: '#2563EB',
              letterSpacing: 0.5,
            }}
          >
            EXECUTIVE SUMMARY
          </Text>
        </View>
      </View>

      {/* Obsidian / Sapphire Hero Banner */}
      <LinearGradient
        colors={['#0F172A', '#1E1B4B', '#1E293B']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={
          {
            borderRadius: 24,
            padding: 22,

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
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 12,
          }}
        >
          <Text
            style={{
              fontSize: 11,
              fontWeight: '800',
              color: '#38BDF8',
              letterSpacing: 0.8,
            }}
          >
            TOTAL SPENT ACROSS TRIP
          </Text>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              backgroundColor: 'rgba(16,185,129,0.18)',
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 999,
            }}
          >
            <View
              style={{
                width: 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: '#10B981',
              }}
            />
            <Text style={{ fontSize: 10, fontWeight: '800', color: '#10B981' }}>
              LIVE
            </Text>
          </View>
        </View>
        <Text
          style={{
            fontSize: 32,
            fontWeight: '900',
            color: '#FFFFFF',
            letterSpacing: -1,
          }}
        >
          {formatVerifiedReportMoney(totalSpent, summary.baseCurrency) ??
            'Amount unavailable'}
        </Text>
        <Text
          style={{
            fontSize: 12,
            color: 'rgba(255,255,255,0.7)',
            marginTop: 4,
          }}
        >
          {summary.offlineSnapshot
            ? 'Cached totals · destination breakdown unavailable'
            : `${stopsList.length} stop${stopsList.length !== 1 ? 's' : ''}`}{' '}
          • {membersList.length} member{membersList.length !== 1 ? 's' : ''} •{' '}
          {durDays} days duration
        </Text>
      </LinearGradient>

      {/* Spending by Stop Breakdown */}
      {stopsList.length > 0 && (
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
              marginBottom: 16,
              letterSpacing: -0.3,
            }}
          >
            Spending by Destination
          </Text>
          <View style={{ gap: 14 }}>
            {stopsList.map((stop: any, idx: number) => {
              const stopSpent =
                typeof stop.totalSpentBase === 'number' &&
                Number.isFinite(stop.totalSpentBase)
                  ? stop.totalSpentBase
                  : null;
              const percent =
                stopSpent !== null && totalSpent > 0
                  ? Math.round((stopSpent / totalSpent) * 100)
                  : null;
              return (
                <View key={stop.stopId || stop._id || idx}>
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 6,
                    }}
                  >
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <Text style={{ fontSize: 16 }}>{stop.emoji || '📍'}</Text>
                      <Text
                        style={{
                          fontSize: 14,
                          fontWeight: '700',
                          color: theme.colors.textPrimary,
                        }}
                      >
                        {stop.name}
                      </Text>
                      <Text
                        style={{
                          fontSize: 11,
                          color: theme.colors.textTertiary,
                        }}
                      >
                        ({stop.expenseCount || 0} exp)
                      </Text>
                    </View>
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'baseline',
                        gap: 6,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 14,
                          fontWeight: '800',
                          color: theme.colors.textPrimary,
                        }}
                      >
                        {formatVerifiedReportMoney(
                          stopSpent,
                          summary.baseCurrency,
                        ) ?? 'Base unavailable'}
                      </Text>
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: '700',
                          color: theme.colors.textSecondary,
                        }}
                      >
                        {percent === null ? '—' : `${percent}%`}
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
                        width: `${percent ?? 0}%`,
                        height: '100%',
                        backgroundColor: '#2563EB',
                        borderRadius: 3,
                      }}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {/* Member Payment Balances */}
      {membersList.length > 0 && (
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
            Crew Payment Standings
          </Text>
          <View style={{ gap: 10 }}>
            {membersList.map((m: any, idx: number) => {
              const net = m.netBalance || 0;
              const isPositive = net >= 0;
              return (
                <View
                  key={m.userId || idx}
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    paddingVertical: 8,
                    borderBottomWidth: idx === membersList.length - 1 ? 0 : 1,
                    borderBottomColor: theme.colors.borderLight,
                  }}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    {m.photoURL ? (
                      <Image
                        source={{ uri: m.photoURL }}
                        style={{ width: 34, height: 34, borderRadius: 17 }}
                      />
                    ) : (
                      <View
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: 17,
                          backgroundColor: '#EFF6FF',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 13,
                            fontWeight: '800',
                            color: '#2563EB',
                          }}
                        >
                          {m.displayName
                            ? m.displayName.charAt(0).toUpperCase()
                            : '?'}
                        </Text>
                      </View>
                    )}
                    <View>
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: '700',
                          color: theme.colors.textPrimary,
                        }}
                      >
                        {m.displayName || 'Member'}
                      </Text>
                      <Text
                        style={{
                          fontSize: 11,
                          color: theme.colors.textSecondary,
                        }}
                      >
                        Paid: {cs}
                        {(m.totalPaidBase || 0).toLocaleString('en-IN')}
                      </Text>
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text
                      style={{
                        fontSize: 14,
                        fontWeight: '800',
                        color: isPositive ? '#10B981' : '#EF4444',
                      }}
                    >
                      {isPositive ? '+' : '−'}
                      {cs}
                      {Math.abs(net).toLocaleString('en-IN')}
                    </Text>
                    <Text
                      style={{
                        fontSize: 10,
                        fontWeight: '700',
                        color: isPositive ? '#059669' : '#DC2626',
                      }}
                    >
                      {isPositive ? 'Gets Back' : 'Owes Crew'}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );
};
