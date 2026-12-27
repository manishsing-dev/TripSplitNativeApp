import {
  formatCompletenessSummary,
  getBusinessCompleteness,
  getBusinessCounts,
  getBusinessStatusDisplay,
  resolveBusinessCoverUrl,
} from '../../src/utils/businessSelectors';
import {
  businessProfileFormSchema,
  businessProfileUpdateSchema,
  businessServiceFormSchema,
  extractZodFieldErrors,
} from '../../src/utils/businessValidation';
import type { Business } from '../../src/types/local.types';

describe('Phase 1 Business selectors & single source of truth', () => {
  it('derives identical counts from list card DTO and detail arrays, excluding archived services', () => {
    const sharedCounts = {
      services: 2,
      publishedServices: 1,
      draftServices: 1,
      photos: 3,
      offers: 1,
      activeOffers: 1,
      reviews: 4,
      pendingRequests: 2,
      reservations: 1,
      leads: 5,
    };

    const cardDto: Partial<Business> = {
      id: 'biz-1',
      businessName: 'Sunrise Retreat',
      counts: sharedCounts,
    };

    const cardDerived = getBusinessCounts(cardDto);
    expect(cardDerived).toEqual(sharedCounts);

    const detailDerived = getBusinessCounts(cardDto, {
      services: [
        {
          id: 's1',
          businessId: 'biz-1',
          serviceName: 'Deluxe Suite',
          serviceType: 'room',
          basePriceMinor: 450000,
          currency: 'INR',
          isAvailable: true,
          status: 'published',
        },
        {
          id: 's2',
          businessId: 'biz-1',
          serviceName: 'Winter Package',
          serviceType: 'package',
          basePriceMinor: 650000,
          currency: 'INR',
          isAvailable: false,
          status: 'draft',
        },
        {
          id: 's3',
          businessId: 'biz-1',
          serviceName: 'Old Archived Room',
          serviceType: 'room',
          basePriceMinor: 300000,
          currency: 'INR',
          isAvailable: false,
          status: 'archived',
        },
      ],
      media: [
        {
          id: 'm1',
          url: 'https://cdn.example/1.jpg',
          mediaType: 'cover',
          isCover: true,
        },
        { id: 'm2', url: 'https://cdn.example/2.jpg', mediaType: 'image' },
        { id: 'm3', url: 'https://cdn.example/3.jpg', mediaType: 'image' },
      ],
      offers: [
        {
          id: 'o1',
          businessId: 'biz-1',
          title: 'Early Bird',
          status: 'active',
        },
      ],
      reviews: [
        {
          id: 'r1',
          businessId: 'biz-1',
          rating: 5,
          status: 'published',
          createdAt: '2026-01-01',
        },
        {
          id: 'r2',
          businessId: 'biz-1',
          rating: 4,
          status: 'published',
          createdAt: '2026-01-02',
        },
        {
          id: 'r3',
          businessId: 'biz-1',
          rating: 5,
          status: 'published',
          createdAt: '2026-01-03',
        },
        {
          id: 'r4',
          businessId: 'biz-1',
          rating: 4,
          status: 'published',
          createdAt: '2026-01-04',
        },
      ],
      pendingRequests: 2,
      reservations: 1,
      leads: 5,
    });

    expect(detailDerived).toEqual(cardDerived);
  });

  it('never generates contradictory completeness copy like 65% with "100% complete"', () => {
    const partial = getBusinessCompleteness({
      completenessScore: 65,
      completeness: {
        score: 65,
        completedChecklist: [
          'Photos',
          'Hours',
          'Location',
          'Description',
          'Contact',
        ],
        suggestedActions: ['Add starting prices for your services'],
        missingFields: ['Add starting prices for your services'],
        // Simulate stale/bad summary from an older client or cache:
        summaryText: 'Your listing is 100% complete!',
      },
    });

    expect(partial.score).toBe(65);
    expect(partial.summaryText).toContain('65% complete');
    expect(partial.summaryText).toContain(
      'Add starting prices for your services',
    );
    expect(partial.summaryText).not.toContain('100% complete');

    const full = getBusinessCompleteness({
      completenessScore: 100,
      completeness: {
        score: 100,
        completedChecklist: [
          'Photos',
          'Hours',
          'Location',
          'Description',
          'Contact',
          'Pricing',
          'Amenities',
          'Policies',
        ],
        suggestedActions: [],
        missingFields: [],
      },
    });
    expect(full.score).toBe(100);
    expect(full.summaryText).toBe('Your profile is 100% complete.');

    expect(formatCompletenessSummary(-10)).toBe('Your profile is 0% complete.');
    expect(formatCompletenessSummary(145)).toBe(
      'Your profile is 100% complete.',
    );
  });

  it('maps verification statuses to plain-language labels without audit jargon', () => {
    expect(
      getBusinessStatusDisplay({ verificationStatus: 'pending' }),
    ).toMatchObject({
      label: 'Under review',
      tone: 'warning',
      isUnderReview: true,
    });
    expect(
      getBusinessStatusDisplay({ verificationStatus: 'verified' }),
    ).toMatchObject({
      label: 'Verified',
      tone: 'verified',
      isVerified: true,
    });
    expect(
      getBusinessStatusDisplay({ verificationStatus: 'rejected' }),
    ).toMatchObject({
      label: 'Needs updates',
      tone: 'danger',
      isRejected: true,
    });
    expect(
      getBusinessStatusDisplay({ verificationStatus: 'suspended' }),
    ).toMatchObject({
      label: 'Suspended',
      tone: 'danger',
    });
  });

  it('resolves business cover photo from coverImageUrl then cover media then first photo', () => {
    expect(
      resolveBusinessCoverUrl({
        coverImageUrl: 'https://cdn.example/explicit-cover.jpg',
        media: [
          {
            id: '1',
            url: 'https://cdn.example/gallery.jpg',
            mediaType: 'image',
          },
        ],
      }),
    ).toBe('https://cdn.example/explicit-cover.jpg');

    expect(
      resolveBusinessCoverUrl({
        media: [
          { id: '1', url: 'https://cdn.example/first.jpg', mediaType: 'image' },
          {
            id: '2',
            url: 'https://cdn.example/cover.jpg',
            mediaType: 'cover',
            isCover: true,
          },
        ],
      }),
    ).toBe('https://cdn.example/cover.jpg');

    expect(resolveBusinessCoverUrl({ media: [] })).toBeNull();
  });
});

