// src/components/ui/SyncStatusIndicator.tsx
import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Modal,
  ScrollView,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Animated,
  Platform,
  ViewStyle,
} from 'react-native';
import { useNetworkState } from '../../hooks/useNetworkState';
import { useTheme } from '../../providers/ThemeProvider';
import AppIcon from '../common/AppIcon';

interface SyncStatusIndicatorProps {
  style?: ViewStyle;
  tripId?: string;
  compact?: boolean;
}

export const SyncStatusIndicator: React.FC<SyncStatusIndicatorProps> = ({
  style,
  tripId,
  compact = false,
}) => {
  const {
    isOnline,
    syncState,
    pendingCount,
    triggerSync,
    groups,
    lastPull,
    queueUnavailable,
  } = useNetworkState();
  const [details, setDetails] = useState(false);
  const conflicts = groups
    .filter(g => g.status === 'CONFLICT')
    .reduce((n, g) => n + g.count, 0);
  const retryable = groups.some(
    g => g.status === 'FAILED' || g.status === 'PENDING',
  );
  const canRetry =
    isOnline &&
    syncState !== 'SYNCING' &&
    (retryable || queueUnavailable || syncState === 'ERROR');
  useEffect(() => {
    if (!pendingCount && !queueUnavailable && syncState === 'IDLE')
      setDetails(false);
  }, [pendingCount, queueUnavailable, syncState]);
  const theme = useTheme();

  // Animation for fading / sliding indicator
  const fadeAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (
      !queueUnavailable &&
      isOnline &&
      syncState === 'SYNCED' &&
      pendingCount === 0
    ) {
      // Fade out after 3 seconds of being in SYNCED state
      const timer = setTimeout(() => {
        Animated.timing(fadeAnim, {
          toValue: 0,
          duration: 400,
          useNativeDriver: Platform.OS !== 'web',
        }).start();
      }, 3000);
      return () => clearTimeout(timer);
    } else {
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 200,
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    }
  }, [isOnline, syncState, pendingCount, queueUnavailable, fadeAnim]);

  // If online, idle, and no pending changes, don't show anything intrusive
  if (
    !queueUnavailable &&
    isOnline &&
    syncState === 'IDLE' &&
    pendingCount === 0
  ) {
    return null;
  }

  // Configure appearance based on state
  let iconName = 'check';
  let message = 'All changes synced';
  let bgColor = theme.colors.successBg;
  let textColor = theme.colors.success;

  if (queueUnavailable || conflicts > 0) {
    iconName = 'alert-circle';
    message = queueUnavailable
      ? 'Sync status unavailable'
      : (isOnline ? '' : 'Offline · ') +
        conflicts +
        (conflicts === 1 ? ' change needs review' : ' changes need review');
    bgColor = theme.colors.dangerBg;
    textColor = theme.colors.danger;
  } else if (!isOnline) {
    iconName = 'wifi-off';
    message =
      pendingCount > 0
        ? `${pendingCount} saved offline · Syncs when online`
        : 'Offline · Changes saved locally';
    bgColor = theme.colors.warningBg;
    textColor = theme.colors.warning;
  } else if (syncState === 'SYNCING') {
    iconName = 'refresh-cw';
    message =
      pendingCount > 0
        ? `Syncing ${pendingCount} ${pendingCount === 1 ? 'change' : 'changes'}…`
        : 'Syncing…';
    bgColor = theme.colors.infoBg;
    textColor = theme.colors.info;
  } else if (syncState === 'ERROR') {
    iconName = 'alert-circle';
    message = 'Sync issue · View details';
    bgColor = theme.colors.dangerBg;
    textColor = theme.colors.danger;
  } else if (pendingCount > 0) {
    iconName = 'refresh-cw';
    message = pendingCount + ' waiting to sync';
    bgColor = theme.colors.warningBg;
    textColor = theme.colors.warning;
  }

  const content = (
    <Animated.View
      style={[
        styles.container,
        {
          backgroundColor: bgColor,
          borderColor: `${textColor}33`,
          opacity: fadeAnim,
        },
        style,
      ]}
    >
      {syncState === 'SYNCING' ? (
        <ActivityIndicator
          size="small"
          color={textColor}
          style={styles.spinner}
        />
      ) : (
        <AppIcon name={iconName} size={14} color={textColor} />
      )}
      {!compact && (
        <Text style={[styles.text, { color: textColor }]}>{message}</Text>
      )}
    </Animated.View>
  );

  if (syncState === 'SYNCED' && !queueUnavailable && !pendingCount && isOnline)
    return content;
  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={message + '. Sync details'}
        onPress={() => setDetails(true)}
      >
        {content}
      </TouchableOpacity>
      <Modal
        visible={details}
        transparent
        animationType="fade"
        onRequestClose={() => setDetails(false)}
      >
        <View style={styles.backdrop}>
          <View
            style={[
              styles.sheet,
              { backgroundColor: theme.colors.surfaceElevated },
            ]}
          >
            <Text
              accessibilityRole="header"
              style={{
                fontWeight: '700',
                fontSize: 20,
                color: theme.colors.textPrimary,
              }}
            >
              Offline changes
            </Text>
            <Text accessibilityLiveRegion="polite" style={{ color: textColor }}>
              {message}
            </Text>
            <Text style={{ color: theme.colors.textSecondary }}>
              Last account refresh ·{' '}
              {lastPull && Number.isFinite(Date.parse(lastPull))
                ? new Date(lastPull).toLocaleString()
                : 'Unavailable'}
            </Text>
            <ScrollView>
              {!queueUnavailable &&
                groups.map(group => (
                  <Text
                    key={group.entityType + group.status}
                    style={{
                      paddingVertical: 6,
                      color: theme.colors.textPrimary,
                    }}
                  >
                    {group.count} · {group.entityType} ·{' '}
                    {
                      {
                        PENDING: 'Waiting',
                        SYNCING: 'In progress',
                        FAILED: 'Retry needed',
                        CONFLICT: 'Needs review',
                      }[group.status]
                    }
                  </Text>
                ))}
              {conflicts > 0 && (
                <Text style={{ color: theme.colors.textSecondary }}>
                  Review the latest trip details and your access before making
                  changes. Conflicts stay on this device and are excluded from
                  retries.
                </Text>
              )}
            </ScrollView>
            {canRetry && (
              <TouchableOpacity
                accessibilityRole="button"
                style={styles.action}
                onPress={() => void triggerSync(tripId)}
              >
                <Text style={{ color: theme.colors.textPrimary }}>
                  Retry sync
                </Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              accessibilityRole="button"
              style={styles.action}
              onPress={() => setDetails(false)}
            >
              <Text style={{ color: theme.colors.textPrimary }}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  sheet: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '85%',
    padding: 22,
    borderRadius: 22,
    gap: 12,
  },
  action: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1,
    alignSelf: 'center',
    marginVertical: 4,
    gap: 6,
  },
  spinner: {
    marginRight: 2,
    transform: [{ scale: 0.75 }],
  },
  text: {
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
});
