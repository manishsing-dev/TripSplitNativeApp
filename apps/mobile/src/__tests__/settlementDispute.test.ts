import { bindSyncAccount } from '../db/sessionEpoch';
import { settlementBodyFingerprint } from '../utils/settlementBodyFingerprint';
import { isSettlementOperationId } from '../services/settlementOperationIdentity';
import client from '../services/api/client';
import {
  settlementsApi,
  replaySettlement,
} from '../services/api/settlements.api';
import {
  settlementsApi as coreSettlementsApi,
  replaySettlement as coreReplaySettlement,
} from '../core/api/services/settlements.api';

let mockAccount = 'alice';
const mockReceipts = new Map<string, Map<string, string>>();
const mockMetadataWrites = jest.fn(async (key: string, value: string) => {
  const rows = mockReceipts.get(mockAccount) || new Map<string, string>();
  rows.set(key, value);
  mockReceipts.set(mockAccount, rows);
});
jest.mock('../db', () => ({
  getLocalDatabase: () => ({
    getSyncMetadata: async (key: string) =>
      mockReceipts.get(mockAccount)?.get(key) ?? null,
    setSyncMetadata: (key: string, value: string) =>
      mockMetadataWrites(key, value),
  }),
}));
const fixedUuid = '91f592b3-497b-4a9c-8694-4ebcc61ec091';
beforeEach(() => {
  mockAccount = 'alice';
  mockReceipts.clear();
  mockMetadataWrites.mockClear();
  bindSyncAccount('alice', true);
});
afterEach(() => bindSyncAccount(null, true));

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
    await api.confirmTransaction('trip', 'tx', 'ok', 'claim-1', fixedUuid);
    expect(client.post).toHaveBeenLastCalledWith(
      '/settlements/trip/trip/transactions/tx/confirm',
      { notes: 'ok', claimId: 'claim-1' },
      { headers: { 'Idempotency-Key': fixedUuid } },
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
  const key = (post.mock.calls[0][2] as any)?.headers?.['Idempotency-Key'];
  expect(isSettlementOperationId(key)).toBe(true);
  expect(post.mock.calls[2][2]).not.toEqual(post.mock.calls[0][2]);
  expect(post.mock.calls[3][2]).not.toEqual(post.mock.calls[0][2]);
  for (const action of ['confirm', 'reject']) {
    await expect(
      replaySettlement('trip', 'tx', fixedUuid, { action }, 'UPDATE'),
    ).rejects.toThrow(/Refresh/);
  }
  expect(post).toHaveBeenCalledTimes(4);
});

