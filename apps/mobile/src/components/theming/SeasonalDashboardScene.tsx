import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Path, Ellipse } from 'react-native-svg';
import { useQuery } from '@tanstack/react-query';
import { useTheme } from '../../providers/ThemeProvider';
import { useThemeStore } from '../../stores/theme.store';
import { useShellMode } from '@tripsplit/design-system';
import {
  getSessionEpoch,
  getSyncAccountId,
  onSyncAccountChange,
} from '../../db/sessionEpoch';
import { loadPassportSeason } from '../../hooks/useSeasonalPassport';
import {
  readSeasonalScene,
  type SeasonalScene,
} from './seasonalExperienceModel';

const dots = [
  [12, 6],
  [36, 22],
  [58, 4],
  [79, 37],
  [106, 16],
  [128, 44],
  [150, 9],
  [176, 30],
  [199, 18],
  [222, 43],
] as const;

/** Static low-resource native rendering of the same original travel motifs.
 *  The dashboard greeting is the only mount; no animation loops or asset fetches. */
export function SeasonalSceneIllustration({ scene }: { scene: SeasonalScene }) {
  const { colors } = useTheme();
  const primary = colors.primary;
  const secondary = colors.accent;
  const gold = colors.warning;
  const snow = colors.textInverse;
  return (
    <View
      testID={`seasonal-scene-${scene}`}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        position: 'absolute',
        bottom: 0,
        right: 0,
        width: 104,
        height: 52,
        opacity: 0.55,
      }}
    >
      <Svg width="100%" height="100%" viewBox="0 0 240 120">
        <Path
          d="M2 104 Q68 88 126 103 T238 101 V120 H2Z"
          fill={primary}
          opacity={0.13}
        />
        {scene === 'snowfall' || scene === 'ice-skating' ? (
          <>
            <Path
              d="M6 99 L33 67 L60 99 M29 93 L67 50 L104 93 M165 95 L199 59 L233 95"
              fill={snow}
              opacity={0.5}
              stroke={primary}
              strokeWidth={1.5}
            />
            <Ellipse
              cx={132}
              cy={107}
              rx={72}
              ry={9}
              fill={snow}
              opacity={0.5}
            />
            {dots.map(([x, y], index) => (
              <Circle
                key={x}
                cx={x}
                cy={y}
                r={index % 3 === 0 ? 2.1 : 1.4}
                fill={snow}
              />
            ))}
            {scene === 'ice-skating' && (
              <G strokeLinecap="round" strokeLinejoin="round">
                <Circle cx={132} cy={58} r={5.5} fill={gold} />
                <Path
                  d="M126 54 Q132 47 137 54 L138 58 L126 58Z M132 65 L124 82 L140 83 L134 66Z"
                  fill={secondary}
                />
                <Path
                  d="M129 68 L116 75 L109 68 M135 69 L148 63 M128 83 L119 96 L109 98 M137 83 L146 95 L155 95"
                  stroke={primary}
                  strokeWidth={4}
                />
                <Path
                  d="M106 101 L119 101 M144 98 L158 98"
                  stroke={secondary}
                  strokeWidth={1.6}
                />
              </G>
            )}
          </>
        ) : scene === 'camping' ? (
          <>
            <Circle cx={155} cy={22} r={10} fill={gold} />
            <Path
              d="M18 97 L42 62 L65 97 M171 101 L197 58 L222 101"
              fill={primary}
              opacity={0.6}
            />
            <Path
              d="M43 102 L109 42 L174 102Z"
              fill={gold}
              stroke={primary}
              strokeWidth={2}
            />
            <Path d="M86 102 L109 62 L132 102Z" fill={primary} />
            <Path
              d="M183 103 Q175 93 185 82 Q191 89 190 93 Q196 91 197 103Z"
              fill={secondary}
            />
          </>
        ) : scene === 'fishing' ? (
          <>
            <Path
              d="M4 101 Q58 95 116 100 T236 100"
              fill="none"
              stroke={primary}
              strokeWidth={2}
            />
            <Path
              d="M81 89 H175 L157 106 H103Z"
              fill={secondary}
              stroke={primary}
              strokeWidth={2}
            />
            <Circle cx={121} cy={60} r={6} fill={gold} />
            <Path d="M116 68 L113 85 L132 85 L127 68Z" fill={primary} />
            <Path
              d="M124 72 L142 66 L190 42 Q207 42 208 64"
              fill="none"
              stroke={primary}
              strokeWidth={2}
            />
            <Path d="M208 64 V91" stroke={gold} strokeWidth={1.3} />
          </>
        ) : (
          <>
            <Circle cx={193} cy={27} r={10} fill={gold} />
            <Path
              d="M40 102 V42 M200 103 V53"
              stroke={primary}
              strokeWidth={8}
            />
            <Path
              d="M17 66 L40 25 L64 66 M177 75 L200 34 L223 75"
              fill={primary}
            />
            <Path
              d="M40 57 Q121 116 200 65"
              stroke={primary}
              strokeWidth={2}
              fill="none"
            />
            <Path d="M60 71 Q121 112 179 79 Q128 116 60 71Z" fill={secondary} />
            <Circle cx={96} cy={81} r={6.5} fill={gold} />
            <Path
              d="M104 84 L124 91 L153 87"
              stroke={snow}
              strokeWidth={8}
              strokeLinecap="round"
              fill="none"
            />
          </>
        )}
      </Svg>
    </View>
  );
}

export function SeasonalDashboardScene() {
  const { useAuthStore } =
    require('../../stores/auth.store') as typeof import('../../stores/auth.store');
  const user = useAuthStore(s => s.user);
  const authenticated = useAuthStore(s => s.isAuthenticated);
  const epoch = useSyncExternalStore(
    onSyncAccountChange,
    getSessionEpoch,
    getSessionEpoch,
  );
  const owner = getSyncAccountId();
  const shellMode = useShellMode();
  const type = useThemeStore(s => s.backgroundType);
  const customColor = useThemeStore(s => s.backgroundColor);
  const image = useThemeStore(s => s.backgroundImage);
  const video = useThemeStore(s => s.backgroundVideo);
  const ownWallpaper =
    (type === 'color' && !!customColor) ||
    (type === 'image' && !!image) ||
    (type === 'video' && !!video);
  const active = Boolean(
    authenticated &&
    owner &&
    (user?._id || (user as { id?: string } | null)?.id) === owner &&
    shellMode !== 'business' &&
    !ownWallpaper,
  );
  const [clock, setClock] = useState(Date.now);
  const query = useQuery({
    queryKey: ['passport-season', owner, epoch],
    enabled: active,
    queryFn: () => loadPassportSeason(epoch),
    staleTime: 15000,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: true,
    refetchOnMount: true,
  });
  const resolved =
    active && query.isSuccess && !query.isError && !query.isPaused
      ? readSeasonalScene(query.data, Math.max(clock, Date.now()))
      : null;
  const expiry = resolved?.endsAt;
  useEffect(() => {
    if (typeof expiry !== 'number') return;
    const timer = setTimeout(
      () => setClock(Date.now()),
      Math.min(Math.max(1, expiry - Date.now()), 2147483647),
    );
    return () => clearTimeout(timer);
  }, [expiry, clock]);
  return resolved ? <SeasonalSceneIllustration scene={resolved.scene} /> : null;
}
