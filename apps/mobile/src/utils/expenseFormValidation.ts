import * as Location from 'expo-location';
import { IExpenseLocation } from '../types/expense.types';

export type SplitMethod =
  'equal' | 'percentage' | 'exact' | 'shares' | 'personal';

export interface SplitMemberDraft {
  userId: string;
  displayName?: string;
  percentage?: number;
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

export function validateExpenseAmount(raw: string): {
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
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return {
      valid: false,
      value: 0,
      title: 'Invalid Precision',
      message: 'Amount can have at most two decimal places.',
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
  return { valid: true, value };
}

export function validateAndBuildSplitPayload(params: {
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
    for (const m of members) {
      if (
        typeof m.percentage !== 'number' ||
        !Number.isFinite(m.percentage) ||
        m.percentage < 0 ||
        m.percentage > 100
      ) {
        return {
          valid: false,
          title: 'Invalid Percentage',
          message: 'Each percentage must be between 0% and 100%.',
        };
      }
    }
    const activePctMembers = members.filter(m => (m.percentage || 0) > 0);
    if (activePctMembers.length === 0) {
      return {
        valid: false,
        title: 'Invalid Percentage',
        message: 'At least one member must have a percentage greater than 0%.',
      };
    }
    const totalPct = activePctMembers.reduce(
      (sum, m) => sum + (m.percentage || 0),
      0,
    );
    if (Math.abs(totalPct - 100) > 0.01) {
      return {
        valid: false,
        title: 'Invalid Percentage',
        message: `Percentages must add up to 100%. (Current total: ${totalPct.toFixed(2).replace(/\.00$/, '')}%)`,
      };
    }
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
    const expectedMinor = Math.round(amountLocal * 100);
    const actualMinor = members.reduce(
      (sum, m) => sum + Math.round((m.amountLocal || 0) * 100),
      0,
    );
    if (actualMinor !== expectedMinor) {
      return {
        valid: false,
        title: 'Amount Mismatch',
        message: `Split amounts must sum to ${(expectedMinor / 100).toFixed(2)}. (Current sum: ${(actualMinor / 100).toFixed(2)})`,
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
      if (
        typeof shares !== 'number' ||
        !Number.isFinite(shares) ||
        shares <= 0
      ) {
        return {
          valid: false,
          title: 'Invalid Shares',
          message: 'Every participant must have at least 1 share.',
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
