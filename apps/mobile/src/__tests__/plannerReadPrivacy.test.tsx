import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { bindSyncAccount, getSyncAccountId } from '../db/sessionEpoch';
import { notifyTripRevocation } from '../db/tripRevocation';
import {
  useTravelPlan,
  useTravelPlanSection,
  useExpiringDocuments,
  useAssignPackingItem,
} from '../hooks/useTravelPlan';
const mockGet = jest.fn();
const mockGetSection = jest.fn();
const mockExpiring = jest.fn();
const mockAssign = jest.fn();
const mockTokenStore = new Map<string, string>();
const mockDbByOwner = new Map<string, Map<string, string>>();
const mockWrites: Array<{ owner: string; key: string; value: string }> = [];
const mockReads: Array<{ owner: string; key: string }> = [];
const mockRevoked = new Set<string>();
function mockOwnerMap(owner: string) {
  let row = mockDbByOwner.get(owner);
  if (!row) {
    row = new Map();
    mockDbByOwner.set(owner, row);
  }
  return row;
}
jest.mock('../core/storage/MMKVStorage', () => ({
  MMKVStorage: {
    getString: (key: string) => mockTokenStore.get(key),
    setItem: (key: string, value: string) => mockTokenStore.set(key, value),
  },
}));
jest.mock('../db', () => ({
  getLocalDatabase: () => ({
    getCanonicalTripId: async (trip: string) => {
      const owner = require('../db/sessionEpoch').getSyncAccountId() as string;
      if (mockRevoked.has(`${owner}:${trip}`))
        throw Object.assign(new Error('revoked'), { statusCode: 403 });
      return null;
    },
    getSyncMetadata: async (key: string) => {
      const owner = require('../db/sessionEpoch').getSyncAccountId() as string;
      mockReads.push({ owner, key });
      return mockOwnerMap(owner).get(key);
    },
    setSyncMetadata: async (key: string, value: string) => {
      const owner = require('../db/sessionEpoch').getSyncAccountId() as string;
      mockWrites.push({ owner, key, value });
      mockOwnerMap(owner).set(key, value);
    },
  }),
}));
jest.mock('../services/api/trips.api', () => ({
  tripsApi: {
    getTravelPlan: (...args: any[]) => mockGet(...args),
    getTravelPlanSection: (...args: any[]) => mockGetSection(...args),
    getExpiringDocuments: (...args: any[]) => mockExpiring(...args),
    assignPackingItem: (...args: any[]) => mockAssign(...args),
  },
}));
let client: ReturnType<typeof createTestQueryClient>;
const wrapper = ({ children }: React.PropsWithChildren) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const trip = 'same-trip';
let n = 0;
const plan = (
  marker: string,
  section: 'documents' | 'overview' = 'documents',
  tripId = trip,
  owner = getSyncAccountId(),
) => ({
  status: 'success',
  data: {
    _id: 'plan-fixture',
    id: 'plan-fixture',
    tripId,
    ...(section === 'documents'
      ? {
          documents: [
            {
              id: 'doc',
              name: marker,
              type: 'passport',
              isPrivate: true,
              ownerUserId: owner,
            },
          ],
        }
      : {
          notes: marker,
          travelGoals: [],
          budgetOverview: { currency: 'KWD', total: 12345 },
        }),
  },
});
const denied = Object.assign(new Error('denied'), { statusCode: 403 });
const offline = Object.assign(new Error('offline'), {
  statusCode: 0,
  code: 'NETWORK_OFFLINE',
});
let ownerA: string, ownerB: string;
beforeEach(() => {
  n++;
  ownerA = `fixture-a-${n}`;
  ownerB = `fixture-b-${n}`;
  bindSyncAccount(ownerA, true);
  mockGet.mockReset();
  mockGetSection.mockReset();
  mockExpiring.mockReset();
  mockAssign.mockReset();
  mockTokenStore.clear();
  mockDbByOwner.clear();
  mockWrites.length = 0;
  mockReads.length = 0;
  mockRevoked.clear();
  client = createTestQueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
});
afterEach(() => {
  client.clear();
  bindSyncAccount(null);
});
it('old account response cannot display or write current account private planner cache despite shared trip id', async () => {
  let release: (v: unknown) => void = () => {};
  mockGet
    .mockImplementationOnce(
      () =>
        new Promise(r => {
          release = r;
        }),
    )
    .mockResolvedValueOnce(plan('B-private', 'documents', trip, ownerB));
  const { result } = renderHook(
    () => useTravelPlan(trip, { sections: 'documents' }),
    { wrapper },
  );
  await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1));
  act(() => bindSyncAccount(ownerB, true));
  await waitFor(() =>
    expect(result.current.data?.documents?.[0]?.name).toBe('B-private'),
  );
  await act(async () => {
    release(plan('A-private', 'documents', trip, ownerA));
  });
  expect(result.current.data?.documents?.[0]?.name).toBe('B-private');
  expect(
    mockWrites.every(w => w.owner === ownerB && !w.value.includes('A-private')),
  ).toBe(true);
  expect(mockDbByOwner.get(ownerA)?.size ?? 0).toBe(0);
});
it('403 invalidates other same-trip cached sections and rejects delayed pre-denial results, retains physical bytes and requires fresh exact section proof', async () => {
  mockGet.mockImplementation(
    async (_id: string, opts?: { sections?: string }) =>
      opts?.sections === 'documents'
        ? plan('Private docs')
        : plan('Private notes', 'overview'),
  );
  const docs = renderHook(
    () => useTravelPlan(trip, { sections: 'documents' }),
    { wrapper },
  );
  const overview = renderHook(
    () => useTravelPlan(trip, { sections: 'overview,budget' }),
    { wrapper },
  );
  await waitFor(() => {
    expect(docs.result.current.data?.documents?.[0]?.name).toBe('Private docs');
    expect(overview.result.current.data?.notes).toBe('Private notes');
  });
  const before = [...mockOwnerMap(ownerA).entries()];
  expect(before.length).toBe(2);
  let release: (v: unknown) => void = () => {};
  mockGet.mockImplementationOnce(
    () =>
      new Promise(r => {
        release = r;
      }),
  );
  let pending: Promise<unknown>;
  await act(async () => {
    pending = overview.result.current.refetch();
  });
  await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(3));
  mockGet.mockRejectedValueOnce(denied);
  await act(async () => {
    await docs.result.current.refetch();
  });
  await waitFor(() => {
    expect(docs.result.current.data).toBeUndefined();
    expect(overview.result.current.data).toBeUndefined();
  });
  await act(async () => {
    release(plan('Stale late notes', 'overview'));
    await pending!;
  });
  expect(overview.result.current.data).toBeUndefined();
  for (const [key, value] of before)
    expect(mockOwnerMap(ownerA).get(key)).toBe(value);
  // Explicit connectivity cannot reuse either pre-denial token.
  mockGet.mockRejectedValueOnce(offline);
  await act(async () => {
    await docs.result.current.refetch();
  });
  await waitFor(() => expect(docs.result.current.data).toBeUndefined());
  mockGet.mockResolvedValueOnce(plan('Fresh owned docs'));
  await act(async () => {
    await docs.result.current.refetch();
  });
  await waitFor(() =>
    expect(docs.result.current.data?.documents?.[0]?.name).toBe(
      'Fresh owned docs',
    ),
  );
  mockGet.mockRejectedValueOnce(offline);
  await act(async () => {
    await docs.result.current.refetch();
  });
  await waitFor(() => {
    expect(docs.result.current.data?.documents?.[0]?.name).toBe(
      'Fresh owned docs',
    );
    expect(docs.result.current.isOfflineCached).toBe(true);
  });
  expect(overview.result.current.data).toBeUndefined();
});
it('only exact current trip and requested section may be cached; unknown failure and legacy raw cache unavailable', async () => {
  mockOwnerMap(ownerA).set(
    'plan_' + trip,
    JSON.stringify({
      tripId: trip,
      documents: [{ name: 'legacy-cross-account' }],
    }),
  );
  mockGet.mockRejectedValueOnce(offline);
  const view = renderHook(
    () => useTravelPlan(trip, { sections: 'documents' }),
    { wrapper },
  );
  await waitFor(() => expect(view.result.current.isError).toBe(true));
  expect(view.result.current.data).toBeUndefined();
  expect(mockReads.some(row => row.key === 'plan_' + trip)).toBe(false);
  mockGet.mockResolvedValueOnce({
    status: 'success',
    data: { _id: 'plan', tripId: trip, notes: 'Wrong section' },
  });
  await act(async () => {
    await view.result.current.refetch();
  });
  await waitFor(() => expect(view.result.current.data).toBeUndefined());
  mockGet.mockResolvedValueOnce(plan('wrong-trip', 'documents', 'other'));
  await act(async () => {
    await view.result.current.refetch();
  });
  await waitFor(() => expect(view.result.current.data).toBeUndefined());
  mockGet.mockResolvedValueOnce({
    ...plan('Current'),
    data: { ...plan('Current').data, notes: 'Unexpected private section' },
  });
  await act(async () => {
    await view.result.current.refetch();
  });
  await waitFor(() =>
    expect(view.result.current.data?.documents?.[0]?.name).toBe('Current'),
  );
  expect(view.result.current.data?.notes).toBeUndefined();
  expect(
    mockWrites.every(row => !row.value.includes('Unexpected private section')),
  ).toBe(true);
  mockGet.mockRejectedValueOnce(new Error('Unknown malformed response'));
  await act(async () => {
    await view.result.current.refetch();
  });
  await waitFor(() => expect(view.result.current.data).toBeUndefined());
  expect(mockOwnerMap(ownerA).get('plan_' + trip)).toContain(
    'legacy-cross-account',
  );
});
it('explicit section/auxiliary identity scope and durable trip revocation hide old private data without deletion', async () => {
  mockGetSection.mockResolvedValueOnce(plan('section-current'));
  mockExpiring.mockResolvedValueOnce({
    status: 'success',
    data: [
      {
        name: 'Expiring owned doc',
        type: 'visa',
        ownerUserId: ownerA,
        isPrivate: true,
      },
    ],
  });
  const section = renderHook(() => useTravelPlanSection(trip, 'documents'), {
    wrapper,
  });
  const aux = renderHook(() => useExpiringDocuments(trip), { wrapper });
  await waitFor(() => {
    expect(section.result.current.data?.documents?.[0]?.name).toBe(
      'section-current',
    );
    expect(aux.result.current.data?.[0]?.name).toBe('Expiring owned doc');
  });
  mockRevoked.add(`${ownerA}:${trip}`);
  act(() => notifyTripRevocation());
  await waitFor(() => {
    expect(section.result.current.data).toBeUndefined();
    expect(aux.result.current.data).toBeUndefined();
  });
  expect(mockOwnerMap(ownerA).size).toBe(1);
});

