import { create } from 'zustand';
import type { QueryClient } from '@tanstack/react-query';
import { apiClient } from '../services/api/client';
import { MMKVStorage } from '../core/storage/MMKVStorage';

export type MarketplaceRegionCode = 'IN' | 'US' | 'EU' | 'SEA';

export interface MarketplaceRegionOption {
  code: MarketplaceRegionCode;
  label: string;
  currency: string;
  symbol: string;
  flag: string;
  paymentRail: string;
}

export const MARKETPLACE_REGIONS: MarketplaceRegionOption[] = [
  {
    code: 'IN',
    label: 'India',
    currency: 'INR',
    symbol: '₹',
    flag: '🇮🇳',
    paymentRail: 'Razorpay Route & UPI',
  },
  {
    code: 'US',
    label: 'United States',
    currency: 'USD',
    symbol: '$',
    flag: '🇺🇸',
    paymentRail: 'Stripe Connect',
  },
  {
    code: 'EU',
    label: 'Europe',
    currency: 'EUR',
    symbol: '€',
    flag: '🇪🇺',
    paymentRail: 'Stripe Connect SEPA',
  },
  {
    code: 'SEA',
    label: 'Southeast Asia',
    currency: 'SGD',
    symbol: 'S$',
    flag: '🇸🇬',
    paymentRail: 'Stripe Connect APAC',
  },
];

const REGION_STORAGE_KEY = 'wakeru_active_region_code_v1';

export function isValidRegionCode(val: unknown): val is MarketplaceRegionCode {
  return val === 'IN' || val === 'US' || val === 'EU' || val === 'SEA';
}

export function getRegionMeta(
  code: MarketplaceRegionCode,
): MarketplaceRegionOption {
  return (
    MARKETPLACE_REGIONS.find(r => r.code === code) || MARKETPLACE_REGIONS[0]
  );
}

function loadInitialRegion(): MarketplaceRegionCode {
  try {
    const saved = MMKVStorage.getString(REGION_STORAGE_KEY);
    if (isValidRegionCode(saved)) {
      apiClient.setRegionCode(saved);
      return saved;
    }
  } catch {
    // Fallback safely in non-native test environments
  }
  apiClient.setRegionCode('IN');
  return 'IN';
}

interface RegionStoreState {
  regionCode: MarketplaceRegionCode;
  regionRevision: number;
  setRegionCode: (
    next: MarketplaceRegionCode,
    queryClient?: QueryClient,
  ) => void;
}

export const useRegionStore = create<RegionStoreState>(set => ({
  regionCode: loadInitialRegion(),
  regionRevision: 0,
  setRegionCode: (next, queryClient) => {
    const normalized = isValidRegionCode(next) ? next : 'IN';
    apiClient.setRegionCode(normalized);
    try {
      MMKVStorage.setItem(REGION_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage write errors in non-native tests
    }
    set(state => ({
      regionCode: normalized,
      regionRevision:
        state.regionRevision + (state.regionCode === normalized ? 0 : 1),
    }));
    if (queryClient) {
      queryClient.invalidateQueries({ queryKey: ['local'] });
      queryClient.invalidateQueries({ queryKey: ['platform-config'] });
    }
  },
}));
