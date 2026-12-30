import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import AppLogo from '../common/AppLogo';

export interface WakeruLogoProps {
  size?: number;
  showText?: boolean;
  color?: 'light' | 'dark';
}

export function WakeruLogo({
  size = 48,
  showText = true,
  color = 'light',
}: WakeruLogoProps) {
  return (
    <View style={styles.container}>
      <AppLogo size={size} borderRadius={0} />
      {showText && (
        <Text
          style={[
            styles.text,
            {
              fontSize: size * 0.5,
              color: color === 'light' ? '#F8FAFC' : '#0F172A',
            },
          ]}
        >
          Wakeru
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  text: { fontWeight: '800', letterSpacing: 2, fontFamily: 'System' },
});
