import { operationKey } from './operationKey';
import apiClient, { ApiResponse } from './client';
import { ISettlement } from '../../types/settlement.types';

function claimKey(
  action: 'confirm' | 'reject',
  claimId: unknown,
  key?: string,
) {
  if (typeof claimId !== 'string' || !/^[a-zA-Z0-9_-]{1,110}$/.test(claimId)) {
    throw Object.assign(
      new Error('Refresh the settlement to review the current payment claim.'),
      { statusCode: 422, code: 'INVALID_SETTLEMENT_CLAIM' },
    );
  }
  return operationKey(key || 'settlement-' + action + '-' + claimId);
}

export const settlementsApi = {
  getSettlement: async (
    tripId: string,
  ): Promise<ApiResponse<{ settlement: ISettlement; summary: any }>> => {
    return apiClient.get(`/settlements/trip/${tripId}`);
  },

  calculateSettlement: async (
    tripId: string,
    operationId?: string,
  ): Promise<ApiResponse<{ settlement: ISettlement }>> => {
    return apiClient.post(
      `/settlements/trip/${tripId}/calculate`,
      undefined,
      operationKey(operationId),
    );
  },

  /** Read-only payment handoff. Never records a claim or changes balances. */
  getPaymentLink: async (
    tripId: string,
    transactionId: string,
  ): Promise<ApiResponse<{ upiDeepLink: string }>> => {
    return apiClient.get(
      `/settlements/trip/${encodeURIComponent(tripId)}/transactions/${encodeURIComponent(transactionId)}/payment-link`,
    );
  },

  initiatePayment: async (
    tripId: string,
    transactionId: string,
    idempotencyKey?: string,
  ): Promise<ApiResponse<{ transaction: any; upiDeepLink: string }>> => {
    return apiClient.post(
      `/settlements/trip/${tripId}/pay`,
      { transactionId },
      idempotencyKey
        ? { headers: { 'Idempotency-Key': idempotencyKey } }
        : undefined,
    );
  },

  /** Receiver confirms a payment (body-based, legacy) */
  confirmPayment: async (
    tripId: string,
    transactionId: string,
    claimId?: string,
    idempotencyKey?: string,
  ): Promise<
    ApiResponse<{ settlement: ISettlement; isFullySettled: boolean }>
  > => {
    return apiClient.post(
      `/settlements/trip/${tripId}/confirm`,
      { transactionId, ...(claimId ? { claimId } : {}) },
      claimKey('confirm', claimId, idempotencyKey),
    );
  },

  /** Receiver confirms a payment (URL-based, preferred) */
  confirmTransaction: async (
    tripId: string,
    transactionId: string,
    notes?: string,
    claimId?: string,
    idempotencyKey?: string,
  ): Promise<
    ApiResponse<{ settlement: ISettlement; isFullySettled: boolean }>
  > => {
    return apiClient.post(
      `/settlements/trip/${tripId}/transactions/${transactionId}/confirm`,
      { notes, ...(claimId ? { claimId } : {}) },
      claimKey('confirm', claimId, idempotencyKey),
    );
  },

  disputePayment: async (
    tripId: string,
    transactionId: string,
    idempotencyKey?: string,
    reason = 'Payment disputed by participant',
  ): Promise<ApiResponse<{ settlement: ISettlement }>> => {
    return apiClient.post(
      `/settlements/trip/${tripId}/dispute`,
      { transactionId, reason },
      idempotencyKey
        ? { headers: { 'Idempotency-Key': idempotencyKey } }
        : undefined,
    );
  },

  /** Payer marks a single transaction as paid (initiates it, notifies receiver) */
  settleSingle: async (
    tripId: string,
    transactionId: string,
    idempotencyKey?: string,
    partialAmount?: number,
  ): Promise<ApiResponse<{ transaction: any; settlement: ISettlement }>> => {
    return apiClient.post(
      `/settlements/trip/${tripId}/transactions/${transactionId}/settle`,
      partialAmount === undefined ? undefined : { partialAmount },
      idempotencyKey
        ? { headers: { 'Idempotency-Key': idempotencyKey } }
        : undefined,
    );
  },

  /** Receiver rejects a payment claim (resets to pending) */
  rejectPayment: async (
    tripId: string,
    transactionId: string,
    reason: string,
    claimId?: string,
    idempotencyKey?: string,
  ): Promise<ApiResponse<{ settlement: ISettlement }>> => {
    return apiClient.post(
      `/settlements/trip/${tripId}/transactions/${transactionId}/reject`,
      { reason, ...(claimId ? { claimId } : {}) },
      claimKey('reject', claimId, idempotencyKey),
    );
  },

  /** Receiver sends a reminder to the payer (30-min cooldown) */
  remindPayer: async (
    tripId: string,
    transactionId: string,
  ): Promise<ApiResponse<{ message: string }>> => {
    return apiClient.post(
      `/settlements/trip/${tripId}/transactions/${transactionId}/remind`,
    );
  },

  /** Payer, Receiver, or Admin reverts payment back to pending (resets initiated/confirmed state and restores splits) */
  revertPayment: async (
    tripId: string,
    transactionId: string,
    reason?: string,
  ): Promise<ApiResponse<{ transaction: any; settlement: ISettlement }>> => {
    return apiClient.post(
      `/settlements/trip/${tripId}/transactions/${transactionId}/revert`,
      { reason },
    );
  },

  /** Payer initiates all outstanding payments for this trip */
  settleAll: async (
    tripId: string,
    operationId?: string,
  ): Promise<
    ApiResponse<{ settlement: ISettlement; isFullySettled: boolean }>
  > => {
    return apiClient.post(
      `/settlements/trip/${tripId}/settle-all`,
      undefined,
      operationKey(operationId),
    );
  },

  /** Payer initiates a selected subset of their outstanding payments */
  settleSelected: async (
    tripId: string,
    transactionIds: string[],
  ): Promise<
    ApiResponse<{ settlement: ISettlement; isFullySettled: boolean }>
  > => {
    return apiClient.post(`/settlements/trip/${tripId}/settle-selected`, {
      transactionIds,
    });
  },

  getMySettlements: async (): Promise<ApiResponse<any>> => {
    return apiClient.get('/settlements/mine');
  },

  getSummary: async (tripId: string): Promise<ApiResponse<any>> => {
    return apiClient.get(`/settlements/trip/${tripId}/summary`);
  },

  retryPayment: async (
    tripId: string,
    transactionId: string,
  ): Promise<ApiResponse<any>> => {
    return apiClient.post(`/settlements/trip/${tripId}/retry`, {
      transactionId,
    });
  },

  exportSettlement: async (
    tripId: string,
    format: 'json' | 'csv' = 'json',
  ): Promise<ApiResponse<any>> => {
    return apiClient.get(`/settlements/trip/${tripId}/export`, {
      params: { format },
    });
  },

  getSettlementHistory: async (tripId: string): Promise<ApiResponse<any>> => {
    return apiClient.get(`/settlements/trip/${tripId}/history`);
  },
};

