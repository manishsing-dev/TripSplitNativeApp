import { useQuery } from '@tanstack/react-query';
import { useRegionStore } from '../stores/region.store';
import { localServicesApi } from '../services/api/local/master.api';
import { readVendorServiceCatalog } from '../utils/vendorServiceCatalog';

export function useVendorServiceCatalog(
  category?: string | null,
  serviceType = '',
  enabled = true,
) {
  const region = useRegionStore(s => s.regionCode);
  const normalizedCategory = String(category || '')
    .trim()
    .toLowerCase();
  return useQuery({
    queryKey: [
      'vendor-service-catalog-v1',
      region,
      normalizedCategory,
      serviceType,
    ],
    enabled: enabled && Boolean(normalizedCategory),
    queryFn: async () => {
      const response = await localServicesApi.getServiceCatalog(
        normalizedCategory,
        serviceType,
        region,
      );
      const result = readVendorServiceCatalog(
        response,
        region,
        normalizedCategory,
        serviceType,
      );
      if (!result) throw new Error('Could not verify current service catalog.');
      return result;
    },
    staleTime: 60_000,
    retry: false,
  });
}
