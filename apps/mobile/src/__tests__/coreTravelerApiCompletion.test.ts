import React from 'react';
const mockPlannerTokens = new Map<string, string>();
jest.mock('../core/storage/MMKVStorage', () => ({
  MMKVStorage: {
    getString: (k: string) => mockPlannerTokens.get(k),
    setItem: (k: string, v: string) => mockPlannerTokens.set(k, v),
    getObject: jest.fn(),
    setObject: jest.fn(),
    deleteItem: jest.fn(),
  },
}));
import { QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { renderHook, waitFor, act } from '@testing-library/react-native';

jest.mock('@op-engineering/op-sqlite', () => ({
  __esModule: true,
  open: jest.fn(() => ({
    execute: jest.fn(async () => ({ rows: { _array: [] } })),
    executeAsync: jest.fn(async () => ({ rows: [] })),
    close: jest.fn(),
  })),
}));

jest.mock('../utils/storage', () => ({
  storage: {
    getTokens: jest.fn(async () => ({
      accessToken: 'tok-test',
      refreshToken: 'ref-test',
    })),
    saveTokens: jest.fn(async () => {}),
  },
}));

jest.mock('../core/storage', () => ({
  SecureStorage: {
    getTokens: jest.fn(async () => ({
      accessToken: 'tok-test',
      refreshToken: 'ref-test',
    })),
    saveTokens: jest.fn(async () => {}),
    clearTokens: jest.fn(async () => {}),
  },
  MMKVStorage: {
    getString: jest.fn(),
    setString: jest.fn(),
  },
}));

import apiClient from '../services/api/client';
import coreApiClient from '../core/api/services/client';
import { uploadApi } from '../services/api/upload.api';
import { uploadApi as coreUploadApi } from '../core/api/services/upload.api';
import { tripsApi } from '../services/api/trips.api';
import { tripsApi as coreTripsApi } from '../core/api/services/trips.api';
import { settlementsApi } from '../services/api/settlements.api';
import { bindSyncAccount } from '../db/sessionEpoch';
import {
  useReceipts,
  useUpdateReceipt,
  useValidateReceiptExpense,
  useConvertReceiptToExpense,
} from '../hooks/useReceipts';
import {
  useUrgentChecklistItems,
  useUpcomingFlights,
  useExpiringDocuments,
  useValidateTripActivation,
  usePlanMutations,
} from '../hooks/useTravelPlan';
import {
  useSettlementHistory,
  useSettlement,
  useCalculateSettlement,
  useRetryPayment,
  usePaymentLink,
} from '../hooks/useSettlements';

function createWrapper() {
  const client = createTestQueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client }, children);
}

