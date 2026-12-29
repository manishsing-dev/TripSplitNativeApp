import React from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  elevation,
  type AppShellMode,
  type CardSurfaceMode,
  type Theme,
} from '@tripsplit/design-system';

export interface ResolveCardSurfaceInput {
  theme: Theme;
  shellMode?: AppShellMode;
  isElevated?: boolean;
  forceSolid?: boolean;
  forceGlass?: boolean;
  forceSoft?: boolean;
}

export interface ResolvedCardSurface {
  effectiveStyle: CardSurfaceMode;
  surfaceStyle: ViewStyle;
  sheenColors: readonly [string, string, string] | null;
}

function tintedSurface(color: string, alpha: number, fallback: string): string {
  const hex = /^#[0-9a-f]{6}$/i.test(color) ? color.slice(1) : fallback;
  return `rgba(${parseInt(hex.slice(0, 2), 16)}, ${parseInt(hex.slice(2, 4), 16)}, ${parseInt(hex.slice(4, 6), 16)}, ${alpha})`;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.min(1, Math.max(0, value));
}

/**
 * Computes consistent card surface tokens for Solid, Frosted Glass, Soft Minimal, and Outlined modes.
 * Reads `theme.cardStyle` and `theme.backgroundBlur` populated by ThemeProvider so cards stay
 * decoupled from persistent storage modules. Business Mode always enforces opaque solid surfaces.
 */
export function resolveCardSurfaceStyle({
  theme,
  shellMode = 'traveler',
  isElevated = false,
  forceSolid = false,
  forceGlass = false,
  forceSoft = false,
}: ResolveCardSurfaceInput): ResolvedCardSurface {
  const isBusiness = shellMode === 'business';
  const effectiveStyle: CardSurfaceMode =
    isBusiness || forceSolid
      ? 'solid'
      : forceGlass
        ? 'glass'
        : forceSoft
          ? 'soft'
          : theme.cardStyle || 'solid';

  if (effectiveStyle === 'glass') {
    const blurFactor = clamp01((theme.backgroundBlur ?? 50) / 100);
    if (theme.isDark) {
      const baseAlpha = isElevated ? 0.52 : 0.42;
      const alpha = Number((baseAlpha + blurFactor * 0.34).toFixed(2));
      return {
        effectiveStyle,
        surfaceStyle: {
          backgroundColor: tintedSurface(
            theme.colors.surfaceElevated,
            alpha,
            '111827',
          ),
          borderTopWidth: 1.5,
          borderLeftWidth: 1.2,
          borderRightWidth: 1,
          borderBottomWidth: 1,
          borderTopColor: 'rgba(255, 255, 255, 0.24)',
          borderLeftColor: 'rgba(255, 255, 255, 0.16)',
          borderRightColor: 'rgba(255, 255, 255, 0.08)',
          borderBottomColor: 'rgba(255, 255, 255, 0.08)',
          ...elevation.dark.none,
        },
        sheenColors: [
          'rgba(255, 255, 255, 0.12)',
          'rgba(255, 255, 255, 0.03)',
          'transparent',
        ],
      };
    }

    const baseAlpha = isElevated ? 0.64 : 0.56;
    const alpha = Number((baseAlpha + blurFactor * 0.3).toFixed(2));
    return {
      effectiveStyle,
      surfaceStyle: {
        backgroundColor: tintedSurface(
          theme.colors.surfaceElevated,
          alpha,
          'ffffff',
        ),
        borderTopWidth: 1.5,
        borderLeftWidth: 1.2,
        borderRightWidth: 1,
        borderBottomWidth: 1,
        borderTopColor: 'rgba(255, 255, 255, 0.92)',
        borderLeftColor: 'rgba(255, 255, 255, 0.78)',
        borderRightColor: 'rgba(15, 23, 42, 0.09)',
        borderBottomColor: 'rgba(15, 23, 42, 0.1)',
        ...elevation.light.card,
      },
      sheenColors: [
        'rgba(255, 255, 255, 0.68)',
        'rgba(255, 255, 255, 0.16)',
        'transparent',
      ],
    };
  }

  if (effectiveStyle === 'soft') {
    return {
      effectiveStyle,
      surfaceStyle: {
        backgroundColor: isElevated
          ? theme.colors.surfaceElevated
          : theme.colors.surfaceMuted,
        borderWidth: 1,
        borderColor: theme.isDark
          ? 'rgba(255, 255, 255, 0.07)'
          : 'rgba(15, 23, 42, 0.05)',
        ...(theme.isDark ? elevation.dark.none : elevation.light.none),
      },
      sheenColors: null,
    };
  }

  if (effectiveStyle === 'outlined') {
    return {
      effectiveStyle,
      surfaceStyle: {
        // Outlined means a stronger border, not an increasingly transparent
        // background behind data. Web uses the opaque raised surface too.
        backgroundColor: theme.colors.surface,
        borderWidth: 1.5,
        borderColor: theme.colors.borderStrong || theme.colors.border,
        ...(theme.isDark ? elevation.dark.none : elevation.light.none),
      },
      sheenColors: null,
    };
  }

  // 'solid' default
  return {
    effectiveStyle: 'solid',
    surfaceStyle: {
      backgroundColor: isElevated
        ? theme.colors.surfaceElevated
        : theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.border,
      ...(theme.isDark
        ? elevation.dark.none
        : isElevated
          ? elevation.light.card
          : elevation.light.none),
    },
    sheenColors: null,
  };
}

export function CardSheenOverlay({
  colors,
}: {
  colors: readonly [string, string, string] | null;
}) {
  if (!colors) return null;
  return (
    <LinearGradient
      colors={[...colors]}
      start={{ x: 0, y: 0 }}
      end={{ x: 0.25, y: 1 }}
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
    />
  );
}
