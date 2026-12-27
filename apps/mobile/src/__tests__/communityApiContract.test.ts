import { communityApi } from '../services/api/community.api';

const mockPost = jest.fn(
  async (_route: string, _body: unknown, _config?: unknown) => ({
    success: true,
  }),
);
jest.mock('../services/api/client', () => ({
  __esModule: true,
  default: { post: (...args: any[]) => (mockPost as any)(...args) },
}));

it('uses the existing read-only preview route and sends the same exact reviewed clone body and UUID header', async () => {
  const selection = {
    startDate: '2027-01-01T12:00:00.000Z',
    groupSize: 2,
    includeBudgetExpenses: true,
    targetCurrency: 'KWD',
  };
  const reviewed = { ...selection, previewId: 'a'.repeat(64) };
  const operationId = '12345678-1234-4123-8123-123456789012';
  await communityApi.previewClone('synthetic-template', selection);
  await communityApi.cloneBlueprint(
    'synthetic-template',
    reviewed,
    operationId,
  );
  await communityApi.cloneBlueprint(
    'synthetic-template',
    reviewed,
    operationId,
  );
  expect(mockPost.mock.calls[0]).toEqual([
    '/community/blueprints/synthetic-template/preview',
    selection,
  ]);
  expect(mockPost.mock.calls[1]).toEqual([
    '/community/blueprints/synthetic-template/clone',
    reviewed,
    { headers: { 'Idempotency-Key': operationId } },
  ]);
  expect(mockPost.mock.calls[2]).toEqual(mockPost.mock.calls[1]);
  expect(reviewed).not.toHaveProperty('operationId');
});