it('filters foreign and ambiguous identity documents before rendering and writing the offline snapshot', async () => {
  const response = plan('Own document');
  if (!('documents' in response.data) || !response.data.documents)
    throw new Error('Expected documents fixture');
  response.data.documents.push(
    {
      id: 'bad-private',
      name: 'foreign-passport-secret',
      type: 'passport',
      isPrivate: false,
      ownerUserId: ownerB,
    },
    {
      id: 'bad-legacy',
      name: 'ownerless-visa-secret',
      type: 'visa',
      isPrivate: false,
      ownerUserId: null,
    },
    {
      id: 'shared-ticket',
      name: 'Shared ticket',
      type: 'ticket',
      isPrivate: false,
      ownerUserId: ownerB,
    },
  );
  mockGet.mockResolvedValueOnce(response);
  const view = renderHook(
    () => useTravelPlan(trip, { sections: 'documents' }),
    { wrapper },
  );
  await waitFor(() =>
    expect(view.result.current.data?.documents?.map(x => x.name)).toEqual([
      'Own document',
      'Shared ticket',
    ]),
  );
  expect(mockWrites.length).toBe(1);
  expect(mockWrites[0].value).not.toMatch(
    /foreign-passport-secret|ownerless-visa-secret/,
  );
  mockGet.mockRejectedValueOnce(offline);
  await act(async () => {
    await view.result.current.refetch();
  });
  expect(view.result.current.data?.documents?.map(x => x.name)).toEqual([
    'Own document',
    'Shared ticket',
  ]);
});

