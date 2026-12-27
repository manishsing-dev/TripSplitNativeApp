import type {
  Business,
  LocalPaginationMeta,
  VendorProfile,
  VendorDashboardSummary,
} from '../types/local.types';

export type VendorHomeScope = {
  owner: string | null;
  epoch: number;
  region: string;
};
const object = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const exact = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.trim() === value;
const count = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
export function safeVendorSession(raw: unknown, scope: VendorHomeScope) {
  const res = object(raw),
    data = object(res?.data);
  if (
    !scope.owner ||
    res?.success !== true ||
    !data ||
    typeof data.hasVendorAccount !== 'boolean'
  )
    throw Error('Current business session could not be verified.');
  if (data.hasVendorAccount === false) {
    if (data.vendor !== null)
      throw Error('Current business session is inconsistent.');
    return {
      hasVendorAccount: false,
      vendor: null,
      draftReceiptsVersion: data.draftReceiptsVersion === 1 ? 1 : undefined,
    };
  }
  const item = object(data.vendor);
  if (
    !item ||
    !exact(item.id) ||
    item.regionCode !== scope.region ||
    typeof item.status !== 'string' ||
    item.status.toLowerCase() !== 'active' ||
    (item.mongoUserId !== undefined &&
      item.mongoUserId !== null &&
      item.mongoUserId !== scope.owner)
  )
    throw Error('Current vendor account or region could not be verified.');
  // No bearer, OTP, password, provider or arbitrary nested data in UI caches.
  const vendor = {
    id: item.id,
    regionCode: scope.region,
    status: 'ACTIVE' as const,
    email: typeof item.email === 'string' ? item.email : '',
    name: typeof item.name === 'string' ? item.name : '',
    createdAt: typeof item.createdAt === 'string' ? item.createdAt : '',
    ...(typeof item.phone === 'string' ? { phone: item.phone } : {}),
    ...(typeof item.businessName === 'string'
      ? { businessName: item.businessName }
      : {}),
    ...(typeof item.city === 'string' ? { city: item.city } : {}),
    ...(typeof item.kycStatus === 'string'
      ? { kycStatus: item.kycStatus }
      : {}),
  } satisfies VendorProfile & { regionCode: string };
  return {
    hasVendorAccount: true,
    vendor,
    draftReceiptsVersion: data.draftReceiptsVersion === 1 ? 1 : undefined,
  };
}
export type VerifiedVendorPage = {
  items: Business[];
  pagination: LocalPaginationMeta;
};
export function verifiedVendorBusinessPage(
  value: unknown,
  scope: VendorHomeScope,
  page: number,
  limit: number,
  vendorId?: string,
): VerifiedVendorPage {
  const res = object(value),
    meta = object(res?.pagination);
  if (
    !scope.owner ||
    res?.success !== true ||
    !Array.isArray(res.data) ||
    !meta ||
    meta.page !== page ||
    meta.limit !== limit ||
    !count(meta.total) ||
    meta.totalPages !== Math.max(1, Math.ceil(meta.total / limit)) ||
    (meta.hasMore !== undefined &&
      meta.hasMore !== page * limit < meta.total) ||
    res.data.length !==
      Math.min(limit, Math.max(0, meta.total - (page - 1) * limit))
  )
    throw Error('Business directory response could not be verified.');
  const seen = new Set<string>();
  let actualVendor = vendorId;
  for (const raw of res.data) {
    const row = object(raw);
    if (
      !row ||
      !exact(row.id) ||
      seen.has(row.id) ||
      !exact(row.vendorId) ||
      row.regionCode !== scope.region ||
      !exact(row.businessName) ||
      !exact(row.category) ||
      !exact(row.status) ||
      !exact(row.verificationStatus)
    )
      throw Error('Business directory contains an unverified listing.');
    actualVendor = actualVendor ?? row.vendorId;
    if (row.vendorId !== actualVendor)
      throw Error('Business directory owner changed.');
    seen.add(row.id);
  }
  return {
    items: res.data as Business[],
    pagination: {
      page,
      limit,
      total: meta.total,
      totalPages: meta.totalPages as number,
      hasMore: page * limit < meta.total,
    },
  };
}
export function combineVendorBusinessPages(
  pages: readonly VerifiedVendorPage[],
): VerifiedVendorPage | null {
  if (!pages.length) return null;
  const first = pages[0].pagination,
    ids = new Set<string>(),
    items: Business[] = [];
  for (let i = 0; i < pages.length; i++) {
    const { pagination, items: rows } = pages[i];
    if (
      pagination.page !== i + 1 ||
      pagination.total !== first.total ||
      pagination.limit !== first.limit ||
      pagination.totalPages !== first.totalPages
    )
      return null;
    for (const row of rows) {
      if (ids.has(row.id)) return null;
      ids.add(row.id);
      items.push(row);
    }
  }
  return { items, pagination: pages[pages.length - 1].pagination };
}
export function verifiedDashboardSummary(
  value: unknown,
): VendorDashboardSummary {
  const res = object(value),
    data = object(res?.data);
  if (
    res?.success !== true ||
    !data ||
    ![
      'todayNewRequests',
      'pendingRequestsTotal',
      'upcomingBookings',
      'totalReviews',
      'unreadMessages',
      'businessesCount',
      'verifiedCount',
      'underReviewCount',
    ].every(k => count(data[k])) ||
    Number(data.verifiedCount) > Number(data.businessesCount) ||
    Number(data.underReviewCount) > Number(data.businessesCount)
  )
    throw Error('Business dashboard could not be verified.');
  return data as unknown as VendorDashboardSummary;
}
