import { subscriptionApi } from '../services/api/subscription.api';
import apiClient from '../services/api/client';

jest.mock('../services/api/client', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));

describe('current subscription purchase deferral', () => {
  beforeEach(() => jest.clearAllMocks());

  it('blocks checkout and simulation clients without a backend request', async () => {
    await expect(subscriptionApi.createCheckout('pro')).rejects.toMatchObject({
      code: 'SUBSCRIPTION_CHECKOUT_DEFERRED',
      statusCode: 503,
    });
    await expect(subscriptionApi.simulatePurchase('pro')).rejects.toMatchObject(
      {
        code: 'SUBSCRIPTION_SIMULATION_DISABLED',
        statusCode: 403,
      },
    );
    expect(apiClient.post).not.toHaveBeenCalled();
  });

  it('keeps plan reads and existing subscription cancellation', async () => {
    jest.mocked(apiClient.get).mockResolvedValue({ success: true, data: {} });
    jest.mocked(apiClient.post).mockResolvedValue({ success: true, data: {} });
    await subscriptionApi.getPublicPlans();
    await subscriptionApi.getEntitlements();
    await subscriptionApi.cancelSubscription();
    expect(apiClient.get).toHaveBeenCalledWith('/subscription/plans');
    expect(apiClient.get).toHaveBeenCalledWith('/subscription/entitlements');
    expect(apiClient.post).toHaveBeenCalledTimes(1);
    expect(apiClient.post).toHaveBeenCalledWith('/subscription/cancel');
  });
});
