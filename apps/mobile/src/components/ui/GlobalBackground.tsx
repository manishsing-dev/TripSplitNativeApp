import React, { useMemo } from 'react';
import { StyleSheet, View, ImageBackground } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useTheme } from '../../providers/ThemeProvider';
import { useThemeStore } from '../../stores/theme.store';
import { useShellMode } from '@tripsplit/design-system';
import { resolveWallpaperSource } from '../../theme/wallpapers';
export { imageMap } from '../../theme/wallpapers';

function GeometricOrbitOverlay({ isDark }: { isDark: boolean }) {
  const strokePrimary = isDark
    ? 'rgba(45, 212, 191, 0.14)'
    : 'rgba(13, 148, 136, 0.12)';
  const strokeSecondary = isDark
    ? 'rgba(56, 189, 248, 0.10)'
    : 'rgba(6, 182, 212, 0.10)';
  const dotFill = isDark
    ? 'rgba(94, 234, 212, 0.22)'
    : 'rgba(20, 184, 166, 0.20)';

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 400 800"
        preserveAspectRatio="xMidYMid slice"
      >
        <Circle
          cx="340"
          cy="110"
          r="150"
          fill={
            isDark ? 'rgba(20, 184, 166, 0.05)' : 'rgba(153, 246, 228, 0.22)'
          }
          stroke={strokePrimary}
          strokeWidth="1"
        />
        <Circle
          cx="340"
          cy="110"
          r="210"
          fill="none"
          stroke={strokeSecondary}
          strokeWidth="1"
          strokeDasharray="4 6"
        />
        <Circle
          cx="55"
          cy="680"
          r="135"
          fill={
            isDark ? 'rgba(56, 189, 248, 0.04)' : 'rgba(165, 243, 252, 0.18)'
          }
          stroke={strokeSecondary}
          strokeWidth="1"
        />
        <Circle
          cx="55"
          cy="680"
          r="185"
          fill="none"
          stroke={strokePrimary}
          strokeWidth="1"
          strokeDasharray="3 7"
        />
        <Path
          d="M -20 340 Q 180 260 420 390"
          fill="none"
          stroke={strokeSecondary}
          strokeWidth="1"
        />
        <Circle cx="205" cy="195" r="4" fill={dotFill} />
        <Circle cx="132" cy="542" r="3.5" fill={dotFill} />
        <Circle cx="305" cy="495" r="3" fill={dotFill} />
      </Svg>
    </View>
  );
}



export const videoMap: Record<string, string> = {
  video_1:
    'https://videos.pexels.com/video-files/853879/853879-hd_1920_1080_25fps.mp4',
  video_2:
    'https://videos.pexels.com/video-files/3209828/3209828-hd_1920_1080_25fps.mp4',
  video_3:
    'https://videos.pexels.com/video-files/3831349/3831349-hd_1920_1080_25fps.mp4',
  video_4:
    'https://videos.pexels.com/video-files/853879/853879-hd_1920_1080_25fps.mp4',
  video_5:
    'https://videos.pexels.com/video-files/3209828/3209828-hd_1920_1080_25fps.mp4',
};

interface GlobalBackgroundProps {
  children?: React.ReactNode;
  intensity?: 'subtle' | 'medium' | 'strong';
  disableWallpaper?: boolean;
}

/**
 * Appearance-driven background:
 * - Business Mode (shellMode === 'business') or disableWallpaper: strictly Pure AMOLED #000000 / Pure White #FFFFFF
 * - Traveler Mode: 'color' solid bg, or user-selected 'image'/'video' wallpaper with contrast scrim
 */
export function GlobalBackground({
  children,
  disableWallpaper = false,
}: GlobalBackgroundProps) {
  const theme = useTheme();
  const shellMode = useShellMode();
  const isPureBusinessSurface = disableWallpaper || shellMode === 'business';
  const backgroundType = useThemeStore(s => s.backgroundType);
  const customBackgroundColor = useThemeStore(s => s.backgroundColor);
  const backgroundImage = useThemeStore(s => s.backgroundImage);
  const backgroundVideo = useThemeStore(s => s.backgroundVideo);
  const backgroundBlur = useThemeStore(s => s.backgroundBlur);
  const backgroundImagePosition = useThemeStore(s => s.backgroundImagePosition);
  const patternEnabled = useThemeStore(
    s => s.backgroundPattern?.enabled ?? false,
  );

  const resolvedImageSource = useMemo(() => {
    if (
      isPureBusinessSurface ||
      backgroundType !== 'image' ||
      !backgroundImage
    ) {
      return null;
    }
    return resolveWallpaperSource(backgroundImage);
  }, [isPureBusinessSurface, backgroundType, backgroundImage]);

  const resolvedVideoUri = useMemo(() => {
    if (
      isPureBusinessSurface ||
      backgroundType !== 'video' ||
      !backgroundVideo
    ) {
      return null;
    }
    return videoMap[backgroundVideo] || backgroundVideo;
  }, [isPureBusinessSurface, backgroundType, backgroundVideo]);

  const videoPlayer = useVideoPlayer(resolvedVideoUri, player => {
    player.loop = true;
    player.muted = true;
    player.play();
  });

  if (isPureBusinessSurface) {
    return (
      <View style={[styles.root, { backgroundColor: theme.colors.background }]}>
        {children}
      </View>
    );
  }

  const solidBg =
    backgroundType === 'color' && customBackgroundColor
      ? customBackgroundColor
      : theme.colors.background;

  const scrimColor = theme.isDark
    ? 'rgba(0, 0, 0, 0.52)'
    : 'rgba(255, 255, 255, 0.55)';

  if (backgroundType === 'image' && resolvedImageSource) {
    const blurRadius = Math.max(
      0,
      Math.round(((backgroundBlur ?? 30) / 100) * 24),
    );
    const scale = backgroundImagePosition?.scale ?? 1;
    const translateX = backgroundImagePosition?.x ?? 0;
    const translateY = backgroundImagePosition?.y ?? 0;

    return (
      <View style={[styles.root, { backgroundColor: theme.colors.background }]}>
        <ImageBackground
          source={resolvedImageSource}
          resizeMode="cover"
          blurRadius={blurRadius}
          style={[
            StyleSheet.absoluteFill,
            { transform: [{ scale }, { translateX }, { translateY }] },
          ]}
        />
        <View
          style={[StyleSheet.absoluteFill, { backgroundColor: scrimColor }]}
        />
        {children}
      </View>
    );
  }

  if (backgroundType === 'video' && resolvedVideoUri) {
    return (
      <View style={[styles.root, { backgroundColor: theme.colors.background }]}>
        <VideoView
          player={videoPlayer}
          contentFit="cover"
          nativeControls={false}
          style={StyleSheet.absoluteFill}
        />
        <View
          style={[StyleSheet.absoluteFill, { backgroundColor: scrimColor }]}
        />
        {children}
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: solidBg }]}>
      {patternEnabled ? <GeometricOrbitOverlay isDark={theme.isDark} /> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});

export default GlobalBackground;
