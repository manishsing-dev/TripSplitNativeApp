import { verifyVendorLeadsPage } from '../utils/vendorLeadsPage';
const businessId = 'synthetic-business';
const row = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  businessId,
  interactionType: 'enquiry',
  status: 'NEW',
  createdAt: '2026-12-27T12:00:00Z',
  travelerPhone: 'fixture-not-retained',
  travelerEmail: 'fixture@example.invalid',
  vendorNotes: 'fixture notes',
  ...extra,
});
const response = (leads: unknown[], page: number, total: number) => ({
  success: true,
  data: leads,
  leads,
  pagination: { page, limit: 20, total, totalPages: Math.ceil(total / 20) },
});
it('verifies total/page and exposes only minimal activity fields, including enquiry and availability', () => {
  const result = verifyVendorLeadsPage(
    response(
      [
        row('1'),
        row('2', {
          interactionType: 'availability_request',
          status: 'CONTACTED',
        }),
        row('3', {
          interactionType: 'unknown',
          status: 'unknown',
          createdAt: 'not a date',
        }),
      ],
      2,
      23,
    ),
    businessId,
    2,
  );
  expect(result.pagination).toEqual({
    page: 2,
    limit: 20,
    total: 23,
    totalPages: 2,
  });
  expect(result.leads).toEqual([
    {
      id: '1',
      channel: 'enquiry',
      status: 'new',
      createdAt: '2026-12-27T12:00:00Z',
    },
    {
      id: '2',
      channel: 'availability_request',
      status: 'contacted',
      createdAt: '2026-12-27T12:00:00Z',
    },
    { id: '3', channel: 'other', status: 'unknown', createdAt: null },
  ]);
});
it('rejects false-success, malformed metadata, wrong page, sibling IDs and duplicate rows', () => {
  for (const payload of [
    { success: false, data: { leads: [] } },
    { success: true, data: [] },
    response([row('1')], 2, 21),
    response([row('1', { businessId: 'sibling' })], 1, 1),
    response([row('1'), row('1')], 1, 2),
    { ...response([row('1')], 1, 1), leads: [row('different')] },
    response([row('1')], 1, 21),
    response([], 1, 21),
    {
      ...response([], 1, 0),
      pagination: { page: 1, limit: 20, total: 0, totalPages: 1 },
    },
  ])
    expect(() => verifyVendorLeadsPage(payload, businessId, 1)).toThrow(
      'Activity list unavailable.',
    );
  expect(
    verifyVendorLeadsPage(response([], 1, 0), businessId, 1).leads,
  ).toEqual([]);
  expect(() =>
    verifyVendorLeadsPage(response([row('1'), row('2')], 2, 21), businessId, 2),
  ).toThrow('Activity list unavailable.');
});
