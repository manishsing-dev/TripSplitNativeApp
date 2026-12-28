import {
  plannerBookingOnDate,
  plannerBookingStatus,
  reviewedTripBookings,
} from '../../../utils/plannerBookingReview';
import {
  formatItineraryCost,
  groupItineraryCosts,
} from '../../../utils/plannerItineraryReview';
// src/components/trips/planner/ItineraryTimeline.tsx
import React, { useMemo, useState } from 'react';
import {
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { format, isValid } from 'date-fns';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../../../providers/ThemeProvider';
import {
  IItineraryActivity,
  IItineraryDay,
  ItineraryActivityCategory,
} from '../../../types/travelPlan.types';
import { getStopCoverImage } from '../../../utils/tripImage';
import AppIcon from '../../common/AppIcon';
import { GlassCard } from '../../ui/GlassCard';
import { haptics } from '../../../utils/haptics';
import { EVENT_CATEGORIES } from './ItineraryEventModal';
import type { Theme } from '../../../theme';

/**
 * Parses a time string like "09:30 AM", "14:15", or "Anytime" into minutes
 * since midnight for chronological sorting.
 */
export function parseTimeToMinutes(timeStr?: string): number {
  if (!timeStr) return 9999;
  const trimmed = timeStr.trim().toUpperCase();
  const ampmMatch = trimmed.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/);
  if (ampmMatch) {
    let hours = Number(ampmMatch[1]);
    const mins = Number(ampmMatch[2] || '0');
    const period = ampmMatch[3];
    if (period === 'PM' && hours < 12) hours += 12;
    if (period === 'AM' && hours === 12) hours = 0;
    return hours * 60 + mins;
  }
  const h24Match = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (h24Match) {
    return Number(h24Match[1]) * 60 + Number(h24Match[2]);
  }
  return 9999;
}

/**
 * Resolves the list of events for a day. Uses `day.activities` when present;
 * falls back to any non-empty legacy slot fields so older plans still render cleanly.
 */
export function resolveDayEvents(
  day?: IItineraryDay | null,
): IItineraryActivity[] {
  if (!day) return [];

  if (Array.isArray(day.activities) && day.activities.length > 0) {
    return [...day.activities].sort(
      (a, b) => parseTimeToMinutes(a.time) - parseTimeToMinutes(b.time),
    );
  }

  const legacy: IItineraryActivity[] = [];
  let parsed: Record<string, string> = {};
  if (day.notes) {
    const raw = day.notes.trim();
    if (raw.startsWith('{') && raw.endsWith('}')) {
      try {
        parsed = JSON.parse(raw) || {};
      } catch {
        parsed = {};
      }
    }
  }

  const morning = day.morningActivity || parsed.morning;
  const afternoon = day.afternoonActivity || parsed.afternoon;
  const sunset = day.sunsetActivity || parsed.sunset;
  const evening =
    day.eveningActivity || parsed.evening || (day.meals as any)?.dinner;

  if (morning) {
    legacy.push({ time: '08:30 AM', activity: morning, category: 'food' });
  }
  if (afternoon) {
    legacy.push({
      time: '01:00 PM',
      activity: afternoon,
      category: 'sightseeing',
    });
  }
  if (sunset) {
    legacy.push({ time: '05:30 PM', activity: sunset, category: 'activity' });
  }
  if (evening) {
    legacy.push({ time: '08:00 PM', activity: evening, category: 'food' });
  }

  return legacy;
}

function resolvePlainNotes(notes?: string): string {
  if (!notes) return '';
  const trimmed = notes.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      return typeof parsed?.general === 'string' ? parsed.general.trim() : '';
    } catch {
      return '';
    }
  }
  return trimmed;
}

function getCategoryMeta(cat?: ItineraryActivityCategory) {
  return (
    EVENT_CATEGORIES.find(c => c.key === cat) ||
    EVENT_CATEGORIES[EVENT_CATEGORIES.length - 1]
  );
}

interface ItineraryTimelineProps {
  days: IItineraryDay[];
  canEdit?: boolean;
  vendorBookings?: any[];
  tripId?: string;
  currency?: string;
  onEdit: (dayIndex: number) => void;
  onDelete: (dayIndex: number) => void;
  onAddDay?: () => void;
  onAddEvent?: (dayIndex: number) => void;
  onEditEvent?: (
    dayIndex: number,
    eventIndex: number,
    event: IItineraryActivity,
  ) => void;
  onDeleteEvent?: (
    dayIndex: number,
    eventIndex: number,
    event: IItineraryActivity,
  ) => void;
  onBookPartnerStop?: (event: IItineraryActivity, day: IItineraryDay) => void;
}

