import client from '../services/api/client';
import {
  settlementsApi,
  replaySettlement,
} from '../services/api/settlements.api';
import {
  settlementsApi as coreSettlementsApi,
  replaySettlement as coreReplaySettlement,
} from '../core/api/services/settlements.api';

jest.mock('../services/api/client', () => ({
  __esModule: true,
  default: { post: jest.fn(), get: jest.fn() },
  post: jest.fn(),
  get: jest.fn(),
}));

test('ARCH-04 both settlement service paths share one implementation', () => {
  expect(coreSettlementsApi).toBe(settlementsApi);
  expect(coreReplaySettlement).toBe(replaySettlement);
});

test('WAK-36 forwards an explicit installment and preserves the full payment request', async () => {
  const endpoint = '/settlements/trip/trip/transactions/tx/settle';
  await settlementsApi.settleSingle('trip', 'tx', 'partial-1', 12.34);
  expect(client.post).toHaveBeenLastCalledWith(
    endpoint,
    { partialAmount: 12.34 },
    {
      headers: { 'Idempotency-Key': 'partial-1' },
    },
  );
  await settlementsApi.settleSingle('trip', 'tx');
  expect(client.post).toHaveBeenLastCalledWith(endpoint, undefined, undefined);
});

test('WAK-36 / ARCH-04 sends default or supplied dispute reason and optional idempotency key on both paths', async () => {
  for (const api of [settlementsApi, coreSettlementsApi]) {
    for (const reason of [undefined, 'Amount differs']) {
      await api.disputePayment('trip', 'tx', 'idem-1', reason);
      expect(client.post).toHaveBeenLastCalledWith(
        '/settlements/trip/trip/dispute',
        {
          transactionId: 'tx',
          reason: reason ?? 'Payment disputed by participant',
        },
        { headers: { 'Idempotency-Key': 'idem-1' } },
      );
    }
    await api.confirmTransaction('trip', 'tx', 'ok', 'claim-1', 'idem-2');
    expect(client.post).toHaveBeenLastCalledWith(
      '/settlements/trip/trip/transactions/tx/confirm',
      { notes: 'ok', claimId: 'claim-1' },
      { headers: { 'Idempotency-Key': 'idem-2' } },
    );
  }
});

test('SET-01 / SYNC-03 retries keep the reviewed claim and distinct action identity', async () => {
  const post = jest.mocked(client.post);
  post.mockClear();
  await settlementsApi.confirmTransaction(
    'trip',
    'tx',
    undefined,
    'claim_original',
  );
  await settlementsApi.confirmTransaction(
    'trip',
    'tx',
    undefined,
    'claim_original',
  );
  await settlementsApi.rejectPayment(
    'trip',
    'tx',
    'not received',
    'claim_original',
  );
  await settlementsApi.confirmPayment('trip', 'tx', 'claim_replacement');
  expect(post.mock.calls[0]).toEqual(post.mock.calls[1]);
  expect(post.mock.calls[0][1]).toMatchObject({ claimId: 'claim_original' });
  expect(post.mock.calls[0][2]).toMatchObject({
    headers: { 'Idempotency-Key': 'settlement-confirm-claim_original' },
  });
  expect(post.mock.calls[2][2]).not.toEqual(post.mock.calls[0][2]);
  expect(post.mock.calls[3][2]).not.toEqual(post.mock.calls[0][2]);
  for (const action of ['confirm', 'reject']) {
    await expect(
      replaySettlement('trip', 'tx', 'durable', { action }, 'UPDATE'),
    ).rejects.toThrow(/Refresh/);
  }
  expect(post).toHaveBeenCalledTimes(4);
});
