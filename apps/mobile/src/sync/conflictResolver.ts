// src/sync/conflictResolver.ts
import { LocalExpense } from '../db';
import { verifiedSnapshotMinor } from '../utils/money/verifiedSnapshotMoney';

export interface ConflictResolutionResult {
  hasConflict: boolean;
  resolution: 'USE_SERVER' | 'USE_LOCAL' | 'FLAG_CONFLICT';
  resolvedRecord?: LocalExpense;
  reason?: string;
}

export class ConflictResolver {
  /**
   * Evaluates potential conflicts between a local expense and an incoming server update.
   */
  static evaluateExpenseConflict(
    local: LocalExpense | null,
    server: any,
  ): ConflictResolutionResult {
    if (!local) {
      return { hasConflict: false, resolution: 'USE_SERVER' };
    }

    // If local was already synced and matches server, no conflict
    if (local.syncStatus === 'SYNCED') {
      return { hasConflict: false, resolution: 'USE_SERVER' };
    }

    const localUpdated = new Date(local.updatedAt).getTime();
    const serverUpdated = new Date(
      server.updatedAt || server.createdAt,
    ).getTime();

    // An unsynced local record is not an acknowledgement. Preserve it when
    // the pull is older or the currency/amount is absent or unverified. Only
    // a verified newer conflicting monetary edit needs manual resolution.
    if (serverUpdated > localUpdated && local.syncStatus !== 'CONFLICT') {
      const serverLocal = verifiedSnapshotMinor(
        server.amountLocal,
        server.localCurrency ?? server.currency,
      );
      const serverBase = verifiedSnapshotMinor(
        server.amountBase,
        server.baseCurrency,
      );
      const differs = (
        value: ReturnType<typeof verifiedSnapshotMinor>,
        localMinor: number,
        currency: string,
      ) =>
        value !== null &&
        Number.isSafeInteger(localMinor) &&
        verifiedSnapshotMinor(0, currency) !== null &&
        (value.currency !== currency.toUpperCase() ||
          value.minor !== localMinor);
      if (
        differs(serverLocal, local.amountMinor, local.currency) ||
        differs(serverBase, local.amountBaseMinor, local.baseCurrency)
      ) {
        return {
          hasConflict: true,
          resolution: 'FLAG_CONFLICT',
          reason:
            'Both local device and server modified this expense with different amounts or currencies.',
        };
      }
    }

    return {
      hasConflict: false,
      resolution: 'USE_LOCAL',
      resolvedRecord: local,
    };
  }
}
