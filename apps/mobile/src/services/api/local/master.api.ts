import apiClient from '../client';
import {
  LocalPaginationMeta,
  MasterCategory,
  MasterItem,
  MasterDestination,
  MasterBootstrapPayload,
  DiscoverFiltersPayload,
  MasterCountry,
  MasterState,
  MasterCity,
  MasterFxRates,
  ServiceBlueprint,
} from '../../../types/local.types';

export const localMasterApi = {
  getBootstrap: (region?: string, etag?: string) =>
    apiClient.getRaw<{
      success: boolean;
      version?: string;
      data: MasterBootstrapPayload;
    }>('/master/bootstrap', {
      params: region ? { region } : undefined,
      headers: etag ? { 'If-None-Match': etag } : undefined,
      validateStatus: status =>
        (status >= 200 && status < 300) || status === 304,
    }),

  getDiscoverFilters: (region?: string) =>
    apiClient.get<{ success: boolean; data: DiscoverFiltersPayload }>(
      '/master/discover-filters',
      {
        params: region ? { region } : undefined,
      },
    ),

  getCategories: () =>
    apiClient.get<{ success: boolean; data: MasterCategory[] }>(
      '/master/categories',
    ),

  getBusinessCategories: () =>
    apiClient.get<{ success: boolean; data: MasterItem[] }>(
      '/master/business-categories',
    ),

  getCategoryItems: (slug: string) =>
    apiClient.get<{ success: boolean; data: MasterItem[] }>(
      `/master/categories/${slug}/items`,
    ),

  getAmenities: (category?: string) =>
    apiClient.get<{ success: boolean; data: MasterItem[] }>(
      '/master/amenities',
      {
        params: { category },
      },
    ),

  getPriceUnits: (serviceType?: string, category?: string) =>
    apiClient.get<{ success: boolean; data: MasterItem[] }>('/master/units', {
      params: { serviceType, category },
    }),

  getDestinations: () =>
    apiClient.get<{ success: boolean; data: MasterDestination[] }>(
      '/master/destinations',
    ),

  getBlueprints: () =>
    apiClient.get<{ success: boolean; data: ServiceBlueprint[] }>(
      '/master/blueprints',
    ),

  getBlueprintBySlug: (slug: string) =>
    apiClient.get<{ success: boolean; data: ServiceBlueprint }>(
      `/master/blueprints/${encodeURIComponent(slug)}`,
    ),

  getGeoCountries: () =>
    apiClient.get<{ success: boolean; data: MasterCountry[] }>(
      '/master/geo/countries',
    ),

  getGeoStates: (iso2: string) =>
    apiClient.get<{ success: boolean; data: MasterState[] }>(
      `/master/geo/countries/${encodeURIComponent(iso2)}/states`,
    ),

  getGeoCities: (iso2: string, stateCode: string) =>
    apiClient.get<{ success: boolean; data: MasterCity[] }>(
      `/master/geo/countries/${encodeURIComponent(iso2)}/states/${encodeURIComponent(stateCode)}/cities`,
    ),

  getFxRates: (base = 'INR', symbols?: string[]) =>
    apiClient.get<{ success: boolean; data: MasterFxRates }>(
      '/master/fx-rates',
      {
        params: {
          base,
          ...(symbols && symbols.length > 0
            ? { symbols: symbols.join(',') }
            : {}),
        },
      },
    ),
};

export const localServicesApi = {
  getServiceCatalog: (category: string, serviceType: string, region: string) =>
    apiClient.get<unknown>('/services/catalog', {
      params: { category, ...(serviceType ? { serviceType } : {}), region },
    }),
  getServiceTypes: (category: string) =>
    apiClient.get<{ success: boolean; data: string[] }>('/services/types', {
      params: { category },
    }),
};

export interface MasterAdminStats {
  totalCategories?: number;
  totalItems?: number;
  activeItems?: number;
  totalMappings?: number;
  totalBlueprints?: number;
  categoryCount?: number;
  itemCount?: number;
  [key: string]: unknown;
}

export const masterAdminApi = {
  getStats: () =>
    apiClient.get<{ success: boolean; data: MasterAdminStats }>(
      '/master/admin/stats',
    ),

  listItems: (params?: {
    categorySlug?: string;
    masterCategoryId?: string;
    isActive?: 'true' | 'false';
    search?: string;
    page?: number;
    limit?: number;
    sort?: string;
    order?: 'asc' | 'desc';
    view?: 'summary' | 'full';
    fields?: string;
  }) => {
    const query = params
      ? {
          page: params.page ?? 1,
          limit: Math.min(50, Math.max(1, params.limit ?? 20)),
          view: params.view ?? 'summary',
          ...(params.categorySlug ? { categorySlug: params.categorySlug } : {}),
          ...(params.masterCategoryId
            ? { masterCategoryId: params.masterCategoryId }
            : {}),
          ...(params.isActive !== undefined
            ? { isActive: params.isActive }
            : {}),
          ...(params.search ? { search: params.search } : {}),
          ...(params.sort ? { sort: params.sort } : {}),
          ...(params.order ? { order: params.order } : {}),
          ...(params.fields ? { fields: params.fields } : {}),
        }
      : { page: 1, limit: 20, view: 'summary' };

    return apiClient.get<{
      success: boolean;
      data: MasterItem[];
      pagination?: LocalPaginationMeta;
    }>('/master/admin/items', { params: query });
  },

  getItemById: (id: string) =>
    apiClient.get<{ success: boolean; data: MasterItem }>(
      `/master/admin/items/${encodeURIComponent(id)}`,
    ),

  syncDefaults: () =>
    apiClient.post<{ success: boolean; data: MasterAdminStats }>(
      '/master/admin/sync-defaults',
      {},
    ),
};
