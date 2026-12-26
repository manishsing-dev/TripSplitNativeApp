import React from 'react';

import { bindSyncAccount } from '../db/sessionEpoch';
jest.mock('../db', () => jest.requireActual('../db/index.web'));
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from '../../test-utils/queryClient';

jest.mock('react-native-reanimated', () => {
  const ReactMock = require('react');
  const { View, Pressable } = require('react-native');
  return {
    __esModule: true,
    default: {
      View: ({ children, style, ...rest }: any) =>
        ReactMock.createElement(View, { style, ...rest }, children),
      createAnimatedComponent:
        (Comp: any) =>
        ({ children, style, ...rest }: any) =>
          ReactMock.createElement(
            Comp || Pressable,
            { style, ...rest },
            children,
          ),
    },
    useSharedValue: (v: number) => ({ value: v }),
    useAnimatedStyle: (fn: () => any) => fn(),
    useReducedMotion: () => false,
    withTiming: (v: number) => v,
    withSpring: (v: number) => v,
  };
});

jest.mock('expo-linear-gradient', () => {
  const ReactMock = require('react');
  const { View } = require('react-native');
  return {
    LinearGradient: ({ children, style, ...rest }: any) =>
      ReactMock.createElement(View, { style, ...rest }, children),
  };
});

jest.mock('@op-engineering/op-sqlite', () => ({
  __esModule: true,
  open: jest.fn(() => ({
    execute: jest.fn(async () => ({ rows: { _array: [] } })),
    executeAsync: jest.fn(async () => ({ rows: [] })),
    close: jest.fn(),
  })),
}));

jest.mock('react-native-permissions', () => ({
  __esModule: true,
  PERMISSIONS: {
    IOS: { LOCATION_WHEN_IN_USE: 'ios.permission.LOCATION_WHEN_IN_USE' },
    ANDROID: {
      ACCESS_FINE_LOCATION: 'android.permission.ACCESS_FINE_LOCATION',
    },
  },
  RESULTS: {
    GRANTED: 'granted',
    DENIED: 'denied',
    BLOCKED: 'blocked',
    LIMITED: 'limited',
    UNAVAILABLE: 'unavailable',
  },
  request: jest.fn(async () => 'denied'),
  check: jest.fn(async () => 'denied'),
}));

jest.mock('@react-native-vector-icons/lucide', () => {
  const ReactMock = require('react');
  const { Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ name }: any) => ReactMock.createElement(Text, null, name),
  };
});

jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (k: string) => store.get(k) ?? null),
      setItem: jest.fn(async (k: string, v: string) => {
        store.set(k, v);
      }),
      removeItem: jest.fn(async (k: string) => {
        store.delete(k);
      }),
      multiRemove: jest.fn(async (keys: string[]) => {
        keys.forEach(k => store.delete(k));
      }),
      clear: jest.fn(async () => {
        store.clear();
      }),
    },
  };
});

import { toastConfig } from '../components/common/ToastConfig';
import apiClient, { clearApiResponseCache } from '../services/api/client';
import { locationApi } from '../services/api/location.api';
import {
  sanitizeMoneyInput,
  parsePercentageInput,
  validateExpenseAmount,
  validateAndBuildSplitPayload,
  captureCurrentExpenseLocation,
  formatExpenseLocationLabel,
} from '../utils/expenseFormValidation';
import * as LocationShim from '../shims/expo-location';
import { ExpenseRepository } from '../repositories/expense.repository';
import { TripRepository } from '../repositories/trip.repository';
import { WebDatabaseAdapter } from '../db/web.adapter';
import { SyncEngine } from '../sync/syncEngine';
import { SyncQueueManager } from '../sync/syncQueue';
import { useLocationService } from '../hooks/useLocationService';
import { tripsApi } from '../services/api/trips.api';
import { expensesApi } from '../services/api/expenses.api';

jest.mock('../utils/storage', () => ({
  storage: {
    getTokens: jest.fn(async () => ({
      accessToken: 'tok-123',
      refreshToken: 'ref-123',
    })),
    saveTokens: jest.fn(async () => {}),
  },
}));

