import React, {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { useAuthStore } from '../../stores/auth.store';
import { useTheme } from '../../providers/ThemeProvider';
import { apiClient } from '../../services/api/client';
import {
  currentCollaborationScope,
  useCollaborationScope,
} from '../../hooks/useCollaborationScope';
import {
  getTripRevocationRevision,
  onTripRevocation,
} from '../../db/tripRevocation';
import {
  canDisplayExpenseAudit,
  expenseAuditObservation,
  pageExpenseAudit,
  previewExpenseAudit,
  readExpenseAudit,
  releaseReviewedExpenseAudit,
  sameExpenseAuditScope,
  type AuditScope,
  type ExpenseAudit,
} from '../../utils/expenseAuditHistory';

type Props = { expenseId: string; tripId: string };
const currentScope = () => ({
  ...currentCollaborationScope(),
  accessRevision: getTripRevocationRevision(),
});

export function ExpenseAuditHistoryPanel({ expenseId, tripId }: Props) {
  const { user, isInitialized, isAuthenticated } = useAuthStore();
  const collaborationScope = useCollaborationScope();
  const accessRevision = useSyncExternalStore(
    onTripRevocation,
    getTripRevocationRevision,
    getTripRevocationRevision,
  );
  const scope = { ...collaborationScope, accessRevision };
  const [foreground, setForeground] = useState(
    AppState.currentState === 'active',
  );
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state =>
      setForeground(state === 'active'),
    );
    return () => subscription.remove();
  }, []);
  if (
    !foreground ||
    !isInitialized ||
    !isAuthenticated ||
    !user ||
    scope.userId === 'anon' ||
    !expenseId
  )
    return null;
  const viewers = [user._id, user.firebaseUid].filter((v): v is string =>
    Boolean(v),
  );
  if (!viewers.includes(scope.userId)) return null;
  return (
    <ScopedPanel
      key={JSON.stringify([scope, expenseId, tripId])}
      scope={scope}
      expenseId={expenseId}
      tripId={tripId}
      viewers={viewers}
    />
  );
}

function Action({
  label,
  onPress,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.action,
        { borderColor: colors.textTertiary, opacity: disabled ? 0.45 : 1 },
      ]}
    >
      <Text style={[styles.body, { color: colors.textPrimary }]}>{label}</Text>
    </Pressable>
  );
}
function ScopedPanel(props: Props & { scope: AuditScope; viewers: string[] }) {
  const { colors } = useTheme();
  const [opened, setOpened] = useState(false);
  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      <Text
        accessibilityRole="header"
        style={[styles.heading, { color: colors.textPrimary }]}
      >
        Expense edit history
      </Text>
      <Text style={[styles.body, { color: colors.textSecondary }]}>
        Review recorded edits. Sensitive notes, tags and locations are hidden.
      </Text>
      <Action
        label={opened ? 'Close history' : 'View history'}
        onPress={() => setOpened(value => !value)}
      />
      {opened && <FreshHistory {...props} />}
    </View>
  );
}

