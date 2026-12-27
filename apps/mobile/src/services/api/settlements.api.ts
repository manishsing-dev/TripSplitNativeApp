import { exactMinorV1 } from '../../utils/money/exactExpenseV1';
import { serverCurrencyExponent } from '../../utils/bookingSnapshotMoney';
import { operationKey } from './operationKey';
import apiClient, { ApiResponse } from './client';
import { ISettlement } from '../../types/settlement.types';
import { getSessionEpoch, assertSessionEpoch } from '../../db/sessionEpoch';
import {
  settlementRevertReview,
  type SettlementRevertReview,
  type SettlementPayerReview,
  settlementPayerReview,
  verifiedPayerAcknowledgement,
} from '../../utils/settlementState';
import {
  reviewedSettlementOperationId,
  isSettlementOperationId,
  settlementReviewError,
  reviewedPayerOperationId,
  readReviewedPayerReceipt,
} from '../settlementOperationIdentity';

function requireClaimId(claimId: unknown): string {
  if (typeof claimId !== 'string' || !/^[a-zA-Z0-9_-]{1,110}$/.test(claimId))
    throw settlementReviewError();
  return claimId;
}
function reviewedRoute(
  tripId: string,
  transactionId: string,
  suffix: string,
  legacy = false,
) {
  if (
    typeof tripId !== 'string' ||
    !tripId ||
    tripId.trim() !== tripId ||
    typeof transactionId !== 'string' ||
    !transactionId ||
    transactionId.trim() !== transactionId
  )
    throw settlementReviewError();
  const root = '/settlements/trip/' + encodeURIComponent(tripId);
  return legacy
    ? root + suffix
    : root + '/transactions/' + encodeURIComponent(transactionId) + suffix;
}
async function postReviewed<T>(
  url: string,
  body: Record<string, unknown>,
  key?: string,
): Promise<ApiResponse<T>> {
  const epoch = getSessionEpoch();
  const operationId = await reviewedSettlementOperationId(
    url,
    body,
    key,
    epoch,
  );
  assertSessionEpoch(epoch);
  const result = await apiClient.post<ApiResponse<T>>(
    url,
    body,
    operationKey(operationId),
  );
  assertSessionEpoch(epoch);
  return result;
}

type RevertResult = {
  transaction: any;
  settlement: ISettlement;
  closedClaimId: string | null;
};

async function postReviewedRevert(
  tripId: string,
  transactionId: string,
  value: unknown,
  reason?: string,
  key?: string,
): Promise<ApiResponse<RevertResult>> {
  const review = settlementRevertReview(value);
  if (!review || (reason !== undefined && typeof reason !== 'string'))
    throw settlementReviewError();
  const url = reviewedRoute(tripId, transactionId, '/revert');
  const response = await postReviewed<RevertResult>(
    url,
    { ...review, ...(reason === undefined ? {} : { reason }) },
    key,
  );
  if (
    response?.success === true &&
    response.data?.closedClaimId !== review.claimId
  )
    throw Object.assign(
      new Error(
        'Settlement acknowledgement did not match the reviewed claim. Refresh and retry the same review.',
      ),
      { statusCode: 502, code: 'SETTLEMENT_ACK_UNVERIFIED' },
    );
  return response;
}

/** Exact reviewed payer action; backend checks this version/claim under
 * the transaction lock and replays the same authorized receipt. */