// Never turn an unknown queued operation into a payment.
export async function replaySettlement(
  tripId: string,
  transactionId: string,
  key: string,
  payload: Record<string, unknown>,
  operation: string,
) {
  const action = String(
    payload.action || (operation === 'DELETE' ? 'revert' : ''),
  ).toLowerCase();
  if (
    !tripId ||
    !key ||
    (!transactionId && !['settle_all', 'calculate'].includes(action))
  ) {
    throw Object.assign(new Error('Missing settlement operation identity'), {
      statusCode: 422,
    });
  }
  const root = '/settlements/trip/' + encodeURIComponent(tripId);
  const tx = root + '/transactions/' + encodeURIComponent(transactionId);
  const config = { headers: { 'Idempotency-Key': key } };
  const { claimId, notes, reason, paymentMethod, partialAmount } = payload;
  if (action === 'confirm' || action === 'reject') {
    claimKey(action, claimId, key);
  }
  switch (action) {
    case 'confirm':
      return apiClient.post(tx + '/confirm', { notes, claimId }, config);
    case 'reject':
      return apiClient.post(
        tx + '/reject',
        { reason: reason || 'Rejected offline', claimId },
        config,
      );
    case 'dispute':
      return apiClient.post(
        root + '/dispute',
        { transactionId, reason: reason || 'Payment disputed by participant' },
        config,
      );
    case 'revert':
      return apiClient.post(tx + '/revert', { reason }, config);
    case 'calculate':
    case 'settle_all':
      return apiClient.post(
        root + (action === 'calculate' ? '/calculate' : '/settle-all'),
        undefined,
        config,
      );
    case 'initiate':
    case 'settle':
    case 'settle_single':
      if (
        paymentMethod === 'upi' ||
        (action === 'initiate' && !paymentMethod)
      ) {
        return apiClient.post(
          root + '/pay',
          { transactionId, partialAmount },
          config,
        );
      }
      if (partialAmount != null)
        throw Object.assign(
          new Error('Manual settlement requires the full amount'),
          { statusCode: 422 },
        );
      return apiClient.post(
        tx + '/settle',
        paymentMethod || notes ? { paymentMethod, notes } : undefined,
        config,
      );
    default:
      throw Object.assign(
        new Error(
          'Unrecognized settlement operation. Review the pending payment.',
        ),
        { statusCode: 422 },
      );
  }
}
