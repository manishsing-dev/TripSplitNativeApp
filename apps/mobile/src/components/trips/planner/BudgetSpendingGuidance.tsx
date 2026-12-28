import React from 'react';
import { View } from 'react-native';
import { Card } from '../../ui/Card';
import { Typography } from '../../ui/Typography';
import {
  paceAlertLabel,
  type BudgetSpendingPace,
} from '../../../utils/budgetSpendingPace';
export const exactPaceAmount = (
  minor: string,
  currency: string,
  exponent: number,
) => {
  const n = BigInt(minor),
    sign = n < BigInt(0) ? '-' : '',
    abs = n < BigInt(0) ? -n : n,
    scale = BigInt(10) ** BigInt(exponent);
  return `${sign}${currency} ${abs / scale}${exponent ? '.' + (abs % scale).toString().padStart(exponent, '0') : ''}`;
};
export function BudgetSpendingGuidance({
  pace,
}: {
  pace?: BudgetSpendingPace | null;
}) {
  return (
    <Card>
      <View
        style={{ gap: 8 }}
        accessible
        accessibilityLabel="Verified budget guidance"
      >
        <Typography variant="subtitle" weight="bold">
          Verified budget guidance
        </Typography>
        {pace?.status === 'available' ? (
          <>
            <Typography variant="caption" color="textSecondary">
              Shared non-archived net spending · {pace.asOfUtcDay} UTC. Guidance
              only.
            </Typography>
            <Typography variant="body" weight="bold">
              Remaining:{' '}
              {exactPaceAmount(
                pace.remainingMinor,
                pace.currency,
                pace.exponent,
              )}
            </Typography>
            <Typography variant="body">
              Daily allowance ({pace.remainingDays} days):{' '}
              {pace.dailyAllowanceMinor === null
                ? 'Not applicable'
                : exactPaceAmount(
                    pace.dailyAllowanceMinor,
                    pace.currency,
                    pace.exponent,
                  )}
            </Typography>
            <Typography variant="body">
              Projected total:{' '}
              {pace.projectedTotalMinor === null
                ? 'Unavailable'
                : exactPaceAmount(
                    pace.projectedTotalMinor,
                    pace.currency,
                    pace.exponent,
                  )}
            </Typography>
            {pace.alert ? (
              <Typography variant="body">
                {paceAlertLabel(pace.alert)}
              </Typography>
            ) : null}
          </>
        ) : (
          <Typography variant="caption" color="textSecondary">
            {pace?.status === 'no_budget'
              ? 'Set a plan budget to calculate guidance.'
              : 'Verified budget guidance unavailable.'}
          </Typography>
        )}
      </View>
    </Card>
  );
}
