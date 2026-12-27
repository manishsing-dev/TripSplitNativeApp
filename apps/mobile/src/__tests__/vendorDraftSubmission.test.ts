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
