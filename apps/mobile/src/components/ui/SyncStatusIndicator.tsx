import { requiresExpenseRateReview } from '../../utils/expenseFxReview';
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
import { syncQueue } from '../../sync/syncQueue';
import { getSessionEpoch, onSyncAccountChange } from '../../db/sessionEpoch';
import type { LocalSyncQueueItem } from '../../db/database.interface';
import { expensesApi } from '../../services/api/expenses.api';
import AppIcon from '../common/AppIcon';

function summarizeConflictPayload(payloadJson: string): string | null {
  try {
    const parsed = JSON.parse(payloadJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const parts: string[] = [];
    const label = parsed.title ?? parsed.name ?? parsed.description;
    if (typeof label === 'string' && label.trim()) {
      parts.push(label.trim());
    }
    const amount = parsed.amountLocal ?? parsed.amount;
    if (
      typeof amount === 'number' ||
      (typeof amount === 'string' && amount.trim())
    ) {
      const currency =
        typeof parsed.currency === 'string' && parsed.currency.trim()
          ? `${parsed.currency.trim().toUpperCase()} `
          : '';
      parts.push(`${currency}${String(amount).trim()}`);
    }
    if (typeof parsed.note === 'string' && parsed.note.trim()) {
      parts.push(parsed.note.trim());
    }
    if (parts.length === 0) return null;
    return parts.join(' · ').slice(0, 160);
  } catch {
    return null;
  }
}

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
  const [conflictItems, setConflictItems] = useState<LocalSyncQueueItem[]>([]);
  const [conflictsLoading, setConflictsLoading] = useState(false);
  const [conflictNotice, setConflictNotice] = useState<string | null>(null);
  const [confirmingDiscardId, setConfirmingDiscardId] = useState<string | null>(
    null,
  );
  const [busyConflictId, setBusyConflictId] = useState<string | null>(null);
  const [comparison, setComparison] = useState<{
    id: string;
    fields?: Array<{ label: string; local: string; server: string }>;
    unavailable?: boolean;
  } | null>(null);
  const comparisonRequest = useRef<AbortController | null>(null);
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
    return onSyncAccountChange(() => {
      comparisonRequest.current?.abort();
      setComparison(null);
      setConflictItems([]);
      setConfirmingDiscardId(null);
      setConflictNotice(null);
      setBusyConflictId(null);
      setDetails(false);
    });
  }, []);
  useEffect(() => {
    if (!details || !isOnline) {
      comparisonRequest.current?.abort();
      setComparison(null);
    }
    return () => {
      comparisonRequest.current?.abort();
    };
  }, [details, isOnline]);

  const compareExpense = async (item: LocalSyncQueueItem) => {
    comparisonRequest.current?.abort();
    const request = new AbortController();
    comparisonRequest.current = request;
    const epoch = getSessionEpoch();
    setComparison({ id: item.id });
    try {
      const local = JSON.parse(item.payloadJson) as Record<string, unknown>;
      const response = await expensesApi.getExpense(
        item.entityId,
        request.signal,
      );
      const expense = response.data?.expense;
      if (request.signal.aborted || epoch !== getSessionEpoch()) return;
      if (
        !expense ||
        expense._id !== item.entityId ||
        (item.parentId && expense.tripId !== item.parentId)
      ) {
        setComparison({ id: item.id, unavailable: true });
        return;
      }
      const fields = (['title', 'category'] as const).flatMap(key => {
        const draftValue = local?.[key];
        const serverValue = expense[key];
        return typeof draftValue === 'string' && typeof serverValue === 'string'
          ? [
              {
                label: key === 'title' ? 'Title' : 'Category',
                local: draftValue.slice(0, 160),
                server: serverValue.slice(0, 160),
              },
            ]
          : [];
      });
      setComparison({ id: item.id, fields });
    } catch {
      if (!request.signal.aborted && epoch === getSessionEpoch()) {
        setComparison({ id: item.id, unavailable: true });
      }
    }
  };
  useEffect(() => {
    if (!details || conflicts === 0 || queueUnavailable) {
      setConflictItems([]);
      setConfirmingDiscardId(null);
      return;
    }
    let active = true;
    const epoch = getSessionEpoch();
    setConflictsLoading(true);
    void syncQueue
      .getConflicts()
      .then(items => {
        if (!active || epoch !== getSessionEpoch()) return;
        setConflictItems(items);
      })
      .catch(() => {
        if (!active || epoch !== getSessionEpoch()) return;
        setConflictItems([]);
      })
      .finally(() => {
        if (active && epoch === getSessionEpoch()) setConflictsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [details, conflicts, queueUnavailable]);
  useEffect(() => {
    if (!pendingCount && !queueUnavailable && syncState === 'IDLE')
      setDetails(false);
  }, [pendingCount, queueUnavailable, syncState]);
  const handleRetryConflict = async (item: LocalSyncQueueItem) => {
    if (requiresExpenseRateReview(item)) {
      setConflictNotice(
        'Review the current stop currency and rate before saving a new expense. This original draft cannot be retried automatically.',
      );
      return;
    }
    setBusyConflictId(item.id);
    setConflictNotice(null);
    const epoch = getSessionEpoch();
    try {
      const updated = await syncQueue.retryConflict(item.id);
      if (epoch !== getSessionEpoch()) return;
      if (!updated) {
        setConflictNotice('Conflict is no longer available.');
        return;
      }
      setConflictItems(prev => prev.filter(entry => entry.id !== item.id));
      setConfirmingDiscardId(null);
      if (isOnline) {
        void triggerSync(tripId, true);
      } else {
        setConflictNotice(
          'Queued to retry automatically when you are back online.',
        );
      }
    } finally {
      if (epoch === getSessionEpoch()) setBusyConflictId(null);
    }
  };
  const handleConfirmDiscardConflict = async (item: LocalSyncQueueItem) => {
    setBusyConflictId(item.id);
    setConflictNotice(null);
    const epoch = getSessionEpoch();
    try {
      const removed = await syncQueue.discardConflict(item.id);
      if (epoch !== getSessionEpoch()) return;
      if (!removed) {
        setConflictNotice('Conflict is no longer available.');
        return;
      }
      setConflictItems(prev => prev.filter(entry => entry.id !== item.id));
      setConfirmingDiscardId(null);
      if (isOnline) {
        void triggerSync(tripId, false);
        setConflictNotice(
          'Draft discarded. Refreshing the latest server copy.',
        );
      } else {
        setConflictNotice(
          'Draft discarded. Reconnect to refresh the latest server copy.',
        );
      }
    } finally {
      if (epoch === getSessionEpoch()) setBusyConflictId(null);
    }
  };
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
                  automatic retries.
                </Text>
              )}
              {conflictsLoading && (
                <ActivityIndicator size="small" color={theme.colors.info} />
              )}
              {conflictNotice && (
                <Text
                  accessibilityLiveRegion="polite"
                  style={{ color: theme.colors.info, fontSize: 12 }}
                >
                  {conflictNotice}
                </Text>
              )}
              {conflictItems.map(item => {
                const summary = summarizeConflictPayload(item.payloadJson);
                const isFinancial =
                  item.entityType === 'expense' ||
                  item.entityType === 'settlement';
                const isConfirming = confirmingDiscardId === item.id;
                const isBusy = busyConflictId === item.id;
                return (
                  <View
                    key={item.id}
                    style={[
                      styles.conflictCard,
                      {
                        borderColor: `${theme.colors.danger}44`,
                        backgroundColor: theme.colors.dangerBg,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontWeight: '700',
                        color: theme.colors.textPrimary,
                      }}
                    >
                      {item.entityType} · {item.operationType}
                    </Text>
                    {summary && (
                      <Text
                        style={{
                          color: theme.colors.textPrimary,
                          fontSize: 13,
                        }}
                      >
                        {summary}
                      </Text>
                    )}
                    <Text style={{ color: theme.colors.danger, fontSize: 12 }}>
                      {item.lastError || 'Server rejected this change.'}
                    </Text>
                    {isFinancial && (
                      <Text
                        style={{ color: theme.colors.warning, fontSize: 12 }}
                      >
                        Financial item — verify live trip balances before
                        retrying or discarding.
                      </Text>
                    )}
                    {item.entityType === 'expense' &&
                      item.operationType === 'UPDATE' &&
                      isOnline && (
                        <TouchableOpacity
                          accessibilityRole="button"
                          disabled={
                            isBusy ||
                            (comparison?.id === item.id &&
                              !comparison.fields &&
                              !comparison.unavailable)
                          }
                          style={styles.conflictButton}
                          onPress={() => {
                            void compareExpense(item);
                          }}
                        >
                          <Text style={{ color: theme.colors.info }}>
                            Compare server copy
                          </Text>
                        </TouchableOpacity>
                      )}
                    {comparison?.id === item.id && (
                      <View accessibilityLiveRegion="polite">
                        {comparison.fields?.map(field => (
                          <Text
                            key={field.label}
                            style={{ color: theme.colors.textPrimary }}
                          >
                            {field.label}: Local {field.local} · Server{' '}
                            {field.server}
                          </Text>
                        ))}
                        {!comparison.fields?.length && (
                          <Text style={{ color: theme.colors.textSecondary }}>
                            {comparison.unavailable
                              ? 'Server copy unavailable. Check your access and try again.'
                              : comparison.fields
                                ? 'No comparable title or category in this change.'
                                : 'Fetching server copy…'}
                          </Text>
                        )}
                      </View>
                    )}
                    {isConfirming ? (
                      <View style={styles.conflictActions}>
                        <Text
                          style={{
                            color: theme.colors.textSecondary,
                            fontSize: 12,
                            width: '100%',
                          }}
                        >
                          Keep server copy and permanently remove this local
                          draft?
                        </Text>
                        <TouchableOpacity
                          accessibilityRole="button"
                          disabled={isBusy}
                          style={styles.conflictButton}
                          onPress={() =>
                            void handleConfirmDiscardConflict(item)
                          }
                        >
                          <Text
                            style={{
                              color: theme.colors.danger,
                              fontWeight: '700',
                            }}
                          >
                            Confirm discard
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          accessibilityRole="button"
                          disabled={isBusy}
                          style={styles.conflictButton}
                          onPress={() => setConfirmingDiscardId(null)}
                        >
                          <Text style={{ color: theme.colors.textPrimary }}>
                            Cancel
                          </Text>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <View style={styles.conflictActions}>
                        <TouchableOpacity
                          accessibilityRole="button"
                          disabled={isBusy}
                          style={styles.conflictButton}
                          onPress={() => void handleRetryConflict(item)}
                        >
                          <Text
                            style={{
                              color: theme.colors.textPrimary,
                              fontWeight: '600',
                            }}
                          >
                            Retry local change
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          accessibilityRole="button"
                          disabled={isBusy}
                          style={styles.conflictButton}
                          onPress={() => setConfirmingDiscardId(item.id)}
                        >
                          <Text style={{ color: theme.colors.danger }}>
                            Discard local draft
                          </Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                );
              })}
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
  conflictCard: {
    marginTop: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
  conflictActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 6,
  },
  conflictButton: {
    minHeight: 36,
    justifyContent: 'center',
  },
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
