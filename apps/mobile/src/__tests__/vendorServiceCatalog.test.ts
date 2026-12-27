import {
  readVendorServiceCatalog,
  vendorCatalogSelection,
} from '../utils/vendorServiceCatalog';

const response = (
  category = 'hotel',
  serviceType = 'room',
  source = 'database',
) => ({
  success: true,
  data: {
    regionCode: 'IN',
    version: 'catalog-v1',
    source,
    businessCategory: { slug: category },
    serviceTypes: [{ slug: serviceType, label: 'Service', isActive: true }],
    priceUnits: [{ value: 'per night', label: 'Night', isActive: true }],
    selectedService: {
      serviceType,
      isActive: true,
      isAllowedForCategory: true,
      mappingStatus: 'active',
      blueprint: { vendorFormSchema: { fields: [] } },
      capabilities: { isQuoteOnly: category === 'photographer' },
    },
  },
});
it('uses returned regional room mapping and exact active pricing unit', () => {
  const catalog = readVendorServiceCatalog(response(), 'IN', 'hotel', 'room');
  expect(vendorCatalogSelection(catalog, 'room', 'per night')).toEqual({
    validType: true,
    validUnit: true,
    mayRequestPublication: true,
  });
  expect(
    vendorCatalogSelection(catalog, 'activity', 'per night').validType,
  ).toBe(false);
  expect(vendorCatalogSelection(catalog, 'room', 'per session').validUnit).toBe(
    false,
  );
});
it('does not reuse a hotel room catalog when switching to photographer', () => {
  expect(
    readVendorServiceCatalog(response(), 'IN', 'photographer', 'package'),
  ).toBeNull();
  expect(
    readVendorServiceCatalog(response(), 'US', 'hotel', 'room'),
  ).toBeNull();
  const catalog = readVendorServiceCatalog(
    response('photographer', 'package'),
    'IN',
    'photographer',
    'package',
  );
  expect(catalog?.selectedService?.capabilities?.isQuoteOnly).toBe(true);
});
it('permits private drafts but never publication from fallback master data', () => {
  const catalog = readVendorServiceCatalog(
    response('hotel', 'room', 'defaults'),
    'IN',
    'hotel',
    'room',
  );
  expect(vendorCatalogSelection(catalog, 'room', 'per night')).toEqual({
    validType: true,
    validUnit: true,
    mayRequestPublication: false,
  });
});
it('rejects malformed catalog response and stale service selection', () => {
  expect(
    readVendorServiceCatalog(
      { success: true, data: {} },
      'IN',
      'hotel',
      'room',
    ),
  ).toBeNull();
  expect(
    readVendorServiceCatalog(response(), 'IN', 'hotel', 'activity'),
  ).toBeNull();
});
