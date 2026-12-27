export type LeadChannel =
  | 'call'
  | 'whatsapp'
  | 'directions'
  | 'enquiry'
  | 'availability_request'
  | 'other';
export type VendorLeadSummary = {
  id: string;
  channel: LeadChannel;
  status: string;
  createdAt: string | null;
};
export type VendorLeadsPage = {
  leads: VendorLeadSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};
export const VENDOR_LEAD_PAGE_SIZE = 20;

const validChannels = new Set<string>([
  'call',
  'whatsapp',
  'directions',
  'enquiry',
  'availability_request',
]);
const validStatuses = new Set([
  'new',
  'contacted',
  'interested',
  'converted',
  'closed',
]);
const stringValue = (value: unknown) =>
  typeof value === 'string' ? value.trim().toLowerCase() : '';
const nonnegativeInt = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** Only retain the activity fields this screen presents; no contact details or notes. */
export function verifyVendorLeadsPage(
  response: unknown,
  businessId: string,
  page: number,
): VendorLeadsPage {
  const envelope = response as {
    success?: unknown;
    data?: any;
    leads?: any;
    pagination?: any;
  } | null;
  const pg = envelope?.pagination;
  const rows = envelope?.data;
  const parallelRows = envelope?.leads;
  if (
    envelope?.success !== true ||
    !businessId ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Array.isArray(rows) ||
    !Array.isArray(parallelRows) ||
    parallelRows.length !== rows.length ||
    parallelRows.some(
      (row: any, index: number) =>
        row?.id !== rows[index]?.id ||
        row?.businessId !== rows[index]?.businessId ||
        row?.interactionType !== rows[index]?.interactionType ||
        row?.status !== rows[index]?.status ||
        row?.createdAt !== rows[index]?.createdAt,
    ) ||
    !pg ||
    pg.page !== page ||
    pg.limit !== VENDOR_LEAD_PAGE_SIZE ||
    !nonnegativeInt(pg.total) ||
    !nonnegativeInt(pg.totalPages) ||
    pg.totalPages !== Math.ceil(pg.total / pg.limit) ||
    rows.length !==
      Math.max(0, Math.min(pg.limit, pg.total - (page - 1) * pg.limit))
  )
    throw new Error('Activity list unavailable.');
  const ids = new Set<string>();
  const leads = rows.map((row: any): VendorLeadSummary => {
    if (
      !row ||
      typeof row.id !== 'string' ||
      !row.id ||
      row.businessId !== businessId ||
      ids.has(row.id)
    )
      throw new Error('Activity list unavailable.');
    ids.add(row.id);
    const channel = stringValue(row.interactionType);
    const status = stringValue(row.status);
    const createdAt =
      typeof row.createdAt === 'string' &&
      Number.isFinite(Date.parse(row.createdAt))
        ? row.createdAt
        : null;
    return {
      id: row.id,
      channel: validChannels.has(channel) ? (channel as LeadChannel) : 'other',
      status: validStatuses.has(status) ? status : 'unknown',
      createdAt,
    };
  });
  return {
    leads,
    pagination: {
      page,
      limit: pg.limit,
      total: pg.total,
      totalPages: pg.totalPages,
    },
  };
}

export const leadChannelLabels: Record<LeadChannel, string> = {
  call: 'Phone tap',
  whatsapp: 'WhatsApp tap',
  directions: 'Directions tap',
  enquiry: 'Enquiry',
  availability_request: 'Availability request',
  other: 'Other interaction',
};
