import type { Business, BusinessMedia } from '../types/local.types';

type Response<T> = { success?: unknown; data?: T | null };
const normalize = (value: unknown) =>
  typeof value === 'string' ? value.toUpperCase() : '';

/** Account role is not an authorization substitute: require a fresh exact admin DTO. */
export function pendingAdminListing(
  response: Response<Business> | undefined,
  id: string,
) {
  return Boolean(
    id &&
    response?.success === true &&
    response.data?.id === id &&
    ['PENDING', 'UNDER_REVIEW', 'SUBMITTED', 'PENDING_REVIEW'].includes(
      normalize(response.data.verificationStatus),
    ),
  );
}
export function confirmedAdminListingReview(
  response: Response<Business> | undefined,
  id: string,
  status: 'VERIFIED' | 'REJECTED',
) {
  if (!id || response?.success !== true || response.data?.id !== id)
    return false;
  const actual = normalize(response.data.verificationStatus);
  return status === 'VERIFIED'
    ? ['VERIFIED', 'APPROVED'].includes(actual)
    : actual === 'REJECTED';
}
export function confirmedAdminMediaReview(
  media: BusinessMedia | undefined,
  id: string,
  status: 'APPROVED' | 'REJECTED',
) {
  return Boolean(
    id && media?.id === id && normalize(media.moderationStatus) === status,
  );
}
