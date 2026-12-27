import {
  pendingAdminListing,
  confirmedAdminListingReview,
  confirmedAdminMediaReview,
} from '../utils/adminReviewGuard';
import type { Business, BusinessMedia } from '../types/local.types';
const listing = (id: string, verificationStatus: string) => ({
  success: true,
  data: { id, verificationStatus, status: 'draft' } as Business,
});
it('requires authoritative exact listing and known open review status', () => {
  expect(pendingAdminListing(listing('qa', 'under_review'), 'qa')).toBe(true);
  expect(pendingAdminListing(listing('other', 'pending'), 'qa')).toBe(false);
  expect(pendingAdminListing(listing('qa', 'unknown'), 'qa')).toBe(false);
  expect(pendingAdminListing(listing('qa', 'verified'), 'qa')).toBe(false);
});
it('checks acknowledgement of exact review status and never requires a fake publication', () => {
  expect(
    confirmedAdminListingReview(listing('qa', 'verified'), 'qa', 'VERIFIED'),
  ).toBe(true);
  expect(
    confirmedAdminListingReview(listing('qa', 'pending'), 'qa', 'VERIFIED'),
  ).toBe(false);
  expect(
    confirmedAdminListingReview(listing('other', 'verified'), 'qa', 'VERIFIED'),
  ).toBe(false);
  expect(
    confirmedAdminListingReview(
      { success: false, data: listing('qa', 'verified').data },
      'qa',
      'VERIFIED',
    ),
  ).toBe(false);
  expect(
    confirmedAdminListingReview(listing('qa', 'rejected'), 'qa', 'REJECTED'),
  ).toBe(true);
});
it('does not confuse acknowledgement for another photo with the selected media', () => {
  expect(
    confirmedAdminMediaReview(
      { id: 'other', moderationStatus: 'APPROVED' } as BusinessMedia,
      'qa',
      'APPROVED',
    ),
  ).toBe(false);
  expect(
    confirmedAdminMediaReview(
      { id: 'qa', moderationStatus: 'APPROVED' } as BusinessMedia,
      'qa',
      'APPROVED',
    ),
  ).toBe(true);
});
