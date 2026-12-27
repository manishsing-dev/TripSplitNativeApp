import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import AppIcon from '../../common/AppIcon';
import {
  passportPageAfter,
  resolvePassportPreset,
  type PassportTrip,
  type PassportEdition,
} from './passportModel';

const pages = ['Cover', 'Journey', 'Postcard'];

/** Static, accessible first slice: no network requests, animation, export or share. */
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
  const palette = resolvePassportPreset(isDark, edition);
  const winter = edition === 'christmas';
  const turn = (delta: number) =>
    setPage(previous => passportPageAfter(previous, delta));
  const text = { color: palette.ink };
  const eyebrow = { color: palette.accent };
  return (
    <View
      style={[styles.stage, { backgroundColor: palette.stage }]}
      testID="native-travel-passport"
    >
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
      {page === 0 ? (
        <View
          style={[
            styles.cover,
            { backgroundColor: palette.cover, borderColor: palette.foil },
          ]}
        >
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
              {winter ? 'WINTER EDITION' : 'EXPLORER EDITION'}
            </Text>
            <Text
              accessibilityRole="header"
              style={[styles.coverTitle, { color: palette.foil }]}
            >
              Travel Passport
            </Text>
            <Text style={styles.coverTrip}>{trip.title}</Text>
            {trip.dates && <Text style={styles.coverDate}>{trip.dates}</Text>}
          </View>
        </View>
      ) : (
        <View style={styles.spread}>
          <View
            style={[
              styles.paper,
              { backgroundColor: palette.paper, borderColor: palette.line },
            ]}
          >
            <Text style={[styles.stageLabel, eyebrow]}>
              {page === 1 ? '01 / THE JOURNEY' : '02 / THE KEEPSAKE'}
            </Text>
            <Text accessibilityRole="header" style={[styles.pageTitle, text]}>
              {page === 1 ? 'The route in your journal' : trip.title}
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
              {page === 1
                ? 'Recorded trip stops in itinerary order. This is your plan, not proof of places visited.'
                : 'A private keepsake made from your recorded trip.'}
            </Text>
            {page === 1 && trip.dates && (
              <Text style={[styles.body, text]}>{trip.dates}</Text>
            )}
          </View>
          <View
            style={[
              styles.paper,
              { backgroundColor: palette.paper, borderColor: palette.line },
            ]}
          >
            {page === 1 ? (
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
          onPress={() => (page === 2 ? setPage(0) : turn(1))}
          style={[
            styles.control,
            { backgroundColor: palette.cover, borderColor: palette.cover },
          ]}
        >
          <Text style={[styles.controlText, { color: palette.foil }]}>
            {page === 0 ? 'Open passport' : page === 2 ? 'Close' : 'Next'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { borderRadius: 22, padding: 16, gap: 16 },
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
    padding: 12,
  },
  coverFrame: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 14,
    padding: 22,
    minHeight: 320,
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
  coverTitle: { fontSize: 28, fontWeight: '800', textAlign: 'center' },
  coverTrip: {
    fontSize: 20,
    fontWeight: '700',
    color: '#FFF7E5',
    textAlign: 'center',
  },
  coverDate: { fontSize: 14, color: '#FFF7E5', textAlign: 'center' },
  spread: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  paper: {
    flexGrow: 1,
    flexBasis: 245,
    minWidth: 0,
    borderWidth: 1,
    borderRadius: 14,
    padding: 18,
    gap: 12,
  },
  pageTitle: { fontSize: 22, fontWeight: '800' },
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
