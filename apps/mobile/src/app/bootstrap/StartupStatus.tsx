import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

export function StartupStatus({
  title,
  description,
  onRetry,
}: {
  title: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <View style={styles.container}>
      {!onRetry && <ActivityIndicator size="large" color="#14532d" />}
      <Text
        accessibilityRole={onRetry ? 'alert' : 'header'}
        style={styles.title}
      >
        {title}
      </Text>
      {description && <Text style={styles.description}>{description}</Text>}
      {onRetry && (
        <Pressable
          accessibilityRole="button"
          onPress={onRetry}
          style={styles.button}
        >
          <Text style={styles.buttonText}>Retry</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  title: {
    color: '#0f172a',
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
  },
  description: { color: '#475569', textAlign: 'center', fontSize: 15 },
  button: {
    backgroundColor: '#14532d',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  buttonText: { color: '#ffffff', fontWeight: '600' },
});
