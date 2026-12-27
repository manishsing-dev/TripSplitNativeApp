import { z } from 'zod';
import { serverCurrencyExponent } from './bookingSnapshotMoney';

export const BUSINESS_CATEGORIES = [
  'hotel',
  'resort',
  'homestay',
  'hostel',
  'restaurant',
  'cafe',
  'bakery',
  'cab',
  'bike_rental',
  'car_rental',
  'tour_guide',
  'tour_operator',
  'activity_provider',
  'shop',
  'travel_agent',
  'photographer',
  'stay',
  'dining',
  'rental',
  'transport',
  'activity',
  'attraction',
  'shopping',
  'local_service',
  'other',
] as const;

export const SERVICE_TYPES = [
  'room',
  'table',
  'rental_unit',
  'activity',
  'tour',
  'package',
  'menu_item',
  'other',
] as const;

export const SERVICE_STATUSES = [
  'draft',
  'published',
  'paused',
  'archived',
] as const;

const optionalCoordinate = (min: number, max: number, label: string) =>
  z.preprocess(
    val => (val === '' || val === null || val === undefined ? undefined : val),
    z.coerce
      .number()
      .finite(`${label} must be a valid number`)
      .min(min, `${label} must be between ${min} and ${max}`)
      .max(max, `${label} must be between ${min} and ${max}`)
      .optional(),
  );

export const businessProfileFormSchema = z.object({
  businessName: z
    .string()
    .trim()
    .min(2, 'Business name must be at least 2 characters')
    .max(100, 'Business name must be 100 characters or fewer'),
  category: z.string().trim().min(1, 'Please choose a business category'),
  description: z
    .string()
    .max(2000, 'Description cannot exceed 2000 characters')
    .optional(),
  phone: z
    .string()
    .trim()
    .min(5, 'Enter a valid phone number (at least 5 characters)')
    .max(50),
  whatsapp: z.string().max(50).optional(),
  email: z.string().trim().email('Enter a valid business email address'),
  websiteUrl: z.string().max(500).optional(),
  googleMapsUrl: z.string().max(500).optional(),
  address: z.string().max(300).optional(),
  city: z.string().trim().min(1, 'City is required').max(100),
  state: z.string().max(100).optional(),
  country: z.string().max(100).optional(),
  postalCode: z.string().max(20).optional(),
  latitude: optionalCoordinate(-90, 90, 'Latitude'),
  longitude: optionalCoordinate(-180, 180, 'Longitude'),
});

export const businessServiceFormSchema = z.object({
  serviceName: z
    .string()
    .trim()
    .min(2, 'Service name must be at least 2 characters')
    .max(100, 'Service name must be 100 characters or fewer'),
  serviceType: z
    .string()
    .trim()
    .min(1, 'Choose a service type')
    .max(50)
    .regex(/^[a-z0-9_-]+$/, 'Choose a valid service type'),
  description: z.string().max(1000).optional(),
  priceMinor: z.coerce.number().int().min(0, 'Price must be 0 or greater'),
  currency: z
    .string()
    .refine(
      v => serverCurrencyExponent(v) !== null,
      'Choose a supported currency',
    ),
  priceUnit: z.string().trim().min(1, 'Choose a price unit').max(30),
  maxCapacity: z.coerce.number().int().positive().optional(),
  totalInventory: z.coerce.number().int().min(1).default(1),
  status: z.enum(SERVICE_STATUSES).default('draft'),
});

export const businessProfileUpdateSchema = z.object({
  businessName: businessProfileFormSchema.shape.businessName,
  category: businessProfileFormSchema.shape.category,
  description: businessProfileFormSchema.shape.description,
  phone: z
    .string()
    .trim()
    .refine(
      v => v.length === 0 || v.length >= 5,
      'Enter a valid phone number (at least 5 characters)',
    )
    .max(50, 'Phone number is too long')
    .optional(),
  whatsapp: businessProfileFormSchema.shape.whatsapp,
  address: businessProfileFormSchema.shape.address,
  city: z.string().trim().max(100, 'City name is too long').optional(),
  state: businessProfileFormSchema.shape.state,
  postalCode: businessProfileFormSchema.shape.postalCode,
  googleMapsUrl: businessProfileFormSchema.shape.googleMapsUrl,
  latitude: businessProfileFormSchema.shape.latitude,
  longitude: businessProfileFormSchema.shape.longitude,
});

