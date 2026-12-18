import client from '../core/api/services/client';
import { settlementsApi } from '../core/api/services/settlements.api';

jest.mock('../core/api/services/client', () => ({ post: jest.fn() }));

test('WAK-36 sends a default or supplied dispute reason', async () => {
  for (const reason of [undefined, 'Amount differs']) {
    await settlementsApi.disputePayment('trip', 'tx', reason);
    expect(client.post).toHaveBeenLastCalledWith(
      '/settlements/trip/trip/dispute',
      {
        transactionId: 'tx',
        reason: reason ?? 'Payment disputed by participant',
      },
    );
  }
});