async function postReviewedPayer<T>(
  url: string,
  transactionId: string,
  value: unknown,
  body: Record<string, unknown>,
  partialAmount?: number,
  key?: string,
): Promise<ApiResponse<T>> {
  const review = settlementPayerReview(value);
  if (
    !review ||
    (partialAmount !== undefined &&
      (typeof partialAmount !== 'number' ||
        !Number.isFinite(partialAmount) ||
        partialAmount <= 0 ||
        partialAmount > review.balance ||
        !exactMinorV1(partialAmount, serverCurrencyExponent(review.currency)!)))
  )
    throw settlementReviewError();
  const request = {
    ...body,
    claimId: review.claimId,
    version: review.version,
    ...(partialAmount === undefined ? {} : { partialAmount }),
  };
  const epoch = getSessionEpoch();
  const operationId = await reviewedPayerOperationId(
    url,
    transactionId,
    review,
    request,
    partialAmount,
    key,
    epoch,
  );
  assertSessionEpoch(epoch);
  const response = await apiClient.post<ApiResponse<T>>(
    url,
    request,
    operationKey(operationId),
  );
  assertSessionEpoch(epoch);
  if (
    response?.success !== true ||
    !verifiedPayerAcknowledgement(
      (response.data as any)?.transaction,
      transactionId,
      review,
      partialAmount,
    )
  )
    throw Object.assign(
      new Error(
        'Payment acknowledgement unavailable. Retry the exact reviewed claim; no new payment was requested.',
      ),
      { statusCode: 502, code: 'SETTLEMENT_ACK_UNVERIFIED' },
    );
  return response;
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
    review: SettlementPayerReview,
    idempotencyKey?: string,
    partialAmount?: number,
  ): Promise<ApiResponse<{ transaction: any; upiDeepLink: string }>> =>
    postReviewedPayer(
      reviewedRoute(tripId, transactionId, '/pay', true),
      transactionId,
      review,
      { transactionId },
      partialAmount,
      idempotencyKey,
    ),

  /** Receiver confirms a payment (body-based, legacy) */
  confirmPayment: async (
    tripId: string,
    transactionId: string,
    claimId?: string,
    idempotencyKey?: string,
  ): Promise<
    ApiResponse<{ settlement: ISettlement; isFullySettled: boolean }>
  > => {
    return postReviewed(
      reviewedRoute(tripId, transactionId, '/confirm', true),
      {
        transactionId,
        claimId: requireClaimId(claimId),
      },
      idempotencyKey,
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
    return postReviewed(
      reviewedRoute(tripId, transactionId, '/confirm'),
      {
        notes,
        claimId: requireClaimId(claimId),
      },
      idempotencyKey,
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

  /** Payer reports a single already-made payment against the reviewed row. */
  settleSingle: async (
    tripId: string,
    transactionId: string,
    review: SettlementPayerReview,
    partialAmount?: number,
    idempotencyKey?: string,
  ): Promise<ApiResponse<{ transaction: any; settlement: ISettlement }>> =>
    postReviewedPayer(
      reviewedRoute(tripId, transactionId, '/settle'),
      transactionId,
      review,
      {},
      partialAmount,
      idempotencyKey,
    ),

  /** Recover the exact same reviewed payment amount after an uncertain
   * response or restart; never infer another amount or issue a fresh key. */
  readSinglePaymentReview: async (
    tripId: string,
    transactionId: string,
    value: SettlementPayerReview,
  ) => {
    const review = settlementPayerReview(value);
    if (!review) throw settlementReviewError();
    return readReviewedPayerReceipt(
      reviewedRoute(tripId, transactionId, '/settle'),
      transactionId,
      review,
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
    return postReviewed(
      reviewedRoute(tripId, transactionId, '/reject'),
      {
        reason,
        claimId: requireClaimId(claimId),
      },
      idempotencyKey,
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

  /** Reverts only the reviewed initiated/disputed transaction version and claim. */
  revertPayment: async (
    tripId: string,
    transactionId: string,
    review: SettlementRevertReview,
    reason?: string,
    idempotencyKey?: string,
  ): Promise<ApiResponse<RevertResult>> =>
    postReviewedRevert(tripId, transactionId, review, reason, idempotencyKey),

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
    review: SettlementPayerReview,
    idempotencyKey?: string,
  ): Promise<ApiResponse<any>> =>
    postReviewedPayer(
      reviewedRoute(tripId, transactionId, '/retry', true),
      transactionId,
      review,
      { transactionId },
      undefined,
      idempotencyKey,
    ),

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
    !isSettlementOperationId(key) ||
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
  switch (action) {
    case 'confirm':
      if (notes !== undefined && typeof notes !== 'string')
        throw settlementReviewError();
      return settlementsApi.confirmTransaction(
        tripId,
        transactionId,
        notes,
        requireClaimId(claimId),
        key,
      );
    case 'reject':
      if (reason !== undefined && typeof reason !== 'string')
        throw settlementReviewError();
      return settlementsApi.rejectPayment(
        tripId,
        transactionId,
        reason || 'Rejected offline',
        requireClaimId(claimId),
        key,
      );
    case 'dispute':
      return apiClient.post(
        root + '/dispute',
        { transactionId, reason: reason || 'Payment disputed by participant' },
        config,
      );
    case 'revert':
      if (reason !== undefined && typeof reason !== 'string')
        throw settlementReviewError();
      return postReviewedRevert(tripId, transactionId, payload, reason, key);
    case 'calculate':
    case 'settle_all':
      return apiClient.post(
        root + (action === 'calculate' ? '/calculate' : '/settle-all'),
        undefined,
        config,
      );
    case 'initiate':
    case 'settle':
    case 'settle_single': {
      const review = settlementPayerReview(payload);
      if (
        !review ||
        (partialAmount !== undefined && typeof partialAmount !== 'number') ||
        (paymentMethod !== undefined && typeof paymentMethod !== 'string') ||
        (notes !== undefined && typeof notes !== 'string')
      )
        throw settlementReviewError();
      if (
        paymentMethod === 'upi' ||
        (action === 'initiate' && !paymentMethod)
      ) {
        return settlementsApi.initiatePayment(
          tripId,
          transactionId,
          review,
          key,
          partialAmount as number | undefined,
        );
      }
      return postReviewedPayer(
        tx + '/settle',
        transactionId,
        review,
        {
          ...(paymentMethod ? { paymentMethod } : {}),
          ...(notes !== undefined ? { notes } : {}),
        },
        partialAmount as number | undefined,
        key,
      );
    }
    case 'retry': {
      const review = settlementPayerReview(payload);
      if (!review) throw settlementReviewError();
      return settlementsApi.retryPayment(tripId, transactionId, review, key);
    }
    default:
      throw Object.assign(
        new Error(
          'Unrecognized settlement operation. Review the pending payment.',
        ),
        { statusCode: 422 },
      );
  }
}
