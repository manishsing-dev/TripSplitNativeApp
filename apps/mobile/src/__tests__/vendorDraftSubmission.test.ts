import {
  savePrivateVendorDraft,
  type VendorDraftReceipt,
} from '../utils/vendorDraftSubmission';

const service = {
  id: 'local-1',
  serviceName: 'Fictional stay',
  serviceType: 'room',
  price: '125.450',
  currency: 'KWD',
  priceMinor: 125450,
  priceUnit: 'per night',
  description: '',
  attributes: { totalInventory: '4', maxCapacity: '2' },
};
const make = () => {
  let receipt: VendorDraftReceipt | null = null;
  const create = jest.fn(async () => ({
    success: true,
    data: { id: 'test-listing', regionCode: 'IN', status: 'draft' },
  }));
  const addService = jest.fn(async () => ({
    success: true,
    data: {
      id: 'test-service',
      businessId: 'test-listing',
      status: 'draft',
      isAvailable: false,
    },
  }));
  const addMedia = jest.fn(async () => ({
    success: true,
    data: { id: 'test-media', businessId: 'test-listing' },
  }));
  const input = {
    existing: null as VendorDraftReceipt | null,
    region: 'IN',
    listing: { businessName: 'Synthetic listing' },
    coverUrl: 'https://example.com/test.png',
    galleryUrls: [],
    services: [service],
    isCurrent: () => true,
    persist: (next: VendorDraftReceipt | null) => {
      receipt = next;
      return true;
    },
    create,
    addMedia,
    addService,
  };
  return { input, create, addService, addMedia, getReceipt: () => receipt };
};
it('creates private draft and preserves exact KWD minor units without publishing or verification', async () => {
  const t = make();
  expect(await savePrivateVendorDraft(t.input)).toMatchObject({
    kind: 'saved',
    receipt: {
      businessId: 'test-listing',
      complete: true,
      mediaSaved: 1,
      servicesSaved: 1,
    },
  });
  expect(t.addService).toHaveBeenCalledWith(
    'test-listing',
    expect.objectContaining({
      basePriceMinor: 125450,
      totalInventory: 4,
      maxCapacity: 2,
      currency: 'KWD',
      status: 'draft',
      isAvailable: false,
    }),
  );
});
it('blocks duplicate on unknown create outcome', async () => {
  const t = make();
  t.create.mockRejectedValueOnce(new Error('timeout'));
  expect(await savePrivateVendorDraft(t.input)).toEqual({
    kind: 'review_required',
  });
  expect(
    await savePrivateVendorDraft({ ...t.input, existing: t.getReceipt() }),
  ).toEqual({ kind: 'review_required' });
  expect(t.create).toHaveBeenCalledTimes(1);
  expect(t.addService).not.toHaveBeenCalled();
});
it('does not replay after partial service acknowledgement', async () => {
  const t = make();
  t.addService.mockRejectedValueOnce(new Error('lost receipt'));
  expect(await savePrivateVendorDraft(t.input)).toMatchObject({
    kind: 'saved',
    receipt: { complete: false },
  });
  await savePrivateVendorDraft({ ...t.input, existing: t.getReceipt() });
  expect(t.create).toHaveBeenCalledTimes(1);
  expect(t.addService).toHaveBeenCalledTimes(1);
});
it('rejects wrong region and non-private listing receipt', async () => {
  const t = make();
  t.create.mockResolvedValueOnce({
    success: true,
    data: { id: 'another', regionCode: 'US', status: 'published' },
  });
  expect(await savePrivateVendorDraft(t.input)).toEqual({
    kind: 'review_required',
  });
  expect(t.addMedia).not.toHaveBeenCalled();
});
it('does not dispatch if persistence or account scope fails', async () => {
  const t = make();
  expect(
    await savePrivateVendorDraft({ ...t.input, persist: () => false }),
  ).toEqual({ kind: 'not_sent' });
  expect(
    await savePrivateVendorDraft({ ...t.input, isCurrent: () => false }),
  ).toEqual({ kind: 'account_changed' });
  expect(t.create).not.toHaveBeenCalled();
});
it('permits retry only after explicit pre-write validation rejection', async () => {
  const t = make();
  t.create.mockRejectedValueOnce({ code: 'VALIDATION_ERROR', statusCode: 422 });
  expect(await savePrivateVendorDraft(t.input)).toMatchObject({
    kind: 'rejected',
  });
  expect(t.getReceipt()).toBeNull();
});

