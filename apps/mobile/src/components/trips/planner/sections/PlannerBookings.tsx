import {
  plannerBookingStatus,
  plannerBookingReference,
  plannerGuestLabel,
} from '../../../../utils/plannerBookingReview';
import { formatBookingSnapshotMoney } from '../../../../utils/bookingSnapshotMoney';
import React from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { router } from 'expo-router';
import { FlightCard, HotelCard, TransportCard } from '../BookingCards';
import { haptics } from '../../../../utils/haptics';
import AppIcon from '../../../common/AppIcon';
import { Card } from '../../../ui';
import { BOOKING_CHOOSER_OPTIONS, BookingSection } from './PlannerControls';
import { type PlannerWorkspace } from './usePlannerWorkspace';

export const PlannerBookings = ({
  tripVendorBookings,
  flights,
  hotels,
  transports,
  bookingFilter,
  theme,
  setBookingChooserVisible,
  setBookingFilter,
  handleSelectBookingOption,
  openWizard,
  deleteFlight,
  setQrPassTarget,
  deleteHotel,
  deleteTransport,
}: Pick<
  PlannerWorkspace,
  | 'tripVendorBookings'
  | 'flights'
  | 'hotels'
  | 'transports'
  | 'bookingFilter'
  | 'theme'
  | 'setBookingChooserVisible'
  | 'setBookingFilter'
  | 'handleSelectBookingOption'
  | 'openWizard'
  | 'deleteFlight'
  | 'setQrPassTarget'
  | 'deleteHotel'
  | 'deleteTransport'
>) => {
  const totalBookingsCount =
    tripVendorBookings.length +
    flights.length +
    hotels.length +
    transports.length;

  const availableFilters: Array<{
    id: 'all' | 'passes' | 'flights' | 'hotels' | 'transport';
    label: string;
    count: number;
    icon: string;
  }> = [{ id: 'all', label: 'All', count: totalBookingsCount, icon: 'layers' }];
  if (tripVendorBookings.length > 0) {
    availableFilters.push({
      id: 'passes',
      label: 'Passes',
      count: tripVendorBookings.length,
      icon: 'ticket',
    });
  }
  if (flights.length > 0) {
    availableFilters.push({
      id: 'flights',
      label: 'Flights',
      count: flights.length,
      icon: 'plane-takeoff',
    });
  }
  if (hotels.length > 0) {
    availableFilters.push({
      id: 'hotels',
      label: 'Stays',
      count: hotels.length,
      icon: 'bed-double',
    });
  }
  if (transports.length > 0) {
    availableFilters.push({
      id: 'transport',
      label: 'Travel',
      count: transports.length,
      icon: 'train-front',
    });
  }

  const activeFilter = availableFilters.some(f => f.id === bookingFilter)
    ? bookingFilter
    : 'all';

  const showVendorPasses =
    tripVendorBookings.length > 0 &&
    (activeFilter === 'all' || activeFilter === 'passes');
  const showFlights =
    flights.length > 0 &&
    (activeFilter === 'all' || activeFilter === 'flights');
  const showHotels =
    hotels.length > 0 && (activeFilter === 'all' || activeFilter === 'hotels');
  const showTransports =
    transports.length > 0 &&
    (activeFilter === 'all' || activeFilter === 'transport');

  return (
    <Animated.View entering={FadeIn} style={{ gap: 18 }}>
      {/* Bookings Quick Summary & Unified Add Strip */}
      <View
        style={{
          backgroundColor: theme.colors.card,
          borderColor: theme.colors.border,
          borderWidth: 1,
          borderRadius: 18,
          padding: 14,
          gap: 12,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <View style={{ flex: 1 }}>
            <Text
              style={{
                fontSize: 15,
                fontWeight: '800',
                color: theme.colors.textPrimary,
              }}
            >
              Bookings & Tickets
            </Text>
            <Text
              style={{
                fontSize: 12,
                color: theme.colors.textSecondary,
                marginTop: 2,
              }}
            >
              {totalBookingsCount === 0
                ? 'Keep boarding passes, stays & travel tickets here'
                : `${totalBookingsCount} ${totalBookingsCount === 1 ? 'ticket' : 'tickets'} saved`}
            </Text>
          </View>

          <Pressable
            onPress={() => {
              haptics.light();
              setBookingChooserVisible(true);
            }}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingHorizontal: 13,
              paddingVertical: 8,
              borderRadius: 10,
              backgroundColor: theme.colors.accent,
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <AppIcon name="plus" size={14} color={theme.colors.accentOn} />
            <Text
              style={{
                fontSize: 12,
                fontWeight: '800',
                color: theme.colors.accentOn,
              }}
            >
              Add Booking
            </Text>
          </Pressable>
        </View>

        {availableFilters.length > 2 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
          >
            {availableFilters.map(f => {
              const selected = activeFilter === f.id;
              return (
                <Pressable
                  key={f.id}
                  onPress={() => {
                    haptics.light();
                    setBookingFilter(f.id);
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                    borderRadius: 999,
                    backgroundColor: selected
                      ? theme.colors.accent
                      : theme.colors.surface,
                    borderWidth: 1,
                    borderColor: selected
                      ? theme.colors.accent
                      : theme.colors.border,
                  }}
                >
                  <AppIcon
                    name={f.icon as any}
                    size={12}
                    color={
                      selected
                        ? theme.colors.accentOn
                        : theme.colors.textSecondary
                    }
                  />
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '700',
                      color: selected
                        ? theme.colors.accentOn
                        : theme.colors.textPrimary,
                    }}
                  >
                    {f.label} ({f.count})
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
      </View>

      {/* Unified Empty State when NO bookings exist */}
      {totalBookingsCount === 0 ? (
        <View
          style={{
            backgroundColor: theme.colors.card,
            borderColor: theme.colors.border,
            borderWidth: 1,
            borderStyle: 'dashed',
            borderRadius: 18,
            padding: 20,
            alignItems: 'center',
            gap: 14,
          }}
        >
          <View
            style={{
              width: 48,
              height: 48,
              borderRadius: 16,
              backgroundColor: theme.colors.surfaceElevated,
              borderWidth: 1,
              borderColor: theme.colors.border,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AppIcon name="ticket" size={22} color={theme.colors.accent} />
          </View>
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Text
              style={{
                fontSize: 15,
                fontWeight: '800',
                color: theme.colors.textPrimary,
              }}
            >
              No Bookings or Tickets Yet
            </Text>
            <Text
              style={{
                fontSize: 12.5,
                color: theme.colors.textSecondary,
                textAlign: 'center',
                lineHeight: 18,
              }}
            >
              Add only what you need — flights, hotel stays, trains, buses,
              cabs, or ferries.
            </Text>
          </View>

          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              justifyContent: 'center',
              gap: 8,
            }}
          >
            {BOOKING_CHOOSER_OPTIONS.slice(0, 6).map(opt => (
              <Pressable
                key={opt.id}
                onPress={() => {
                  haptics.light();
                  handleSelectBookingOption(opt);
                }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  paddingHorizontal: 11,
                  paddingVertical: 7,
                  borderRadius: 999,
                  backgroundColor: theme.colors.surfaceElevated,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  opacity: pressed ? 0.78 : 1,
                })}
              >
                <AppIcon name={opt.icon as any} size={13} color={opt.accent} />
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: theme.colors.textPrimary,
                  }}
                >
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {/* ── Trip Bookings & Passes ── */}
      {showVendorPasses && (
        <BookingSection
          title="Bookings on this trip"
          icon="ticket"
          color="#8B5CF6"
          count={tripVendorBookings.length}
          onAdd={() => router.push('/(app)/bookings')}
        >
          <View style={{ gap: 10 }}>
            {tripVendorBookings.map((b: any, i: number) => {
              const statusStr = plannerBookingStatus(b.status);
              const isAccepted = statusStr === 'CONFIRMED';
              const isCompleted = statusStr === 'COMPLETED';
              const isPending = ['PENDING', 'REQUESTED', 'ACCEPTED'].includes(
                statusStr,
              );
              const isDeclined =
                statusStr === 'DECLINED' || statusStr === 'REJECTED';
              const isCancelled = statusStr === 'CANCELLED';

              const statusColor =
                isAccepted || isCompleted
                  ? '#10B981'
                  : isPending
                    ? '#F59E0B'
                    : isDeclined || isCancelled
                      ? '#EF4444'
                      : theme.colors.textSecondary;
              const statusBg =
                isAccepted || isCompleted
                  ? 'rgba(16, 185, 129, 0.12)'
                  : isPending
                    ? 'rgba(245, 158, 11, 0.12)'
                    : isDeclined || isCancelled
                      ? 'rgba(239, 68, 68, 0.12)'
                      : theme.colors.surfaceElevated;

              const actionLabel = 'View booking →';

              const actionColor = isAccepted
                ? '#8B5CF6'
                : isCompleted
                  ? '#10B981'
                  : isPending
                    ? '#F59E0B'
                    : theme.colors.textSecondary;

              const reason = b.rejectionReason || b.reason;

              return (
                <Animated.View
                  entering={FadeInDown.delay(i * 30)}
                  key={b.id || i}
                >
                  <Card
                    variant="outlined"
                    padding={14}
                    style={{
                      borderRadius: 16,
                      borderColor: theme.colors.border,
                    }}
                    onPress={() => {
                      haptics.light();
                      router.push(
                        `/(app)/bookings/${encodeURIComponent(b.id)}` as any,
                      );
                    }}
                  >
                    <View
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 8,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 10,
                          flex: 1,
                        }}
                      >
                        <View
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: 10,
                            backgroundColor:
                              isDeclined || isCancelled
                                ? 'rgba(239, 68, 68, 0.12)'
                                : 'rgba(139, 92, 246, 0.12)',
                            justifyContent: 'center',
                            alignItems: 'center',
                          }}
                        >
                          <AppIcon
                            name={
                              isDeclined || isCancelled
                                ? 'slash'
                                : isCompleted
                                  ? 'award'
                                  : 'key'
                            }
                            size={16}
                            color={
                              isDeclined || isCancelled
                                ? '#EF4444'
                                : isCompleted
                                  ? '#10B981'
                                  : '#8B5CF6'
                            }
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={{
                              fontSize: 15,
                              fontWeight: '700',
                              color: theme.colors.textPrimary,
                            }}
                            numberOfLines={1}
                          >
                            {b.businessName ||
                              b.serviceName ||
                              'Stay & Experience'}
                          </Text>
                          <Text
                            style={{
                              fontSize: 12,
                              color: theme.colors.textTertiary,
                              marginTop: 1,
                            }}
                          >
                            {b.bookingDate
                              ? `Date: ${b.bookingDate}`
                              : 'Date unavailable'}
                            {plannerGuestLabel(b.guestCount)
                              ? ` · ${plannerGuestLabel(b.guestCount)}`
                              : ''}
                          </Text>
                        </View>
                      </View>

                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 5,
                          paddingHorizontal: 8,
                          paddingVertical: 4,
                          borderRadius: 8,
                          backgroundColor: statusBg,
                        }}
                      >
                        <View
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: 3,
                            backgroundColor: statusColor,
                          }}
                        />
                        <Text
                          style={{
                            color: statusColor,
                            fontSize: 11,
                            fontWeight: '700',
                          }}
                        >
                          {statusStr}
                        </Text>
                      </View>
                    </View>

                    {(isDeclined || isCancelled) && (
                      <View
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: 8,
                          backgroundColor: 'rgba(239, 68, 68, 0.08)',
                          marginBottom: 8,
                        }}
                      >
                        <Text
                          style={{
                            color: '#EF4444',
                            fontSize: 11,
                            fontWeight: '600',
                          }}
                          numberOfLines={2}
                        >
                          {isDeclined ? 'Declined: ' : 'Cancelled: '}
                          {reason || 'Reason unavailable'}
                        </Text>
                      </View>
                    )}

                    <View
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        paddingTop: 8,
                        borderTopWidth: 1,
                        borderTopColor: theme.isDark
                          ? 'rgba(255,255,255,0.06)'
                          : 'rgba(0,0,0,0.05)',
                      }}
                    >
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 5,
                        }}
                      >
                        <AppIcon
                          name="file-text"
                          size={12}
                          color={theme.colors.textSecondary}
                        />
                        <Text
                          style={{
                            color: theme.colors.textSecondary,
                            fontSize: 12,
                            fontWeight: '600',
                          }}
                        >
                          Ref: {plannerBookingReference(b.bookingReference)}
                        </Text>
                      </View>

                      <Text
                        style={{
                          color: actionColor,
                          fontSize: 12,
                          fontWeight: '700',
                        }}
                      >
                        {actionLabel}
                      </Text>
                    </View>
                    <Text
                      style={{
                        color: theme.colors.textSecondary,
                        fontSize: 12,
                      }}
                    >
                      {formatBookingSnapshotMoney(
                        b.priceSnapshotMinor,
                        b.currency,
                      )}{' '}
                      · Recorded booking price
                    </Text>
                  </Card>
                </Animated.View>
              );
            })}
          </View>
        </BookingSection>
      )}

      {/* Flights Section (only shown when flights exist) */}
      {showFlights && (
        <BookingSection
          title="Flights & Air Travel"
          icon="plane-takeoff"
          color="#0284C7"
          count={flights.length}
          onAdd={() => openWizard('flight')}
        >
          <View style={{ gap: 12 }}>
            {flights.map((f: any, i: number) => (
              <Animated.View
                entering={FadeInDown.delay(i * 30)}
                key={f._id || i}
              >
                <FlightCard
                  flight={f}
                  onEdit={() => openWizard('flight', f)}
                  onDelete={() => deleteFlight(f._id)}
                  onShowQr={setQrPassTarget}
                />
              </Animated.View>
            ))}
          </View>
        </BookingSection>
      )}

      {/* Accommodations Section (only shown when stays exist) */}
      {showHotels && (
        <BookingSection
          title="Hotels & Stays"
          icon="bed-double"
          color="#D97706"
          count={hotels.length}
          onAdd={() => openWizard('hotel')}
        >
          <View style={{ gap: 12 }}>
            {hotels.map((h: any, i: number) => (
              <Animated.View
                entering={FadeInDown.delay(i * 30)}
                key={h._id || i}
              >
                <HotelCard
                  hotel={h}
                  onEdit={() => openWizard('hotel', h)}
                  onDelete={() => deleteHotel(h._id)}
                  onShowQr={setQrPassTarget}
                />
              </Animated.View>
            ))}
          </View>
        </BookingSection>
      )}

      {/* Transport Section (only shown when transit tickets exist) */}
      {showTransports && (
        <BookingSection
          title="Trains & Travel Passes"
          icon="train-front"
          color="#0F766E"
          count={transports.length}
          onAdd={() => setBookingChooserVisible(true)}
        >
          <View style={{ gap: 12 }}>
            {transports.map((t: any, i: number) => (
              <Animated.View
                entering={FadeInDown.delay(i * 30)}
                key={t._id || i}
              >
                <TransportCard
                  transport={t}
                  onEdit={() => openWizard('transport', t)}
                  onDelete={() => deleteTransport(t._id)}
                  onShowQr={setQrPassTarget}
                />
              </Animated.View>
            ))}
          </View>
        </BookingSection>
      )}
    </Animated.View>
  );
};