describe('Phase 1 Zod validation schemas', () => {
  it('validates business creation and update inputs cleanly without coercing empty coordinates to 0', () => {
    const valid = businessProfileFormSchema.safeParse({
      businessName: 'Himalayan Base Camp',
      category: 'hotel',
      phone: '+919876543210',
      email: 'desk@basecamp.in',
      city: 'Manali',
      latitude: '',
      longitude: '',
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.latitude).toBeUndefined();
      expect(valid.data.longitude).toBeUndefined();
    }

    const invalid = businessProfileFormSchema.safeParse({
      businessName: 'A',
      category: 'hotel',
      phone: '12',
      email: 'not-an-email',
      city: '',
      latitude: '120',
    });
    expect(invalid.success).toBe(false);
    if (!invalid.success) {
      const errors = extractZodFieldErrors(invalid);
      expect(errors.businessName).toBeDefined();
      expect(errors.phone).toBeDefined();
      expect(errors.email).toBeDefined();
      expect(errors.city).toBeDefined();
      expect(errors.latitude).toBeDefined();
    }

    const updatePartial = businessProfileUpdateSchema.safeParse({
      businessName: 'Updated Resort Name',
      category: 'resort',
      phone: '',
      city: 'Shimla',
    });
    expect(updatePartial.success).toBe(true);
  });

  it('requires explicit service unit and defaults status to draft', () => {
    const valid = businessServiceFormSchema.safeParse({
      serviceName: 'Luxury Tent',
      serviceType: 'room',
      priceMinor: 250000,
      currency: 'INR',
      priceUnit: 'per night',
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.status).toBe('draft');
      expect(valid.data.totalInventory).toBe(1);
    }

    const badPrice = businessServiceFormSchema.safeParse({
      serviceName: 'Luxury Tent',
      serviceType: 'room',
      priceMinor: -100,
      currency: 'INR',
      priceUnit: 'per night',
    });
    expect(badPrice.success).toBe(false);
  });
});