test('portable body fingerprint matches SHA256 test vectors, including UTF-8', () => {
  expect(settlementBodyFingerprint('abc')).toBe(
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
  const crypto = require('node:crypto');
  const text = 'Review ₹270 / 測試 / 🔒';
  expect(settlementBodyFingerprint(text)).toBe(
    crypto.createHash('sha256').update(text).digest('hex'),
  );
});

test('confirm/reject valid UUID receipts persist across uncertain response and same-account restart without raw note; body/claim/route/account rotate', async () => {
  const post = jest.mocked(client.post);
  post.mockReset();
  const note = 'Synthetic private note';
  post.mockRejectedValueOnce(
    Object.assign(Error('response lost'), { code: 'TIMEOUT' }),
  );
  await expect(
    settlementsApi.confirmTransaction('trip', 'tx', note, 'claim-a'),
  ).rejects.toThrow('response lost');
  const first = post.mock.calls[0];
  const firstKey = (first[2] as any).headers['Idempotency-Key'];
  expect(isSettlementOperationId(firstKey)).toBe(true);
  expect(mockReceipts.get('alice')?.size).toBe(1);
  expect(JSON.stringify([...mockReceipts.get('alice')!])).not.toContain(note);
  bindSyncAccount(null, true);
  bindSyncAccount('alice', true);
  post.mockResolvedValue({ success: true } as any);
  await settlementsApi.confirmTransaction('trip', 'tx', note, 'claim-a');
  expect(post.mock.calls[1]).toEqual(first);
  expect(mockMetadataWrites).toHaveBeenCalledTimes(1);
  await settlementsApi.confirmTransaction(
    'trip',
    'tx',
    'Changed note',
    'claim-a',
  );
  await settlementsApi.confirmTransaction('trip', 'tx', note, 'claim-b');
  await settlementsApi.confirmPayment('trip', 'tx', 'claim-a');
  await settlementsApi.rejectPayment(
    'trip',
    'tx',
    'Synthetic rejection reason',
    'claim-a',
  );
  const rejection = post.mock.calls[5];
  await settlementsApi.rejectPayment(
    'trip',
    'tx',
    'Synthetic rejection reason',
    'claim-a',
  );
  expect(post.mock.calls[6]).toEqual(rejection);
  expect(
    new Set(
      post.mock.calls
        .slice(0, 6)
        .map(c => (c[2] as any).headers['Idempotency-Key']),
    ).size,
  ).toBe(5);
  mockAccount = 'bob';
  bindSyncAccount('bob', true);
  await settlementsApi.confirmTransaction('trip', 'tx', note, 'claim-a');
  expect((post.mock.calls[7][2] as any).headers['Idempotency-Key']).not.toBe(
    firstKey,
  );
  expect(
    [...mockReceipts.get('bob')!.values()].every(isSettlementOperationId),
  ).toBe(true);
  const count = post.mock.calls.length;
  await expect(
    settlementsApi.confirmTransaction(
      'trip',
      'tx',
      note,
      'claim-a',
      'invalid-key',
    ),
  ).rejects.toMatchObject({ statusCode: 422 });
  expect(post.mock.calls.length).toBe(count);
});

test('reviewed revert sends exact claim/version and one UUID per review; malformed/mismatched acknowledgements cannot succeed', async () => {
  const post = jest.mocked(client.post);
  post.mockReset();
  const review = { claimId: 'claim-reviewed', version: 2 };
  post.mockRejectedValueOnce(
    Object.assign(Error('response lost'), { code: 'TIMEOUT' }),
  );
  await expect(
    settlementsApi.revertPayment('trip', 'tx', review),
  ).rejects.toThrow('response lost');
  post.mockResolvedValueOnce({
    success: true,
    data: { closedClaimId: 'replacement' },
  } as any);
  await expect(
    settlementsApi.revertPayment('trip', 'tx', review),
  ).rejects.toMatchObject({ code: 'SETTLEMENT_ACK_UNVERIFIED' });
  post.mockResolvedValueOnce({
    success: true,
    data: { closedClaimId: 'claim-reviewed' },
  } as any);
  await expect(
    settlementsApi.revertPayment('trip', 'tx', review),
  ).resolves.toMatchObject({ data: { closedClaimId: 'claim-reviewed' } });
  expect(post.mock.calls[0]).toEqual(post.mock.calls[1]);
  expect(post.mock.calls[0]).toEqual(post.mock.calls[2]);
  expect(post.mock.calls[0][1]).toEqual(review);
  expect(
    isSettlementOperationId(
      (post.mock.calls[0][2] as any).headers['Idempotency-Key'],
    ),
  ).toBe(true);
  post.mockResolvedValueOnce({
    success: true,
    data: { closedClaimId: null },
  } as any);
  await settlementsApi.revertPayment('trip', 'tx', {
    claimId: null,
    version: 3,
  });
  expect(post.mock.calls[3][1]).toEqual({ claimId: null, version: 3 });
  expect(post.mock.calls[3][2]).not.toEqual(post.mock.calls[0][2]);
  for (const bad of [
    { version: 2 },
    { claimId: 'claim-reviewed' },
    { claimId: null, version: 0 },
  ]) {
    await expect(
      settlementsApi.revertPayment('trip', 'tx', bad as any),
    ).rejects.toMatchObject({ statusCode: 422 });
  }
  expect(post.mock.calls).toHaveLength(4);
});

test('failed local receipt write or corrupt prior UUID never sends a payment with guessed identity', async () => {
  const post = jest.mocked(client.post);
  post.mockReset();
  mockMetadataWrites.mockRejectedValueOnce(Error('local storage unavailable'));
  await expect(
    settlementsApi.confirmTransaction('trip', 'tx', undefined, 'claim-a'),
  ).rejects.toThrow('local storage unavailable');
  expect(post).not.toHaveBeenCalled();
  post.mockResolvedValueOnce({ success: true } as any);
  await settlementsApi.confirmTransaction('trip', 'tx', undefined, 'claim-a');
  const stored = mockReceipts.get('alice')!;
  stored.set([...stored.keys()][0]!, 'corrupt-token');
  await expect(
    settlementsApi.confirmTransaction('trip', 'tx', undefined, 'claim-a'),
  ).rejects.toMatchObject({ statusCode: 422 });
  expect(post).toHaveBeenCalledTimes(1);
});

test('even an explicit UUID cannot dispatch a reviewed payment without an active account', async () => {
  const post = jest.mocked(client.post);
  post.mockReset();
  bindSyncAccount(null, true);
  await expect(
    settlementsApi.confirmTransaction(
      'trip',
      'tx',
      undefined,
      'claim-a',
      fixedUuid,
    ),
  ).rejects.toMatchObject({ statusCode: 422 });
  expect(post).not.toHaveBeenCalled();
});