describe('TripSplit Stability, Validation & Sync Regression Suite', () => {
  let fixture = 0;
  beforeEach(() => {
    bindSyncAccount('fixture' + ++fixture);
    clearApiResponseCache();
    jest.restoreAllMocks();
  });

  afterEach(() => bindSyncAccount(null));

  describe('Account-scoped reconciliation', () => {
    it('does not continue a trip batch into a new account after a delayed queue read fails', async () => {
      const repo = new TripRepository();
      const db = {
        getPendingSyncQueue: jest.fn(async () => {
          await Promise.resolve();
          bindSyncAccount('different-trip-account');
          throw new Error('Offline account changed');
        }),
        saveTrip: jest.fn(),
        saveTripMembers: jest.fn(),
      };
      (repo as any).db = db;
      await expect(
        repo.reconcileServerTrips([
          { _id: 'old-account-trip', title: 'Synthetic trip', stops: [{}] },
        ] as any),
      ).rejects.toThrow('Offline account changed');
      expect(db.saveTrip).not.toHaveBeenCalled();
      expect(db.saveTripMembers).not.toHaveBeenCalled();
    });

    it('does not write the second expense in a batch after the first leased write changes account', async () => {
      const repo = new ExpenseRepository();
      const db = {
        saveExpense: jest.fn(async () => {
          await Promise.resolve();
          bindSyncAccount('different-expense-account');
        }),
      };
      (repo as any).db = db;
      const expense = {
        tripId: 'old-account-trip',
        title: 'Synthetic expense',
        amountLocal: 10,
        amountBase: 10,
        localCurrency: 'INR',
        baseCurrency: 'INR',
        splits: [],
      };
      await expect(
        repo.reconcileServerExpenses('old-account-trip', [
          { ...expense, _id: 'first-expense' },
          { ...expense, _id: 'second-expense' },
        ] as any),
      ).rejects.toThrow('Offline account changed');
      expect(db.saveExpense).toHaveBeenCalledTimes(1);
      expect(db.saveExpense).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'first-expense' }),
        [],
      );
    });
  });

  describe('1. Toast Warning Configuration & Error Normalization', () => {
    it('defines custom handlers for success, error, warning, and info in toastConfig', () => {
      expect(typeof toastConfig.success).toBe('function');
      expect(typeof toastConfig.error).toBe('function');
      expect(typeof toastConfig.warning).toBe('function');
      expect(typeof toastConfig.info).toBe('function');
    });

    it('includes OverlayRoot wiring Toast with toastConfig prop', () => {
      const fs = require('fs');
      const path = require('path');
      const src = fs.readFileSync(
        path.resolve(
          (process as any).cwd(),
          'src/app/bootstrap/OverlayRoot.tsx',
        ),
        'utf8',
      );
      expect(src).toContain('config={toastConfig}');
    });

    it('shares canonical queryClient singleton from QueryProvider in ProviderComposer', () => {
      const fs = require('fs');
      const path = require('path');
      const src = fs.readFileSync(
        path.resolve(
          (process as any).cwd(),
          'src/app/bootstrap/ProviderComposer.tsx',
        ),
        'utf8',
      );
      expect(src).toContain('<QueryProvider>');
      expect(src).not.toContain('new QueryClient(');
    });

    it('surfaces backend Zod errors array details inside normalized ApiError', async () => {
      const internalAxios = (apiClient as any).client;
      internalAxios.defaults.adapter = async (cfg: any) => {
        const err: any = new Error('Request failed with status code 400');
        err.config = cfg;
        err.response = {
          status: 400,
          data: {
            success: false,
            message: 'Validation failed',
            errors: [
              { field: 'title', message: 'Expense title cannot be empty' },
            ],
          },
          headers: {},
          config: cfg,
        };
        throw err;
      };

      await expect(
        apiClient.patch('/expenses/507f1f77bcf86cd799439011', { title: '' }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'title: Expense title cannot be empty',
      });
    });
  });

  describe('2. Expense Amount, Precision & Split Validation', () => {
    it('sanitizes money input to digits and at most 2 decimal places', () => {
      expect(sanitizeMoneyInput('12a3.4567')).toBe('123.45');
      expect(sanitizeMoneyInput('99..5.1')).toBe('99.51');
    });

    it('rejects empty, zero, negative, and >2 decimal expense amounts', () => {
      expect(validateExpenseAmount('').valid).toBe(false);
      expect(validateExpenseAmount('0').valid).toBe(false);
      expect(validateExpenseAmount('10.123').valid).toBe(false);
      expect(validateExpenseAmount('250.50')).toEqual({
        valid: true,
        value: 250.5,
      });
    });

    it('validates percentage splits (100% total) and omits 0% members', () => {
      const bad = validateAndBuildSplitPayload({
        splitMethod: 'percentage',
        amountLocal: 100,
        members: [
          { userId: 'u1', percentage: 60 },
          { userId: 'u2', percentage: 30 },
        ],
      });
      expect(bad.valid).toBe(false);

      const good = validateAndBuildSplitPayload({
        splitMethod: 'percentage',
        amountLocal: 100,
        members: [
          { userId: 'u1', percentage: 60 },
          { userId: 'u2', percentage: 40 },
          { userId: 'u3', percentage: 0 },
        ],
      });
      expect(good.valid).toBe(true);
      if (good.valid) {
        expect(good.split.members).toHaveLength(2);
      }
    });

    it.each([
      [-10, 110],
      [70, 20],
      [90, 90],
      [99.99, 0],
      [100.01, 0],
      [Number.NaN, 100],
      [Infinity, 0],
      [33.333, 66.667],
    ])('blocks invalid percentage pair %s / %s', (left, right) => {
      expect(
        validateAndBuildSplitPayload({
          splitMethod: 'percentage',
          amountLocal: 100,
          members: [
            { userId: 'a', percentage: left },
            { userId: 'b', percentage: right },
          ],
        }).valid,
      ).toBe(false);
    });

    it.each([
      [70, 30],
      [33.33, 66.67],
    ])(
      'accepts exact percentage pair %s / %s and strips draft text',
      (left, right) => {
        const result = validateAndBuildSplitPayload({
          splitMethod: 'percentage',
          amountLocal: 100,
          members: [
            { userId: 'a', percentageInput: String(left) },
            { userId: 'b', percentageInput: String(right) },
          ],
        });
        expect(result).toEqual({
          valid: true,
          split: {
            method: 'percentage',
            members: [
              { userId: 'a', percentage: left },
              { userId: 'b', percentage: right },
            ],
          },
        });
      },
    );

    it('preserves decimal text and rejects invalid pasted input rather than clamping or truncating it', () => {
      for (const raw of [
        '-10',
        '110',
        '100.01',
        '33.333',
        '40abc',
        '',
        '33.',
      ]) {
        expect(parsePercentageInput(raw)).toBeUndefined();
        expect(
          validateAndBuildSplitPayload({
            splitMethod: 'percentage',
            amountLocal: 100,
            members: [
              { userId: 'a', percentageInput: raw, percentage: 0 },
              { userId: 'b', percentage: 100 },
            ],
          }).valid,
        ).toBe(false);
      }
      expect(parsePercentageInput('33.33')).toBe(33.33);
      expect(parsePercentageInput('66.67')).toBe(66.67);
    });

    it('validates exact split amounts against total minor units', () => {
      const mismatch = validateAndBuildSplitPayload({
        splitMethod: 'exact',
        amountLocal: 100,
        members: [
          { userId: 'u1', amountLocal: 50 },
          { userId: 'u2', amountLocal: 49.5 },
        ],
      });
      expect(mismatch.valid).toBe(false);

      const exact = validateAndBuildSplitPayload({
        splitMethod: 'exact',
        amountLocal: 100,
        members: [
          { userId: 'u1', amountLocal: 33.34 },
          { userId: 'u2', amountLocal: 66.66 },
        ],
      });
      expect(exact.valid).toBe(true);
    });
  });

  describe('3. Location Shim, Permission Failures & Offline Reverse Geocode', () => {
    it('never fabricates (0, 0) coordinates when location provider is unavailable', async () => {
      await expect(LocationShim.getCurrentPositionAsync()).rejects.toThrow();
    });

    it('returns actionable error when permission is permanently denied without throwing', async () => {
      jest
        .spyOn(LocationShim, 'getForegroundPermissionsAsync')
        .mockResolvedValue({
          status: 'denied',
          granted: false,
          canAskAgain: false,
        });
      jest
        .spyOn(LocationShim, 'requestForegroundPermissionsAsync')
        .mockResolvedValue({
          status: 'denied',
          granted: false,
          canAskAgain: false,
        });

      const res = await captureCurrentExpenseLocation();
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.reason).toBe('permission_blocked');
      }
    });

    it('keeps GPS coordinates with source="gps" even when reverse geocoding fails offline', async () => {
      jest
        .spyOn(LocationShim, 'getForegroundPermissionsAsync')
        .mockResolvedValue({
          status: 'granted',
          granted: true,
          canAskAgain: true,
        });
      jest.spyOn(LocationShim, 'getCurrentPositionAsync').mockResolvedValue({
        coords: {
          latitude: 15.2993,
          longitude: 74.124,
          altitude: null,
          accuracy: 12,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
        },
        timestamp: Date.now(),
      });
      jest
        .spyOn(locationApi, 'getLocationInfo')
        .mockRejectedValue(new Error('Network offline'));

      const res = await captureCurrentExpenseLocation();
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.location).toEqual({
          latitude: 15.2993,
          longitude: 74.124,
          source: 'gps',
        });
        expect(formatExpenseLocationLabel(res.location)).toContain('15.2993');
        expect(formatExpenseLocationLabel(res.location)).toContain('(GPS)');
      }
    });
  });

  describe('4. Local Expense Lifecycle, Exact amountLocal Splits & Location Persistence', () => {
    it('ARCH-03: offline persisted split base totals conserve converted minor units', () => {
      const repository = new ExpenseRepository() as any;
      const splits = repository.computeLocalSplits(
        'fixture-expense',
        'JPY',
        0.005,
        3,
        2,
        'u1',
        'Alice',
        { method: 'equal', memberIds: ['u1', 'u2', 'u3'] },
        [],
      );
      expect(splits.map((split: any) => split.amountMinor)).toEqual([1, 1, 1]);
      expect(splits.map((split: any) => split.amountBaseMinor)).toEqual([
        1, 1, 0,
      ]);
    });

    it('creates, updates, preserves location/tags, rejects empty title, and rolls back snapshots', async () => {
      const db = new WebDatabaseAdapter(`tripsplit_fixture${fixture}.db`);
      await db.initialize();
      await db.saveTrip({
        id: 'trip-1',
        title: 'Goa',
        status: 'active',
        baseCurrency: 'INR',
        totalBudgetMinor: 100000,
        totalSpentMinor: 0,
        rawJson: JSON.stringify({
          stops: [{ _id: 'stop-goa', currency: 'INR', currentExchangeRate: 1 }],
        }),
        syncStatus: 'SYNCED',
        updatedAt: new Date().toISOString(),
      });
      await db.saveTripMembers('trip-1', [
        {
          tripId: 'trip-1',
          userId: 'u1',
          displayName: 'Alice',
          role: 'admin',
          isActive: true,
          totalPaidMinor: 0,
          totalOwesMinor: 0,
        },
        {
          tripId: 'trip-1',
          userId: 'u2',
          displayName: 'Bob',
          role: 'member',
          isActive: true,
          totalPaidMinor: 0,
          totalOwesMinor: 0,
        },
      ]);

      const repo = new ExpenseRepository();
      (repo as any).db = db;

      await expect(
        repo.createExpenseLocally(
          {
            tripId: 'trip-1',
            title: '   ',
            category: 'food',
            amountLocal: 100,
            paidBy: 'u1',
            date: new Date().toISOString(),
            split: { method: 'equal', memberIds: ['u1', 'u2'] },
          },
          false,
        ),
      ).rejects.toThrow('Expense title is required');

      const created = await repo.createExpenseLocally(
        {
          tripId: 'trip-1',
          title: 'Seafood Dinner',
          stopId: 'stop-goa',
          currency: 'INR',
          expectedStopRate: {
            localCurrency: 'INR',
            baseCurrency: 'INR',
            exchangeRate: 1,
          },
          category: 'food',
          amountLocal: 300,
          paidBy: 'u1',
          date: new Date().toISOString(),
          location: {
            latitude: 15.5,
            longitude: 73.8,
            name: 'Anjuna Beach',
            source: 'manual',
          },
          tags: ['dinner'],
          split: {
            method: 'exact',
            members: [
              { userId: 'u1', amountLocal: 200 },
              { userId: 'u2', amountLocal: 100 },
            ],
          },
        },
        false,
      );

      expect(created.splits?.find(s => s.userId === 'u1')?.amountLocal).toBe(
        200,
      );
      expect(created.location?.name).toBe('Anjuna Beach');
      expect(created.tags).toEqual(['dinner']);

      await expect(
        repo.updateExpenseLocally(
          created._id,
          { title: '  ' },
          { enqueueSync: false },
        ),
      ).rejects.toThrow('Expense title cannot be empty');

      const { previousSnapshot } = await repo.updateExpenseLocally(
        created._id,
        { title: 'Updated Dinner' },
        { enqueueSync: false },
      );

      const afterUpdate = await repo.getExpenseById(created._id);
      expect(afterUpdate?.title).toBe('Updated Dinner');
      expect(afterUpdate?.location?.latitude).toBe(15.5);

      if (previousSnapshot) {
        await repo.restoreLocalSnapshot(
          previousSnapshot.expense,
          previousSnapshot.splits,
        );
      }
      const reverted = await repo.getExpenseById(created._id);
      expect(reverted?.title).toBe('Seafood Dinner');
    });
  });

  describe('5. SyncEngine 4xx Conflict Non-Retry & useLocationService Stability', () => {
    it('marks 4xx client validation sync failures as CONFLICT instead of retrying endlessly', async () => {
      const db = new WebDatabaseAdapter(`tripsplit_fixture${fixture}.db`);
      await db.initialize();
      const queue = new SyncQueueManager();
      (queue as any).db = db;

      const engine = new SyncEngine();
      (engine as any).db = db;

      await db.saveTrip({
        id: '507f1f77bcf86cd799439011',
        title: 'Trip',
        status: 'active',
        baseCurrency: 'INR',
        totalBudgetMinor: 0,
        totalSpentMinor: 0,
        syncStatus: 'SYNCED',
        updatedAt: new Date().toISOString(),
      });

      const op = await db.enqueueSync({
        clientOperationId: 'op-bad-1',
        entityType: 'expense',
        entityId: 'exp-local-1',
        parentId: '507f1f77bcf86cd799439011',
        operationType: 'CREATE',
        payloadJson: JSON.stringify({
          tripId: '507f1f77bcf86cd799439011',
          title: '',
          stopId: '65f000000000000000000777',
          currency: 'INR',
          expectedStopRate: {
            localCurrency: 'INR',
            baseCurrency: 'INR',
            exchangeRate: 1,
          },
          amountLocal: 100,
        }),
      });

      jest.spyOn(expensesApi, 'create').mockRejectedValue({
        statusCode: 400,
        message: 'title: Expense title is required',
      });
      jest
        .spyOn(tripsApi, 'getMyTrips')
        .mockResolvedValue({ data: { trips: [] } } as any);

      // Force sync queue lookup on our isolated db instance
      const origQueueItems = await db.getPendingSyncQueue(true);
      expect(origQueueItems).toHaveLength(1);

      const spyGetPending = jest
        .spyOn(SyncQueueManager.prototype, 'getPendingOperations')
        .mockImplementation(() => db.getPendingSyncQueue(true));
      const spyMarkConflict = jest
        .spyOn(SyncQueueManager.prototype, 'markConflict')
        .mockImplementation((id, error) =>
          db.updateSyncQueueItem(id, { status: 'CONFLICT', lastError: error }),
        );
      const spyMarkSyncing = jest
        .spyOn(SyncQueueManager.prototype, 'markSyncing')
        .mockImplementation(id =>
          db.updateSyncQueueItem(id, { status: 'SYNCING' }),
        );

      const res = await engine.pushPendingChanges(true);
      expect(res.conflicts).toBe(1);
      expect(spyMarkConflict).toHaveBeenCalledWith(
        op.id,
        'title: Expense title is required',
      );

      spyGetPending.mockRestore();
      spyMarkConflict.mockRestore();
      spyMarkSyncing.mockRestore();
    });

    it('keeps useLocationService.getSupportedCountries callback identity stable and unwraps response.data', async () => {
      jest.spyOn(locationApi, 'getSupportedCountries').mockResolvedValue({
        success: true,
        data: [{ code: 'IN', name: 'India', currency: 'INR', emoji: '🇮🇳' }],
      } as any);

      const qc = createTestQueryClient();
      const wrapper = ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={qc}>{children}</QueryClientProvider>
      );

      const { result } = renderHook(() => useLocationService(), { wrapper });
      const initialCallback = result.current.getSupportedCountries;

      let loaded: any[] = [];
      await act(async () => {
        loaded = await result.current.getSupportedCountries();
      });

      await waitFor(() => {
        expect(loaded).toHaveLength(1);
        expect(loaded[0].code).toBe('IN');
      });
      expect(result.current.getSupportedCountries).toBe(initialCallback);
    });
  });

  describe('6. Offline Trip/Stop/Expense Delete & Dependency Remap', () => {
    it('does not drop trip or expense DELETE ops on 5xx failure and executes archiveTrip on trip DELETE', async () => {
      const db = new WebDatabaseAdapter(`tripsplit_fixture${fixture}.db`);
      await db.clearUserData();
      await db.initialize();

      const engine = new SyncEngine();
      (engine as any).db = db;

      const tripDelOp = await db.enqueueSync({
        clientOperationId: 'op-del-trip-1',
        entityType: 'trip',
        entityId: 'trip_del_1',
        operationType: 'DELETE',
        payloadJson: JSON.stringify({ tripId: 'trip_del_1', permanent: false }),
      });
      const expDelOp = await db.enqueueSync({
        clientOperationId: 'op-del-exp-1',
        entityType: 'expense',
        entityId: 'exp_del_1',
        operationType: 'DELETE',
        payloadJson: JSON.stringify({ expenseId: 'exp_del_1' }),
      });

      const archiveTripSpy = jest
        .spyOn(tripsApi, 'archiveTrip')
        .mockRejectedValueOnce({
          statusCode: 503,
          message: 'Service unavailable',
        })
        .mockResolvedValueOnce({ success: true } as any);
      const archiveExpSpy = jest
        .spyOn(expensesApi, 'archiveExpense')
        .mockRejectedValueOnce({ statusCode: 404, message: 'Already deleted' });

      const spyGetPending = jest
        .spyOn(SyncQueueManager.prototype, 'getPendingOperations')
        .mockImplementation(() => db.getPendingSyncQueue(true));
      const spyMarkFailed = jest
        .spyOn(SyncQueueManager.prototype, 'markFailed')
        .mockImplementation((id, retry, error) =>
          db.updateSyncQueueItem(id, {
            status: 'FAILED',
            retryCount: retry + 1,
            lastError: error,
          }),
        );
      const spyMarkSuccess = jest
        .spyOn(SyncQueueManager.prototype, 'markSuccess')
        .mockImplementation(id => db.removeSyncQueueItem(id));
      const spyMarkSyncing = jest
        .spyOn(SyncQueueManager.prototype, 'markSyncing')
        .mockImplementation(id =>
          db.updateSyncQueueItem(id, { status: 'SYNCING' }),
        );

      const firstPass = await engine.pushPendingChanges(true);
      expect(archiveTripSpy).toHaveBeenCalledTimes(1);
      expect(archiveTripSpy).toHaveBeenCalledWith(
        'trip_del_1',
        tripDelOp.clientOperationId,
      );
      expect(spyMarkFailed).toHaveBeenCalledWith(
        tripDelOp.id,
        0,
        'Service unavailable',
      );
      expect(archiveExpSpy).toHaveBeenCalledWith(
        'exp_del_1',
        expDelOp.clientOperationId,
      );
      expect(spyMarkSuccess).toHaveBeenCalledWith(expDelOp.id);
      expect(firstPass.pushedCount).toBe(1);

      const secondPass = await engine.pushPendingChanges(true);
      expect(secondPass.pushedCount).toBe(1);
      expect(spyMarkSuccess).toHaveBeenCalledWith(tripDelOp.id);

      spyGetPending.mockRestore();
      spyMarkFailed.mockRestore();
      spyMarkSuccess.mockRestore();
      spyMarkSyncing.mockRestore();
    });

    it('retains exact reviewed foreign expense, preserves historical edits and conflict receipt without repricing', async () => {
      const db = new WebDatabaseAdapter(`tripsplit_review_${fixture}.db`);
      await db.clearUserData();
      await db.initialize();
      const stopId = '65f000000000000000000777';
      const tripId = '65f000000000000000000778';
      const raw = (rate: number) =>
        JSON.stringify({
          _id: tripId,
          baseCurrency: 'INR',
          stops: [{ _id: stopId, currency: 'IDR', currentExchangeRate: rate }],
        });
      await db.saveTrip({
        id: tripId,
        title: 'Synthetic',
        status: 'active',
        baseCurrency: 'INR',
        totalBudgetMinor: 99999,
        totalSpentMinor: 0,
        syncStatus: 'SYNCED',
        updatedAt: new Date().toISOString(),
        rawJson: raw(0.005),
      });
      await db.saveTripMembers(
        tripId,
        ['u1', 'u2'].map(userId => ({
          tripId,
          userId,
          displayName: userId,
          role: 'member',
          isActive: true,
          totalPaidMinor: 0,
          totalOwesMinor: 0,
        })),
      );
      const repo = new ExpenseRepository();
      (repo as any).db = db;
      const enqueue = jest
        .spyOn(SyncQueueManager.prototype, 'enqueue')
        .mockImplementation(
          (
            clientOperationId,
            entityType,
            entityId,
            operationType,
            payload,
            parentId,
          ) =>
            db.enqueueSync({
              clientOperationId,
              entityType,
              entityId,
              operationType,
              payloadJson: JSON.stringify(payload),
              parentId,
            }),
        );
      const mark = jest
        .spyOn(SyncQueueManager.prototype, 'markConflict')
        .mockImplementation((id, lastError) =>
          db.updateSyncQueueItem(id, { status: 'CONFLICT', lastError }),
        );
      try {
        const data = {
          tripId,
          stopId,
          title: 'Synthetic foreign',
          category: 'food',
          amountLocal: 20000,
          currency: 'IDR',
          expectedStopRate: {
            localCurrency: 'IDR',
            baseCurrency: 'INR',
            exchangeRate: 0.005,
          },
          paidBy: 'u1',
          date: new Date().toISOString(),
          split: { method: 'equal', memberIds: ['u1', 'u2'] },
        };
        await expect(
          repo.createExpenseLocally(
            {
              ...data,
              expectedStopRate: { ...data.expectedStopRate, exchangeRate: 1 },
            },
            false,
          ),
        ).rejects.toMatchObject({ code: 'EXPENSE_RATE_REVIEW_REQUIRED' });
        expect(await db.getExpenses(tripId)).toHaveLength(0);
        expect(await db.getPendingSyncQueue(true)).toHaveLength(0);
        const created = await repo.createExpenseLocally(data, false);
        expect(created).toMatchObject({
          localCurrency: 'IDR',
          baseCurrency: 'INR',
          exchangeRateUsed: 0.005,
          amountLocal: 20000,
          amountBase: 100,
        });
        const item = (await db.getPendingSyncQueue(true))[0]!;
        const payload = JSON.parse(item.payloadJson);
        expect(payload).toMatchObject({
          stopId,
          expectedStopRate: data.expectedStopRate,
          currency: 'IDR',
        });
        expect(payload).not.toHaveProperty('baseCurrency');
        expect(payload).not.toHaveProperty('exchangeRateUsed');
        await db.saveTrip({ id: tripId, rawJson: raw(0.006) });
        await repo.updateExpenseLocally(
          created._id,
          { notes: 'Notes only' },
          { enqueueSync: false },
        );
        expect(await db.getExpenseById(created._id)).toMatchObject({
          amountMinor: 2000000,
          amountBaseMinor: 10000,
          exchangeRateUsed: 0.005,
        });
        await repo.updateExpenseLocally(
          created._id,
          { amountLocal: 10000 },
          { enqueueSync: false },
        );
        expect(await db.getExpenseById(created._id)).toMatchObject({
          amountMinor: 1000000,
          amountBaseMinor: 5000,
          exchangeRateUsed: 0.005,
        });
        await db.updateExpense(created._id, { exchangeRateUsed: 1 });
        await expect(
          repo.updateExpenseLocally(
            created._id,
            { amountLocal: 20000 },
            { enqueueSync: false },
          ),
        ).rejects.toMatchObject({ code: 'EXPENSE_RATE_REVIEW_REQUIRED' });
        await repo.updateExpenseLocally(
          created._id,
          { notes: 'Legacy note' },
          { enqueueSync: false },
        );
        expect(await db.getExpenseById(created._id)).toMatchObject({
          amountBaseMinor: 5000,
          exchangeRateUsed: 1,
        });
        await repo.flagExpenseRateConflict(created._id, item.clientOperationId);
        const conflict = (await db.getConflictSyncQueue())[0]!;
        expect(conflict.payloadJson).toBe(item.payloadJson);
        expect(conflict.lastError).toMatch(/^EXPENSE_RATE_REVIEW_REQUIRED:/);
        expect(await db.getExpenseById(created._id)).toMatchObject({
          syncStatus: 'CONFLICT',
        });
        await expect(
          repo.getDashboardExpenses(tripId, new Set(['u1'])),
        ).rejects.toThrow('requires review');
      } finally {
        enqueue.mockRestore();
        mark.mockRestore();
      }
    });

    it('requires an explicit foreign initial/added stop rate, preserves verified rate on local edits', async () => {
      const db = new WebDatabaseAdapter(`tripsplit_fx_${fixture}.db`);
      await db.clearUserData();
      await db.initialize();
      const repo = new TripRepository();
      (repo as any).db = db;
      await expect(
        repo.createTripLocally(
          {
            title: 'Synthetic mixed',
            baseCurrency: 'INR',
            initialStop: { currency: 'IDR' },
          },
          false,
        ),
      ).rejects.toThrow('initial stop exchange rate');
      const created = await repo.createTripLocally(
        {
          title: 'Synthetic mixed',
          baseCurrency: 'INR',
          initialStop: { currency: 'IDR', currentExchangeRate: 0.005 },
        },
        false,
      );
      expect(JSON.parse(created.rawJson!).stops[0]).toMatchObject({
        currency: 'IDR',
        currentExchangeRate: 0.005,
      });
      await expect(
        repo.addStopLocally(created.id, {
          currency: 'USD',
          name: 'Foreign',
        }),
      ).rejects.toThrow('stop exchange rate');
      await expect(
        repo.addStopLocally(created.id, {
          currency: 'INR',
          name: 'Invalid same',
          currentExchangeRate: 2,
        }),
      ).rejects.toThrow('stop exchange rate');
      const { stop } = await repo.addStopLocally(
        created.id,
        {
          currency: 'USD',
          name: 'Foreign',
          currentExchangeRate: 83.5,
        },
        { enqueueSync: false },
      );
      expect(stop.currentExchangeRate).toBe(83.5);
      await expect(
        repo.updateStopLocally(
          created.id,
          stop._id,
          {
            currency: 'JPY',
          },
          { enqueueSync: true },
        ),
      ).rejects.toThrow('stop exchange rate');
      const unchanged = await repo.updateStopLocally(
        created.id,
        stop._id,
        {
          notes: 'Synthetic note',
        },
        { enqueueSync: false },
      );
      expect(unchanged).toMatchObject({
        currency: 'USD',
        currentExchangeRate: 83.5,
      });
    });

    it('syncs Stop CREATE before Expense CREATE, remaps temp stopId onto expense payload, and preserves cached stops on summary reconcile', async () => {
      const db = new WebDatabaseAdapter(`tripsplit_fixture${fixture}.db`);
      await db.clearUserData();
      await db.initialize();

      const tripRepo = new TripRepository();
      (tripRepo as any).db = db;
      const engine = new SyncEngine();
      (engine as any).db = db;

      await db.saveTrip({
        id: 'trip_srv_1',
        title: 'Goa',
        status: 'active',
        baseCurrency: 'INR',
        totalBudgetMinor: 0,
        totalSpentMinor: 0,
        rawJson: JSON.stringify({ _id: 'trip_srv_1', title: 'Goa', stops: [] }),
        syncStatus: 'SYNCED',
        updatedAt: new Date().toISOString(),
      });

      const { stop } = await tripRepo.addStopLocally('trip_srv_1', {
        name: 'Calangute',
        currency: 'INR',
      });
      await db.enqueueSync({
        clientOperationId: 'op-exp-stop-1',
        entityType: 'expense',
        entityId: 'exp_local_9',
        parentId: 'trip_srv_1',
        operationType: 'CREATE',
        payloadJson: JSON.stringify({
          tripId: 'trip_srv_1',
          stopId: stop._id,
          title: 'Scooter Rental',
          currency: 'INR',
          expectedStopRate: {
            localCurrency: 'INR',
            baseCurrency: 'INR',
            exchangeRate: 1,
          },
          amountLocal: 500,
          split: { method: 'equal', memberIds: ['u1'] },
        }),
      });

      const addStopSpy = jest.spyOn(tripsApi, 'addStop').mockResolvedValue({
        data: {
          stop: {
            _id: '65f000000000000000000777',
            name: 'Calangute',
            tripId: 'trip_srv_1',
          },
        },
      } as any);
      const createExpenseSpy = jest
        .spyOn(expensesApi, 'create')
        .mockResolvedValue({
          success: true,
          data: {
            expense: {
              _id: '65f000000000000000000888',
              tripId: 'trip_srv_1',
              stopId: '65f000000000000000000777',
              title: 'Scooter Rental',
              amountLocal: 500,
              amountBase: 500,
              localCurrency: 'INR',
              baseCurrency: 'INR',
              exchangeRateUsed: 1,
            },
          },
        } as any);

      const spyGetPending = jest
        .spyOn(SyncQueueManager.prototype, 'getPendingOperations')
        .mockImplementation(() => db.getPendingSyncQueue(true));
      const spyMarkSuccess = jest
        .spyOn(SyncQueueManager.prototype, 'markSuccess')
        .mockImplementation(id => db.removeSyncQueueItem(id));
      const spyMarkSyncing = jest
        .spyOn(SyncQueueManager.prototype, 'markSyncing')
        .mockImplementation(id =>
          db.updateSyncQueueItem(id, { status: 'SYNCING' }),
        );

      await tripRepo.confirmServerStop(stop._id, 'trip_srv_1', {
        _id: '65f000000000000000000777',
        name: 'Calangute',
      });

      // Reset sync metadata and re-run through SyncEngine priority pipeline directly
      await db.clearUserData();
      await db.saveTrip({
        id: 'trip_srv_1',
        title: 'Goa',
        status: 'active',
        baseCurrency: 'INR',
        totalBudgetMinor: 0,
        totalSpentMinor: 0,
        rawJson: JSON.stringify({ _id: 'trip_srv_1', title: 'Goa', stops: [] }),
        syncStatus: 'SYNCED',
        updatedAt: new Date().toISOString(),
      });
      await db.enqueueSync({
        clientOperationId: 'op-exp-first-in-queue',
        entityType: 'expense',
        entityId: 'exp_local_9',
        parentId: 'trip_srv_1',
        operationType: 'CREATE',
        payloadJson: JSON.stringify({
          tripId: 'trip_srv_1',
          stopId: 'stop_temp_123',
          title: 'Scooter Rental',
          currency: 'INR',
          expectedStopRate: {
            localCurrency: 'INR',
            baseCurrency: 'INR',
            exchangeRate: 1,
          },
          amountLocal: 500,
          split: { method: 'equal', memberIds: ['u1'] },
        }),
      });
      await db.enqueueSync({
        clientOperationId: 'op-stop-second-in-queue',
        entityType: 'stop',
        entityId: 'stop_temp_123',
        parentId: 'trip_srv_1',
        operationType: 'CREATE',
        payloadJson: JSON.stringify({
          tripId: 'trip_srv_1',
          name: 'Calangute',
          currency: 'INR',
        }),
      });

      const res = await engine.pushPendingChanges(true);
      expect(res.pushedCount).toBe(2);
      expect(addStopSpy).toHaveBeenCalledTimes(1);
      expect(createExpenseSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          tripId: 'trip_srv_1',
          stopId: '65f000000000000000000777',
        }),
      );

      // Summary trip list update with stops: [] must preserve cached stops inside rawJson
      await db.saveTrip({
        id: 'trip_srv_1',
        title: 'Goa',
        status: 'active',
        baseCurrency: 'INR',
        rawJson: JSON.stringify({
          _id: 'trip_srv_1',
          title: 'Goa',
          stops: [{ _id: '65f000000000000000000777', name: 'Calangute' }],
        }),
        syncStatus: 'SYNCED',
        updatedAt: new Date().toISOString(),
      });
      await tripRepo.reconcileServerTrips([
        {
          _id: 'trip_srv_1',
          title: 'Goa Updated',
          stops: [],
          stopCount: 1,
          members: [],
        } as any,
      ]);
      const reconciled = await db.getTripById('trip_srv_1');
      const parsedReconciled = JSON.parse(reconciled?.rawJson || '{}');
      expect(parsedReconciled.stops).toHaveLength(1);
      expect(parsedReconciled.stops[0].name).toBe('Calangute');

      spyGetPending.mockRestore();
      spyMarkSuccess.mockRestore();
      spyMarkSyncing.mockRestore();
    });
  });
});
