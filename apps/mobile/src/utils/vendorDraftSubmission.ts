/**
 * Mobile onboarding is intentionally private: no KYC request, publication,
 * booking or payment action belongs to saving a listing draft.
 *
 * The current create endpoint has no server operation key. Persist an attempt
 * before dispatch and never repeat a write after an ambiguous response.
 */
import type { WizardDraftService } from './onboardingWizard';
import { verifyDraftVendorPrice } from './vendorServicePrice';
import { explicitInventory } from './vendorServiceCatalog';

export type VendorDraftReceipt =
  | { phase: 'creating' }
  | {
      phase: 'saved';
      businessId: string;
      mediaSaved: number;
      servicesSaved: number;
      complete: boolean;
    };

type Response = { success?: unknown; data?: unknown };
const object = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
function canonicalId(value: unknown): string | null {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value)
    ? value
    : null;
}

export function isVendorDraftReceipt(
  value: unknown,
): value is VendorDraftReceipt {
  const item = object(value);
  if (!item) return false;
  if (item.phase === 'creating') return true;
  return (
    item.phase === 'saved' &&
    canonicalId(item.businessId) !== null &&
    typeof item.mediaSaved === 'number' &&
    Number.isSafeInteger(item.mediaSaved) &&
    item.mediaSaved >= 0 &&
    typeof item.servicesSaved === 'number' &&
    Number.isSafeInteger(item.servicesSaved) &&
    item.servicesSaved >= 0 &&
    typeof item.complete === 'boolean'
  );
}

export function verifiedPrivateListingId(
  response: Response,
  expectedRegion: string,
): string | null {
  const data = object(response?.data);
  if (response?.success !== true || !data || data.status !== 'draft')
    return null;
  if (data.regionCode !== expectedRegion) return null;
  return canonicalId(data.id);
}

export function isConfirmedDraftService(
  response: Response,
  businessId: string,
): boolean {
  const data = object(response?.data);
  return (
    response?.success === true &&
    data?.businessId === businessId &&
    data.status === 'draft' &&
    data.isAvailable === false &&
    canonicalId(data.id) !== null
  );
}

function isConfirmedMedia(response: Response, businessId: string): boolean {
  const data = object(response?.data);
  return (
    response?.success === true &&
    data?.businessId === businessId &&
    canonicalId(data.id) !== null
  );
}

export function privateServicePayload(service: WizardDraftService) {
  if (!verifyDraftVendorPrice(service))
    throw new Error('Review saved service currency and price.');
  const inventory = explicitInventory(service.attributes || {});
  if (inventory === null) throw new Error('Review inventory and capacity.');
  return {
    ...inventory,
    serviceName: service.serviceName,
    serviceType: service.serviceType,
    basePriceMinor: service.priceMinor!,
    currency: service.currency!,
    priceUnit: service.priceUnit,
    description: service.description || undefined,
    // The wizard is never a publication action.
    status: 'draft' as const,
    isAvailable: false,
    attributes: service.attributes,
    ...(typeof service.attributes?.imageUrl === 'string' &&
    /^https?:\/\//i.test(service.attributes.imageUrl)
      ? {
          images: [
            { url: service.attributes.imageUrl, altText: service.serviceName },
          ],
        }
      : {}),
  };
}

