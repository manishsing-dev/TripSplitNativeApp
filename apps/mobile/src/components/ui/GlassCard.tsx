import React from 'react';
import { View, Pressable, ViewStyle, StyleProp } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  useReducedMotion,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../providers/ThemeProvider';
import { motion, radius, layout, useShellMode } from '@tripsplit/design-system';
import { CardSheenOverlay, resolveCardSurfaceStyle } from './cardSurface';

export type GlassCardVariant = 'subtle' | 'medium' | 'prominent' | 'soft';
export type GlassCardPadding = 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export interface GlassCardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  variant?: GlassCardVariant;
  padding?: GlassCardPadding;
  intensity?: number;
  warm?: boolean;
  pressable?: boolean;
  softMode?: boolean;
  solid?: boolean;
  onPress?: () => void;
  [key: string]: any;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const PADDING_MAP: Record<GlassCardPadding, number> = {
  none: 0,
  xs: 8,
  sm: 12,
  md: layout.cardPadding,
  lg: layout.cardPaddingLg,
  xl: 24,
};

/**
 * Appearance-aware card surface honoring Solid, Frosted Glass, Soft Minimal, and Outlined presets.
 * Preserves GlassCard API so existing screens pick up Appearance changes automatically.
 */
export function GlassCard({
  children,
  style,
  variant = 'medium',
  padding = 'md',
  pressable = false,
  softMode = false,
  solid = false,
  onPress,
  ...restProps
}: GlassCardProps) {
  const theme = useTheme();
  const shellMode = useShellMode();
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const isElevated = variant === 'prominent';
  const { surfaceStyle, sheenColors } = resolveCardSurfaceStyle({
    theme,
    shellMode,
    isElevated,
    forceSolid: solid,
    // Variant expresses hierarchy; only an explicit override changes material.
    forceSoft: softMode,
  });

  const cardStyle: ViewStyle = {
    ...surfaceStyle,
    borderRadius: radius.card,
    padding: PADDING_MAP[padding],
    overflow: 'hidden',
  };

  if (onPress || pressable) {
    return (
      <AnimatedPressable
        onPress={onPress}
        onPressIn={() => {
          if (!reducedMotion) {
            scale.value = withTiming(motion.pressScale, {
              duration: motion.durationFast,
            });
          }
        }}
        onPressOut={() => {
          if (!reducedMotion) {
            scale.value = withTiming(1, { duration: motion.durationFast });
          }
        }}
        style={[cardStyle, style, animatedStyle]}
        {...restProps}
      >
        <CardSheenOverlay colors={sheenColors} />
        {children}
      </AnimatedPressable>
    );
  }

  return (
    <View style={[cardStyle, style]} {...restProps}>
      <CardSheenOverlay colors={sheenColors} />
      {children}
    </View>
  );
}
