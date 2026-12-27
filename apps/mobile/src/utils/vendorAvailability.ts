import type {
  BusinessService,
  ServiceAvailabilityOverride,
} from '../types/local.types';
import {
  savedVendorServicePrice,
  parseVendorServiceMinor,
} from './vendorServicePrice';
import { bookingSnapshotMoney } from './bookingSnapshotMoney';

export function serviceAvailabilityCurrency(service?: BusinessService) {
  return savedVendorServicePrice(service)?.currency ?? null;
}

/** Never use a business-wide guessed denomination for a service override. */
export function availabilityOverrideInput(
  price: string,
  units: string,
  service?: BusinessService,
) {
  if (!service) return null;
  const currency = serviceAvailabilityCurrency(service);
  const priceOverrideMinor = price.trim()
    ? parseVendorServiceMinor(price, currency ?? undefined)
    : null;
  if (
    price.trim() &&
    (priceOverrideMinor === null || priceOverrideMinor > 100000000)
  )
    return null;
  const unitsAvailableOverride = units.trim() ? Number(units.trim()) : null;
  if (
    unitsAvailableOverride !== null &&
    (!/^\d+$/.test(units.trim()) ||
      !Number.isSafeInteger(unitsAvailableOverride) ||
      unitsAvailableOverride < 0 ||
      unitsAvailableOverride > 1000)
  )
    return null;
  if (priceOverrideMinor === null && unitsAvailableOverride === null)
    return null;
  if (
    unitsAvailableOverride !== null &&
    service.totalInventory != null &&
    unitsAvailableOverride > service.totalInventory
  )
    return null;
  return { priceOverrideMinor, unitsAvailableOverride };
}

export function savedRuleCurrency(
  rule: ServiceAvailabilityOverride,
  services: BusinessService[],
) {
  // Whole-business historical price rules have no proved denomination.
  if (!rule.serviceId) return null;
  const service = services.find(
    s => s.id === rule.serviceId && s.businessId === rule.businessId,
  );
  const currency = serviceAvailabilityCurrency(service);
  if (rule.service?.currency && rule.service.currency !== currency) return null;
  return currency;
}
export function availabilityRulePrice(
  rule: ServiceAvailabilityOverride,
  services: BusinessService[],
) {
  const price = bookingSnapshotMoney(
    rule.priceOverrideMinor,
    savedRuleCurrency(rule, services) ?? undefined,
  );
  return price
    ? `${price.currency} ${price.major.toFixed(price.exponent)}`
    : 'Rate needs review';
}

/** Dates are API's half-open ranges; never invent precedence for overlaps. */
export function savedRulesOnDay(
  rules: ServiceAvailabilityOverride[],
  day: string,
  businessId: string,
  serviceId?: string,
) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return [];
  const ms = Date.parse(`${day}T00:00:00.000Z`);
  if (!Number.isFinite(ms)) return [];
  return rules.filter(rule => {
    if (rule.businessId !== businessId) return false;
    if (serviceId && rule.serviceId && rule.serviceId !== serviceId)
      return false;
    const start = Date.parse(rule.startDate),
      end = Date.parse(rule.endDate);
    return (
      Number.isFinite(start) && Number.isFinite(end) && ms >= start && ms < end
    );
  });
}

export function inclusiveRuleEnd(exclusiveEnd: string) {
  const ms = Date.parse(exclusiveEnd);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
