import { getCurrencyConfig } from './money/money';
import { exactExpenseV1, exactMinorV1 } from './money/exactExpenseV1';
import * as Location from 'expo-location';
import { IExpenseLocation } from '../types/expense.types';

export type SplitMethod =
  'equal' | 'percentage' | 'exact' | 'shares' | 'personal';

export interface SplitMemberDraft {
  userId: string;
  displayName?: string;
  percentage?: number;
  percentageInput?: string; // Raw form text only; never sent to the API.
  amountLocal?: number;
  shares?: number;
}

export function sanitizeMoneyInput(text: string): string {
  const cleaned = text.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 1) return cleaned;
  const intPart = parts[0];
  const decPart = parts.slice(1).join('').slice(0, 2);
  return `${intPart}.${decPart}`;
}

export function validateExpenseAmount(
  raw: string,
  currency = 'INR',
): {
  valid: boolean;
  value: number;
  title?: string;
  message?: string;
} {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      value: 0,
      title: 'Invalid Amount',
      message: 'Please enter a valid expense amount.',
    };
  }
  const digits = getCurrencyConfig(currency).decimals;
  if (
    !/^\d+(\.\d+)?$/.test(trimmed) ||
    (trimmed.split('.')[1]?.length ?? 0) > digits
  ) {
    return {
      valid: false,
      value: 0,
      title: 'Invalid Precision',
      message: digits
        ? 'Use up to ' + digits + ' decimal places for ' + currency + '.'
        : 'Use whole units for ' + currency + '.',
    };
  }
  const value = parseFloat(trimmed);
  if (!Number.isFinite(value) || value <= 0) {
    return {
      valid: false,
      value: 0,
      title: 'Invalid Amount',
      message: 'Expense amount must be greater than zero.',
    };
  }
  if (exactMinorV1(value, digits) === null)
    return {
      valid: false,
      value: 0,
      title: 'Invalid Amount',
      message: 'Check the amount and currency precision.',
    };
  return { valid: true, value };
}

/** Backend stores share weights as decimal(10,3). Keep all valid existing fractional weights. */
export function parseShareWeight(raw: string): number | null {
  if (!/^\d{1,7}(?:\.\d{1,3})?$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function isValidShareWeight(value: unknown): value is number {
  return typeof value === 'number' && parseShareWeight(String(value)) !== null;
}

/** Percentage splits use two decimal places (one basis point). */
export function parsePercentageInput(raw: string): number | undefined {
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(raw)) return undefined;
  const value = Number(raw);
  return value <= 100 ? value : undefined;
}

export function percentageTotal(members: SplitMemberDraft[]): number | null {
  let points = 0;
  for (const member of members) {
    const value =
      member.percentageInput !== undefined
        ? parsePercentageInput(member.percentageInput)
        : member.percentage;
    if (typeof value !== 'number' || value > 100) return null;
    const inputPoints = exactMinorV1(value, 2);
    if (inputPoints === null) return null;
    points += inputPoints;
  }
  return points / 100;
}

export function validateAndBuildSplitPayload(params: {
  currency?: string;
  splitMethod: SplitMethod;
  amountLocal: number;
  memberIds?: string[];
  members?: SplitMemberDraft[];
}):
  | {
      valid: true;
      split: {
        method: SplitMethod;
        memberIds?: string[];
        members?: SplitMemberDraft[];
      };
    }
  | { valid: false; title: string; message: string } {
  const { splitMethod, amountLocal, memberIds = [], members = [] } = params;

  if (splitMethod === 'personal') {
    return { valid: true, split: { method: 'personal' } };
  }

  if (splitMethod === 'equal') {
    const uniqueIds = Array.from(new Set(memberIds.filter(Boolean)));
    if (uniqueIds.length === 0) {
      return {
        valid: false,
        title: 'Select Members',
        message:
          'Please select at least one member to split this expense with.',
      };
    }
    return { valid: true, split: { method: 'equal', memberIds: uniqueIds } };
  }

  if (members.length === 0) {
    return {
      valid: false,
      title: 'Invalid Split',
      message: 'Please configure the split details before saving.',
    };
  }

  if (splitMethod === 'percentage') {
    const totalPct = percentageTotal(members);
    if (totalPct === null) {
      return {
        valid: false,
        title: 'Invalid Percentage',
        message:
          'Each percentage must be between 0% and 100% with up to 2 decimal places.',
      };
    }
    if (totalPct !== 100) {
      return {
        valid: false,
        title: 'Invalid Percentage',
        message: `Percentages must add up to 100%. (Current total: ${totalPct.toFixed(2).replace(/\.00$/, '')}%)`,
      };
    }
    const activePctMembers = members
      .map(({ percentageInput, ...m }) => ({
        ...m,
        percentage:
          percentageInput !== undefined
            ? parsePercentageInput(percentageInput)
            : m.percentage,
      }))
      .filter(m => (m.percentage ?? 0) > 0);
    return {
      valid: true,
      split: { method: 'percentage', members: activePctMembers },
    };
  }

  if (splitMethod === 'exact') {
    for (const m of members) {
      const val = m.amountLocal ?? 0;
      if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
        return {
          valid: false,
          title: 'Invalid Split Amount',
          message: 'Exact split amounts cannot be negative.',
        };
      }
    }
    const currency = params.currency ?? 'INR';
    const decimals = getCurrencyConfig(currency).decimals;
    const valid = exactExpenseV1(
      {
        currency,
        amountLocal,
        members: members.map(m => ({
          userId: m.userId,
          amountLocal: m.amountLocal ?? 0,
        })),
      },
      decimals,
    );
    if (!valid) {
      return {
        valid: false,
        title: 'Amount Mismatch',
        message:
          'Use each member once and split exactly ' +
          amountLocal.toFixed(decimals) +
          ' ' +
          currency +
          '.',
      };
    }
    return {
      valid: true,
      split: { method: 'exact', members },
    };
  }

  if (splitMethod === 'shares') {
    for (const m of members) {
      const shares = m.shares ?? 0;
      if (!isValidShareWeight(shares)) {
        return {
          valid: false,
          title: 'Invalid Shares',
          message:
            'Enter a positive share weight for each participant, with up to 3 decimal places.',
        };
      }
    }
    return {
      valid: true,
      split: { method: 'shares', members },
    };
  }

  return {
    valid: false,
    title: 'Invalid Split',
    message: 'Unsupported split method selected.',
  };
}

