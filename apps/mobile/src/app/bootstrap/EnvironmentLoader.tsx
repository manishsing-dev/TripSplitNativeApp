import React, { useCallback, useEffect, useState } from 'react';
import {
  createRuntimeConfig,
  RuntimeConfig,
} from '../../core/config/runtimeConfig';
import { AppInitializer } from './AppInitializer';
import { Pressable, Text, View } from 'react-native';

export const EnvironmentContext = React.createContext<RuntimeConfig | null>(
  null,
);

export function EnvironmentLoader() {
  const [config, setConfig] = useState<RuntimeConfig | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadConfig = useCallback(() => {
    try {
      setError(null);
      const cfg = createRuntimeConfig();
      setConfig(cfg);
    } catch (err: any) {
      if (__DEV__) {
        console.error('>>> [BOOT] createRuntimeConfig error:', err);
      }
      setConfig(null);
      setError(err?.message || 'Failed to load environment configuration.');
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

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
          Configuration Error: {error}
        </Text>
        <Pressable
          onPress={loadConfig}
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

  if (!config) {
    return null;
  }

  return (
    <EnvironmentContext.Provider value={config}>
      <AppInitializer />
    </EnvironmentContext.Provider>
  );
}