export function definiteDraftRejection(error: unknown): boolean {
  const value = object(error);
  // This is the API's explicit pre-write validation contract, not an arbitrary
  // 400/5xx, timeout, disconnect or an unrecognized success.
  return (
    value?.code === 'VALIDATION_ERROR' &&
    (value.statusCode === 400 || value.statusCode === 422)
  );
}
interface DraftSubmissionOptions {
  existing: VendorDraftReceipt | null;
  region: string;
  listing: Record<string, unknown>;
  coverUrl: string;
  galleryUrls: string[];
  services: WizardDraftService[];
  isCurrent: () => boolean;
  persist: (receipt: VendorDraftReceipt | null) => boolean;
  create: (data: Record<string, unknown>) => Promise<Response>;
  addMedia: (
    id: string,
    data: {
      url: string;
      mediaType: 'cover' | 'image';
      isCover?: boolean;
      provider: 'url';
    },
  ) => Promise<Response>;
  addService: (
    id: string,
    data: ReturnType<typeof privateServicePayload>,
  ) => Promise<Response>;
}
export type DraftSubmissionResult =
  | { kind: 'saved'; receipt: Extract<VendorDraftReceipt, { phase: 'saved' }> }
  | { kind: 'not_sent' | 'review_required' | 'account_changed' }
  | { kind: 'rejected'; error: unknown };

export async function savePrivateVendorDraft(
  options: DraftSubmissionOptions,
): Promise<DraftSubmissionResult> {
  const { existing, isCurrent, persist, create, addMedia, addService } =
    options;
  if (!isCurrent()) return { kind: 'account_changed' };
  if (existing?.phase === 'creating') return { kind: 'review_required' };
  if (existing?.phase === 'saved') return { kind: 'saved', receipt: existing };
  // Build and validate every service before dispatching the listing create.
  let services: ReturnType<typeof privateServicePayload>[];
  try {
    services = options.services.map(privateServicePayload);
  } catch (error) {
    return { kind: 'rejected', error };
  }
  if (!persist({ phase: 'creating' })) return { kind: 'not_sent' };
  if (!isCurrent()) return { kind: 'account_changed' };
  let id: string | null = null;
  try {
    id = verifiedPrivateListingId(
      await create(options.listing),
      options.region,
    );
  } catch (error) {
    if (!isCurrent()) return { kind: 'account_changed' };
    if (definiteDraftRejection(error) && persist(null))
      return { kind: 'rejected', error };
    return { kind: 'review_required' };
  }
  if (!isCurrent()) return { kind: 'account_changed' };
  if (!id) return { kind: 'review_required' };
  let receipt: Extract<VendorDraftReceipt, { phase: 'saved' }> = {
    phase: 'saved',
    businessId: id,
    mediaSaved: 0,
    servicesSaved: 0,
    complete: false,
  };
  // Saving the identity before children is the replay boundary. A crash or
  // incomplete child result may require review, never a duplicate listing.
  if (!persist(receipt)) return { kind: 'saved', receipt };
  const photos = [
    ...(options.coverUrl.trim()
      ? [
          {
            url: options.coverUrl.trim(),
            mediaType: 'cover' as const,
            isCover: true,
            provider: 'url' as const,
          },
        ]
      : []),
    ...options.galleryUrls
      .filter(url => url.trim())
      .map(url => ({
        url: url.trim(),
        mediaType: 'image' as const,
        provider: 'url' as const,
      })),
  ];
  try {
    for (const photo of photos) {
      if (!isCurrent()) return { kind: 'account_changed' };
      if (!isConfirmedMedia(await addMedia(id, photo), id))
        return { kind: 'saved', receipt };
      if (!isCurrent()) return { kind: 'account_changed' };
      receipt = { ...receipt, mediaSaved: receipt.mediaSaved + 1 };
      if (!persist(receipt)) return { kind: 'saved', receipt };
    }
    for (const service of services) {
      if (!isCurrent()) return { kind: 'account_changed' };
      if (!isConfirmedDraftService(await addService(id, service), id))
        return { kind: 'saved', receipt };
      if (!isCurrent()) return { kind: 'account_changed' };
      receipt = { ...receipt, servicesSaved: receipt.servicesSaved + 1 };
      if (!persist(receipt)) return { kind: 'saved', receipt };
    }
    receipt = { ...receipt, complete: true };
    if (!persist(receipt)) receipt = { ...receipt, complete: false };
    return { kind: 'saved', receipt };
  } catch {
    return isCurrent()
      ? { kind: 'saved', receipt }
      : { kind: 'account_changed' };
  }
}
