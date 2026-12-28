import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  usePlannerAuxQuery,
  usePlannerReadScope,
} from '../../../hooks/useTravelPlan';
import { apiClient } from '../../../services/api/client';
import { verifiedFinancialTimeline } from '../../../utils/groupFinancialTimeline';
import { Card } from '../../ui/Card';
import { Typography } from '../../ui/Typography';
import { exactPaceAmount } from '../planner/BudgetSpendingGuidance';
const labels: Record<string, string> = {
  expense_created: 'Expense recorded',
  expense_edited: 'Expense edited',
  claim_recorded: 'Payment claim recorded',
  claim_retried: 'Claim retried',
  partial_payment_confirmed: 'Partial payment confirmed',
  payment_confirmed: 'Payment confirmed',
  claim_withdrawn: 'Claim withdrawn',
};
const exponents: Record<string, number> = {
  INR: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  AUD: 2,
  CAD: 2,
  JPY: 0,
  KWD: 3,
  IDR: 2,
  SGD: 2,
  AED: 2,
};
function amount(
  m: { amountMinor: string; currency: string } | null | undefined,
) {
  if (!m) return 'Amount unavailable';
  const e = exponents[m.currency];
  return typeof e === 'number'
    ? exactPaceAmount(m.amountMinor, m.currency, e)
    : `${m.amountMinor} ${m.currency} minor units`;
}
function MidButton({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        paddingVertical: 8,
        paddingHorizontal: 8,
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <Typography color="primary" weight="bold" variant="caption">
        {label}
      </Typography>
    </Pressable>
  );
}
export function GroupFinancialTimeline({ tripId }: { tripId: string }) {
  const { scope } = usePlannerReadScope(tripId);
  if (!scope) return null;
  return (
    <ScopedTimeline
      key={`${scope.owner}:${scope.epoch}:${scope.revision}:${tripId}`}
      tripId={tripId}
    />
  );
}
function ScopedTimeline({ tripId }: { tripId: string }) {
  const [opened, setOpened] = useState(false),
    [history, setHistory] = useState<Array<string | null>>([null]);
  const current = history[history.length - 1];
  const query = usePlannerAuxQuery(
    tripId,
    ['trip-financial-timeline', tripId, current],
    () => {
      const options = {
        params: { limit: 30, cursor: current ?? undefined },
        headers: { 'Cache-Control': 'no-store' },
        _skipEtagCache: true,
      };
      return apiClient.get(
        `/trips/${encodeURIComponent(tripId)}/financial-timeline`,
        options,
      );
    },
    data => {
      const proof = verifiedFinancialTimeline(
        { success: true, data },
        tripId,
        current,
      );
      if (!proof) throw Error('Current timeline unavailable');
      return proof;
    },
    opened,
    true,
  );
  const page =
    opened && !query.isFetching && !query.isError ? query.data : undefined;
  return (
    <Card>
      <View style={{ gap: 8 }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
          }}
        >
          <Typography variant="subtitle" weight="bold">
            Shared financial activity
          </Typography>
          <MidButton
            label={opened ? 'Hide history' : 'View history'}
            onPress={() => {
              setOpened(v => !v);
              setHistory([null]);
            }}
          />
        </View>
        <Typography variant="caption" color="textSecondary">
          Verified current shared expenses and claims only. Private, archived
          and unverified historical records are excluded. Not a complete ledger
          or balance.
        </Typography>
        {opened ? (
          query.isFetching ? (
            <Typography variant="caption">Checking shared history…</Typography>
          ) : !page ? (
            <>
              <Typography variant="caption">
                Shared history unavailable.
              </Typography>
              <MidButton
                label="Retry history"
                onPress={() => void query.refetch()}
              />
            </>
          ) : (
            <>
              {page.events.length === 0 ? (
                <Typography variant="caption">
                  No verified activity on this page.
                </Typography>
              ) : (
                page.events.map(event => (
                  <View key={event.id} style={{ gap: 4, paddingVertical: 8 }}>
                    <Typography variant="body" weight="bold">
                      {labels[event.type]}
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      {event.at.replace('T', ' ').slice(0, 16)} UTC ·{' '}
                      {event.actorKnown
                        ? 'Recorded member action'
                        : 'Actor unavailable'}
                    </Typography>
                    {event.type === 'expense_created' ? (
                      <Typography variant="body">
                        {amount(event.localAmount)} (recorded amount)
                      </Typography>
                    ) : event.type === 'expense_edited' ? (
                      event.changes?.map((c, i) => (
                        <Typography key={`${c.field}:${i}`} variant="caption">
                          {c.field === 'amountLocal' || c.field === 'amountBase'
                            ? `${c.field === 'amountLocal' ? 'Original amount' : 'Base amount'}: ${amount(c.before)} → ${amount(c.after)}`
                            : `${c.field} changed`}
                        </Typography>
                      ))
                    ) : (
                      <Typography variant="body">
                        {amount(event.amount)}
                      </Typography>
                    )}
                  </View>
                ))
              )}
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <MidButton
                  label="Previous"
                  disabled={history.length === 1}
                  onPress={() => setHistory(h => h.slice(0, -1))}
                />
                <Typography variant="caption">Page {history.length}</Typography>
                <MidButton
                  label="Next"
                  disabled={!page.hasMore || !page.nextCursor}
                  onPress={() => {
                    if (page.nextCursor)
                      setHistory(h => [...h, page.nextCursor]);
                  }}
                />
              </View>
            </>
          )
        ) : null}
      </View>
    </Card>
  );
}
