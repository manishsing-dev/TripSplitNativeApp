import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { render } from '@testing-library/react-native';
import { BusinessThemeScope, ThemeProvider } from '@tripsplit/design-system';

jest.mock('react-native-reanimated', () => {
  const ReactMock = require('react');
  const { View, Pressable } = require('react-native');
  return {
    __esModule: true,
    default: {
      View: ({ children, style, ...rest }: any) =>
        ReactMock.createElement(View, { style, ...rest }, children),
      createAnimatedComponent:
        (Comp: any) =>
        ({ children, style, ...rest }: any) =>
          ReactMock.createElement(
            Comp || Pressable,
            { style, ...rest },
            children,
          ),
    },
    useSharedValue: (v: number) => ({ value: v }),
    useAnimatedStyle: (fn: () => any) => fn(),
    useReducedMotion: () => false,
    withTiming: (v: number) => v,
  };
});

jest.mock('expo-linear-gradient', () => {
  const ReactMock = require('react');
  const { View } = require('react-native');
  return {
    LinearGradient: ({ children, style, ...rest }: any) =>
      ReactMock.createElement(View, { style, ...rest }, children),
  };
});

import { Card } from '../components/ui/Card';
import { GlassCard } from '../components/ui/GlassCard';

describe('Card & GlassCard Appearance Surface Material', () => {
  it('renders opaque surface under solid cardStyle', () => {
    const { getByTestId } = render(
      <ThemeProvider mode="light" cardStyle="solid" backgroundBlur={50}>
        <GlassCard testID="card-solid">
          <Text>Hello</Text>
        </GlassCard>
      </ThemeProvider>,
    );
    const flat = StyleSheet.flatten(getByTestId('card-solid').props.style);
    expect(flat.backgroundColor).not.toMatch(/^rgba\(/);
  });

  it('renders translucent frosted fill scaled by backgroundBlur under glass cardStyle', () => {
    const clearRender = render(
      <ThemeProvider mode="dark" cardStyle="glass" backgroundBlur={0}>
        <GlassCard testID="card-glass">
          <Text>Glass Clear</Text>
        </GlassCard>
      </ThemeProvider>,
    );
    const clearFlat = StyleSheet.flatten(
      clearRender.getByTestId('card-glass').props.style,
    );
    expect(clearFlat.backgroundColor).toMatch(/^rgba\(/);
    expect(clearFlat.borderTopWidth).toBe(1.5);

    const denseRender = render(
      <ThemeProvider mode="dark" cardStyle="glass" backgroundBlur={100}>
        <GlassCard testID="card-glass-dense">
          <Text>Glass Dense</Text>
        </GlassCard>
      </ThemeProvider>,
    );
    const denseFlat = StyleSheet.flatten(
      denseRender.getByTestId('card-glass-dense').props.style,
    );
    expect(denseFlat.backgroundColor).toMatch(/^rgba\(/);
    expect(denseFlat.backgroundColor).not.toBe(clearFlat.backgroundColor);
  });

  it('renders distinct soft minimal surface under soft cardStyle on Card and GlassCard', () => {
    const res = render(
      <ThemeProvider mode="light" cardStyle="soft" backgroundBlur={50}>
        <GlassCard testID="glass-soft">
          <Text>Soft GlassCard</Text>
        </GlassCard>
        <Card>
          <Text>Soft Card</Text>
        </Card>
      </ThemeProvider>,
    );
    const glassStyle = StyleSheet.flatten(
      res.getByTestId('glass-soft').props.style,
    );
    expect(glassStyle.borderTopWidth).toBeUndefined();
    expect(res.getByText('Soft Card')).toBeTruthy();
  });

  it('honors solid for ordinary soft variants and keeps outlined material opaque', () => {
    const solid = render(
      <ThemeProvider mode="light" cardStyle="solid" backgroundBlur={50}>
        <GlassCard testID="soft-variant" variant="soft">
          <Text>Soft hierarchy</Text>
        </GlassCard>
      </ThemeProvider>,
    );
    expect(
      StyleSheet.flatten(solid.getByTestId('soft-variant').props.style)
        .backgroundColor,
    ).not.toMatch(/^rgba\(/);
    const outlined = render(
      <ThemeProvider mode="dark" cardStyle="outlined" backgroundBlur={50}>
        <GlassCard testID="outlined">
          <Text>Outlined material</Text>
        </GlassCard>
      </ThemeProvider>,
    );
    const flat = StyleSheet.flatten(
      outlined.getByTestId('outlined').props.style,
    );
    expect(flat.backgroundColor).not.toMatch(/^rgba\(/);
    expect(flat.borderWidth).toBe(1.5);
  });

  it('keeps BusinessThemeScope cards solid even when Traveler cardStyle is glass', () => {
    const { getByTestId } = render(
      <ThemeProvider mode="dark" cardStyle="glass" backgroundBlur={25}>
        <BusinessThemeScope>
          <GlassCard testID="biz-card">
            <Text>Merchant Card</Text>
          </GlassCard>
        </BusinessThemeScope>
      </ThemeProvider>,
    );
    const flat = StyleSheet.flatten(getByTestId('biz-card').props.style);
    expect(flat.backgroundColor).not.toMatch(/^rgba\(/);
  });
});