export async function captureCurrentExpenseLocation(options?: {
  onlyIfGranted?: boolean;
}): Promise<
  | { ok: true; location: IExpenseLocation }
  | {
      ok: false;
      reason:
        | 'permission_denied'
        | 'permission_blocked'
        | 'services_disabled'
        | 'timeout'
        | 'unavailable';
      message: string;
    }
> {
  try {
    const existingPerm = await Location.getForegroundPermissionsAsync();
    if (!existingPerm.granted && options?.onlyIfGranted) {
      return {
        ok: false,
        reason:
          existingPerm.canAskAgain === false
            ? 'permission_blocked'
            : 'permission_denied',
        message: 'Location permission has not been granted yet.',
      };
    }
    const perm = existingPerm.granted
      ? existingPerm
      : await Location.requestForegroundPermissionsAsync();

    if (!perm.granted) {
      if (perm.canAskAgain === false) {
        return {
          ok: false,
          reason: 'permission_blocked',
          message:
            'Location permission is permanently denied. Enable it in Settings or drop a pin manually.',
        };
      }
      return {
        ok: false,
        reason: 'permission_denied',
        message:
          'Location permission denied. You can pick a location on the map or save without one.',
      };
    }

    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
      timeoutMs: 10000,
    });

    const { latitude, longitude } = pos.coords;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return {
        ok: false,
        reason: 'unavailable',
        message: 'Could not read valid GPS coordinates.',
      };
    }

    const baseLocation: IExpenseLocation = {
      latitude,
      longitude,
      source: 'gps',
    };

    try {
      const { locationApi } = require('../services/api/location.api');
      const geoRes = (await locationApi.getLocationInfo(
        latitude,
        longitude,
      )) as any;
      const place =
        geoRes?.data?.data !== undefined ? geoRes.data.data : geoRes?.data;
      if (place) {
        baseLocation.address = place.formattedAddress;
        baseLocation.placeName =
          place.city || place.state || place.country || undefined;
        baseLocation.city = place.city;
        baseLocation.country = place.country;
        baseLocation.name =
          place.formattedAddress ||
          [place.city, place.country].filter(Boolean).join(', ') ||
          undefined;
      }
    } catch {
      // Reverse geocode failed (e.g. offline): keep raw GPS coordinates cleanly
    }

    return { ok: true, location: baseLocation };
  } catch (err: any) {
    const code = err?.code;
    if (code === 'LOCATION_SERVICES_DISABLED') {
      return {
        ok: false,
        reason: 'services_disabled',
        message:
          'Device GPS / Location Services are turned off. Enable GPS or pick a location on the map.',
      };
    }
    if (code === 'LOCATION_TIMEOUT') {
      return {
        ok: false,
        reason: 'timeout',
        message:
          'GPS took too long to respond. Try again or pick a location on the map.',
      };
    }
    if (code === 'LOCATION_PERMISSION_DENIED') {
      return {
        ok: false,
        reason: 'permission_denied',
        message: 'Location permission denied.',
      };
    }
    return {
      ok: false,
      reason: 'unavailable',
      message:
        err?.message ||
        'Location is currently unavailable. You can still save the expense without it.',
    };
  }
}

export function formatExpenseLocationLabel(
  loc?: IExpenseLocation | null,
): string {
  if (!loc) return 'Drop a pin or use current GPS';
  const named =
    loc.name ||
    loc.address ||
    [loc.placeName || loc.city, loc.country].filter(Boolean).join(', ');
  const coords =
    typeof loc.latitude === 'number' && typeof loc.longitude === 'number'
      ? `${loc.latitude.toFixed(4)}, ${loc.longitude.toFixed(4)}`
      : '';
  const sourceTag =
    loc.source === 'gps' ? 'GPS' : loc.source === 'manual' ? 'Pinned' : '';
  const main = named || coords || 'Location attached';
  return sourceTag ? `${main} (${sourceTag})` : main;
}