describe('Core Traveler Remaining API Contracts & Hooks', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  describe('Receipts API & Hooks', () => {
    it('calls PUT /receipts/:id and POST /receipts/validate in both client layers', async () => {
      const putSpy = jest.spyOn(apiClient, 'put').mockResolvedValue({
        success: true,
        data: { receipt: { receiptId: 'r1' } },
      } as any);
      const postSpy = jest.spyOn(apiClient, 'post').mockResolvedValue({
        success: true,
        data: { valid: true, duplicateDetected: false },
      } as any);
      const corePutSpy = jest
        .spyOn(coreApiClient, 'put')
        .mockResolvedValue({ success: true } as any);
      const corePostSpy = jest
        .spyOn(coreApiClient, 'post')
        .mockResolvedValue({ success: true } as any);

      await uploadApi.updateReceipt('r1', {
        status: 'REVIEWED',
        ocrData: { merchantName: 'Cafe Coffee Day', totalAmount: 420 },
      });
      expect(putSpy).toHaveBeenCalledWith('/receipts/r1', {
        status: 'REVIEWED',
        ocrData: { merchantName: 'Cafe Coffee Day', totalAmount: 420 },
      });

      await uploadApi.validateReceiptExpense({
        tripId: 'trip-1',
        amountMinor: 42000,
        currency: 'INR',
      });
      expect(postSpy).toHaveBeenCalledWith('/receipts/validate', {
        tripId: 'trip-1',
        amountMinor: 42000,
        currency: 'INR',
      });

      await coreUploadApi.updateReceipt('r1', { status: 'REVIEWED' });
      expect(corePutSpy).toHaveBeenCalledWith('/receipts/r1', {
        status: 'REVIEWED',
      });

      await coreUploadApi.validateReceiptExpense({ tripId: 'trip-1' });
      expect(corePostSpy).toHaveBeenCalledWith('/receipts/validate', {
        tripId: 'trip-1',
      });
    });

    it('runs useReceipts, useUpdateReceipt, useValidateReceiptExpense, and useConvertReceiptToExpense hooks', async () => {
      jest.spyOn(uploadApi, 'getReceipts').mockResolvedValue({
        success: true,
        data: { receipts: [{ receiptId: 'r1', status: 'COMPLETED' }] },
      } as any);
      jest.spyOn(uploadApi, 'updateReceipt').mockResolvedValue({
        success: true,
        data: { receipt: { receiptId: 'r1', status: 'REVIEWED' } },
      } as any);
      jest.spyOn(uploadApi, 'validateReceiptExpense').mockResolvedValue({
        success: true,
        data: { valid: true, duplicateDetected: false },
      } as any);
      jest.spyOn(uploadApi, 'convertToExpense').mockResolvedValue({
        success: true,
        data: { expenseData: { title: 'Receipt: Cafe' } },
      } as any);

      const wrapper = createWrapper();
      const { result: listHook } = renderHook(() => useReceipts(), { wrapper });
      await waitFor(() =>
        expect(listHook.current.data?.receipts?.[0]?.receiptId).toBe('r1'),
      );

      const { result: updateHook } = renderHook(() => useUpdateReceipt(), {
        wrapper,
      });
      await act(async () => {
        const res = await updateHook.current.mutateAsync({
          receiptId: 'r1',
          data: { status: 'REVIEWED' },
        });
        expect(res.receipt.status).toBe('REVIEWED');
      });

      const { result: validateHook } = renderHook(
        () => useValidateReceiptExpense(),
        { wrapper },
      );
      await act(async () => {
        const res = await validateHook.current.mutateAsync({
          tripId: 'trip-1',
          amountMinor: 1200,
        });
        expect(res.valid).toBe(true);
      });

      const { result: convertHook } = renderHook(
        () => useConvertReceiptToExpense(),
        { wrapper },
      );
      await act(async () => {
        const res = await convertHook.current.mutateAsync({
          receiptId: 'r1',
          tripId: 'trip-1',
        });
        expect(res.expenseData.title).toBe('Receipt: Cafe');
      });
    });
  });

  describe('Travel Planner Remaining APIs & Mutations', () => {
    it('calls planner urgent, upcoming, expiring, and validate-activation routes', async () => {
      const getSpy = jest
        .spyOn(apiClient, 'get')
        .mockResolvedValue({ status: 'success', data: [] } as any);
      const coreGetSpy = jest
        .spyOn(coreApiClient, 'get')
        .mockResolvedValue({ status: 'success', data: [] } as any);

      await tripsApi.getUrgentChecklistItems('t1');
      await tripsApi.getUpcomingFlights('t1');
      await tripsApi.getExpiringDocuments('t1');
      await tripsApi.validateTripActivation('t1');

      expect(getSpy).toHaveBeenCalledWith('/trips/t1/plan/checklist/urgent');
      expect(getSpy).toHaveBeenCalledWith('/trips/t1/plan/flights/upcoming');
      expect(getSpy).toHaveBeenCalledWith('/trips/t1/plan/documents/expiring');
      expect(getSpy).toHaveBeenCalledWith('/trips/t1/plan/validate-activation');

      await coreTripsApi.getUrgentChecklistItems('t1');
      await coreTripsApi.getUpcomingFlights('t1');
      await coreTripsApi.getExpiringDocuments('t1');
      await coreTripsApi.validateTripActivation('t1');

      expect(coreGetSpy).toHaveBeenCalledWith(
        '/trips/t1/plan/checklist/urgent',
      );
      expect(coreGetSpy).toHaveBeenCalledWith(
        '/trips/t1/plan/flights/upcoming',
      );
      expect(coreGetSpy).toHaveBeenCalledWith(
        '/trips/t1/plan/documents/expiring',
      );
      expect(coreGetSpy).toHaveBeenCalledWith(
        '/trips/t1/plan/validate-activation',
      );
    });

    it('hydrates planner query hooks and exposes addDocument/verifyDocument/completeTrip', async () => {
      bindSyncAccount('planner-aux-fixture', true);
      jest
        .spyOn(require('../db'), 'getLocalDatabase')
        .mockReturnValue({ getCanonicalTripId: async () => null });
      jest.spyOn(tripsApi, 'getUrgentChecklistItems').mockResolvedValue({
        status: 'success',
        data: [{ _id: 'c1', item: 'Print boarding pass' }],
      } as any);
      jest.spyOn(tripsApi, 'getUpcomingFlights').mockResolvedValue({
        status: 'success',
        data: [{ _id: 'f1', airline: 'IndiGo', flightNo: '6E-101' }],
      } as any);
      jest.spyOn(tripsApi, 'getExpiringDocuments').mockResolvedValue({
        status: 'success',
        data: [
          {
            _id: 'd1',
            name: 'Visa',
            type: 'visa',
            ownerUserId: 'planner-aux-fixture',
            isPrivate: true,
          },
        ],
      } as any);
      jest.spyOn(tripsApi, 'validateTripActivation').mockResolvedValue({
        status: 'success',
        data: {
          ready: false,
          issues: ['No itinerary days added'],
          warnings: [],
        },
      } as any);

      const wrapper = createWrapper();
      const { result: urgent } = renderHook(
        () => useUrgentChecklistItems('t1'),
        { wrapper },
      );
      const { result: flights } = renderHook(() => useUpcomingFlights('t1'), {
        wrapper,
      });
      const { result: docs } = renderHook(() => useExpiringDocuments('t1'), {
        wrapper,
      });
      const { result: validation } = renderHook(
        () => useValidateTripActivation('t1'),
        { wrapper },
      );
      const { result: mutations } = renderHook(() => usePlanMutations('t1'), {
        wrapper,
      });

      await waitFor(() => {
        expect(urgent.current.data).toHaveLength(1);
        expect(flights.current.data?.[0]?.flightNo).toBe('6E-101');
        expect(docs.current.data?.[0]?.name).toBe('Visa');
        expect(validation.current.data?.ready).toBe(false);
      });

      expect(typeof mutations.current.addDocument).toBe('function');
      expect(typeof mutations.current.verifyDocument).toBe('function');
      expect(typeof mutations.current.completeTrip).toBe('function');
      bindSyncAccount(null);
    });
  });

  describe('Settlement History, Export & Retry APIs', () => {
    it('WAK-36 recovers a failed history query with the confirmed installment', async () => {
      const entry = { action: 'partial_payment_confirmed', amount: 12.34 };
      jest
        .spyOn(settlementsApi, 'getSettlementHistory')
        .mockRejectedValueOnce(new Error('Unavailable'))
        .mockResolvedValueOnce({ success: true, data: [entry] } as any);
      const { result } = renderHook(
        () => useSettlementHistory('fixture-trip'),
        {
          wrapper: createWrapper(),
        },
      );
      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(result.current.data).toBeUndefined();
      await act(async () => {
        await result.current.refetch();
      });
      await waitFor(() => expect(result.current.data).toEqual([entry]));
      expect(result.current.isError).toBe(false);
    });

    it('WAK-SET-LOADING-001 rejects remote failure and malformed settlement payload before showing true zero', async () => {
      const tripId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
      const get = jest
        .spyOn(settlementsApi, 'getSettlement')
        .mockRejectedValueOnce(new Error('Unavailable'))
        .mockResolvedValueOnce({ success: true, data: {} } as any)
        .mockResolvedValueOnce({
          success: true,
          data: { settlement: null },
        } as any)
        .mockResolvedValueOnce({
          success: true,
          data: { settlement: { transactions: [] }, summary: {} },
        } as any)
        .mockResolvedValueOnce({
          success: true,
          data: {
            settlement: {
              tripId,
              baseCurrency: 'INR',
              isStale: false,
              transactions: [],
            },
            summary: {},
          },
        } as any);
      const { result } = renderHook(() => useSettlement(tripId), {
        wrapper: createWrapper(),
      });
      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(result.current.data).toBeUndefined();
      await act(async () => {
        await result.current.refetch();
      });
      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(result.current.data).toBeUndefined();
      await act(async () => {
        await result.current.refetch();
      });
      await waitFor(() => expect(result.current.data?.settlement).toBeNull());
      expect(result.current.isError).toBe(false);
      await act(async () => {
        await result.current.refetch();
      });
      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(result.current.data?.settlement).toBeNull();
      await act(async () => {
        await result.current.refetch();
      });
      await waitFor(() =>
        expect(result.current.data?.settlement.transactions).toEqual([]),
      );
      expect(get).toHaveBeenCalledTimes(5);
      jest
        .spyOn(settlementsApi, 'calculateSettlement')
        .mockRejectedValueOnce(new Error('Unavailable'));
      const calc = renderHook(() => useCalculateSettlement(), {
        wrapper: createWrapper(),
      });
      await act(async () => {
        await expect(calc.result.current.mutateAsync(tripId)).rejects.toThrow(
          'Unavailable',
        );
      });
    });

    it('does not interpret a failed or malformed history read as empty', async () => {
      jest
        .spyOn(settlementsApi, 'getSettlementHistory')
        .mockResolvedValueOnce({ success: false, data: [] } as any)
        .mockResolvedValueOnce({ success: true, data: {} } as any)
        .mockResolvedValueOnce({ success: true, data: [] } as any);
      const { result } = renderHook(
        () => useSettlementHistory('fixture-history'),
        { wrapper: createWrapper() },
      );
      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(result.current.data).toBeUndefined();
      await act(async () => {
        await result.current.refetch();
      });
      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(result.current.data).toBeUndefined();
      await act(async () => {
        await result.current.refetch();
      });
      await waitFor(() => expect(result.current.data).toEqual([]));
    });

    it('WAK-UPI-01 fetches a handoff link without posting a payment claim', async () => {
      bindSyncAccount('synthetic-payer', true);
      const tripId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
      const review = { currency: 'INR' as const, amountMinor: 1000 };
      const getSpy = jest.spyOn(apiClient, 'get').mockResolvedValue({
        success: true,
        data: { upiDeepLink: 'upi://pay?pa=test%40upi&am=10.00&cu=INR' },
      } as any);
      const postSpy = jest.spyOn(apiClient, 'post');
      const { result } = renderHook(() => usePaymentLink(), {
        wrapper: createWrapper(),
      });
      await act(async () => {
        expect(
          await result.current.mutateAsync({
            tripId,
            review,
            transactionId: 'txn-1',
          }),
        ).toEqual({ upiDeepLink: 'upi://pay?pa=test%40upi&am=10.00&cu=INR' });
      });
      expect(getSpy).toHaveBeenCalledWith(
        `/settlements/trip/${tripId}/transactions/txn-1/payment-link`,
      );
      expect(postSpy).not.toHaveBeenCalled();
      getSpy.mockRejectedValueOnce(new Error('Unavailable'));
      await act(async () => {
        await expect(
          result.current.mutateAsync({
            tripId,
            review,
            transactionId: 'txn-1',
          }),
        ).rejects.toThrow('Unavailable');
      });
      expect(postSpy).not.toHaveBeenCalled();
      bindSyncAccount(null);
    });

    it('wires useSettlementHistory, settlementsApi.exportSettlement, and useRetryPayment', async () => {
      jest.spyOn(settlementsApi, 'getSettlementHistory').mockResolvedValue({
        success: true,
        data: [
          { action: 'payment_confirmed', actorName: 'Manish', amount: 500 },
        ],
      } as any);
      jest.spyOn(settlementsApi, 'exportSettlement').mockResolvedValue({
        success: true,
        data: 'from,to,amount\nA,B,500',
      } as any);
      jest.spyOn(settlementsApi, 'retryPayment').mockResolvedValue({
        success: true,
        data: { upiDeepLink: 'upi://pay?pa=test@upi' },
      } as any);

      const wrapper = createWrapper();
      const { result: historyHook } = renderHook(
        () => useSettlementHistory('trip-1'),
        { wrapper },
      );
      await waitFor(() => expect(historyHook.current.data).toHaveLength(1));

      const exported = await settlementsApi.exportSettlement('trip-1', 'csv');
      expect(exported.data).toContain('from,to,amount');

      const { result: retryHook } = renderHook(() => useRetryPayment(), {
        wrapper,
      });
      await act(async () => {
        const res = await retryHook.current.mutateAsync({
          tripId: 'trip-1',
          transactionId: 'txn-1',
          review: { version: 1, claimId: null, currency: 'INR', balance: 100 },
        });
        expect(res.upiDeepLink).toBe('upi://pay?pa=test@upi');
      });
    });
  });
});
