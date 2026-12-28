import GlobalLoader from '../components/common/GlobalLoader';
import { Redirect } from 'expo-router';
import { useAuthStore, getUserRoles } from '../stores/auth.store';
import { View } from 'react-native';
import { colors } from '../theme';
import { GlobalBackground } from '../components/ui/GlobalBackground';
import { readPersistedActiveMode } from '../utils/modePersistence';
import {
  resolveModeHomeRoute,
  resolveStartupActiveMode,
} from '../utils/roleHelpers';

export default function Index() {
  const { isAuthenticated, isInitialized, user, error } = useAuthStore();

  if (!isInitialized) {
    return (
      <GlobalBackground>
        <View
          style={{
            flex: 1,
            justifyContent: 'center',
            alignItems: 'center',
            backgroundColor: colors.white,
          }}
        >
          <GlobalLoader variant="inline" size="large" color={colors.primary} />
        </View>
      </GlobalBackground>
    );
  }

  if (isAuthenticated) {
    const persistedMode = readPersistedActiveMode();
    const effectiveMode = resolveStartupActiveMode(user, persistedMode);
    if (effectiveMode === 'vendor' && getUserRoles(user).includes('vendor')) {
      return <Redirect href={resolveModeHomeRoute('vendor') as any} />;
    }
    return <Redirect href="/(app)/(tabs)/home" />;
  }

  return <Redirect href={error ? '/(auth)/login' : '/(auth)/onboarding'} />;
}
