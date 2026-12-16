import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { ServiceRegistry } from './ServiceRegistry';
import { initializeDI } from '../../core/di';

export function AppInitializer() {
  const [initialized, setInitialized] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const initialize = useCallback(() => {
    try {
      setError(null);
      initializeDI();
      setInitialized(true);
    } catch (err: any) {
      if (__DEV__) {
        console.error('>>> [BOOT] Initialization failed', err);
      }
      setInitialized(false);
      setError(err?.message || 'Unable to initialize application services.');
    }
  }, []);

  useEffect(() => {
    initialize();
  }, [initialize]);

  if (error) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          padding: 24,
        }}
      >
        <Text
          style={{
            color: '#ef4444',
            fontSize: 16,
            fontWeight: '600',
            textAlign: 'center',
            marginBottom: 12,
          }}
        >
          Startup Error: {error}
        </Text>
        <Pressable
          onPress={initialize}
          style={{
            backgroundColor: '#14532d',
            paddingHorizontal: 18,
            paddingVertical: 10,
            borderRadius: 8,
          }}
        >
          <Text style={{ color: '#ffffff', fontWeight: '600' }}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  if (!initialized) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color="#14532d" />
      </View>
    );
  }

  return <ServiceRegistry />;
}
