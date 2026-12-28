import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import AppIcon from '../../common/AppIcon';
import {
  passportPageAfter,
  passportPages,
  passportSwipeDirection,
  resolvePassportPreset,
  type PassportTrip,
  type PassportEdition,
} from './passportModel';

const pages = passportPages;
const lastPage = pages.length - 1;
const fill: ViewStyle = {
  position: 'absolute',
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
};

/** Private local book with native-driver perspective turns and no per-frame React updates. */
export function TravelPassport({
  trip,
  isDark,
  edition = 'explorer',
  seasonalControl,
}: {
  trip: PassportTrip;
  isDark: boolean;
  edition?: PassportEdition;
  seasonalControl?: { optedOut: boolean; toggle: () => void };
}) {
  const [page, setPage] = useState(0);
  // Measure the actual parent, not the screen: the trip dashboard can be narrow on a tablet.
  const [stageWidth, setStageWidth] = useState(0);
  const wide = stageWidth >= 620;
  const palette = resolvePassportPreset(isDark, edition);
  const winter = edition === 'christmas';
  // Default to no animation until the OS preference has been read successfully.
  const reduceMotion = useRef(true);
  const translation = useRef(new Animated.Value(0)).current;
  const previousPage = useRef(page);
  const hinge = useMemo(
    () =>
      translation.interpolate({
        inputRange: [-10, 0, 10],
        outputRange: ['15deg', '0deg', '-15deg'],
        extrapolate: 'clamp',
      }),
    [translation],
  );
  const bookOpacity = useMemo(
    () =>
      translation.interpolate({
        inputRange: [-10, 0, 10],
        outputRange: [0.86, 1, 0.86],
        extrapolate: 'clamp',
      }),
    [translation],
  );
  const forwardLeaf = useMemo(
    () => ({
      angle: translation.interpolate({
        inputRange: [0, 10],
        outputRange: ['-150deg', '0deg'],
        extrapolate: 'clamp',
      }),
      opacity: translation.interpolate({
        inputRange: [-10, 0, 2, 10],
        outputRange: [0, 0, 0.55, 1],
        extrapolate: 'clamp',
      }),
    }),
    [translation],
  );
  const backwardLeaf = useMemo(
    () => ({
      angle: translation.interpolate({
        inputRange: [-10, 0],
        outputRange: ['0deg', '150deg'],
        extrapolate: 'clamp',
      }),
      opacity: translation.interpolate({
        inputRange: [-10, -2, 0, 10],
        outputRange: [1, 0.55, 0, 0],
        extrapolate: 'clamp',
      }),
    }),
    [translation],
  );
  useEffect(() => {
    let active = true;
    let changed = false;
    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      value => {
        changed = true;
        if (!active) return;
        reduceMotion.current = value !== false;
        if (reduceMotion.current) {
          translation.stopAnimation();
          translation.setValue(0);
        }
      },
    );
    AccessibilityInfo.isReduceMotionEnabled?.()
      ?.then(value => {
        if (active && !changed) reduceMotion.current = value !== false;
      })
      .catch(() => {});
    return () => {
      active = false;
      subscription?.remove();
    };
  }, [translation]);
  useEffect(() => {
    const delta = page - previousPage.current;
    previousPage.current = page;
    translation.stopAnimation();
    translation.setValue(0);
    if (reduceMotion.current || !delta) return;
    translation.setValue(delta > 0 ? 10 : -10);
    const animation = Animated.timing(translation, {
      toValue: 0,
      duration: 520,
      easing: Easing.bezier(0.16, 1, 0.3, 1),
      useNativeDriver: Platform.OS !== 'web',
      isInteraction: false,
    });
    animation.start();
    return () => {
      animation.stop();
      translation.setValue(0);
    };
  }, [page, translation]);
  const turn = (delta: number) =>
    setPage(previous => passportPageAfter(previous, delta));
  const pan = useMemo(() => {
    let multiTouch = false;
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_event, gesture) =>
        passportSwipeDirection(
          gesture.dx,
          gesture.dy,
          gesture.numberActiveTouches,
          stageWidth,
          true,
        ) !== 0,
      onPanResponderGrant: () => {
        multiTouch = false;
      },
      onPanResponderMove: (_event, gesture) => {
        if (gesture.numberActiveTouches > 1) multiTouch = true;
      },
      onPanResponderRelease: (_event, gesture) => {
        if (multiTouch) return;
        // The release gesture reports zero remaining touches after the finger lifts.
        const direction = passportSwipeDirection(
          gesture.dx,
          gesture.dy,
          1,
          stageWidth,
        );
        if (direction)
          setPage(previous => passportPageAfter(previous, direction));
      },
      onPanResponderTerminationRequest: () => true,
      onPanResponderTerminate: () => {
        multiTouch = true;
      },
    });
  }, [stageWidth]);
  const currentPage = pages[page];
  const journey = currentPage === 'Journey';
  const numbers = currentPage === 'By the numbers';
  const text = { color: palette.ink };
  const eyebrow = { color: palette.accent };
  const featureInk = { color: numbers ? palette.foil : palette.ink };
  const featureLabel = { color: numbers ? palette.foil : palette.accent };
  const paper = [
    styles.paper,
    wide ? styles.widePaper : styles.narrowPaper,
    { backgroundColor: palette.paper, borderColor: palette.line },
  ];
  const spread = [
    styles.spread,
    wide ? styles.wideSpread : styles.narrowSpread,
    { backgroundColor: palette.cover, borderColor: palette.foil },
  ];
  return (
    <View
      style={[styles.stage, { backgroundColor: palette.stage }]}
      testID="native-travel-passport"
      onLayout={event => setStageWidth(event.nativeEvent.layout.width)}
    >
      <View
        pointerEvents="none"
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.stageTexture}
      >
        <PassportGrid color={palette.stageInk} />
      </View>
      <View style={styles.stageHeader}>
        <Text style={[styles.stageLabel, { color: palette.stageInk }]}>
          WAKERU / TRAVEL PASSPORT
        </Text>
        <Text style={[styles.stageLabel, { color: palette.stageInk }]}>
          {trip.completed ? 'Private keepsake' : 'Private trip preview'}
        </Text>
      </View>
      {seasonalControl && (
        <Pressable
          accessibilityRole="button"
          onPress={seasonalControl.toggle}
          style={[
            styles.control,
            { alignSelf: 'flex-end', borderColor: palette.stageInk },
          ]}
        >
          <Text style={[styles.controlText, { color: palette.stageInk }]}>
            {seasonalControl.optedOut
              ? 'Allow seasonal editions on this device'
              : 'Use explorer edition on this device'}
          </Text>
        </Pressable>
      )}
      <Animated.View
        testID="passport-swipe-surface"
        {...pan.panHandlers}
        style={[
          styles.bookTray,
          {
            opacity: bookOpacity,
            transform: [
              { perspective: 1200 },
              { rotateY: hinge },
              { translateX: translation },
            ],
          },
        ]}
      >
        <View
          accessible={false}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.fieldTicket,
            { backgroundColor: '#F5E5C3', borderColor: palette.foil },
          ]}
        >
          <Text style={styles.fieldTicketLabel}>WAKERU / FIELD NOTES</Text>
          <View style={styles.ticketRules}>
            {Array.from({ length: 12 }, (_, i) => (
              <View
                key={i}
                style={[styles.ticketRule, { width: i % 3 === 0 ? 2 : 1 }]}
              />
            ))}
          </View>
        </View>
        {currentPage === 'Cover' || currentPage === 'Back cover' ? (
          <View
            style={[
              styles.cover,
              { backgroundColor: palette.cover, borderColor: palette.foil },
            ]}
          >
            <View
              accessible={false}
              pointerEvents="none"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={styles.coverTexture}
            >
              <PassportGrid color={palette.foil} decorative />
            </View>
            <View
              accessible={false}
              pointerEvents="none"
              style={[styles.binding, { borderColor: palette.foil }]}
            />
            <View style={[styles.coverFrame, { borderColor: palette.foil }]}>
              <Text style={[styles.wordmark, { color: palette.foil }]}>
                W A K E R U
              </Text>
              <View
                accessible={false}
                style={[styles.seal, { borderColor: palette.foil }]}
              >
                <AppIcon
                  name={winter ? 'snowflake' : 'compass'}
                  size={40}
                  color={palette.foil}
                />
              </View>
              <Text style={[styles.stageLabel, { color: palette.foil }]}>
                {currentPage === 'Back cover'
                  ? 'PRIVATE JOURNAL'
                  : winter
                    ? 'WINTER EDITION'
                    : 'EXPLORER EDITION'}
              </Text>
              <Text
                accessibilityRole="header"
                style={[styles.coverTitle, { color: palette.foil }]}
              >
                {currentPage === 'Back cover'
                  ? 'Every trip has a story'
                  : 'Travel Passport'}
              </Text>
              <Text style={styles.coverTrip}>{trip.title}</Text>
              {trip.dates && <Text style={styles.coverDate}>{trip.dates}</Text>}
              {currentPage === 'Back cover' && (
                <Text style={styles.coverDate}>
                  Keep the memories private, revisit whenever you like.
                </Text>
              )}
            </View>
          </View>
        ) : currentPage === 'Arrival' || currentPage === 'By the numbers' ? (
          <View style={spread} testID="passport-book-spread">
            <View
              style={[
                paper,
                wide && styles.leftPaper,
                numbers && {
                  backgroundColor: palette.cover,
                  borderColor: palette.foil,
                },
              ]}
            >
              <Text style={[styles.stageLabel, featureLabel]}>
                {currentPage === 'Arrival'
                  ? '01 / ARRIVAL'
                  : '03 / BY THE NUMBERS'}
              </Text>
              <Text
                accessibilityRole="header"
                style={[styles.pageTitle, featureInk]}
              >
                {currentPage === 'Arrival'
                  ? 'Your journey begins'
                  : 'Your trip in numbers'}
              </Text>
              {currentPage === 'Arrival' ? (
                <>
                  <View
                    accessible={false}
                    style={[styles.stamp, { borderColor: palette.accent }]}
                  >
                    <AppIcon
                      name={winter ? 'snowflake' : 'map-pin'}
                      size={28}
                      color={palette.accent}
                    />
                    <Text style={[styles.stageLabel, eyebrow]}>
                      ROUTE RECORD
                    </Text>
                  </View>
                  <Text style={[styles.body, text]}>{trip.title}</Text>
                  <Text style={[styles.stageLabel, eyebrow]}>
                    PLANNED DATES
                  </Text>
                  <Text style={[styles.body, text]}>
                    {trip.dates ?? 'Dates not available'}
                  </Text>
                  <Text style={[styles.body, text]}>
                    {trip.completed
                      ? 'Trip marked completed'
                      : 'Trip plan preview'}
                  </Text>
                </>
              ) : (
                <>
                  <PassportMetric
                    value={trip.plannedDays}
                    label="Planned calendar days"
                    palette={palette}
                    featured
                  />
                  <Text style={[styles.body, featureInk]}>
                    From the recorded start and end dates, inclusive. Not
                    measured travel time.
                  </Text>
                </>
              )}
            </View>
            <View style={[paper, wide && styles.rightPaper]}>
              {currentPage === 'Arrival' ? (
                <>
                  <Text
                    accessibilityRole="header"
                    style={[styles.pageTitle, text]}
                  >
                    The planned route
                  </Text>
                  {trip.stops.length > 0 ? (
                    <>
                      <Text style={[styles.stageLabel, eyebrow]}>
                        FIRST RECORDED STOP
                      </Text>
                      <Text style={[styles.pageTitle, text]}>
                        {trip.stops[0]}
                      </Text>
                      {trip.stops.length > 1 && (
                        <>
                          <View
                            accessible={false}
                            style={[
                              styles.routeDivider,
                              { borderColor: palette.line },
                            ]}
                          />
                          <Text style={[styles.stageLabel, eyebrow]}>
                            LAST RECORDED STOP
                          </Text>
                          <Text style={[styles.pageTitle, text]}>
                            {trip.stops[trip.stops.length - 1]}
                          </Text>
                        </>
                      )}
                    </>
                  ) : (
                    <Text style={[styles.body, text]}>
                      No route stops available.
                    </Text>
                  )}
                  <Text style={[styles.body, text]}>
                    Recorded order, not proof of arrival or departure.
                  </Text>
                </>
              ) : (
                <>
                  <PassportMetric
                    value={trip.recordedStopCount}
                    label="Named itinerary stops"
                    palette={palette}
                  />
                  <PassportMetric
                    value={trip.activeMemberCount}
                    label="Active trip membership records"
                    palette={palette}
                  />
                  <Text style={[styles.body, text]}>
                    These counts describe saved records, not people who
                    travelled or places visited.
                  </Text>
                </>
              )}
            </View>
          </View>
        ) : (
          <View style={spread} testID="passport-book-spread">
            <View style={[paper, wide && styles.leftPaper]}>
              <Text style={[styles.stageLabel, eyebrow]}>
                {journey ? '02 / THE JOURNEY' : '04 / THE KEEPSAKE'}
              </Text>
              <Text accessibilityRole="header" style={[styles.pageTitle, text]}>
                {journey ? 'The route in your journal' : trip.title}
              </Text>
              <View
                accessible={false}
                style={[styles.stamp, { borderColor: palette.accent }]}
              >
                <AppIcon
                  name={winter ? 'snowflake' : 'compass'}
                  size={28}
                  color={palette.accent}
                />
                <Text style={[styles.stageLabel, eyebrow]}>
                  {winter ? 'WINTER' : 'EXPLORER'}
                </Text>
              </View>
              <Text style={[styles.body, text]}>
                {journey
                  ? 'Recorded trip stops in itinerary order. This is your plan, not proof of places visited.'
                  : 'A private keepsake made from your recorded trip.'}
              </Text>
              {journey && trip.dates && (
                <Text style={[styles.body, text]}>{trip.dates}</Text>
              )}
            </View>
            <View style={[paper, wide && styles.rightPaper]}>
              {journey ? (
                <>
                  <Text
                    accessibilityRole="header"
                    style={[styles.pageTitle, text]}
                  >
                    Recorded stops
                  </Text>
                  {trip.stops.length ? (
                    trip.stops.map((name, index) => (
                      <View
                        key={`${index}-${name}`}
                        style={[styles.routeRow, { borderColor: palette.line }]}
                      >
                        <Text
                          accessible={false}
                          style={[styles.stageLabel, eyebrow]}
                        >
                          {String(index + 1).padStart(2, '0')}
                        </Text>
                        <Text style={[styles.body, styles.routeName, text]}>
                          {name}
                        </Text>
                      </View>
                    ))
                  ) : (
                    <Text style={[styles.body, text]}>
                      No stops have been recorded yet.
                    </Text>
                  )}
                </>
              ) : (
                <>
                  <View
                    accessible={false}
                    style={[styles.postcard, { borderColor: palette.accent }]}
                  >
                    <AppIcon
                      name={winter ? 'snowflake' : 'compass'}
                      size={52}
                      color={palette.accent}
                    />
                    <Text style={[styles.wordmark, eyebrow]}>
                      {winter ? 'WINTER POSTCARD' : 'WAKERU'}
                    </Text>
                  </View>
                  <Text
                    accessibilityRole="header"
                    style={[styles.pageTitle, text]}
                  >
                    Until the next journey
                  </Text>
                  <Text style={[styles.body, text]}>
                    From the routes we plan to the stories we keep.
                  </Text>
                  <Text style={[styles.stageLabel, eyebrow]}>
                    Private preview · not a share or export
                  </Text>
                </>
              )}
            </View>
          </View>
        )}
        {/* Decorative paper planes only: never duplicate or expose the previous private page. */}
        <Animated.View
          testID="passport-forward-leaf"
          pointerEvents="none"
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.turnLeaf,
            {
              right: 0,
              width: wide ? '50%' : '100%',
              backgroundColor: palette.paper,
              borderColor: palette.line,
              opacity: forwardLeaf.opacity,
              transformOrigin: 'left center',
              transform: [
                { perspective: 1200 },
                { rotateY: forwardLeaf.angle },
              ],
            },
          ]}
        />
        <Animated.View
          testID="passport-backward-leaf"
          pointerEvents="none"
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.turnLeaf,
            {
              left: 0,
              width: wide ? '50%' : '100%',
              backgroundColor: palette.paper,
              borderColor: palette.line,
              opacity: backwardLeaf.opacity,
              transformOrigin: 'right center',
              transform: [
                { perspective: 1200 },
                { rotateY: backwardLeaf.angle },
              ],
            },
          ]}
        />
      </Animated.View>
      <View style={styles.controls}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: page === 0 }}
          disabled={page === 0}
          onPress={() => turn(-1)}
          style={[
            styles.control,
            { borderColor: palette.stageInk, opacity: page === 0 ? 0.5 : 1 },
          ]}
        >
          <Text style={[styles.controlText, { color: palette.stageInk }]}>
            Previous
          </Text>
        </Pressable>
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.stageLabel, { color: palette.stageInk }]}
        >
          {pages[page]} · {page + 1} / {pages.length}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => (page === lastPage ? setPage(0) : turn(1))}
          style={[
            styles.control,
            { backgroundColor: palette.cover, borderColor: palette.foil },
          ]}
        >
          <Text style={[styles.controlText, { color: palette.foil }]}>
            {page === 0
              ? 'Open passport'
              : page === lastPage
                ? 'Close'
                : 'Next'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function PassportGrid({
  color,
  decorative = false,
}: {
  color: string;
  decorative?: boolean;
}) {
  // A static etched grid, not an image fetch or animated GPU workload.
  const rules = Array.from(
    { length: decorative ? 23 : 15 },
    (_, i) => (String(i * (decorative ? 4.5 : 7)) + '%') as `${number}%`,
  );
  return (
    <View style={[fill, decorative && styles.coverGrain]}>
      {rules.map((pos, i) => (
        <React.Fragment key={i}>
          <View
            style={[styles.gridHorizontal, { top: pos, borderColor: color }]}
          />
          <View
            style={[styles.gridVertical, { left: pos, borderColor: color }]}
          />
        </React.Fragment>
      ))}
    </View>
  );
}

function PassportMetric({
  value,
  label,
  palette,
  featured = false,
}: {
  value?: number;
  label: string;
  palette: ReturnType<typeof resolvePassportPreset>;
  featured?: boolean;
}) {
  return (
    <View
      style={[
        styles.metric,
        { borderColor: featured ? palette.foil : palette.line },
      ]}
    >
      <Text
        style={[
          styles.stageLabel,
          { color: featured ? palette.foil : palette.accent },
        ]}
      >
        {label}
      </Text>
      {typeof value === 'number' ? (
        <Text
          style={[
            styles.metricValue,
            featured && styles.featuredMetric,
            { color: featured ? palette.foil : palette.ink },
          ]}
        >
          {String(value)}
        </Text>
      ) : (
        <Text
          style={[
            styles.body,
            { color: featured ? palette.foil : palette.ink },
          ]}
        >
          Not available
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  routeDivider: { borderLeftWidth: 1, height: 18, marginLeft: 12 },
  metric: { borderBottomWidth: 1, paddingVertical: 12, gap: 5 },
  featuredMetric: { fontSize: 90, lineHeight: 96, letterSpacing: -2 },
  metricValue: {
    fontSize: 48,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  stage: { borderRadius: 22, padding: 16, gap: 16 },
  stageTexture: {
    ...fill,
    overflow: 'hidden',
    borderRadius: 22,
    opacity: 0.035,
  },
  gridHorizontal: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  gridVertical: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  bookTray: {
    width: '100%',
    alignItems: 'center',
    paddingTop: 22,
    paddingBottom: 8,
  },
  turnLeaf: {
    position: 'absolute',
    top: 22,
    bottom: 8,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    backfaceVisibility: 'hidden',
  },
  fieldTicket: {
    position: 'absolute',
    top: 2,
    left: '24%',
    width: 144,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderWidth: 1,
    borderRadius: 3,
    transform: [{ rotate: '-4deg' }],
  },
  fieldTicketLabel: {
    fontSize: 8,
    fontWeight: '800',
    color: '#664C2D',
    letterSpacing: 0.8,
  },
  ticketRules: { flexDirection: 'row', gap: 2, marginTop: 3, height: 7 },
  ticketRule: { backgroundColor: '#664C2D' },
  coverTexture: {
    ...fill,
    opacity: 0.09,
    overflow: 'hidden',
    borderRadius: 20,
  },
  coverGrain: { transform: [{ rotate: '-17deg' }, { scale: 1.5 }] },
  binding: {
    position: 'absolute',
    top: 1,
    bottom: 1,
    width: 11,
    left: 7,
    borderRightWidth: StyleSheet.hairlineWidth,
    opacity: 0.65,
    backgroundColor: '#00000022',
  },
  stageHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  stageLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5 },
  cover: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 460,
    borderWidth: 1,
    borderRadius: 20,
    padding: 15,
    paddingLeft: 23,
    borderBottomWidth: 5,
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 9 },
    elevation: 6,
  },
  coverFrame: {
    borderWidth: 1,
    borderStyle: 'solid',
    borderRadius: 11,
    padding: 22,
    minHeight: 350,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  wordmark: { fontSize: 13, fontWeight: '800', letterSpacing: 2 },
  seal: {
    borderWidth: 2,
    borderRadius: 44,
    width: 84,
    height: 84,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverTitle: {
    fontSize: 36,
    fontWeight: '700',
    textAlign: 'center',
    fontFamily: Platform.select({
      android: 'serif',
      ios: 'Georgia',
      default: 'Georgia',
    }),
  },
  coverTrip: {
    fontSize: 20,
    fontWeight: '700',
    color: '#FFF7E5',
    textAlign: 'center',
  },
  coverDate: { fontSize: 14, color: '#FFF7E5', textAlign: 'center' },
  spread: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 900,
    padding: 3,
    borderWidth: 1,
    borderBottomWidth: 6,
    borderRadius: 14,
    shadowColor: '#000',
    shadowOpacity: 0.24,
    shadowRadius: 13,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  },
  wideSpread: { flexDirection: 'row', gap: 3, alignItems: 'stretch' },
  narrowSpread: { flexDirection: 'column', gap: 3 },
  widePaper: { flex: 1, flexBasis: 0, minHeight: 325 },
  narrowPaper: { width: '100%' },
  leftPaper: { borderTopRightRadius: 3, borderBottomRightRadius: 3 },
  rightPaper: { borderTopLeftRadius: 3, borderBottomLeftRadius: 3 },
  paper: {
    minWidth: 0,
    borderWidth: 1,
    borderRadius: 10,
    padding: 20,
    gap: 12,
  },
  pageTitle: {
    fontSize: 27,
    fontWeight: '700',
    fontFamily: Platform.select({
      android: 'serif',
      ios: 'Georgia',
      default: 'Georgia',
    }),
  },
  body: { fontSize: 15, lineHeight: 22 },
  stamp: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderStyle: 'dotted',
    padding: 8,
    borderRadius: 4,
    alignItems: 'center',
    gap: 4,
  },
  routeRow: {
    borderLeftWidth: 1,
    paddingLeft: 10,
    paddingVertical: 5,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  routeName: { flex: 1 },
  postcard: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 6,
    minHeight: 124,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  controls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  control: {
    borderWidth: 1,
    borderRadius: 12,
    minHeight: 46,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  controlText: { fontSize: 14, fontWeight: '700' },
});