export type BusinessProfileFormValues = z.infer<
  typeof businessProfileFormSchema
>;
export type BusinessServiceFormValues = z.infer<
  typeof businessServiceFormSchema
>;

export const vendorPayoutSettingsSchema = z
  .object({
    accountHolderName: z
      .string()
      .trim()
      .min(2, 'Account holder name is required')
      .max(120, 'Account holder name is too long'),
    upiId: z
      .string()
      .trim()
      .max(120)
      .optional()
      .refine(v => !v || /^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(v), {
        message: 'Enter a valid UPI ID (e.g. name@bank)',
      }),
    bankName: z.string().trim().max(120).optional(),
    accountNumber: z
      .string()
      .trim()
      .max(32)
      .optional()
      .refine(v => !v || /^\d{6,20}$/.test(v.replace(/\s+/g, '')), {
        message: 'Bank account number must be 6 to 20 digits',
      }),
    ifscCode: z
      .string()
      .trim()
      .max(20)
      .optional()
      .refine(v => !v || /^[A-Za-z]{4}0[A-Za-z0-9]{6}$/.test(v), {
        message: 'Enter a valid 11-character IFSC code (e.g. HDFC0001234)',
      }),
    stripeConnectedAccountId: z
      .string()
      .trim()
      .max(64)
      .optional()
      .refine(v => !v || /^acct_[A-Za-z0-9_]+$/.test(v), {
        message: 'Enter a valid Stripe Connect account ID (e.g. acct_...)',
      }),
    iban: z
      .string()
      .trim()
      .max(40)
      .optional()
      .refine(v => !v || /^[A-Za-z]{2}\d{2}[A-Za-z0-9\s]{8,30}$/.test(v), {
        message: 'Enter a valid IBAN (e.g. DE89370400440532013000)',
      }),
    swiftCode: z
      .string()
      .trim()
      .max(11)
      .optional()
      .refine(
        v =>
          !v ||
          /^[A-Za-z]{4}[A-Za-z]{2}[A-Za-z0-9]{2}([A-Za-z0-9]{3})?$/.test(v),
        {
          message: 'Enter a valid 8 or 11-character SWIFT/BIC code',
        },
      ),
    bankCountry: z
      .string()
      .trim()
      .max(2)
      .optional()
      .refine(v => !v || /^[A-Za-z]{2}$/.test(v), {
        message: 'Bank country must be a 2-letter ISO code',
      }),
    payoutCurrency: z
      .string()
      .trim()
      .max(3)
      .optional()
      .refine(v => !v || /^[A-Za-z]{3}$/.test(v), {
        message: 'Payout currency must be a 3-letter ISO code',
      }),
    payoutSchedule: z.enum(['daily', 'weekly', 'monthly']).default('weekly'),
  })
  .refine(
    val =>
      Boolean(
        val.upiId?.trim() ||
        (val.accountNumber?.trim() && val.ifscCode?.trim()) ||
        (val.iban?.trim() && val.swiftCode?.trim()) ||
        val.stripeConnectedAccountId?.trim(),
      ),
    {
      message:
        'Provide UPI ID, domestic bank & IFSC, IBAN & SWIFT, or Stripe Connect ID',
      path: ['upiId'],
    },
  );

export type VendorPayoutSettingsFormValues = z.infer<
  typeof vendorPayoutSettingsSchema
>;

export function extractZodFieldErrors(result: {
  error: {
    issues: Array<{ path: ReadonlyArray<PropertyKey>; message: string }>;
  };
}): Record<string, string> {
  const map: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = String(issue.path[0] || '_form');
    if (!map[key]) {
      map[key] = issue.message;
    }
  }
  return map;
}