it('legacy Firebase ownership works only for the currently bound authenticated aliases and is removed on account switch', async () => {
  bindSyncAccount(ownerA, true, ['firebase-a']);
  const old = plan('Own legacy document', 'documents', trip, 'firebase-a');
  mockGet.mockResolvedValueOnce(old);
  const view = renderHook(
    () => useTravelPlan(trip, { sections: 'documents' }),
    { wrapper },
  );
  await waitFor(() =>
    expect(view.result.current.data?.documents?.[0]?.name).toBe(
      'Own legacy document',
    ),
  );
  mockGet.mockResolvedValueOnce(old);
  act(() => bindSyncAccount(ownerB, true, ['firebase-b']));
  await waitFor(() => expect(view.result.current.data?.documents).toEqual([]));
});

it('two travelers receive scoped packing and private gear never enters a new offline cache envelope', async () => {
  const packingPayload = {
    status: 'success',
    data: {
      _id: 'plan-fixture',
      id: 'plan-fixture',
      tripId: trip,
      planningProgress: {
        overall: 100,
        checklist: 50,
        packing: 100,
        bookings: 100,
        documents: 0,
      },
      packingList: [
        {
          _id: 'category',
          category: 'Gear',
          items: [
            {
              _id: 'a',
              name: 'A private adapter',
              ownerUserId: ownerA,
              scope: 'personal',
              checked: true,
            },
            {
              _id: 'b',
              name: 'B private kit',
              ownerUserId: ownerB,
              scope: 'personal',
              checked: false,
            },
            {
              _id: 'shared',
              name: 'Common gear',
              scope: 'shared',
              checked: false,
            },
            { _id: 'hidden', name: 'Unknown owner', checked: true },
            {
              _id: 'bad-shared',
              name: 'Conflicting private gear',
              scope: 'shared',
              isPrivate: true,
              checked: true,
            },
          ],
        },
      ],
    },
  };
  mockGet.mockResolvedValue(packingPayload);
  const { result } = renderHook(
    () => useTravelPlan(trip, { sections: 'packing' }),
    { wrapper },
  );
  await waitFor(() =>
    expect(result.current.data?.planningProgress.packing).toBe(50),
  );
  expect(
    result.current.data?.packingList[0].items.map(item => item.name),
  ).toEqual(['A private adapter', 'Common gear']);
  expect(
    mockWrites.some(
      w =>
        w.owner === ownerA &&
        w.value.includes('A private adapter') &&
        !w.value.includes('B private kit'),
    ),
  ).toBe(true);
  mockGet.mockRejectedValueOnce(offline);
  await act(async () => {
    await result.current.refetch();
  });
  await waitFor(() => expect(result.current.isOfflineCached).toBe(true));
  expect(
    result.current.data?.packingList[0].items.map(item => item.name),
  ).toEqual(['A private adapter', 'Common gear']);
  mockGet.mockResolvedValue(packingPayload);
  act(() => bindSyncAccount(ownerB, true));
  await waitFor(() =>
    expect(
      result.current.data?.packingList[0].items.map(item => item.name),
    ).toEqual(['B private kit', 'Common gear']),
  );
  expect(result.current.data?.planningProgress.packing).toBe(0);
  expect(
    mockWrites
      .filter(w => w.owner === ownerB)
      .every(w => !w.value.includes('A private adapter')),
  ).toBe(true);
});