export function ItineraryTimeline({
  days,
  canEdit = true,
  vendorBookings = [],
  tripId,
  onEdit,
  onDelete,
  onAddDay,
  onAddEvent,
  onEditEvent,
  onDeleteEvent,
  onBookPartnerStop,
}: ItineraryTimelineProps) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  // 'all' renders the continuous vertical rail across every day; numeric string focuses 1 day
  const [filterMode, setFilterMode] = useState<'all' | number>('all');
  const [expandedMenuDay, setExpandedMenuDay] = useState<number | null>(null);
  const [activeSlideByDay, setActiveSlideByDay] = useState<
    Record<number, number>
  >({});

  const hasDays = Array.isArray(days) && days.length > 0;
  const visibleDayIndices = useMemo(() => {
    if (!hasDays) return [];
    if (filterMode === 'all' || filterMode >= days.length) {
      return days.map((_, idx) => idx);
    }
    return [filterMode];
  }, [hasDays, filterMode, days]);

  const openLocationInMaps = (loc: string) => {
    haptics.light();
    const q = encodeURIComponent(loc);
    Linking.openURL(`https://maps.google.com/?q=${q}`).catch(() => {});
  };

  if (!hasDays) {
    return (
      <GlassCard padding="lg" style={styles.emptyCard}>
        <View
          style={[
            styles.emptyIconBox,
            { backgroundColor: `${theme.colors.accent}18` },
          ]}
        >
          <AppIcon name="map" size={22} color={theme.colors.accent} />
        </View>
        <Text style={[styles.emptyTitle, { color: theme.colors.textPrimary }]}>
          Start your visual itinerary
        </Text>
        <Text
          style={[styles.emptySubtitle, { color: theme.colors.textSecondary }]}
        >
          Add Day 1 to organize places, dining spots, transit, and booked stays
          along a timeline.
        </Text>
        {canEdit && onAddDay ? (
          <Pressable
            testID="itinerary-empty-add-day"
            onPress={() => {
              haptics.light();
              onAddDay();
            }}
            style={({ pressed }) => [
              styles.primaryBtn,
              {
                backgroundColor: theme.colors.accent,
                opacity: pressed ? 0.88 : 1,
              },
            ]}
          >
            <AppIcon name="plus" size={14} color={theme.colors.accentOn} />
            <Text
              style={[styles.primaryBtnText, { color: theme.colors.accentOn }]}
            >
              Add Day 1
            </Text>
          </Pressable>
        ) : null}
      </GlassCard>
    );
  }

  return (
    <View style={styles.root}>
      {/* Compact Multi-Day Jump Pills (only shown when trip has 2+ days) */}
      {days.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.dayPillsRow}
        >
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => {
              haptics.selection();
              setFilterMode('all');
            }}
            style={[
              styles.jumpPill,
              filterMode === 'all'
                ? {
                    backgroundColor: theme.colors.accent,
                    borderColor: theme.colors.accent,
                  }
                : {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderColor: theme.colors.border,
                  },
            ]}
          >
            <Text
              style={[
                styles.jumpPillText,
                {
                  color:
                    filterMode === 'all'
                      ? theme.colors.accentOn
                      : theme.colors.textSecondary,
                },
              ]}
            >
              All Days
            </Text>
          </TouchableOpacity>

          {days.map((d, idx) => {
            const isSelected = filterMode === idx;
            const rawDay = String(d.day || idx + 1);
            const dayNum = rawDay.replace(/[^0-9]/g, '') || String(idx + 1);
            const shortDate =
              d.date && isValid(new Date(d.date))
                ? format(new Date(d.date), 'MMM d')
                : '';

            return (
              <TouchableOpacity
                key={d._id || `day-jump-${idx}`}
                activeOpacity={0.85}
                onPress={() => {
                  haptics.selection();
                  setFilterMode(idx);
                }}
                style={[
                  styles.jumpPill,
                  isSelected
                    ? {
                        backgroundColor: theme.colors.accent,
                        borderColor: theme.colors.accent,
                      }
                    : {
                        backgroundColor: theme.colors.surfaceElevated,
                        borderColor: theme.colors.border,
                      },
                ]}
              >
                <Text
                  style={[
                    styles.jumpPillText,
                    {
                      color: isSelected
                        ? theme.colors.accentOn
                        : theme.colors.textPrimary,
                    },
                  ]}
                >
                  Day {dayNum}
                  {shortDate ? ` · ${shortDate}` : ''}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

      {/* Continuous Vertical Timeline Rail */}
      <View style={styles.railList}>
        {visibleDayIndices.map((dayIdx, visibleOrder) => {
          const day = days[dayIdx];
          if (!day) return null;

          const events = resolveDayEvents(day);
          const isLegacy =
            !Array.isArray(day.activities) || day.activities.length === 0;
          const rawDay = String(day.day || dayIdx + 1);
          const dayNum = rawDay.replace(/[^0-9]/g, '') || String(dayIdx + 1);
          const shortDate =
            day.date && isValid(new Date(day.date))
              ? format(new Date(day.date), 'EEE, MMM d')
              : '';
          const dayEstimatedCost = groupItineraryCosts(events);
          const plainNotes = resolvePlainNotes(day.notes);

          const activeDateStr =
            day.date && isValid(new Date(day.date))
              ? format(new Date(day.date), 'yyyy-MM-dd')
              : undefined;
          const dayBookings = activeDateStr
            ? reviewedTripBookings(vendorBookings, tripId).filter(b =>
                plannerBookingOnDate(b, activeDateStr),
              )
            : [];

          const isLastVisible = visibleOrder === visibleDayIndices.length - 1;
          const showTrailingConnector =
            !isLastVisible ||
            (filterMode === 'all' && canEdit && Boolean(onAddDay));
          const isMenuOpen = expandedMenuDay === dayIdx;
          const activeCarouselDot = activeSlideByDay[dayIdx] ?? 0;

          return (
            <Animated.View
              key={day._id || `rail-day-${dayIdx}`}
              entering={FadeIn.duration(180)}
              style={styles.railDayRow}
            >
              {/* Left Vertical Timeline Track + Hollow Ring Node */}
              <View style={styles.railCol}>
                <View
                  style={[
                    styles.railNode,
                    {
                      borderColor: theme.colors.accent,
                      backgroundColor: theme.colors.background,
                    },
                  ]}
                />
                {showTrailingConnector ? (
                  <View
                    style={[
                      styles.railLine,
                      {
                        backgroundColor: theme.isDark
                          ? 'rgba(255, 255, 255, 0.14)'
                          : 'rgba(15, 23, 42, 0.14)',
                      },
                    ]}
                  />
                ) : null}
              </View>

              {/* Right Day Timeline Content */}
              <View style={styles.dayContentCol}>
                {/* Editorial Day Header */}
                <View style={styles.dayHeaderRow}>
                  <View style={styles.dayHeaderLeft}>
                    <View style={styles.dayTitleLine}>
                      <Text
                        style={[
                          styles.dayHeading,
                          { color: theme.colors.textPrimary },
                        ]}
                      >
                        Day {dayNum}
                      </Text>
                      {shortDate ? (
                        <Text
                          style={[
                            styles.dayDateMuted,
                            { color: theme.colors.textTertiary },
                          ]}
                        >
                          · {shortDate}
                        </Text>
                      ) : null}
                      {dayEstimatedCost ? (
                        <View
                          style={[
                            styles.dayBudgetChip,
                            {
                              backgroundColor: `${theme.colors.accent}18`,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.dayBudgetText,
                              { color: theme.colors.accent },
                            ]}
                          >
                            {dayEstimatedCost}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    {day.destination ? (
                      <View style={styles.daySubRow}>
                        <AppIcon
                          name="map-pin"
                          size={12}
                          color={theme.colors.accent}
                        />
                        <Text
                          style={[
                            styles.dayDestText,
                            { color: theme.colors.textSecondary },
                          ]}
                          numberOfLines={1}
                        >
                          {day.destination}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  <View style={styles.dayHeaderRight}>
                    {canEdit && onAddEvent ? (
                      <Pressable
                        testID={`day-add-event-${dayIdx}`}
                        onPress={() => {
                          haptics.light();
                          onAddEvent(dayIdx);
                        }}
                        hitSlop={6}
                        style={({ pressed }) => [
                          styles.headerLinkBtn,
                          { opacity: pressed ? 0.7 : 1 },
                        ]}
                      >
                        <AppIcon
                          name="plus"
                          size={14}
                          color={theme.colors.accent}
                        />
                        <Text
                          style={[
                            styles.headerLinkText,
                            { color: theme.colors.accent },
                          ]}
                        >
                          Add Stop
                        </Text>
                      </Pressable>
                    ) : null}

                    <Pressable
                      testID={`day-more-btn-${dayIdx}`}
                      onPress={() => {
                        haptics.light();
                        setExpandedMenuDay(isMenuOpen ? null : dayIdx);
                      }}
                      hitSlop={8}
                      disabled={!canEdit}
                      accessibilityLabel={`Day ${dayNum} actions`}
                      style={[
                        styles.moreBtn,
                        {
                          backgroundColor: isMenuOpen
                            ? `${theme.colors.accent}1A`
                            : 'transparent',
                        },
                      ]}
                    >
                      <AppIcon
                        name="more-horizontal"
                        size={16}
                        color={theme.colors.textSecondary}
                      />
                    </Pressable>
                  </View>
                </View>

                {/* Inline Overflow Drawer for Edit / Delete Day */}
                {canEdit && isMenuOpen ? (
                  <View style={styles.dayOverflowRow}>
                    <Pressable
                      onPress={() => {
                        haptics.light();
                        setExpandedMenuDay(null);
                        onEdit(dayIdx);
                      }}
                      style={[
                        styles.overflowPill,
                        {
                          backgroundColor: theme.colors.surfaceElevated,
                          borderColor: theme.colors.border,
                        },
                      ]}
                    >
                      <AppIcon
                        name="edit-2"
                        size={12}
                        color={theme.colors.textPrimary}
                      />
                      <Text
                        style={[
                          styles.overflowPillText,
                          { color: theme.colors.textPrimary },
                        ]}
                      >
                        Edit Day Details
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        haptics.light();
                        setExpandedMenuDay(null);
                        onDelete(dayIdx);
                      }}
                      style={[
                        styles.overflowPill,
                        {
                          backgroundColor: theme.colors.dangerLight,
                          borderColor: `${theme.colors.danger}40`,
                        },
                      ]}
                    >
                      <AppIcon
                        name="trash-2"
                        size={12}
                        color={theme.colors.danger}
                      />
                      <Text
                        style={[
                          styles.overflowPillText,
                          { color: theme.colors.danger },
                        ]}
                      >
                        Delete Day
                      </Text>
                    </Pressable>
                  </View>
                ) : null}

                {/* Subtle Inline Stay / Transit / Notes Caption (zero boxed clutter) */}
                {day.accommodation || day.transport || plainNotes ? (
                  <View style={styles.inlineMetaWrap}>
                    {day.accommodation ? (
                      <View style={styles.inlineMetaChip}>
                        <AppIcon
                          name="home"
                          size={11}
                          color={theme.colors.textTertiary}
                        />
                        <Text
                          style={[
                            styles.inlineMetaText,
                            { color: theme.colors.textSecondary },
                          ]}
                          numberOfLines={1}
                        >
                          {day.accommodation}
                        </Text>
                      </View>
                    ) : null}
                    {day.transport ? (
                      <View style={styles.inlineMetaChip}>
                        <AppIcon
                          name="navigation"
                          size={11}
                          color={theme.colors.textTertiary}
                        />
                        <Text
                          style={[
                            styles.inlineMetaText,
                            { color: theme.colors.textSecondary },
                          ]}
                          numberOfLines={1}
                        >
                          {day.transport}
                        </Text>
                      </View>
                    ) : null}
                    {plainNotes ? (
                      <Text
                        style={[
                          styles.inlineNoteText,
                          { color: theme.colors.textTertiary },
                        ]}
                        numberOfLines={2}
                      >
                        {plainNotes}
                      </Text>
                    ) : null}
                  </View>
                ) : null}

                {/* Linked Verified Bookings */}
                {dayBookings.map((b: any) => (
                  <GlassCard
                    key={b.id}
                    pressable
                    padding="sm"
                    onPress={() => {
                      haptics.light();
                      router.push(
                        `/(app)/bookings/${encodeURIComponent(b.id)}` as any,
                      );
                    }}
                    style={styles.bookingRowCard}
                  >
                    <View
                      style={[
                        styles.bookingIconBox,
                        { backgroundColor: `${theme.colors.accent}1A` },
                      ]}
                    >
                      <AppIcon
                        name="file-text"
                        size={15}
                        color={theme.colors.accent}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.bookingTitle,
                          { color: theme.colors.textPrimary },
                        ]}
                        numberOfLines={1}
                      >
                        {b.businessName ||
                          b.serviceName ||
                          'Booking on this trip'}
                      </Text>
                      <Text
                        style={[
                          styles.bookingSub,
                          { color: theme.colors.textSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        {plannerBookingStatus(b.status)} · View booking details
                      </Text>
                    </View>
                    <AppIcon
                      name="chevron-right"
                      size={15}
                      color={theme.colors.textTertiary}
                    />
                  </GlassCard>
                ))}

                {/* Day Events: Photo Highlight Carousel + Compact Action Cards */}
                {events.length === 0 ? (
                  <GlassCard
                    pressable={canEdit && Boolean(onAddEvent)}
                    padding="sm"
                    onPress={() => {
                      if (canEdit && onAddEvent) {
                        haptics.light();
                        onAddEvent(dayIdx);
                      }
                    }}
                    style={styles.emptyDayRowCard}
                  >
                    <View
                      style={[
                        styles.emptyDayIcon,
                        { backgroundColor: `${theme.colors.accent}18` },
                      ]}
                    >
                      <AppIcon
                        name="compass"
                        size={17}
                        color={theme.colors.accent}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.emptyDayTitle,
                          { color: theme.colors.textPrimary },
                        ]}
                      >
                        Plan Day {dayNum} stops
                      </Text>
                      <Text
                        style={[
                          styles.emptyDaySub,
                          { color: theme.colors.textSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        Places, cafes, stays, or transit times
                      </Text>
                    </View>
                    {canEdit && onAddEvent ? (
                      <View
                        style={[
                          styles.emptyDayAddPill,
                          { backgroundColor: theme.colors.accent },
                        ]}
                      >
                        <AppIcon
                          name="plus"
                          size={12}
                          color={theme.colors.accentOn}
                        />
                        <Text
                          style={[
                            styles.emptyDayAddText,
                            { color: theme.colors.accentOn },
                          ]}
                        >
                          Event
                        </Text>
                      </View>
                    ) : null}
                  </GlassCard>
                ) : (
                  <View style={styles.dayCardsStack}>
                    {/* 1. Horizontal Visual Photo Carousel (TripLinq-style spotlight) */}
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      decelerationRate="fast"
                      snapToInterval={232}
                      onMomentumScrollEnd={e => {
                        const x = e.nativeEvent.contentOffset.x;
                        const idx = Math.max(
                          0,
                          Math.min(events.length - 1, Math.round(x / 232)),
                        );
                        setActiveSlideByDay(prev => ({
                          ...prev,
                          [dayIdx]: idx,
                        }));
                      }}
                      contentContainerStyle={styles.carouselRow}
                    >
                      {events.map((ev, eIdx) => {
                        const cat = getCategoryMeta(ev.category);
                        const coverUri = getStopCoverImage(
                          {
                            _id: ev._id || `${dayIdx}-${eIdx}`,
                            name: `${ev.activity} ${ev.location || ''}`,
                          },
                          day.destination,
                        );
                        const isPartner = Boolean(
                          ev.vendorRef?.isWakeruPartner,
                        );

                        return (
                          <GlassCard
                            key={`slide-${ev._id || eIdx}`}
                            pressable
                            padding="none"
                            onPress={() => {
                              haptics.light();
                              if (!canEdit) return;
                              if (!isLegacy && onEditEvent) {
                                onEditEvent(dayIdx, eIdx, ev);
                              } else {
                                onEdit(dayIdx);
                              }
                            }}
                            style={styles.photoCard}
                          >
                            <View style={styles.photoCardMedia}>
                              <Image
                                source={{ uri: coverUri }}
                                resizeMode="cover"
                                style={StyleSheet.absoluteFill}
                              />
                              <LinearGradient
                                colors={[
                                  'rgba(0,0,0,0.08)',
                                  'rgba(0,0,0,0.52)',
                                ]}
                                style={StyleSheet.absoluteFill}
                              />
                              {/* Floating Source / Category Pill */}
                              <View style={styles.photoBadge}>
                                <AppIcon
                                  name={
                                    (isPartner
                                      ? 'shield-check'
                                      : cat.icon) as any
                                  }
                                  size={11}
                                  color="#FFFFFF"
                                />
                                <Text style={styles.photoBadgeText}>
                                  {isPartner ? 'Wakeru Partner' : cat.label}
                                </Text>
                              </View>

                              {/* Quick Delete Button */}
                              {canEdit && !isLegacy && onDeleteEvent ? (
                                <Pressable
                                  onPress={e => {
                                    e?.stopPropagation?.();
                                    haptics.light();
                                    onDeleteEvent(dayIdx, eIdx, ev);
                                  }}
                                  hitSlop={8}
                                  accessibilityLabel={`Delete ${ev.activity}`}
                                  style={styles.photoCloseBtn}
                                >
                                  <AppIcon name="x" size={12} color="#FFFFFF" />
                                </Pressable>
                              ) : null}

                              <View style={styles.photoTimeBadge}>
                                <Text style={styles.photoTimeText}>
                                  {ev.time || 'Anytime'}
                                </Text>
                              </View>
                            </View>

                            <View style={styles.photoCardBody}>
                              <Text
                                style={[
                                  styles.photoCardTitle,
                                  { color: theme.colors.textPrimary },
                                ]}
                                numberOfLines={1}
                              >
                                {ev.activity}
                              </Text>
                              <Text
                                style={[
                                  styles.photoCardSub,
                                  { color: theme.colors.textSecondary },
                                ]}
                                numberOfLines={1}
                              >
                                {ev.location || day.destination || cat.label}
                              </Text>
                            </View>
                          </GlassCard>
                        );
                      })}
                    </ScrollView>

                    {/* Carousel Dots */}
                    {events.length > 1 ? (
                      <View style={styles.dotsRow}>
                        {events.map((_, dIdx) => (
                          <View
                            key={`dot-${dIdx}`}
                            style={[
                              styles.dot,
                              {
                                width: dIdx === activeCarouselDot ? 14 : 5,
                                backgroundColor:
                                  dIdx === activeCarouselDot
                                    ? theme.colors.accent
                                    : theme.colors.borderStrong,
                              },
                            ]}
                          />
                        ))}
                      </View>
                    ) : null}

                    {/* 2. Compact Action Stop Rows (schedule details + Map / Book CTA) */}
                    {events.map((ev, eIdx) => {
                      const cat = getCategoryMeta(ev.category);
                      const coverUri = getStopCoverImage(
                        {
                          _id: ev._id || `thumb-${dayIdx}-${eIdx}`,
                          name: `${ev.activity} ${ev.location || ''}`,
                        },
                        day.destination,
                      );
                      const hasPartnerBook = Boolean(
                        ev.vendorRef?.isWakeruPartner &&
                        ev.vendorRef?.businessId &&
                        onBookPartnerStop,
                      );

                      return (
                        <Animated.View
                          key={ev._id || `row-${dayIdx}-${eIdx}`}
                          entering={FadeInDown.delay(eIdx * 30).duration(170)}
                        >
                          <GlassCard
                            pressable
                            padding="sm"
                            onPress={() => {
                              haptics.light();
                              if (!canEdit) return;
                              if (!isLegacy && onEditEvent) {
                                onEditEvent(dayIdx, eIdx, ev);
                              } else {
                                onEdit(dayIdx);
                              }
                            }}
                            style={styles.compactStopCard}
                          >
                            <Image
                              source={{ uri: coverUri }}
                              resizeMode="cover"
                              style={styles.compactThumb}
                            />

                            <View style={styles.compactBody}>
                              <View style={styles.compactTopMeta}>
                                <Text
                                  style={[
                                    styles.compactKicker,
                                    { color: cat.color },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {ev.time || 'Anytime'} · {cat.label}
                                </Text>
                                {formatItineraryCost(ev) ? (
                                  <Text
                                    style={[
                                      styles.compactCost,
                                      { color: theme.colors.textSecondary },
                                    ]}
                                  >
                                    {formatItineraryCost(ev)}
                                  </Text>
                                ) : null}
                              </View>

                              <Text
                                style={[
                                  styles.compactTitle,
                                  { color: theme.colors.textPrimary },
                                ]}
                                numberOfLines={1}
                              >
                                {ev.activity}
                              </Text>

                              {ev.location || ev.notes ? (
                                <Text
                                  style={[
                                    styles.compactSub,
                                    { color: theme.colors.textSecondary },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {ev.location || ev.notes}
                                </Text>
                              ) : null}

                              {/* Contextual Pill Action */}
                              <View style={styles.compactActionRow}>
                                {hasPartnerBook ? (
                                  <Pressable
                                    onPress={e => {
                                      e?.stopPropagation?.();
                                      haptics.medium();
                                      onBookPartnerStop?.(ev, day);
                                    }}
                                    style={[
                                      styles.pillCta,
                                      {
                                        backgroundColor: theme.colors.accent,
                                      },
                                    ]}
                                  >
                                    <AppIcon
                                      name="shield-check"
                                      size={11}
                                      color={theme.colors.accentOn}
                                    />
                                    <Text
                                      style={[
                                        styles.pillCtaText,
                                        { color: theme.colors.accentOn },
                                      ]}
                                    >
                                      Book Stay
                                    </Text>
                                  </Pressable>
                                ) : ev.location ? (
                                  <Pressable
                                    onPress={e => {
                                      e?.stopPropagation?.();
                                      openLocationInMaps(ev.location!);
                                    }}
                                    style={[
                                      styles.pillCta,
                                      {
                                        backgroundColor: `${theme.colors.accent}18`,
                                      },
                                    ]}
                                  >
                                    <AppIcon
                                      name="navigation"
                                      size={11}
                                      color={theme.colors.accent}
                                    />
                                    <Text
                                      style={[
                                        styles.pillCtaText,
                                        { color: theme.colors.accent },
                                      ]}
                                    >
                                      Directions
                                    </Text>
                                  </Pressable>
                                ) : null}
                              </View>
                            </View>
                          </GlassCard>
                        </Animated.View>
                      );
                    })}
                  </View>
                )}
              </View>
            </Animated.View>
          );
        })}

        {/* Terminal Rail Node to Append Next Day */}
        {filterMode === 'all' && canEdit && onAddDay ? (
          <Pressable
            testID="itinerary-rail-add-day"
            onPress={() => {
              haptics.light();
              onAddDay();
            }}
            style={({ pressed }) => [
              styles.railAddDayRow,
              { opacity: pressed ? 0.78 : 1 },
            ]}
          >
            <View style={styles.railCol}>
              <View
                style={[
                  styles.railAddNode,
                  {
                    borderColor: theme.colors.accent,
                    backgroundColor: `${theme.colors.accent}18`,
                  },
                ]}
              >
                <AppIcon name="plus" size={11} color={theme.colors.accent} />
              </View>
            </View>
            <View style={styles.railAddLabelWrap}>
              <Text
                style={[styles.railAddLabel, { color: theme.colors.accent }]}
              >
                Add Day {days.length + 1}
              </Text>
            </View>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const createStyles = (_theme: Theme) =>
  StyleSheet.create({
    root: {
      gap: 12,
      width: '100%',
    },
    emptyCard: {
      alignItems: 'center',
      gap: 10,
      paddingVertical: 26,
      paddingHorizontal: 20,
    },
    emptyIconBox: {
      width: 48,
      height: 48,
      borderRadius: 24,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyTitle: {
      fontSize: 16,
      fontWeight: '800',
    },
    emptySubtitle: {
      fontSize: 13,
      textAlign: 'center',
      lineHeight: 19,
      marginBottom: 4,
    },
    primaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 18,
      paddingVertical: 10,
      borderRadius: 999,
    },
    primaryBtnText: {
      fontSize: 13,
      fontWeight: '800',
    },
    dayPillsRow: {
      gap: 8,
      paddingVertical: 2,
    },
    jumpPill: {
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 999,
      borderWidth: 1,
    },
    jumpPillText: {
      fontSize: 12,
      fontWeight: '700',
    },
    railList: {
      gap: 4,
    },
    railDayRow: {
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: 10,
    },
    railCol: {
      width: 20,
      alignItems: 'center',
    },
    railNode: {
      width: 14,
      height: 14,
      borderRadius: 7,
      borderWidth: 2.5,
      marginTop: 5,
    },
    railLine: {
      width: 2,
      flex: 1,
      marginTop: 6,
      marginBottom: 2,
      borderRadius: 1,
    },
    dayContentCol: {
      flex: 1,
      paddingBottom: 20,
      gap: 10,
    },
    dayHeaderRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: 8,
    },
    dayHeaderLeft: {
      flex: 1,
      gap: 2,
    },
    dayTitleLine: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 6,
    },
    dayHeading: {
      fontSize: 16,
      fontWeight: '800',
      letterSpacing: -0.2,
    },
    dayDateMuted: {
      fontSize: 12.5,
      fontWeight: '600',
    },
    dayBudgetChip: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
    },
    dayBudgetText: {
      fontSize: 10.5,
      fontWeight: '800',
    },
    daySubRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    dayDestText: {
      fontSize: 12.5,
      fontWeight: '600',
      flexShrink: 1,
    },
    dayHeaderRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    headerLinkBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 6,
      paddingVertical: 4,
    },
    headerLinkText: {
      fontSize: 12.5,
      fontWeight: '700',
    },
    moreBtn: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayOverflowRow: {
      flexDirection: 'row',
      gap: 8,
      flexWrap: 'wrap',
    },
    overflowPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
    },
    overflowPillText: {
      fontSize: 11.5,
      fontWeight: '700',
    },
    inlineMetaWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 10,
    },
    inlineMetaChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      maxWidth: '48%',
    },
    inlineMetaText: {
      fontSize: 12,
      fontWeight: '600',
    },
    inlineNoteText: {
      fontSize: 12,
      lineHeight: 16,
      width: '100%',
    },
    bookingRowCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    bookingIconBox: {
      width: 32,
      height: 32,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    bookingTitle: {
      fontSize: 13.5,
      fontWeight: '700',
    },
    bookingSub: {
      fontSize: 11.5,
      marginTop: 1,
    },
    emptyDayRowCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    emptyDayIcon: {
      width: 36,
      height: 36,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyDayTitle: {
      fontSize: 13.5,
      fontWeight: '700',
    },
    emptyDaySub: {
      fontSize: 11.5,
      marginTop: 1,
    },
    emptyDayAddPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 999,
    },
    emptyDayAddText: {
      fontSize: 11.5,
      fontWeight: '800',
    },
    dayCardsStack: {
      gap: 10,
    },
    carouselRow: {
      gap: 10,
      paddingRight: 8,
    },
    photoCard: {
      width: 222,
      borderRadius: 16,
    },
    photoCardMedia: {
      height: 118,
      width: '100%',
      position: 'relative',
      overflow: 'hidden',
      borderRadius: 12,
      margin: 6,
      alignSelf: 'center',
      maxWidth: 210,
    },
    photoBadge: {
      position: 'absolute',
      top: 8,
      left: 8,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: 'rgba(15, 23, 42, 0.72)',
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 999,
    },
    photoBadgeText: {
      color: '#FFFFFF',
      fontSize: 10.5,
      fontWeight: '700',
    },
    photoCloseBtn: {
      position: 'absolute',
      top: 8,
      right: 8,
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: 'rgba(15, 23, 42, 0.72)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    photoTimeBadge: {
      position: 'absolute',
      bottom: 8,
      left: 8,
      backgroundColor: 'rgba(0, 0, 0, 0.65)',
      paddingHorizontal: 7,
      paddingVertical: 2.5,
      borderRadius: 6,
    },
    photoTimeText: {
      color: '#FFFFFF',
      fontSize: 10,
      fontWeight: '700',
    },
    photoCardBody: {
      paddingHorizontal: 10,
      paddingTop: 4,
      paddingBottom: 10,
      gap: 2,
    },
    photoCardTitle: {
      fontSize: 14,
      fontWeight: '800',
    },
    photoCardSub: {
      fontSize: 11.5,
      fontWeight: '500',
    },
    dotsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
    },
    dot: {
      height: 5,
      borderRadius: 2.5,
    },
    compactStopCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
    },
    compactThumb: {
      width: 64,
      height: 64,
      borderRadius: 12,
    },
    compactBody: {
      flex: 1,
      gap: 2,
    },
    compactTopMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
    },
    compactKicker: {
      fontSize: 10.5,
      fontWeight: '800',
      textTransform: 'uppercase',
      letterSpacing: 0.4,
      flexShrink: 1,
    },
    compactCost: {
      fontSize: 11,
      fontWeight: '700',
    },
    compactTitle: {
      fontSize: 14.5,
      fontWeight: '800',
    },
    compactSub: {
      fontSize: 12,
      fontWeight: '500',
    },
    compactActionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 5,
    },
    pillCta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
    },
    pillCtaText: {
      fontSize: 11,
      fontWeight: '800',
    },
    railAddDayRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 4,
    },
    railAddNode: {
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: 1.5,
      alignItems: 'center',
      justifyContent: 'center',
    },
    railAddLabelWrap: {
      flex: 1,
    },
    railAddLabel: {
      fontSize: 13,
      fontWeight: '800',
    },
  });
