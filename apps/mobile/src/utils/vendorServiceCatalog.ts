import type { ServiceBlueprint } from '../types/local.types';

export interface VendorCatalogType {
  slug: string;
  label: string;
  defaultUnit?: string;
  isActive: boolean;
}
export interface VendorCatalogUnit {
  value: string;
  label: string;
  isActive: boolean;
}
export interface VendorServiceCatalog {
  regionCode: string;
  version: string;
  source: 'database' | 'defaults';
  businessCategory: { slug: string };
  serviceTypes: VendorCatalogType[];
  priceUnits: VendorCatalogUnit[];
  selectedService?: {
    serviceType: string;
    isActive: boolean;
    isAllowedForCategory: boolean;
    mappingStatus: string;
    blueprint: ServiceBlueprint | null;
    capabilities?: {
      isQuoteOnly?: boolean;
      supportsUnitInventory?: boolean;
      supportsCapacity?: boolean;
      supportsTimeSlots?: boolean;
      usesDateRange?: boolean;
      bookingFlowMode?: string;
    } | null;
  };
}
const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;

export function readVendorServiceCatalog(
  response: unknown,
  region: string,
  category: string,
  serviceType: string,
): VendorServiceCatalog | null {
  const envelope = obj(response);
  const data = obj(envelope?.data);
  if (
    envelope?.success !== true ||
    !data ||
    data.regionCode !== region ||
    typeof data.version !== 'string' ||
    !data.version ||
    (data.source !== 'database' && data.source !== 'defaults') ||
    obj(data.businessCategory)?.slug !== category ||
    !Array.isArray(data.serviceTypes) ||
    !Array.isArray(data.priceUnits)
  )
    return null;
  const types = data.serviceTypes.map(obj);
  const units = data.priceUnits.map(obj);
  if (
    types.some(
      type =>
        !type ||
        typeof type.slug !== 'string' ||
        !type.slug ||
        typeof type.label !== 'string' ||
        typeof type.isActive !== 'boolean',
    ) ||
    units.some(
      unit =>
        !unit ||
        typeof unit.value !== 'string' ||
        !unit.value ||
        typeof unit.label !== 'string' ||
        typeof unit.isActive !== 'boolean',
    )
  )
    return null;
  if (serviceType && obj(data.selectedService)?.serviceType !== serviceType)
    return null;
  return data as unknown as VendorServiceCatalog;
}
export function vendorCatalogSelection(
  catalog: VendorServiceCatalog | null | undefined,
  serviceType: string,
  unit: string,
) {
  const selected = catalog?.selectedService;
  const validType = Boolean(
    catalog?.serviceTypes.some(
      row => row.slug === serviceType && row.isActive,
    ) &&
    selected?.serviceType === serviceType &&
    selected.isActive &&
    selected.isAllowedForCategory,
  );
  const validUnit = Boolean(
    catalog?.priceUnits.some(row => row.value === unit && row.isActive),
  );
  const mayRequestPublication = Boolean(
    validType &&
    validUnit &&
    catalog?.source === 'database' &&
    selected?.mappingStatus === 'active' &&
    selected.blueprint &&
    selected.capabilities,
  );
  return { validType, validUnit, mayRequestPublication };
}

/** The same values used by the visible inventory controls must reach the API. */
export function explicitInventory(values: Record<string, unknown>) {
  const result: { totalInventory?: number; maxCapacity?: number } = {};
  for (const key of ['totalInventory', 'maxCapacity'] as const) {
    const raw = values[key];
    if (raw === undefined || raw === null || raw === '') continue;
    const n = Number(raw);
    if (
      !/^[1-9]\d*$/.test(String(raw)) ||
      !Number.isSafeInteger(n) ||
      n > 2147483647
    )
      return null;
    result[key] = n;
  }
  return result;
}