function FreshHistory({
  scope,
  viewers,
  expenseId,
  tripId,
}: Props & { scope: AuditScope; viewers: string[] }) {
  const { colors } = useTheme();
  const [requestedPage, setPage] = useState(1);
  const [previewAudit, setPreviewAudit] = useState<ExpenseAudit | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState('');
  const mounted = useRef(true);
  const busy = useRef(false);
  const review = useRef<{ audit: ExpenseAudit; page: number } | null>(null);
  const queryClient = useQueryClient();
  const queryKey = [
    'expenses',
    'audit-history',
    expenseId,
    tripId,
    scope,
  ] as const;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      review.current = null;
    };
  }, []);
  const query = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      if (!sameExpenseAuditScope(scope, currentScope()))
        throw new Error('Scope changed');
      const config = {
        signal,
        _skipEtagCache: true,
        headers: { 'Cache-Control': 'no-store' },
      };
      const response: unknown = await apiClient.get(
        `/expenses/${encodeURIComponent(expenseId)}`,
        config,
      );
      if (signal.aborted || !sameExpenseAuditScope(scope, currentScope()))
        throw new Error('Scope changed');
      return readExpenseAudit(response, expenseId, tripId, viewers);
    },
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
    retry: false,
    networkMode: 'always',
    structuralSharing: false,
  });
  if (!sameExpenseAuditScope(scope, currentScope())) return null;
  if (query.isPending || query.isFetching)
    return (
      <Text
        accessibilityLiveRegion="polite"
        style={{ color: colors.textSecondary }}
      >
        Checking current access and history…
      </Text>
    );
  if (!canDisplayExpenseAudit(scope, currentScope(), query) || !query.data)
    return (
      <View style={styles.group}>
        <Text
          accessibilityLiveRegion="polite"
          style={{ color: colors.textSecondary }}
        >
          History unavailable. Check your connection and access, then retry.
        </Text>
        <Action
          label="Retry history"
          onPress={() => {
            query.refetch();
          }}
        />
      </View>
    );
  const audit = query.data;
  const page = pageExpenseAudit(audit, requestedPage);
  const changePage = (next: number) => {
    review.current = null;
    setPage(next);
    setPreviewAudit(null);
    setExportMessage('');
  };
  const togglePreview = () => {
    if (previewAudit === audit) {
      review.current = null;
      setPreviewAudit(null);
    } else {
      review.current = { audit, page: page.page };
      setPreviewAudit(audit);
    }
    setExportMessage('');
  };
  const copyPage = async () => {
    const captured = review.current;
    if (
      busy.current ||
      !captured ||
      captured.audit !== audit ||
      captured.page !== page.page ||
      previewAudit !== audit
    )
      return;
    busy.current = true;
    setExporting(true);
    setExportMessage('');
    try {
      const result = await releaseReviewedExpenseAudit({
        scope,
        reviewed: captured.audit,
        page: captured.page,
        currentScope,
        currentObservation: () =>
          expenseAuditObservation(
            queryClient.getQueryState<ExpenseAudit>(queryKey),
          ),
        isReviewCurrent: () =>
          mounted.current &&
          review.current === captured &&
          AppState.currentState === 'active',
        reauthorize: async () => query.refetch(),
        releaseLocal: async file => {
          const copied = await Clipboard.setStringAsync(file.text);
          if (!copied) throw new Error('Clipboard unavailable');
        },
      });
      if (
        mounted.current &&
        AppState.currentState === 'active' &&
        sameExpenseAuditScope(scope, currentScope())
      ) {
        setExportMessage(
          result === 'exported'
            ? 'Redacted current-page text copied. Nothing was sent.'
            : result === 'failed'
              ? 'Clipboard unavailable. Reopen and review before retrying.'
              : 'Access or history may have changed. Review the refreshed page before exporting.',
        );
      }
    } finally {
      busy.current = false;
      if (mounted.current) {
        setExporting(false);
        review.current = null;
        setPreviewAudit(null);
      }
    }
  };
  return (
    <View style={styles.group}>
      <Text style={[styles.body, { color: colors.textSecondary }]}>
        Returned edit events: {page.total}
      </Text>
      <Action
        label="Refresh history"
        onPress={() => {
          query.refetch();
        }}
      />
      {audit.omitted && (
        <Text style={{ color: colors.textSecondary }}>
          Some returned records could not be verified and are excluded.
        </Text>
      )}
      {!page.total && (
        <Text style={{ color: colors.textPrimary }}>
          {audit.omitted
            ? 'No verifiable edit events returned.'
            : 'No recorded edits returned.'}
        </Text>
      )}
      {page.events.map((event, index) => (
        <View
          key={`${event.timestamp}-${index}`}
          style={[styles.event, { borderColor: colors.textTertiary }]}
        >
          <Text style={[styles.emphasis, { color: colors.textPrimary }]}>
            {event.actor}
          </Text>
          <Text style={[styles.body, { color: colors.textSecondary }]}>
            {event.timestamp} (UTC)
          </Text>
          {event.changes.map((change, changeIndex) => (
            <View key={`${change.field}-${changeIndex}`} style={styles.change}>
              <Text style={[styles.emphasis, { color: colors.textPrimary }]}>
                {change.label}
              </Text>
              <Text style={[styles.body, { color: colors.textSecondary }]}>
                Before
              </Text>
              <Text style={[styles.body, { color: colors.textPrimary }]}>
                {change.before.display}
              </Text>
              <Text style={[styles.body, { color: colors.textSecondary }]}>
                After
              </Text>
              <Text style={[styles.body, { color: colors.textPrimary }]}>
                {change.after.display}
              </Text>
            </View>
          ))}
        </View>
      ))}
      {page.pages > 1 && (
        <View style={styles.group}>
          <Text style={[styles.body, { color: colors.textSecondary }]}>
            Page {page.page} of {page.pages}
          </Text>
          <View style={styles.actions}>
            <Action
              label="Previous page"
              disabled={page.page === 1}
              onPress={() => changePage(page.page - 1)}
            />
            <Action
              label="Next page"
              disabled={page.page === page.pages}
              onPress={() => changePage(page.page + 1)}
            />
          </View>
        </View>
      )}
      {!!exportMessage && (
        <Text
          accessibilityLiveRegion="polite"
          style={{ color: colors.textSecondary }}
        >
          {exportMessage}
        </Text>
      )}
      {page.total > 0 && (
        <View style={styles.group}>
          <Action
            label={
              previewAudit === audit
                ? 'Close export preview'
                : 'Preview redacted export (current page)'
            }
            disabled={exporting}
            onPress={togglePreview}
          />
          {previewAudit === audit && (
            <View style={[styles.event, { borderColor: colors.textTertiary }]}>
              <Text style={[styles.body, { color: colors.textSecondary }]}>
                Preview only until you choose Copy. The system clipboard will
                contain this page only, with titles, participant IDs and
                sensitive values omitted. Other apps may access the clipboard;
                paste only where you intend. Nothing is shared automatically.
              </Text>
              <Text style={[styles.body, { color: colors.textPrimary }]}>
                {previewExpenseAudit(audit, page.page)}
              </Text>
              <Action
                label="Copy reviewed page to clipboard"
                disabled={exporting}
                onPress={() => {
                  copyPage();
                }}
              />
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, padding: 14, gap: 10 },
  group: { gap: 8 },
  heading: { fontSize: 16, fontWeight: '700' },
  body: { fontSize: 13, lineHeight: 19 },
  emphasis: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  action: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    minHeight: 44,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  event: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 6 },
  change: { marginTop: 6, gap: 2 },
});