it('reuses an exact versioned UUID after the server commits but response is lost, without replaying children', async () => {
  const t = make();
  const authority = { vendorId: 'vendor-a', draftReceiptsVersion: 1 };
  const listing = { businessName: 'Synthetic listing', category: 'hotel' };
  const create = jest.fn(
    async (_body: Record<string, unknown>, key?: string) => ({
      success: true,
      draftRequestKey: key,
      replayed: true,
      data: {
        id: 'test-listing',
        vendorId: 'vendor-a',
        regionCode: 'IN',
        ...listing,
        status: 'draft',
        verificationStatus: 'pending',
        kycState: 'DRAFT',
      },
    }),
  );
  create.mockRejectedValueOnce(new Error('lost committed receipt'));
  const input = { ...t.input, authority, listing, create };
  expect(await savePrivateVendorDraft(input)).toEqual({
    kind: 'review_required',
  });
  const stored = t.getReceipt();
  expect(stored).toMatchObject({
    phase: 'creating',
    version: 1,
    vendorId: 'vendor-a',
    key: expect.any(String),
    fingerprint: expect.stringMatching(/^[0-9a-f]{64}$/),
  });
  expect(JSON.stringify(stored)).not.toContain('Synthetic listing');
  expect(
    await savePrivateVendorDraft({
      ...input,
      existing: stored,
      listing: { ...listing, businessName: 'Changed' },
    }),
  ).toEqual({ kind: 'review_required' });
  expect(
    await savePrivateVendorDraft({
      ...input,
      existing: stored,
      authority: { ...authority, vendorId: 'vendor-b' },
    }),
  ).toEqual({ kind: 'review_required' });
  expect(
    await savePrivateVendorDraft({
      ...input,
      existing: stored,
      authority: { vendorId: 'vendor-a' },
    }),
  ).toEqual({ kind: 'review_required' });
  expect(
    await savePrivateVendorDraft({
      ...input,
      existing: stored,
      coverUrl: 'https://example.test/changed.jpg',
    }),
  ).toEqual({ kind: 'review_required' });
  expect(create).toHaveBeenCalledTimes(1);
  expect(
    await savePrivateVendorDraft({ ...input, existing: stored }),
  ).toMatchObject({
    kind: 'saved',
    receipt: {
      businessId: 'test-listing',
      complete: false,
      mediaSaved: 0,
      servicesSaved: 0,
    },
  });
  expect(create.mock.calls[0]?.[1]).toEqual(create.mock.calls[1]?.[1]);
  expect(t.addMedia).not.toHaveBeenCalled();
  expect(t.addService).not.toHaveBeenCalled();
});

it('does not clear an uncertain keyed receipt on replay validation error or accept mismatched server proof', async () => {
  const t = make();
  const authority = { vendorId: 'vendor-a', draftReceiptsVersion: 1 };
  const listing = { businessName: 'Synthetic listing', category: 'hotel' };
  const create = jest.fn(
    async (_body: Record<string, unknown>, _key?: string) => ({
      success: true,
      draftRequestKey: 'wrong-key',
      replayed: true,
      data: {
        id: 'test-listing',
        vendorId: 'vendor-a',
        regionCode: 'IN',
        ...listing,
        status: 'draft',
        verificationStatus: 'pending',
        kycState: 'DRAFT',
      },
    }),
  );
  const input = { ...t.input, authority, listing, create };
  create.mockRejectedValueOnce(new Error('timeout'));
  await savePrivateVendorDraft(input);
  const stored = t.getReceipt();
  create.mockRejectedValueOnce({ code: 'VALIDATION_ERROR', statusCode: 422 });
  expect(await savePrivateVendorDraft({ ...input, existing: stored })).toEqual({
    kind: 'review_required',
  });
  expect(t.getReceipt()).toEqual(stored);
  expect(await savePrivateVendorDraft({ ...input, existing: stored })).toEqual({
    kind: 'review_required',
  });
  expect(t.getReceipt()).toEqual(stored);
  expect(t.addMedia).not.toHaveBeenCalled();
});

it('requires exact private listing proof on supported fresh create and confirms each child only once', async () => {
  const t = make();
  const listing = { businessName: 'Synthetic listing', category: 'hotel' };
  const create = jest.fn(
    async (_body: Record<string, unknown>, key?: string) => ({
      success: true,
      draftRequestKey: key,
      replayed: false,
      data: {
        id: 'test-listing',
        vendorId: 'vendor-a',
        regionCode: 'IN',
        ...listing,
        status: 'draft',
        verificationStatus: 'pending',
        kycState: 'DRAFT',
      },
    }),
  );
  const input = {
    ...t.input,
    listing,
    authority: { vendorId: 'vendor-a', draftReceiptsVersion: 1 },
    create,
  };
  expect(await savePrivateVendorDraft(input)).toMatchObject({
    kind: 'saved',
    receipt: { complete: true, mediaSaved: 1, servicesSaved: 1 },
  });
  await savePrivateVendorDraft({ ...input, existing: t.getReceipt() });
  expect(create).toHaveBeenCalledTimes(1);
  expect(t.addService).toHaveBeenCalledTimes(1);
});