it('assignment accepts exact status-success receipt and rejects a late response after account switch; no foreign gear or documents enter mutation state', async () => {
  const payload = (assignedTo: string | null) => ({
    status: 'success',
    data: {
      _id: 'plan-fixture',
      id: 'plan-fixture',
      tripId: trip,
      packingScopeVersion: 1,
      packingList: [
        {
          _id: 'cat',
          category: 'Gear',
          items: [
            {
              _id: 'gear',
              name: 'Shared gear',
              scope: 'shared',
              assignedTo,
              checked: false,
            },
            {
              _id: 'a-private',
              name: 'A private',
              ownerUserId: ownerA,
              scope: 'personal',
              checked: true,
            },
            {
              _id: 'b-private',
              name: 'B private',
              ownerUserId: ownerB,
              scope: 'personal',
              checked: false,
            },
          ],
        },
      ],
      documents: [
        { name: 'Private passport', ownerUserId: ownerB, isPrivate: true },
      ],
    },
  });
  mockGet.mockResolvedValue(payload(null));
  const { result } = renderHook(
    () => ({
      plan: useTravelPlan(trip, { sections: 'packing' }),
      assignment: useAssignPackingItem(trip),
    }),
    { wrapper },
  );
  await waitFor(() =>
    expect(result.current.plan.data?.packingList[0].items[0].name).toBe(
      'Shared gear',
    ),
  );
  mockAssign.mockResolvedValueOnce(payload(ownerA));
  await act(async () => {
    await result.current.assignment.mutateAsync({
      categoryId: 'cat',
      itemId: 'gear',
      assignedTo: ownerA,
      expectedAssignedTo: null,
    });
  });
  await waitFor(() => expect(result.current.assignment.isSuccess).toBe(true));
  const receipt = JSON.stringify(result.current.assignment.data);
  expect(receipt).toContain('Shared gear');
  expect(receipt).not.toContain('B private');
  expect(receipt).not.toContain('Private passport');

  let resolve!: (value: unknown) => void;
  mockAssign.mockImplementationOnce(
    () =>
      new Promise(r => {
        resolve = r;
      }),
  );
  let pending!: Promise<unknown>;
  act(() => {
    pending = result.current.assignment
      .mutateAsync({
        categoryId: 'cat',
        itemId: 'gear',
        assignedTo: null,
        expectedAssignedTo: ownerA,
      })
      .catch(error => error);
  });
  await waitFor(() => expect(mockAssign).toHaveBeenCalledTimes(2));
  act(() => bindSyncAccount(ownerB, true));
  await waitFor(() =>
    expect(
      result.current.plan.data?.packingList[0].items.some(
        item => item.name === 'B private',
      ),
    ).toBe(true),
  );
  await act(async () => {
    resolve(payload(null));
    expect(await pending).toBeInstanceOf(Error);
  });
  expect(
    result.current.plan.data?.packingList[0].items.some(
      item => item.name === 'A private',
    ),
  ).toBe(false);
});
