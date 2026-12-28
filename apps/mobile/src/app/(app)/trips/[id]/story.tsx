import React, { useState, useEffect, useMemo } from 'react';
import {
  AccessibilityInfo,
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
} from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  usePrivateTripPassport,
  useTripStory,
} from '../../../../hooks/useTrips';
import { SeasonalTravelPassport } from '../../../../components/trips/detail/SeasonalTravelPassport';
import { useTheme } from '../../../../providers/ThemeProvider';
import { GlobalBackground } from '../../../../components/ui/GlobalBackground';
import { classicStorySlides } from '../../../../components/trips/detail/passportModel';
const STORY_DURATION = 5000; // 5 seconds per story

export default function TripStoryScreen() {
  const { id } = useLocalSearchParams();
  const tripId = typeof id === 'string' && id ? id : '';
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { passport, isChecking, isUnavailable, identityKey, refetch } =
    usePrivateTripPassport(tripId);
  const [classicKey, setClassicKey] = useState<string | null>(null);
  const back = () => router.back();
  // Private content requires a fresh, current-account authorization check.
  if (!passport || isChecking || isUnavailable) {
    return (
      <GlobalBackground intensity="subtle">
        <View
          style={{
            flex: 1,
            padding: 24,
            paddingTop: insets.top + 24,
            justifyContent: 'center',
            gap: 14,
          }}
        >
          <Text
            accessibilityRole="alert"
            style={{ color: theme.colors.textPrimary }}
          >
            {isChecking
              ? 'Checking private trip story…'
              : 'This private trip story is unavailable.'}
          </Text>
          {!isChecking && tripId ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void refetch()}
            >
              <Text style={{ color: theme.colors.primary }}>Retry</Text>
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" onPress={back}>
            <Text style={{ color: theme.colors.primary }}>Go back</Text>
          </Pressable>
        </View>
      </GlobalBackground>
    );
  }
  if (classicKey === identityKey) {
    return (
      <ClassicStoryScreen
        key={identityKey}
        tripId={tripId}
        onBack={() => setClassicKey(null)}
      />
    );
  }
  return (
    <GlobalBackground intensity="subtle">
      <ScrollView
        contentContainerStyle={{
          padding: 16,
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 24,
          gap: 14,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <Pressable accessibilityRole="button" onPress={back}>
            <Text style={{ color: theme.colors.primary, fontWeight: '700' }}>
              Back to trip
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setClassicKey(identityKey)}
          >
            <Text style={{ color: theme.colors.primary, fontWeight: '700' }}>
              View classic slides
            </Text>
          </Pressable>
        </View>
        <SeasonalTravelPassport
          key={identityKey}
          trip={passport}
          isDark={theme.isDark}
        />
      </ScrollView>
    </GlobalBackground>
  );
}

function ClassicStoryScreen({
  tripId,
  onBack,
}: {
  tripId: string;
  onBack: () => void;
}) {
  const { data, isLoading, isFetching, error } = useTripStory(tripId);
  const insets = useSafeAreaInsets();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [paused, setPaused] = useState(true);
  const [reduced, setReduced] = useState(true);
  const slides = useMemo(() => classicStorySlides(data), [data]);
  const count = slides.length;
  useEffect(() => {
    let active = true;
    let changed = false;
    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      value => {
        changed = true;
        if (active) {
          setReduced(value !== false);
          if (value !== false) setPaused(true);
        }
      },
    );
    AccessibilityInfo.isReduceMotionEnabled()
      ?.then(value => {
        if (active && !changed) setReduced(value !== false);
      })
      .catch(() => {});
    return () => {
      active = false;
      subscription?.remove();
    };
  }, []);
  useEffect(() => {
    if (paused || reduced || isLoading || isFetching || error || count <= 1)
      return;
    const timer = setInterval(
      () => setCurrentIndex(index => (index + 1) % count),
      STORY_DURATION,
    );
    return () => clearInterval(timer);
  }, [paused, reduced, isLoading, isFetching, error, count]);
  const activeIndex = currentIndex % Math.max(1, count);
  const slide =
    !isLoading && !isFetching && !error ? slides[activeIndex] : undefined;
  return (
    <GlobalBackground intensity="strong">
      <ScrollView
        contentContainerStyle={{
          padding: 20,
          paddingTop: insets.top + 20,
          paddingBottom: insets.bottom + 24,
          flexGrow: 1,
          gap: 22,
          backgroundColor: '#132D29',
        }}
      >
        <Pressable
          accessibilityRole="button"
          onPress={onBack}
          style={styles.button}
        >
          <Text style={styles.buttonText}>Open Travel Passport</Text>
        </Pressable>
        {!slide ? (
          <Text accessibilityRole="alert" style={styles.content}>
            {isLoading || isFetching
              ? 'Loading Story...'
              : 'No stories available.'}
          </Text>
        ) : (
          <>
            <Text accessibilityLiveRegion="polite" style={styles.progress}>
              SLIDE {activeIndex + 1} / {count}
            </Text>
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.title}>
                {slide.title}
              </Text>
              <Text style={styles.content}>{slide.content}</Text>
            </View>
            {count > 1 && !reduced ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setPaused(value => !value)}
                style={styles.button}
              >
                <Text style={styles.buttonText}>
                  {paused ? 'Resume Auto' : 'Pause'}
                </Text>
              </Pressable>
            ) : null}
            <View style={styles.controls}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: activeIndex === 0 }}
                disabled={activeIndex === 0}
                onPress={() => setCurrentIndex(index => Math.max(0, index - 1))}
                style={[
                  styles.button,
                  { opacity: activeIndex === 0 ? 0.5 : 1 },
                ]}
              >
                <Text style={styles.buttonText}>Previous</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  activeIndex === count - 1
                    ? onBack()
                    : setCurrentIndex(index => index + 1)
                }
                style={styles.button}
              >
                <Text style={styles.buttonText}>
                  {activeIndex === count - 1 ? 'Close' : 'Next Slide'}
                </Text>
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>
    </GlobalBackground>
  );
}
const styles = StyleSheet.create({
  card: {
    padding: 24,
    borderRadius: 14,
    backgroundColor: '#244638',
    gap: 18,
    borderWidth: 1,
    borderColor: '#C8B788',
  },
  title: { fontSize: 30, fontWeight: '700', color: '#FFF1D7' },
  content: { fontSize: 17, lineHeight: 25, color: '#F0EACF' },
  progress: {
    fontSize: 12,
    color: '#E3C98E',
    fontWeight: '700',
    letterSpacing: 1,
  },
  controls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
  },
  button: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E3C98E',
    alignSelf: 'flex-start',
  },
  buttonText: { fontWeight: '700', fontSize: 14, color: '#FFF1D7' },
});
