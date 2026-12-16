export interface FeatureFlagService {
  isEnabled(flagKey: string): boolean;
  getVariant(flagKey: string): string | null;
  refreshFlags(): Promise<void>;
}

const DEFAULT_FEATURE_FLAGS: Record<string, boolean | string> = {
  new_dashboard: false,
  split_by_percentages: true,
  ai_receipt_scanner: false,
  ads_enabled: false,
  marketplace_enabled: false,
  vendor_registration_enabled: false,
};

export class DefaultFeatureFlagService implements FeatureFlagService {
  private flags: Record<string, boolean | string> = {
    ...DEFAULT_FEATURE_FLAGS,
  };

  async refreshFlags(): Promise<void> {
    try {
      // Lazy require prevents Jest/headless bootstrap cycles while pulling live public config flags
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { apiClient } = require('@/services/api/client');
      const res = await apiClient.get('/config/flags');
      const payload = res?.data?.flags ?? res?.data ?? {};
      if (payload && typeof payload === 'object') {
        this.flags = {
          ...DEFAULT_FEATURE_FLAGS,
          ...(typeof payload.adsEnabled === 'boolean'
            ? { ads_enabled: payload.adsEnabled }
            : {}),
          ...(typeof payload.marketplaceEnabled === 'boolean'
            ? { marketplace_enabled: payload.marketplaceEnabled }
            : {}),
          ...(typeof payload.vendorRegistrationEnabled === 'boolean'
            ? { vendor_registration_enabled: payload.vendorRegistrationEnabled }
            : {}),
          ...Object.fromEntries(
            Object.entries(payload).filter(
              ([, v]) => typeof v === 'boolean' || typeof v === 'string',
            ),
          ),
        };
      }
    } catch {
      // Keep safe existing/default flags on offline startup
    }
  }

  isEnabled(flagKey: string): boolean {
    return this.flags[flagKey] === true;
  }

  getVariant(flagKey: string): string | null {
    const value = this.flags[flagKey];
    return typeof value === 'string' ? value : null;
  }
}
