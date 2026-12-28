import axios, { AxiosError } from 'axios';
import { storage } from '../utils/storage';
import coreApiClient from '../core/api/client';
import coreServicesClient from '../core/api/services/client';
import apiClient, {
  ApiError,
  clearApiResponseCache,
  reactNativeFetchAdapter,
} from '../services/api/client';
import { friendsApi } from '../services/api/friends.api';
import { localDiscoverApi } from '../services/api/local/discover.api';
import { localVendorApi } from '../services/api/local/vendor.api';
import { localAdminApi } from '../services/api/local/admin.api';
import { masterAdminApi } from '../services/api/local/master.api';
import { subscriptionApi } from '../services/api/subscription.api';
import {
  getBusinessCounts,
  getBusinessSpotlightPicks,
} from '../utils/businessSelectors';

jest.mock('../utils/storage', () => ({
  storage: {
    getTokens: jest.fn(async () => ({
      accessToken: 'tok-123',
      refreshToken: 'ref-123',
    })),
    saveTokens: jest.fn(async () => {}),
    beginTokenRefresh: jest.fn(),
    commitTokenRefresh: jest.fn(),
  },
}));

describe('Backend API sync, 304 ETag cache & contract alignment', () => {
  it('selects the same verified Spotlight listings for both API status casings', () => {
    const listings = [
      { id: 'lowercase', rating: 4.5, verificationStatus: 'verified' },
      { id: 'uppercase', rating: 4.6, verificationStatus: 'VERIFIED' },
      { id: 'pending', rating: 5, verificationStatus: 'pending' },
      { id: 'low-rating', rating: 4.4, verificationStatus: 'verified' },
    ] as const;
    expect(getBusinessSpotlightPicks(listings).map(item => item.id)).toEqual([
      'lowercase',
      'uppercase',
    ]);
  });
  beforeEach(() => {
    clearApiResponseCache();
    jest.restoreAllMocks();
  });

  it('reads protected images as binary without retaining an ETag', async () => {
    const image = { type: 'image/jpeg', size: 42 };
    const text = jest.fn();
    const request = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      status: 200,
      blob: async () => image,
      text,
      headers: {
        forEach: (cb: (v: string, k: string) => void) => cb('private', 'etag'),
      },
    } as unknown as Response);
    const options = {
      url: 'https://example.test/receipts/id/image',
      responseType: 'blob' as const,
    };
    expect((await reactNativeFetchAdapter(options)).data).toBe(image);
    await reactNativeFetchAdapter(options);
    expect(request.mock.calls[1][1]?.headers).not.toHaveProperty(
      'If-None-Match',
    );
    expect(text).not.toHaveBeenCalled();
  });

  it('MOB-03: concurrent 401s through all client paths refresh once and replay safely', async () => {
    expect(coreApiClient).toBe(apiClient);
    expect(coreServicesClient).toBe(apiClient);
    let tokens: {
      accessToken: string;
      refreshToken: string;
      refreshAttempted?: boolean;
    } = { accessToken: 'expired-access', refreshToken: 'old-refresh' };
    jest.spyOn(storage, 'getTokens').mockImplementation(async () => tokens);
    const begin = jest
      .spyOn(storage, 'beginTokenRefresh')
      .mockImplementation(async (access, refresh) => {
        if (tokens.accessToken !== access || tokens.refreshToken !== refresh)
          return 'changed';
        if (tokens.refreshAttempted) return 'uncertain';
        tokens = { ...tokens, refreshAttempted: true };
        return 'started';
      });
    const commit = jest
      .spyOn(storage, 'commitTokenRefresh')
      .mockImplementation(async (access, refresh, next) => {
        if (
          tokens.accessToken !== access ||
          tokens.refreshToken !== refresh ||
          !tokens.refreshAttempted
        )
          return false;
        tokens = next;
        return true;
      });
    const internal = (apiClient as any).client;
    const oldAdapter = internal.defaults.adapter;
    const mutationKeys = new Set<string>();
    let initialRequests = 0;
    let signalAllExpired!: () => void;
    const allExpired = new Promise<void>(resolve => {
      signalAllExpired = resolve;
    });
    const post = jest.spyOn(axios, 'post').mockImplementation(async () => {
      await allExpired;
      return {
        data: {
          success: true,
          data: {
            tokens: { accessToken: 'new-access', refreshToken: 'new-refresh' },
          },
        },
      };
    });
    internal.defaults.adapter = async (cfg: any) => {
      const key = String(cfg.headers['Idempotency-Key']);
      if (cfg.headers.Authorization === 'Bearer expired-access') {
        mutationKeys.add(key);
        initialRequests++;
        if (initialRequests === 3) signalAllExpired();
        throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', cfg, null, {
          status: 401,
          data: { message: 'expired' },
          statusText: 'Unauthorized',
          headers: {},
          config: cfg,
        });
      }
      expect(cfg.headers.Authorization).toBe('Bearer new-access');
      expect(mutationKeys.has(key)).toBe(true);
      return {
        status: 200,
        statusText: 'OK',
        headers: {},
        config: cfg,
        data: { success: true },
      };
    };
    try {
      const results = await Promise.all(
        [apiClient, coreApiClient, coreServicesClient].map(client =>
          client.post('/expenses', { title: 'fixture' }),
        ),
      );
      expect(results).toEqual([
        { success: true },
        { success: true },
        { success: true },
      ]);
      expect(post).toHaveBeenCalledTimes(1);
      expect(begin).toHaveBeenCalledTimes(1);
      expect(commit).toHaveBeenCalledTimes(1);
      expect(tokens.refreshAttempted).toBeUndefined();
      expect(mutationKeys.size).toBe(3);
    } finally {
      internal.defaults.adapter = oldAdapter;
    }
  });

  describe('HTTP 304 Not Modified conditional ETag caching', () => {
    it('hydrates empty 304 GET responses from cached ETag body via interceptors', async () => {
      const internalAxios = (apiClient as any).client;
      let calls = 0;

      internalAxios.defaults.adapter = async (cfg: any) => {
        calls += 1;
        if (calls === 1) {
          return {
            data: { success: true, data: { businesses: [{ id: 'b1' }] } },
            status: 200,
            statusText: 'OK',
            headers: { etag: '"admin-biz-v1"' },
            config: cfg,
          };
        }
        return {
          data: {},
          status: 304,
          statusText: 'Not Modified',
          headers: { etag: '"admin-biz-v1"' },
          config: cfg,
        };
      };

      const first = await apiClient.get('/admin/businesses', {
        params: { page: 1, view: 'summary' },
      });
      expect(first.data.businesses[0].id).toBe('b1');

      const second = await apiClient.get('/admin/businesses', {
        params: { page: 1, view: 'summary' },
        headers: { 'If-None-Match': '"admin-biz-v1"' },
      });
      expect(second).toEqual({
        success: true,
        data: { businesses: [{ id: 'b1' }] },
      });

      const rawSecond = await apiClient.getRaw('/admin/businesses', {
        params: { page: 1, view: 'summary' },
        headers: { 'If-None-Match': '"admin-biz-v1"' },
      });
      expect(rawSecond.status).toBe(304);
      expect(rawSecond.data).toEqual({
        success: true,
        data: { businesses: [{ id: 'b1' }] },
      });
    });
  });

  describe('Pre-existing mobile contract fixes', () => {
    it('normalizes friendsApi.sendTripInvite to { tripId, friendUids, message }', async () => {
      const postSpy = jest
        .spyOn(apiClient, 'post')
        .mockResolvedValue({ success: true } as any);

      await friendsApi.sendTripInvite({
        tripId: '507f1f77bcf86cd799439011',
        friendUids: ['uid-1', 'uid-2'],
        message: 'Join us in Goa!',
      });
      expect(postSpy).toHaveBeenCalledWith('/friends/trip-invite', {
        tripId: '507f1f77bcf86cd799439011',
        friendUids: ['uid-1', 'uid-2'],
        message: 'Join us in Goa!',
      });

      await friendsApi.sendTripInvite({
        tripId: '507f1f77bcf86cd799439011',
        friendUserId: 'uid-legacy',
      });
      expect(postSpy).toHaveBeenLastCalledWith('/friends/trip-invite', {
        tripId: '507f1f77bcf86cd799439011',
        friendUids: ['uid-legacy'],
      });
    });

    it('normalizes friendsApi.respondToTripInvite to { tripId, response, inviterUid }', async () => {
      const postSpy = jest
        .spyOn(apiClient, 'post')
        .mockResolvedValue({ success: true } as any);

      await friendsApi.respondToTripInvite({
        tripId: '507f1f77bcf86cd799439011',
        response: 'going',
        inviterUid: 'uid-inviter',
      });
      expect(postSpy).toHaveBeenCalledWith('/friends/trip-invite/respond', {
        tripId: '507f1f77bcf86cd799439011',
        response: 'going',
        inviterUid: 'uid-inviter',
      });
    });

    it('sends { issueType, details } in localDiscoverApi.reportBusiness', async () => {
      const postSpy = jest
        .spyOn(apiClient, 'post')
        .mockResolvedValue({ success: true } as any);

      await localDiscoverApi.reportBusiness(
        'biz-1',
        'Wrong price or deceptive rates',
        'Listed 500 but charged 1500',
      );
      expect(postSpy).toHaveBeenCalledWith(
        '/discover/businesses/biz-1/report',
        {
          issueType: 'fake_info',
          details: 'Listed 500 but charged 1500',
        },
      );

      await localDiscoverApi.reportBusiness('biz-2', 'closed', 'Locked');
      expect(postSpy).toHaveBeenLastCalledWith(
        '/discover/businesses/biz-2/report',
        {
          issueType: 'closed',
          details: 'Locked',
        },
      );
    });

    it('caps limit cleanly in subscriptionApi.adminGetAuditLogs', async () => {
      const getSpy = jest
        .spyOn(apiClient, 'get')
        .mockResolvedValue({ success: true, data: [] } as any);

      await subscriptionApi.adminGetAuditLogs(25);
      expect(getSpy).toHaveBeenCalledWith('/admin/plans/audit-logs', {
        params: { limit: 25 },
      });
    });
  });

  describe('Vendor, Admin & Master lightweight endpoints', () => {
    it('calls lightweight vendor summary, clamped pagination, and maps 403 ownership cleanly', async () => {
      const getSpy = jest
        .spyOn(apiClient, 'get')
        .mockResolvedValue({ success: true, data: [] } as any);

      await localVendorApi.getDashboardSummary();
      expect(getSpy).toHaveBeenCalledWith('/vendor/dashboard/summary');

      await localVendorApi.getBusinessesSummary({
        page: 2,
        limit: 120,
        verified: true,
        search: 'goa',
      });
      expect(getSpy).toHaveBeenCalledWith('/vendor/businesses', {
        params: {
          view: 'summary',
          page: 2,
          limit: 50,
          verified: 'true',
          search: 'goa',
        },
      });

      getSpy.mockRejectedValueOnce(new ApiError('Forbidden', 403, 'FORBIDDEN'));
      await expect(
        localVendorApi.getVerification('biz-other'),
      ).rejects.toMatchObject({
        statusCode: 403,
        code: 'FORBIDDEN_VENDOR_RESOURCE',
      });

      getSpy.mockRejectedValueOnce(new ApiError('Forbidden', 403, 'FORBIDDEN'));
      await expect(
        localVendorApi.getTimeSlots('svc-other'),
      ).rejects.toMatchObject({
        statusCode: 403,
        code: 'FORBIDDEN_VENDOR_RESOURCE',
      });
    });

    it('calls admin overview, section lazy-loader, review detail, and master admin summary endpoints', async () => {
      const getSpy = jest
        .spyOn(apiClient, 'get')
        .mockResolvedValue({ success: true, data: [] } as any);
      const postSpy = jest
        .spyOn(apiClient, 'post')
        .mockResolvedValue({ success: true, data: {} } as any);

      await localAdminApi.getOverview();
      expect(getSpy).toHaveBeenCalledWith('/admin/overview');

      await localAdminApi.getBusinessSection('biz-9', 'verifications', {
        page: 2,
        limit: 20,
      });
      expect(getSpy).toHaveBeenCalledWith(
        '/admin/businesses/biz-9/verifications',
        { params: { page: 2, limit: 20 } },
      );

      await localAdminApi.getReviewReports({
        status: 'ALL',
        page: 1,
        limit: 20,
      });
      expect(getSpy).toHaveBeenCalledWith('/admin/reviews/reports', {
        params: { status: 'ALL', page: 1, limit: 20 },
      });

      await localAdminApi.getReviewById('rev-12');
      expect(getSpy).toHaveBeenCalledWith('/admin/reviews/rev-12');

      await masterAdminApi.listItems({ view: 'summary', page: 1, limit: 20 });
      expect(getSpy).toHaveBeenCalledWith('/master/admin/items', {
        params: { view: 'summary', page: 1, limit: 20 },
      });

      await masterAdminApi.syncDefaults();
      expect(postSpy).toHaveBeenCalledWith('/master/admin/sync-defaults', {});
    });

    it('uses server _count fields in getBusinessCounts before lazy tabs load', () => {
      const counts = getBusinessCounts({
        _count: {
          services: 7,
          media: 12,
          offers: 3,
          reviews: 19,
          bookingRequests: 4,
          leads: 9,
        },
      });
      expect(counts).toMatchObject({
        services: 7,
        photos: 12,
        offers: 3,
        reviews: 19,
        pendingRequests: 4,
        leads: 9,
      });
    });

    it('MOB-03: HttpClient deduplicates concurrent 401 token refreshes single-flight', async () => {
      const { HttpClient } = require('../core/network/HttpClient');
      let currentToken = 'expired-jwt';
      let refreshCalls = 0;
      let signalBarrier!: () => void;
      const barrier = new Promise<void>(resolve => {
        signalBarrier = resolve;
      });

      const httpClient = new HttpClient({
        baseUrl: 'https://api.example.test/api/v1',
        tokenProvider: {
          getAccessToken: async () => currentToken,
          refreshAccessToken: async () => {
            refreshCalls += 1;
            await barrier;
            currentToken = 'fresh-jwt';
            return currentToken;
          },
          clear: async () => {
            currentToken = '';
          },
        },
      });

      let firstAttemptCount = 0;
      const internal = (httpClient as any).client;
      internal.defaults.adapter = async (cfg: any) => {
        if (cfg.headers?.Authorization === 'Bearer expired-jwt') {
          firstAttemptCount += 1;
          if (firstAttemptCount === 3) {
            signalBarrier();
          }
          throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', cfg, null, {
            status: 401,
            data: { message: 'token expired' },
            statusText: 'Unauthorized',
            headers: {},
            config: cfg,
          });
        }
        expect(cfg.headers?.Authorization).toBe('Bearer fresh-jwt');
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config: cfg,
          data: { ok: cfg.url },
        };
      };

      const responses = await Promise.all([
        httpClient.request({ method: 'GET', path: '/a' }),
        httpClient.request({ method: 'GET', path: '/b' }),
        httpClient.request({ method: 'GET', path: '/c' }),
      ]);

      expect(refreshCalls).toBe(1);
      expect(responses).toEqual([{ ok: '/a' }, { ok: '/b' }, { ok: '/c' }]);
    });
  });
});
