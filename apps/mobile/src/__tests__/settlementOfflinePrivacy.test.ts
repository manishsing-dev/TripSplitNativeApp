import {
  bindSyncAccount,
  getSessionEpoch,
  scopedDatabase,
} from '../db/sessionEpoch';
import type { ILocalDatabase, LocalSettlement } from '../db/database.interface';
import {
  stripOfflineSettlementLinks,
  sanitizeOfflineSettlementRecord,
} from '../utils/offlineSettlementPrivacy';
import { readLiveSettlementPaymentLink } from '../services/liveSettlementPaymentLink';
import { tripRevocationKey } from '../db/tripRevocation';

const mockGetMetadata = jest.fn(async (_key: string) => null as string | null);
const mockGetLink = jest.fn();
jest.mock('../db', () => ({
  getLocalDatabase: () => ({
    getSyncMetadata: (key: string) => mockGetMetadata(key),
  }),
}));
jest.mock('../services/api/settlements.api', () => ({
  settlementsApi: { getPaymentLink: (...args: any[]) => mockGetLink(...args) },
}));

const tripId = 'trip-fixture';
const txnId = 'transfer-fixture';
const review = { currency: 'INR' as const, amountMinor: 1000 };
const link = 'upi://pay?pa=fixture%40upi&am=10.00&cu=INR';
const otherLink = 'upi://pay?pa=changed%40upi&am=10.00&cu=INR';
const record: LocalSettlement = {
  tripId,
  transactionsJson: JSON.stringify([
    {
      _id: txnId,
      from: 'alice',
      to: 'bob',
      amountBase: 10,
      upiDeepLink: link,
      claimId: 'claim_fixture',
    },
    {
      _id: 'other',
      from: 'bob',
      to: 'carol',
      amountBase: 20,
      upiDeepLink: otherLink,
      status: 'pending',
    },
  ]),
  netBalancesJson: '{}',
  isFullySettled: false,
  updatedAt: '2026-01-01',
};
const ack = (upiDeepLink: string) => ({ success: true, data: { upiDeepLink } });
beforeEach(() => {
  bindSyncAccount('alice', true);
  mockGetMetadata.mockReset().mockResolvedValue(null);
  mockGetLink.mockReset();
});
afterEach(() => bindSyncAccount(null, true));

it('offline cache strips all actionable links without modifying participant identity, amounts, status, claim or source record', async () => {
  const raw = JSON.parse(record.transactionsJson);
  const safe = stripOfflineSettlementLinks(raw);
  expect(safe).toEqual([
    {
      _id: txnId,
      from: 'alice',
      to: 'bob',
      amountBase: 10,
      claimId: 'claim_fixture',
    },
    {
      _id: 'other',
      from: 'bob',
      to: 'carol',
      amountBase: 20,
      status: 'pending',
    },
  ]);
  expect(raw[0].upiDeepLink).toBe(link);
  expect(raw[1].upiDeepLink).toBe(otherLink);
  const safeRecord = sanitizeOfflineSettlementRecord(record);
  expect(safeRecord.netBalancesJson).toBe(record.netBalancesJson);
  expect(safeRecord.transactionsJson).not.toContain('upi:');

  const save = jest.fn(async () => {});
  const legacy = { ...record };
  const db = scopedDatabase(
    () =>
      ({
        getSyncMetadata: async () => null,
        getCanonicalTripId: async () => null,
        getSettlement: async () => legacy,
        saveSettlement: save,
      }) as unknown as ILocalDatabase,
  );
  expect(
    JSON.parse((await db.getSettlement(tripId))!.transactionsJson),
  ).toEqual(safe);
  await db.saveSettlement(record);
  expect(save).toHaveBeenCalledWith(safeRecord);
  expect(legacy.transactionsJson).toContain(link);
  expect(record.transactionsJson).toContain(otherLink);
  expect(() =>
    sanitizeOfflineSettlementRecord({ ...record, transactionsJson: '{}' }),
  ).toThrow();
});

it('only live authorized endpoint returns a valid same-session UPI link; changed review cannot be handed off', async () => {
  const epoch = getSessionEpoch();
  mockGetLink
    .mockResolvedValueOnce(ack(link))
    .mockResolvedValueOnce(ack(otherLink))
    .mockResolvedValueOnce(ack(link));
  await expect(
    readLiveSettlementPaymentLink(tripId, txnId, review, epoch),
  ).resolves.toEqual({ upiDeepLink: link });
  await expect(
    readLiveSettlementPaymentLink(tripId, txnId, review, epoch, link),
  ).rejects.toThrow('Payment changed');
  await expect(
    readLiveSettlementPaymentLink(tripId, txnId, review, epoch, link),
  ).resolves.toEqual({ upiDeepLink: link });
  expect(mockGetLink).toHaveBeenCalledTimes(3);
  expect(mockGetMetadata).toHaveBeenCalledWith(tripRevocationKey(tripId));
});

it('revoked or swapped account never requests old link; delayed response cannot return prior account data', async () => {
  const epoch = getSessionEpoch();
  mockGetMetadata.mockResolvedValueOnce('revoked');
  await expect(
    readLiveSettlementPaymentLink(tripId, txnId, review, epoch),
  ).rejects.toMatchObject({ statusCode: 403 });
  expect(mockGetLink).not.toHaveBeenCalled();
  let resolve!: (value: unknown) => void;
  mockGetLink.mockImplementationOnce(
    () =>
      new Promise(r => {
        resolve = r;
      }),
  );
  const delayed = readLiveSettlementPaymentLink(tripId, txnId, review, epoch);
  await Promise.resolve();
  await Promise.resolve();
  expect(mockGetLink).toHaveBeenCalledTimes(1);
  bindSyncAccount('bob', true);
  resolve(ack(link));
  await expect(delayed).rejects.toThrow('Offline account changed');
  await expect(
    readLiveSettlementPaymentLink(tripId, txnId, review, epoch, link),
  ).rejects.toThrow('Offline account changed');
  expect(mockGetLink).toHaveBeenCalledTimes(1);
});

it('revocation during live request and malformed response suppress link', async () => {
  mockGetMetadata.mockResolvedValueOnce(null).mockResolvedValueOnce('revoked');
  mockGetLink.mockResolvedValueOnce(ack(link));
  await expect(
    readLiveSettlementPaymentLink(tripId, txnId, review),
  ).rejects.toMatchObject({ statusCode: 403 });
  mockGetLink.mockResolvedValueOnce(ack('https://invalid.test'));
  await expect(
    readLiveSettlementPaymentLink(tripId, txnId, review),
  ).rejects.toThrow('UPI payment link unavailable');
});

it('current link must encode exact reviewed INR amount and unique fields', async () => {
  for (const invalid of [
    link.replace('am=10.00', 'am=11.00'),
    link.replace('cu=INR', 'cu=USD'),
    link + '&am=10.00',
    link.replace('am=10.00', 'am=10'),
  ]) {
    mockGetLink.mockResolvedValueOnce(ack(invalid));
    await expect(
      readLiveSettlementPaymentLink(tripId, txnId, review),
    ).rejects.toThrow('UPI payment link unavailable');
  }
});

it('unreviewed payment cannot dispatch even a read-only link request', async () => {
  await expect(
    readLiveSettlementPaymentLink(tripId, txnId, {
      currency: 'USD',
      amountMinor: 1000,
    } as any),
  ).rejects.toThrow('Payment review unavailable');
  expect(mockGetLink).not.toHaveBeenCalled();
});
