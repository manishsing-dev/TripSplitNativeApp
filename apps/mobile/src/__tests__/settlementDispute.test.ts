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
